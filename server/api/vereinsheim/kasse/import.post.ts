// POST /api/vereinsheim/kasse/import { csv } – Kontoauszug als CSV (Sparkasse: Umsätze → Export
// „CSV-CAMT“ oder „CSV-MT940“; andere Banken mit ähnlichen Spalten gehen meist auch) – nur Kasse.
// Neue Umsätze landen in `bank_umsaetze`; schon importierte erkennt der Schlüssel (umsatzRoh).
// Vorgemerkte Umsätze (noch nicht gebucht) werden übersprungen.
import { umsatzRoh } from '#shared/utils/kasse'

/** CSV mit ; oder , und Anführungszeichen ("" = ") */
function zerlege(csv: string): string[][] {
  const erste = csv.split(/\r?\n/, 1)[0] ?? ''
  const trenner = (erste.match(/;/g)?.length ?? 0) >= (erste.match(/,/g)?.length ?? 0) ? ';' : ','
  const zeilen: string[][] = []
  let zeile: string[] = []
  let feld = ''
  let inQuote = false
  for (let i = 0; i < csv.length; i++) {
    const z = csv[i]
    if (inQuote) {
      if (z === '"' && csv[i + 1] === '"') { feld += '"'; i++ }
      else if (z === '"') inQuote = false
      else feld += z
    }
    else if (z === '"') inQuote = true
    else if (z === trenner) { zeile.push(feld); feld = '' }
    else if (z === '\n' || z === '\r') {
      if (z === '\r' && csv[i + 1] === '\n') i++
      zeile.push(feld)
      if (zeile.some(f => f.trim())) zeilen.push(zeile)
      zeile = []
      feld = ''
    }
    else feld += z
  }
  zeile.push(feld)
  if (zeile.some(f => f.trim())) zeilen.push(zeile)
  return zeilen
}

/** 31.12.26 / 31.12.2026 / 2026-12-31 → 2026-12-31 */
function datum(wert: string): string | null {
  const iso = wert.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  const de = wert.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/)
  if (!de) return null
  const jahr = de[3]!.length === 2 ? `20${de[3]}` : de[3]
  return `${jahr}-${de[2]!.padStart(2, '0')}-${de[1]!.padStart(2, '0')}`
}

/** „-1.234,56“ → -1234.56 */
const betrag = (wert: string) => Number(wert.replace(/\s|€|EUR/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))

export default defineEventHandler(async (event) => {
  await nurKasse(event)
  rateLimit(event, 'kasse-import', 30, 60 * 60 * 1000)
  const { csv } = await leseBody(event)
  if (typeof csv !== 'string' || !csv.trim()) throw fail(400, 'csv', 'Die Datei ist leer.')
  if (csv.length > 3_000_000) throw fail(413, 'csv', 'Die Datei ist zu groß – bitte einen kürzeren Zeitraum exportieren.')
  const [kopf, ...zeilen] = zerlege(csv.replace(/^\uFEFF/, ''))
  if (!kopf) throw fail(400, 'csv', 'Die Datei ist leer.')
  const spalte = (...muster: RegExp[]) => {
    for (const m of muster) {
      const i = kopf.findIndex(k => m.test(k.trim()))
      if (i >= 0) return i
    }
    return -1
  }
  const s = {
    datum: spalte(/^buchungstag$/i, /^buchungsdatum$/i, /^datum$/i),
    betrag: spalte(/^betrag$/i, /^betrag \(eur\)$/i, /^umsatz$/i),
    zweck: spalte(/^verwendungszweck$/i),
    name: spalte(/beguenstigter|begünstigter|zahlungspflichtiger/i, /^name$/i, /empfänger|auftraggeber/i),
    iban: spalte(/^kontonummer\/iban$/i, /^iban$/i, /iban/i),
    text: spalte(/^buchungstext$/i, /^umsatzart$/i),
    info: spalte(/^info$/i),
  }
  if (s.datum < 0 || s.betrag < 0) throw fail(400, 'csv', 'In der Datei fehlen die Spalten „Buchungstag“ und „Betrag“. Bei der Sparkasse bitte als „CSV-CAMT“ exportieren.')

  const gesehen = new Map<string, number>()
  const neu: Record<string, unknown>[] = []
  let vorgemerkt = 0
  let kaputt = 0
  for (const z of zeilen) {
    const tag = datum(z[s.datum] ?? '')
    const wert = betrag(z[s.betrag] ?? '')
    if (s.info >= 0 && /vorgemerkt/i.test(z[s.info] ?? '')) { vorgemerkt++; continue }
    if (!tag || !Number.isFinite(wert) || wert === 0) { kaputt++; continue }
    const u = {
      datum: tag,
      betrag: Math.round(wert * 100) / 100,
      gegenpartei: (z[s.name] ?? '').trim().slice(0, 200) || null,
      gegen_iban: s.iban >= 0 ? ibanNormal(z[s.iban]).slice(0, 40) || null : null,
      verwendungszweck: s.zweck >= 0 ? (z[s.zweck] ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000) || null : null,
      buchungstext: s.text >= 0 ? (z[s.text] ?? '').trim().slice(0, 120) || null : null,
      quelle: 'csv',
    }
    const basis = umsatzRoh(u, 0)
    const n = gesehen.get(basis) ?? 0
    gesehen.set(basis, n + 1)
    neu.push({ ...u, schluessel: umsatzSchluessel(umsatzRoh(u, n)) })
  }

  // schon importierte aussortieren
  const vorhanden = new Set<string>()
  for (let i = 0; i < neu.length; i += 100) {
    const teil = neu.slice(i, i + 100).map(u => u.schluessel as string)
    const da = await directusPerson<{ schluessel: string }[]>(event, '/items/bank_umsaetze', { query: { fields: 'schluessel', filter: { schluessel: { _in: teil } }, limit: -1 } })
    for (const d of da) vorhanden.add(d.schluessel)
  }
  const anlegen = neu.filter(u => !vorhanden.has(u.schluessel as string))
  for (let i = 0; i < anlegen.length; i += 100) {
    await directusPerson(event, '/items/bank_umsaetze', { method: 'POST', body: anlegen.slice(i, i + 100) })
  }
  // ausgezahlte Auslagen gleich mit ihren Überweisungen verbinden
  if (anlegen.length) await ordneAuslagenZu(event).catch(e => console.error('[kasse] Auslagen zuordnen', e?.data ?? e))
  return { ok: true, neu: anlegen.length, schonDa: neu.length - anlegen.length, vorgemerkt, uebersprungen: kaputt }
})
