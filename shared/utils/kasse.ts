// Kasse: Kategorien, steuerliche Bereiche, IBAN-Prüfung, GiroCode und der Schlüssel gegen doppelt
// importierte Kontoumsätze. Gilt für Server und Vereinsheim (und als Vorlage für directus-setup.mjs
// und den Bank-Dienst in hetzner/bank/ – dort dieselben Listen bzw. dieselbe Schlüssel-Formel).

/** Die vier Bereiche eines gemeinnützigen Vereins (Steuerrecht) + „neutral“ für Bestände/Umbuchungen */
export const BEREICHE = {
  ideell: 'Ideeller Bereich',
  vermoegen: 'Vermögensverwaltung',
  zweckbetrieb: 'Zweckbetrieb',
  wirtschaftlich: 'Wirtschaftl. Geschäftsbetrieb',
  neutral: 'Neutral (Bestand/Umbuchung)',
} as const
export type Bereich = keyof typeof BEREICHE

export const BEREICH_ERKLAERT: Record<Bereich, string> = {
  ideell: 'Beiträge, Spenden, Zuschüsse und alles, was direkt dem Vereinszweck dient. Steuerfrei.',
  vermoegen: 'Zinsen, Vermietung. Steuerfrei.',
  zweckbetrieb: 'Einnahmen, die selbst dem Zweck dienen, z.B. Eintritt zu Kulturveranstaltungen.',
  wirtschaftlich: 'Verkauf von Essen und Getränken, Werbung. Steuerpflichtig erst über der Freigrenze, aber getrennt aufzeichnen.',
  neutral: 'Anfangsbestand und Umbuchungen zwischen Bank und Barkasse – zählen nicht als Einnahme oder Ausgabe.',
}

export const KONTEN = { bank: 'Bankkonto', bar: 'Barkasse', ohne: 'Ohne Geldfluss' } as const
export type Konto = keyof typeof KONTEN

export interface Kategorie { text: string, art: 'einnahme' | 'ausgabe' | 'neutral', bereich: Bereich }

export const KATEGORIEN: Record<string, Kategorie> = {
  // Einnahmen
  mitgliedsbeitrag: { text: 'Mitgliedsbeitrag', art: 'einnahme', bereich: 'ideell' },
  spende: { text: 'Spende', art: 'einnahme', bereich: 'ideell' },
  zuschuss: { text: 'Zuschuss / Fördermittel', art: 'einnahme', bereich: 'ideell' },
  eintritt: { text: 'Eintritt / Teilnahmebeitrag', art: 'einnahme', bereich: 'zweckbetrieb' },
  verkauf: { text: 'Verkauf Speisen & Getränke', art: 'einnahme', bereich: 'wirtschaftlich' },
  zinsen: { text: 'Zinsen', art: 'einnahme', bereich: 'vermoegen' },
  sonstige_einnahme: { text: 'Sonstige Einnahme', art: 'einnahme', bereich: 'ideell' },
  // Ausgaben
  veranstaltung: { text: 'Veranstaltung (Miete, Technik, Deko)', art: 'ausgabe', bereich: 'ideell' },
  material: { text: 'Material', art: 'ausgabe', bereich: 'ideell' },
  einkauf: { text: 'Einkauf Speisen & Getränke', art: 'ausgabe', bereich: 'wirtschaftlich' },
  honorar: { text: 'Honorar / Gage', art: 'ausgabe', bereich: 'ideell' },
  ehrenamtspauschale: { text: 'Ehrenamts-/Übungsleiterpauschale', art: 'ausgabe', bereich: 'ideell' },
  werbung: { text: 'Öffentlichkeitsarbeit / Druck', art: 'ausgabe', bereich: 'ideell' },
  verwaltung: { text: 'Verwaltung (Konto, Porto, Website)', art: 'ausgabe', bereich: 'ideell' },
  versicherung: { text: 'Versicherung', art: 'ausgabe', bereich: 'ideell' },
  gebuehren: { text: 'Gebühren / Abgaben (GEMA, Register)', art: 'ausgabe', bereich: 'ideell' },
  sonstige_ausgabe: { text: 'Sonstige Ausgabe', art: 'ausgabe', bereich: 'ideell' },
  // ohne Einfluss aufs Ergebnis
  anfangsbestand: { text: 'Anfangsbestand', art: 'neutral', bereich: 'neutral' },
  umbuchung: { text: 'Umbuchung Bank ↔ Bar', art: 'neutral', bereich: 'neutral' },
  topf: { text: 'Umbuchung zwischen Töpfen (Verein ↔ Projekt)', art: 'neutral', bereich: 'neutral' },
}

export const kategorienFuer = (art: Kategorie['art']) => Object.fromEntries(Object.entries(KATEGORIEN).filter(([, k]) => k.art === art).map(([key, k]) => [key, k.text]))

/** IBAN ohne Leerzeichen, groß */
export const ibanNormal = (iban: string | null | undefined) => (iban ?? '').replace(/\s+/g, '').toUpperCase()

/** IBAN-Prüfsumme (Modulo 97) */
export function ibanGueltig(iban: string | null | undefined): boolean {
  const i = ibanNormal(iban)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(i)) return false
  const umgestellt = (i.slice(4) + i.slice(0, 4)).replace(/[A-Z]/g, b => String(b.charCodeAt(0) - 55))
  let rest = 0
  for (const ziffer of umgestellt) rest = (rest * 10 + Number(ziffer)) % 97
  return rest === 1
}

/** IBAN in Vierergruppen zum Lesen */
export const ibanLesbar = (iban: string | null | undefined) => ibanNormal(iban).replace(/(.{4})/g, '$1 ').trim()

/**
 * GiroCode (EPC-QR, Version 002 ohne BIC): mit der Banking-App scannen → Überweisung ist ausgefüllt.
 * Name max. 70, Verwendungszweck max. 140 Zeichen. Betrag darf fehlen.
 */
export function girocode({ name, iban, betrag, zweck }: { name: string, iban: string, betrag?: number | null, zweck: string }): string {
  const sauber = (t: string, max: number) => t.replace(/[\r\n]+/g, ' ').trim().slice(0, max)
  // ohne Betrag (z.B. Spenden) trägt man ihn in der Banking-App selbst ein
  return ['BCD', '002', '1', 'SCT', '', sauber(name, 70), ibanNormal(iban), betrag ? `EUR${betrag.toFixed(2)}` : '', '', '', sauber(zweck, 140), ''].join('\n')
}

/**
 * Schlüssel eines Kontoumsatzes gegen doppelten Import (CSV und Bank-Dienst rechnen gleich):
 * sha1(„JJJJ-MM-TT|Cent|IBAN|Zweck|n“), n = wievielter gleicher Umsatz am selben Tag.
 * Hier nur der Text – gehasht wird auf dem Server (node:crypto) bzw. im Bank-Dienst (hashlib).
 */
export function umsatzRoh(u: { datum: string, betrag: number, gegen_iban?: string | null, verwendungszweck?: string | null }, n: number): string {
  const zweck = (u.verwendungszweck ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  return [u.datum, Math.round(u.betrag * 100), ibanNormal(u.gegen_iban), zweck, n].join('|')
}

/** Belegnummer „2026-0007“ */
export const belegnummer = (jahr: number, nr: number) => `${jahr}-${String(nr).padStart(4, '0')}`

/**
 * Stichwörter eines Projekts (eins je Zeile oder durch Komma getrennt), z.B. „Zeffy“, „PayPal“,
 * „DPAT“ – klein geschrieben, ohne Leere und Dopplungen.
 */
export const stichwoerterAus = (text: string | null | undefined) => [...new Set((text ?? '').split(/[\n,;]+/).map(w => w.trim().toLowerCase()).filter(w => w.length >= 2))]

/**
 * Zu welchem Projekt gehört ein Kontoumsatz? Sucht die Stichwörter der aktiven Projekte in
 * Verwendungszweck, Gegenpartei, Buchungstext und IBAN (Groß/klein egal). Passen mehrere Projekte,
 * gibt es keinen Vorschlag – dann soll ein Mensch entscheiden.
 */
export function projektFuerUmsatz<P extends { id: number, status?: string, stichwoerter?: string | null }>(
  u: { verwendungszweck?: string | null, gegenpartei?: string | null, buchungstext?: string | null, gegen_iban?: string | null },
  projekte: P[],
): { projekt: P, stichwort: string } | null {
  const heuhaufen = heuhaufenAus(u)
  if (!heuhaufen) return null
  const treffer: { projekt: P, stichwort: string }[] = []
  for (const p of projekte) {
    if (p.status && p.status !== 'aktiv') continue
    const stichwort = stichwoerterAus(p.stichwoerter).find(w => heuhaufen.includes(w))
    if (stichwort) treffer.push({ projekt: p, stichwort })
  }
  return treffer.length === 1 ? treffer[0]! : null
}

type UmsatzText = { verwendungszweck?: string | null, gegenpartei?: string | null, buchungstext?: string | null, gegen_iban?: string | null }
/** Alles, worin Stichwörter gesucht werden – klein geschrieben */
const heuhaufenAus = (u: UmsatzText) => [u.verwendungszweck, u.gegenpartei, u.buchungstext, ibanNormal(u.gegen_iban)].filter(Boolean).join(' ').toLowerCase()

/** Stichwort-Regel für „Verein allgemein“ (Directus `kasse.regeln_verein`), z.B. „Beitrag“ → Mitgliedsbeitrag */
export interface VereinsRegel { stichwort: string, kategorie: string }

/** Gültige Regeln (Stichwort ab 2 Zeichen, Kategorie Einnahme oder Ausgabe), ohne Dopplungen */
export function vereinsRegelnAus(roh: unknown): VereinsRegel[] {
  if (!Array.isArray(roh)) return []
  const gesehen = new Set<string>()
  return roh.flatMap((r) => {
    const stichwort = String(r?.stichwort ?? '').trim().toLowerCase()
    const kategorie = String(r?.kategorie ?? '')
    if (stichwort.length < 2 || !['einnahme', 'ausgabe'].includes(KATEGORIEN[kategorie]?.art ?? '') || gesehen.has(stichwort)) return []
    gesehen.add(stichwort)
    return [{ stichwort, kategorie }]
  })
}

/**
 * Passt eine Regel von „Verein allgemein“ auf den Kontoumsatz? Nur Regeln, deren Kategorie zur
 * Richtung passt (Einnahme bei Eingang, Ausgabe bei Abgang); die erste passende in der Liste gewinnt.
 */
export function vereinsRegelFuer(u: UmsatzText & { betrag: string | number }, regeln: VereinsRegel[]): VereinsRegel | null {
  const art = Number(u.betrag) > 0 ? 'einnahme' : 'ausgabe'
  const heuhaufen = heuhaufenAus(u)
  if (!heuhaufen) return null
  return regeln.find(r => KATEGORIEN[r.kategorie]?.art === art && heuhaufen.includes(r.stichwort)) ?? null
}

/** Einnahme-Kategorie, mit der Einzahlungen eines Projekts gebucht werden (Standard: Spende) */
export const projektKategorie = (p: { kategorie_einnahme?: string | null }) => (p.kategorie_einnahme && KATEGORIEN[p.kategorie_einnahme]?.art === 'einnahme' ? p.kategorie_einnahme : 'spende')

// ---------- Aufwandsspende (ganz oder teilweise) ----------

type AuslageBetraege = { betrag: string | number | null, als_spende?: boolean | null, spende_betrag?: string | number | null, art?: string | null }
const cent = (n: number) => Math.round(n * 100) / 100

/** Gespendeter Teil einer Auslage: alles bei als_spende, sonst spende_betrag (Teilspende), sonst 0 */
export function spendeTeil(a: AuslageBetraege): number {
  const betrag = Math.abs(Number(a.betrag) || 0)
  if (a.art === 'rechnung') return 0
  if (a.als_spende) return cent(betrag)
  const s = Number(a.spende_betrag) || 0
  return s > 0 && s < betrag ? cent(s) : 0
}

/** Was tatsächlich erstattet wird (Betrag minus gespendeter Teil) */
export const erstattung = (a: AuslageBetraege) => cent(Math.abs(Number(a.betrag) || 0) - spendeTeil(a))

// ---------- Rechnungen (Verein bezahlt direkt an die Rechnungsstellerin) ----------
// Rechnungen sind `auslagen` mit `art = 'rechnung'`: kontoinhaber_in + iban gehören der
// Rechnungsstellerin, dazu Rechnungsnummer, Fälligkeit und Verwendungszweck. Keine Spende.

type RechnungTeile = { art?: string | null, titel: string, rechnungsnummer?: string | null, verwendungszweck?: string | null }

export const istRechnung = (a: { art?: string | null }) => a.art === 'rechnung'

/** Verwendungszweck der Überweisung: bei Rechnungen wie vorgegeben (sonst Rechnungsnummer + Titel) */
export function ueberweisungsZweck(a: RechnungTeile): string {
  if (!istRechnung(a)) return `Erstattung Auslage ${a.titel}`.slice(0, 140)
  const vorgegeben = (a.verwendungszweck ?? '').replace(/\s+/g, ' ').trim()
  if (vorgegeben) return vorgegeben.slice(0, 140)
  return (a.rechnungsnummer ? `Rechnung ${a.rechnungsnummer.trim()} ${a.titel}` : `Rechnung ${a.titel}`).slice(0, 140)
}

/** Wie dringend eine offene Rechnung ist: überfällig, in höchstens 3 Tagen fällig – sonst null */
export function faelligkeit(a: { art?: string | null, status?: string | null, faellig_am?: string | null }, heute: string): { stufe: 'ueberfaellig' | 'bald', tage: number } | null {
  if (!istRechnung(a) || !a.faellig_am || !['eingereicht', 'genehmigt'].includes(a.status ?? '')) return null
  const tage = Math.round((Date.parse(a.faellig_am.slice(0, 10)) - Date.parse(heute)) / 86_400_000)
  if (tage < 0) return { stufe: 'ueberfaellig', tage }
  if (tage <= 3) return { stufe: 'bald', tage }
  return null
}

/** „überfällig seit 2 Tagen“, „heute fällig“, „fällig in 3 Tagen“ */
export function rechnungFaelligText(f: { stufe: 'ueberfaellig' | 'bald', tage: number }): string {
  if (f.stufe === 'ueberfaellig') return f.tage === -1 ? 'seit gestern überfällig' : `seit ${-f.tage} Tagen überfällig`
  return f.tage === 0 ? 'heute fällig' : f.tage === 1 ? 'morgen fällig' : `fällig in ${f.tage} Tagen`
}
