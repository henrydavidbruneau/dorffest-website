// POST /api/vereinsheim/kasse/ueberweisen { auslagen: [id…] } – genehmigte Auslagen über die
// Bankanbindung überweisen (nur Kasse). Auslagen an dieselbe Person (gleiche IBAN) werden zu EINER
// Überweisung über den Gesamtbetrag zusammengefasst (alle Auslagen im Verwendungszweck); je Person
// ein Auftrag für den Bank-Dienst, der je eine pushTAN an die angemeldete Person schickt.
// Rechnungen gehen immer einzeln raus – mit dem Verwendungszweck, den die Rechnungsstellerin vorgibt.
// Keine SEPA-Sammelüberweisung: Die lässt die Sparkasse an der Empfängerprüfung hängen (3093/3945).
// Ist die Überweisung durch, übernimmt /api/vereinsheim/kasse/stand sie ins Kassenbuch.
export default defineEventHandler(async (event) => {
  const person = await nurKasse(event)
  const kasse = await ladeKasse(event)
  if (!kasse.bank_status || kasse.bank_status === 'nicht_eingerichtet') throw fail(409, 'bank', 'Die Bankanbindung ist noch nicht eingerichtet – bitte per GiroCode überweisen.')
  const body = await leseBody(event)
  const ids = Array.isArray(body.auslagen) ? [...new Set(body.auslagen.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 30) : []
  if (!ids.length) throw fail(400, 'auslagen', 'Bitte mindestens eine Auslage auswählen.')
  const laufend = await directusPerson<{ id: number }[]>(event, '/items/bank_auftraege', { query: { fields: 'id', filter: { art: { _eq: 'ueberweisung' }, status: { _in: ['offen', 'laeuft', 'tan'] } }, limit: 1 } })
  if (laufend.length) throw fail(409, 'laeuft', 'Es läuft schon eine Überweisung – bitte erst in der S-pushTAN-App freigeben.')

  const auslagen = await directusPerson<AuslageRoh[]>(event, '/items/auslagen', { query: { fields: AUSLAGE_FELDER, filter: { id: { _in: ids } }, limit: -1 } })
  // fehlgeschlagene frühere Aufträge dürfen neu versucht werden
  const frueher = auslagen.map(a => a.bank_auftrag).filter((x): x is number => !!x)
  const fehlgeschlagen = new Set(frueher.length
    ? (await directusPerson<{ id: number }[]>(event, '/items/bank_auftraege', { query: { fields: 'id', filter: { id: { _in: frueher }, status: { _eq: 'fehler' } }, limit: -1 } })).map(x => x.id)
    : [])
  const posten = auslagen.map((a) => {
    if (a.status !== 'genehmigt') throw fail(409, 'status', `„${a.titel}“ ist nicht genehmigt.`)
    if (a.als_spende) throw fail(409, 'spende', `„${a.titel}“ ist eine Aufwandsspende – da wird nichts überwiesen.`)
    if (a.bank_auftrag && !fehlgeschlagen.has(a.bank_auftrag)) throw fail(409, 'schon', `Für „${a.titel}“ läuft schon ein Überweisungsauftrag.`)
    if (!a.kontoinhaber_in || !ibanGueltig(a.iban)) throw fail(409, 'iban', `Bei „${a.titel}“ fehlen ${istRechnung(a) ? 'Rechnungssteller*in' : 'Kontoinhaber*in'} oder eine gültige IBAN.`)
    return { auslage: a.id, name: a.kontoinhaber_in.slice(0, 70), iban: ibanNormal(a.iban), betrag: erstattung(a), zweck: ueberweisungsZweck(a), rechnung: istRechnung(a) }
  })
  const summe = Math.round(posten.reduce((s, p) => s + p.betrag, 0) * 100) / 100
  const zugang = zugangFuer(kasse, person, 'ueberweisung')
  // je Empfänger (IBAN) ein Auftrag, jede Rechnung ein eigener (eigener Verwendungszweck)
  const jeEmpfaenger = new Map<string, Omit<typeof posten[number], 'rechnung'>[]>()
  for (const { rechnung, ...p } of posten) {
    const k = rechnung ? `rechnung-${p.auslage}` : p.iban
    jeEmpfaenger.set(k, [...(jeEmpfaenger.get(k) ?? []), p])
  }
  for (const gruppe of jeEmpfaenger.values()) {
    const betrag = Math.round(gruppe.reduce((s, p) => s + p.betrag, 0) * 100) / 100
    const auftrag = await directusPerson<{ id: number }>(event, '/items/bank_auftraege', { method: 'POST', body: { art: 'ueberweisung', status: 'offen', posten: gruppe, summe: betrag, zugang } })
    for (const p of gruppe) await directusPerson(event, `/items/auslagen/${p.auslage}`, { method: 'PATCH', body: { bank_auftrag: auftrag.id } })
  }
  return { ok: true, anzahl: jeEmpfaenger.size, summe }
})
