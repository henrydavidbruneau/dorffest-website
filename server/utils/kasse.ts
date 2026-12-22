// Kasse im Vereinsheim (nur Policy Kasse): Buchungen anlegen, Auslagen verbuchen, Kontoumsätze.
// Alles läuft mit dem Token der angemeldeten Person – Directus prüft die Rechte und vermerkt, wer
// gebucht hat. Buchungen werden nie geändert, nur storniert (Gegenbuchung, siehe DIRECTUS.md).
import { createHash } from 'node:crypto'
import type { H3Event } from 'h3'
import type { AuftragPosten } from '#shared/types/kasse'
import type { PushAbo, PushNachricht } from './push'
import { belegnummer, erstattung, ibanNormal, istRechnung, spendeTeil, KATEGORIEN, KONTEN, BEREICHE, projektFuerUmsatz, projektKategorie, stichwoerterAus, type Bereich, type Konto } from '#shared/utils/kasse'

export interface KasseStand {
  freigabe_ab: number | string | null
  gesperrt_bis: string | null
  kontostand: number | string | null
  kontostand_am: string | null
  bank_status: 'nicht_eingerichtet' | 'ok' | 'tan_noetig' | 'fehler' | null
  bank_meldung: string | null
  bank_lebenszeichen: string | null
  /** Online-Banking-Zugänge laut Bank-Dienst – wessen S-pushTAN-App freigibt; `vereinsheim` = zugehörige Logins */
  bank_zugaenge: BankZugangRoh[]
}

export interface BankZugangRoh { schluessel: string, name: string, eingerichtet: boolean, vereinsheim?: string[] }

export interface AuslageRoh {
  id: number
  status: string
  titel: string
  betrag: string | number
  datum: string
  termin: number | null
  kontoinhaber_in: string | null
  iban: string | null
  als_spende: boolean | null
  /** Teilspende in € (Rest wird erstattet) */
  spende_betrag: string | number | null
  kategorie: string | null
  bereich: Bereich | null
  bank_auftrag: number | null
  projekt: number | null
  einreicher_name: string | null
  einreicher_email: string | null
  /** über einen Auslagen-Link eingereicht */
  link: number | null
  belege: { directus_files_id: string | null }[]
  user_created: string | null
  /** `rechnung`: Verein bezahlt direkt an kontoinhaber_in/iban (Rechnungsstellerin) */
  art: 'auslage' | 'rechnung' | null
  rechnungsnummer: string | null
  faellig_am: string | null
  verwendungszweck: string | null
}

export interface NeueBuchung {
  datum: string
  betrag: number
  konto: Konto
  kategorie: string
  bereich: Bereich
  text: string
  gegenpartei?: string | null
  termin?: number | null
  auslage?: number | null
  mitglied?: number | null
  bank_umsatz?: number | null
  storno_von?: number | null
  projekt?: number | null
  belege?: string[]
  notiz?: string | null
}

export const heute = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })

/** Nur wer die Kasse führt (Policy `Kasse`); gibt die Person zurück */
export async function nurKasse(event: H3Event) {
  const person = await ich(event)
  if (!person.kasse) throw fail(403, 'rechte', 'Das darf nur, wer die Kasse führt.')
  return person
}

/** Gehört dieser Bank-Zugang zur Person? (BANK_<NAME>_VEREINSHEIM = Benutzername oder E-Mail) */
const gehoertZu = (z: BankZugangRoh, p: { benutzername?: string | null, email?: string | null }) => {
  const kennungen = [p.benutzername, p.email].filter((k): k is string => !!k).map(k => k.toLowerCase())
  return (z.vereinsheim ?? []).some(v => kennungen.includes(v.toLowerCase()))
}

/** eigener Online-Banking-Zugang der angemeldeten Person (für „Mein Profil“ und die Kasse) – Name aus dem Profil */
export async function eigenerBankZugang(event: H3Event, p: { benutzername?: string | null, email?: string | null, first_name?: string | null }) {
  const k = await directusPerson<{ bank_zugaenge: BankZugangRoh[] | null } | null>(event, '/items/kasse', { query: { fields: 'bank_zugaenge' } })
  const z = (k?.bank_zugaenge ?? []).find(x => gehoertZu(x, p))
  return z ? { schluessel: z.schluessel, name: p.first_name || z.name, eingerichtet: z.eingerichtet } : null
}

/**
 * Anzeigenamen der Bank-Zugänge aus den Profilen der zugeordneten Personen (Vorname, sonst das
 * Kürzel aus bank.env). Braucht Leserecht auf User (Policy Kasse).
 */
export async function mitProfilnamen(event: H3Event, zugaenge: BankZugangRoh[]): Promise<BankZugangRoh[]> {
  const kennungen = [...new Set(zugaenge.flatMap(z => z.vereinsheim ?? []))]
  if (!kennungen.length) return zugaenge
  const users = await directusPerson<{ first_name: string | null, benutzername: string | null, email: string | null }[]>(event, '/users', {
    query: { fields: 'first_name,benutzername,email', filter: { _or: [{ benutzername: { _in: kennungen } }, { email: { _in: kennungen } }] }, limit: -1 },
  }).catch(() => [])
  return zugaenge.map((z) => {
    const u = users.find(x => gehoertZu(z, x))
    return u?.first_name ? { ...z, name: u.first_name } : z
  })
}

/**
 * Über welchen Zugang läuft ein Bank-Auftrag? Immer über den eigenen der angemeldeten Person
 * (deren S-pushTAN-App gibt frei). Ist niemandem ein Zugang zugeordnet (nur einer, ohne
 * BANK_…_VEREINSHEIM), nimmt der Bank-Dienst den ersten. Abrufen geht zur Not auch über den
 * ersten Zugang; Überweisen nur über den eigenen.
 */
export function zugangFuer(kasse: KasseStand, p: { benutzername?: string | null, email?: string | null }, art: 'abruf' | 'ueberweisung'): string | null {
  const eigener = kasse.bank_zugaenge.find(z => gehoertZu(z, p))
  if (eigener) {
    if (!eigener.eingerichtet) throw fail(409, 'zugang', `Dein Bank-Zugang „${eigener.name}“ ist noch nicht eingerichtet oder angehalten (einrichten.py auf dem Server).`)
    return eigener.schluessel
  }
  const zugeordnet = kasse.bank_zugaenge.some(z => (z.vereinsheim ?? []).length)
  if (art === 'ueberweisung' && zugeordnet) throw fail(409, 'zugang', 'Für dich ist kein eigener Bank-Zugang hinterlegt – bitte per GiroCode überweisen oder jemanden mit Bank-Zugang fragen.')
  return null
}

/**
 * Darf die Person auszahlen bzw. Rechnungen bezahlen? Ist die Bankanbindung in Betrieb (mindestens ein
 * Zugang einem Vereinsheim-Login zugeordnet), nur mit eigenem, eingerichtetem pushTAN-Zugang (Brunos
 * Wunsch, 21.12.2026). Ohne Bankanbindung geht es wie früher per GiroCode/bar.
 */
export function bankInBetrieb(kasse: KasseStand): boolean {
  return !!kasse.bank_status && kasse.bank_status !== 'nicht_eingerichtet' && kasse.bank_zugaenge.some(z => (z.vereinsheim ?? []).length)
}
export function pruefeAuszahlRecht(kasse: KasseStand, p: { benutzername?: string | null, email?: string | null }) {
  if (!bankInBetrieb(kasse)) return
  const eigener = kasse.bank_zugaenge.find(z => gehoertZu(z, p))
  if (!eigener?.eingerichtet) throw fail(403, 'zugang', 'Auszahlen und Bezahlen geht nur mit eigenem pushTAN-Zugang zur Vereinsbank. Bitte jemanden mit Bank-Zugang fragen.')
}

/** Immer nur eine Überweisung (bzw. ein Schwung) zur Zeit – sonst weiß niemand, welche pushTAN wozu gehört */
export async function pruefeKeineLaufende(event: H3Event) {
  const laufend = await directusPerson<{ id: number }[]>(event, '/items/bank_auftraege', { query: { fields: 'id', filter: { art: { _eq: 'ueberweisung' }, status: { _in: ['offen', 'laeuft', 'tan'] } }, limit: 1 } })
  if (laufend.length) throw fail(409, 'laeuft', 'Es läuft schon eine Überweisung – bitte erst in der S-pushTAN-App freigeben.')
}

export async function ladeKasse(event: H3Event): Promise<KasseStand> {
  const k = await directusPerson<Partial<KasseStand> | null>(event, '/items/kasse').catch(() => null)
  return {
    freigabe_ab: k?.freigabe_ab ?? 100,
    gesperrt_bis: k?.gesperrt_bis ?? null,
    kontostand: k?.kontostand ?? null,
    kontostand_am: k?.kontostand_am ?? null,
    bank_status: k?.bank_status ?? 'nicht_eingerichtet',
    bank_meldung: k?.bank_meldung ?? null,
    bank_lebenszeichen: k?.bank_lebenszeichen ?? null,
    bank_zugaenge: Array.isArray(k?.bank_zugaenge) ? k.bank_zugaenge : [],
  }
}

export const freigabeGrenze = (k: KasseStand) => Number(k.freigabe_ab ?? 100) || 0

function pruefeSperre(k: KasseStand, datum: string) {
  if (k.gesperrt_bis && datum <= k.gesperrt_bis) {
    throw fail(409, 'gesperrt', `Bis ${datumLang(k.gesperrt_bis)} ist abgeschlossen – bitte ein späteres Datum nehmen (z.B. heute).`)
  }
}

/** Eingaben einer Buchung prüfen und vereinheitlichen */
export function leseBuchung(body: Record<string, unknown>): NeueBuchung {
  const datum = typeof body.datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.datum) ? body.datum : ''
  const betrag = Math.round(Number(body.betrag) * 100) / 100
  const konto = String(body.konto ?? '') as Konto
  const kategorie = String(body.kategorie ?? '')
  const bereich = String(body.bereich || KATEGORIEN[kategorie]?.bereich || '') as Bereich
  const buchungstext = text(body.text, 200)
  if (!datum) throw fail(400, 'datum', 'Bitte ein Datum angeben.')
  if (!Number.isFinite(betrag) || betrag === 0) throw fail(400, 'betrag', 'Bitte einen Betrag angeben.')
  if (Math.abs(betrag) > 1_000_000) throw fail(400, 'betrag', 'Der Betrag ist unrealistisch hoch.')
  if (!(konto in KONTEN)) throw fail(400, 'konto', 'Bitte Bank oder Bar wählen.')
  if (!KATEGORIEN[kategorie]) throw fail(400, 'kategorie', 'Bitte eine Kategorie wählen.')
  if (!(bereich in BEREICHE)) throw fail(400, 'bereich', 'Bitte einen Bereich wählen.')
  if (!buchungstext) throw fail(400, 'text', 'Bitte einen Buchungstext eingeben.')
  const id = (wert: unknown) => (Number.isInteger(Number(wert)) && Number(wert) > 0 ? Number(wert) : null)
  const belege = Array.isArray(body.belege) ? body.belege.filter((b): b is string => typeof b === 'string' && /^[0-9a-f-]{36}$/.test(b)).slice(0, 10) : []
  return {
    datum, betrag, konto, kategorie, bereich, text: buchungstext,
    gegenpartei: text(body.gegenpartei, 120) || null,
    termin: id(body.termin), mitglied: id(body.mitglied), bank_umsatz: id(body.bank_umsatz), projekt: id(body.projekt),
    belege, notiz: typeof body.notiz === 'string' ? body.notiz.trim().slice(0, 2000) || null : null,
  }
}

async function naechsteNummer(event: H3Event, datum: string): Promise<string> {
  const jahr = Number(datum.slice(0, 4))
  const [letzte] = await directusPerson<{ belegnummer: string }[]>(event, '/items/buchungen', {
    query: { fields: 'belegnummer', filter: JSON.stringify({ belegnummer: { _starts_with: `${jahr}-` } }), sort: '-belegnummer', limit: 1 },
  })
  return belegnummer(jahr, (Number(letzte?.belegnummer.split('-')[1]) || 0) + 1)
}

/** Buchung anlegen (fortlaufende Belegnummer je Jahr); Kontoumsatz wird mit verknüpft */
export async function bucheBuchung(event: H3Event, kasse: KasseStand, b: NeueBuchung): Promise<{ id: number, belegnummer: string }> {
  pruefeSperre(kasse, b.datum)
  if (b.bank_umsatz) {
    const u = await directusPerson<{ id: number, buchung: number | null, ignoriert: boolean }>(event, `/items/bank_umsaetze/${b.bank_umsatz}`, { query: { fields: 'id,buchung,ignoriert' } })
    if (u.buchung) throw fail(409, 'umsatz', 'Dieser Kontoumsatz ist schon gebucht.')
  }
  const { belege, ...rest } = b
  let neu: { id: number, belegnummer: string } | null = null
  // zwei gleichzeitige Buchungen könnten dieselbe Nummer ziehen → einmal neu versuchen
  for (let versuch = 0; versuch < 3 && !neu; versuch++) {
    const nummer = await naechsteNummer(event, b.datum)
    neu = await directusPerson<{ id: number, belegnummer: string }>(event, '/items/buchungen', {
      method: 'POST',
      body: { ...rest, belegnummer: nummer, belege: (belege ?? []).map(id => ({ directus_files_id: id })) },
    }).catch((e) => {
      if (versuch < 2 && /unique/i.test(String((e as { statusMessage?: string })?.statusMessage ?? ''))) return null
      throw e
    })
  }
  if (!neu) throw fail(409, 'nummer', 'Belegnummer gerade vergeben – bitte nochmal.')
  if (b.bank_umsatz) await directusPerson(event, `/items/bank_umsaetze/${b.bank_umsatz}`, { method: 'PATCH', body: { buchung: neu.id, ignoriert: false } })
  if (b.kategorie === 'mitgliedsbeitrag' && b.mitglied && b.betrag > 0) await beitragNachtragen(event, b.mitglied, b.betrag, b.datum)
  return neu
}

/**
 * Mitgliedsbeitrag: „bezahlt bis“ um so viele Monate weiterschieben, wie der Betrag abdeckt
 * (Jahresbeitrag / 12 je Monat). Ohne Jahresbeitrag bleibt es unverändert.
 */
async function beitragNachtragen(event: H3Event, mitgliedId: number, betrag: number, datum: string) {
  const m = await directusPerson<{ beitrag_jahr: string | number | null, beitrag_bezahlt_bis: string | null }>(event, `/items/mitglieder/${mitgliedId}`, { query: { fields: 'beitrag_jahr,beitrag_bezahlt_bis' } }).catch(() => null)
  const jahr = Number(m?.beitrag_jahr) || 0
  if (!m || jahr <= 0) return
  const monate = Math.round(betrag / (jahr / 12))
  if (monate < 1) return
  // ab dem bisherigen Stand, sonst ab dem Monatsende vor der Zahlung
  const start = m.beitrag_bezahlt_bis && m.beitrag_bezahlt_bis >= datum.slice(0, 8) + '01' ? new Date(`${m.beitrag_bezahlt_bis}T12:00:00Z`) : new Date(Date.UTC(Number(datum.slice(0, 4)), Number(datum.slice(5, 7)) - 1, 0, 12))
  const bis = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + monate + 1, 0, 12)).toISOString().slice(0, 10)
  await directusPerson(event, `/items/mitglieder/${mitgliedId}`, { method: 'PATCH', body: { beitrag_bezahlt_bis: bis } }).catch(e => console.error('[kasse] Beitrag nachtragen', e?.data ?? e))
}

/** Buchungstext einer Auslage */
const auslageText = (a: AuslageRoh, name: string | null) => (istRechnung(a)
  ? `Rechnung ${a.rechnungsnummer ? `${a.rechnungsnummer} ` : ''}${name ? `${name}: ` : ''}${a.titel}`
  : `Auslage ${name ? `${name}: ` : ''}${a.titel}`).slice(0, 200)

/**
 * Ausgezahlte bzw. gespendete Auslage ins Kassenbuch: Ausgabe (Kategorie vom Genehmigen),
 * bei Aufwandsspende zusätzlich die Spende als Einnahme – beides ohne Geldfluss.
 * Teilspende: Erstattung als Ausgabe über das Konto, der gespendete Teil als Ausgabe + Spende
 * ohne Geldfluss (Kontostand ändert sich nur um die Erstattung).
 */
export async function verbucheAuslage(event: H3Event, kasse: KasseStand, a: AuslageRoh, { konto, datum, von }: { konto: Konto, datum: string, von: string }) {
  const spende = spendeTeil(a)
  const erstattet = erstattung(a)
  const kategorie = a.kategorie && KATEGORIEN[a.kategorie] ? a.kategorie : 'sonstige_ausgabe'
  const bereich = a.bereich ?? KATEGORIEN[kategorie]!.bereich
  const belege = a.belege.map(b => b.directus_files_id).filter((b): b is string => !!b)
  const name = a.kontoinhaber_in || a.einreicher_name
  const gemeinsam = { datum, kategorie, bereich, gegenpartei: name, termin: a.termin, auslage: a.id, projekt: a.projekt }
  // erste Buchung trägt die Belege: Erstattung, bei voller Spende die (ganze) Ausgabe ohne Geldfluss
  const ausgabe = await bucheBuchung(event, kasse, erstattet > 0
    ? { ...gemeinsam, betrag: -erstattet, konto, text: auslageText(a, name), belege }
    : { ...gemeinsam, betrag: -spende, konto: 'ohne', text: auslageText(a, name), belege })
  if (spende > 0) {
    let verzicht = ausgabe
    if (erstattet > 0) {
      verzicht = await bucheBuchung(event, kasse, {
        ...gemeinsam, betrag: -spende, konto: 'ohne', text: `${auslageText(a, name)} (gespendeter Teil)`.slice(0, 200),
        notiz: `Teil von ${ausgabe.belegnummer}, Belege dort`,
      })
    }
    await bucheBuchung(event, kasse, {
      datum, betrag: spende, konto: 'ohne', kategorie: 'spende', bereich: 'ideell', text: `Aufwandsspende ${name ?? ''} (Verzicht auf Erstattung ${verzicht.belegnummer})`.trim().slice(0, 200),
      gegenpartei: name, termin: a.termin, auslage: a.id, projekt: a.projekt, notiz: 'Zuwendungsbestätigung (Aufwandsspende) ausstellen',
    })
  }
  await directusPerson(event, `/items/auslagen/${a.id}`, {
    method: 'PATCH',
    body: { status: erstattet > 0 ? 'ausgezahlt' : 'gespendet', ausgezahlt_von: von, ausgezahlt_am: datum, buchung: ausgabe.id },
  })
  return ausgabe
}

export const AUSLAGE_FELDER = 'id,status,titel,betrag,datum,termin,kontoinhaber_in,iban,als_spende,spende_betrag,kategorie,bereich,bank_auftrag,projekt,einreicher_name,einreicher_email,link,belege.directus_files_id,user_created,art,rechnungsnummer,faellig_am,verwendungszweck'

/**
 * Der einreichenden Person Bescheid geben: über einen Auslagen-Link ohne Konto → Mail,
 * über die Projekt-Schnittstelle → Ping an das System des Projekts, sonst Push aufs Handy.
 */
export async function meldeAuslage(a: Pick<AuslageRoh, 'id' | 'titel' | 'user_created' | 'einreicher_name' | 'einreicher_email' | 'link' | 'art'>, titel: string, text: string) {
  if (a.link && a.einreicher_email) {
    return sendeMailStill({
      an: a.einreicher_email,
      betreff: `${titel}: ${a.titel}`,
      rubrik: istRechnung(a) ? 'Rechnung' : 'Auslage',
      text: `Hallo ${a.einreicher_name || 'du'},\n\n${text}\n\nFragen? Antworte einfach auf diese Mail.`,
    })
  }
  if (a.einreicher_name) return projektPing(a.id)
  return pushAn(a.user_created, { titel, text, url: '/vereinsheim/kassenbuch', kennung: `auslage-${a.id}` })
}

/** Push an alle Geräte einer Person (z.B. „Deine Auslage ist ausgezahlt“) – Fehler sind egal */
export async function pushAn(userId: string | null, nachricht: PushNachricht) {
  if (!userId) return
  try {
    const abos = await directusServer<PushAbo[]>('/items/push_abos', { query: { fields: 'id,endpoint,p256dh,auth', filter: { user_created: { _eq: userId } }, limit: -1 } })
    if (abos.length) await sendePush(abos, nachricht)
  }
  catch (e) {
    console.error('[kasse] Push', (e as { data?: unknown })?.data ?? e)
  }
}

// Vermerk an der Buchung einer freien Überweisung – daran findet ordneAuslagenZu() den Auftrag (und die IBAN) wieder
const FREI_VERMERK = 'Überweisung per pushTAN, Bank-Auftrag '

/** Freie Überweisung (ohne Auslage) buchen – je Auftrag genau einmal */
async function bucheFreieUeberweisung(event: H3Event, kasse: KasseStand, auftrag: number, p: AuftragPosten, datum: string) {
  const notiz = `${FREI_VERMERK}${auftrag}`
  const gebucht = () => directusPerson<{ id: number }[]>(event, '/items/buchungen', { query: { fields: 'id', filter: { notiz: { _eq: notiz } }, sort: 'id', limit: 1 } })
  if ((await gebucht()).length) return
  const f = p.frei!
  const kategorie = KATEGORIEN[f.kategorie] ? f.kategorie : 'sonstige_ausgabe'
  const neu = await bucheBuchung(event, kasse, {
    datum, betrag: -p.betrag, konto: 'bank', kategorie, bereich: f.bereich in BEREICHE ? f.bereich as Bereich : KATEGORIEN[kategorie]!.bereich,
    text: f.text, gegenpartei: p.name, projekt: f.projekt, termin: f.termin, belege: f.belege, notiz,
  })
  // Haben zwei Leute die Kasse im selben Moment offen, buchen beide – die spätere Buchung geht wieder weg
  const [erste] = await gebucht()
  if (erste && erste.id !== neu.id) await directusPerson(event, `/items/buchungen/${neu.id}`, { method: 'DELETE' })
}

/** Überweisungs-Aufträge, die der Bank-Dienst erledigt hat, ins Kassenbuch übernehmen */
export async function uebernimmErledigteUeberweisungen(event: H3Event, kasse: KasseStand, von: string) {
  const auftraege = await directusPerson<{ id: number, posten: AuftragPosten[] | null, erledigt_am: string | null, meldung: string | null }[]>(event, '/items/bank_auftraege', {
    query: { fields: 'id,posten,erledigt_am,meldung', filter: JSON.stringify({ art: { _eq: 'ueberweisung' }, status: { _eq: 'erledigt' }, verbucht: { _neq: true } }), limit: 20 },
  })
  for (const auftrag of auftraege) {
    // Sicherheitsnetz: Nur buchen, was die Bank wirklich ausgeführt hat. Ältere Bank-Dienst-Versionen
    // haben z.B. „3945 Freigabe kann nicht erteilt werden“ als erledigt gemeldet.
    if (!/^Überwiesen:/.test(auftrag.meldung ?? '') || /\b(3040|3093|3945|3956|9\d{3})\b/.test(auftrag.meldung ?? '')) {
      await directusPerson(event, `/items/bank_auftraege/${auftrag.id}`, { method: 'PATCH', body: { status: 'fehler', meldung: `Nicht ausgeführt – nichts gebucht. Bank: ${auftrag.meldung ?? '–'}`.slice(0, 1000) } })
      continue
    }
    const datum = auftrag.erledigt_am ? new Date(auftrag.erledigt_am).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }) : heute()
    const buchungsdatum = datum > (kasse.gesperrt_bis ?? '') ? datum : heute()
    for (const p of auftrag.posten ?? []) {
      if (p.frei) await bucheFreieUeberweisung(event, kasse, auftrag.id, p, buchungsdatum)
      if (!p.auslage) continue
      const a = await directusPerson<AuslageRoh>(event, `/items/auslagen/${p.auslage}`, { query: { fields: AUSLAGE_FELDER } }).catch(() => null)
      if (!a || a.status !== 'genehmigt') continue
      await verbucheAuslage(event, kasse, a, { konto: 'bank', datum: buchungsdatum, von })
      if (istRechnung(a)) await meldeAuslage(a, 'Rechnung bezahlt', `„${a.titel}“ (${euroText(a.betrag)}) ist an ${a.kontoinhaber_in ?? 'die Rechnungsstellerin'} überwiesen.`)
      else await meldeAuslage(a, 'Geld ist unterwegs', `„${a.titel}“ (${euroText(erstattung(a))}) wurde dir überwiesen.`)
      // Projekt-Auslagen mit Konto (Vereinsheim) melden sich zusätzlich beim Projekt
      if (a.projekt && !a.einreicher_name) await projektPing(a.id)
    }
    await directusPerson(event, `/items/bank_auftraege/${auftrag.id}`, { method: 'PATCH', body: { verbucht: true } })
  }
  return auftraege.length
}

// ---------- Buchung löschen ----------

export interface BuchungLoeschbar { id: number, belegnummer: string, datum: string, kategorie: string, auslage: number | null, bank_umsatz: number | null, storno_von: number | null, storniert: boolean | null }
export const LOESCHBAR_FELDER = 'id,belegnummer,datum,kategorie,auslage,bank_umsatz,storno_von,storniert'

/** Warum sich eine Buchung nicht löschen lässt (dann nur stornieren) – oder null */
export function nichtLoeschbar(b: BuchungLoeschbar, kasse: KasseStand): string | null {
  if (b.auslage) return `${b.belegnummer} gehört zu einer Auslage – die bleibt im Kassenbuch.`
  if (b.storniert || b.storno_von) return `${b.belegnummer} ist Teil eines Stornos.`
  if (b.kategorie === 'topf') return `${b.belegnummer} ist eine Topf-Umbuchung – bitte stornieren.`
  if (kasse.gesperrt_bis && b.datum <= kasse.gesperrt_bis) return `${b.belegnummer} liegt im abgeschlossenen Jahr.`
  return null
}

/**
 * Buchung endgültig löschen (Brunos Wunsch statt Storno, z.B. Fehlbuchungen). Die Belegnummer fehlt
 * danach in der Reihe. Hängt der Kontoumsatz noch an anderen Buchungen, bleibt er gebucht, sonst wird er offen.
 */
export async function loescheBuchung(event: H3Event, kasse: KasseStand, b: BuchungLoeschbar) {
  const grund = nichtLoeschbar(b, kasse)
  if (grund) throw fail(409, 'loeschen', grund)
  await directusPerson(event, `/items/buchungen/${b.id}`, { method: 'DELETE' })
  if (b.bank_umsatz) {
    const rest = await directusPerson<{ id: number }[]>(event, '/items/buchungen', { query: { fields: 'id', filter: { bank_umsatz: { _eq: b.bank_umsatz } }, limit: 1 } })
    await directusPerson(event, `/items/bank_umsaetze/${b.bank_umsatz}`, { method: 'PATCH', body: { buchung: rest[0]?.id ?? null } })
  }
}

/**
 * Ausgezahlte Auslagen mit ihren Kontoumsätzen verbinden: Die Kasse weiß, welche Auslagen in einer
 * Überweisung stecken (gleicher Bank-Auftrag; per GiroCode: gleiche IBAN am selben Tag, sonst einzeln),
 * an welche IBAN und über welche Summe.
 * Kommt ein Abgang mit genau dieser Summe an genau diese IBAN (bis 3 Tage vor, 21 Tage nach der
 * Buchung) und passt kein anderer, hängen die Buchungen daran – auch wenn der Umsatz von Hand auf
 * „erledigt ohne Buchung“ stand. Mehrdeutiges bleibt für Menschen.
 * Freie Überweisungen („Neue Überweisung“) laufen genauso, IBAN aus ihrem Bank-Auftrag.
 */
export async function ordneAuslagenZu(event: H3Event) {
  const buchungen = await directusPerson<Kandidat[]>(event, '/items/buchungen', {
    query: {
      fields: 'id,datum,betrag,auslage.id,auslage.bank_auftrag,auslage.iban',
      filter: JSON.stringify({ _and: [{ auslage: { _nnull: true } }, { konto: { _eq: 'bank' } }, { bank_umsatz: { _null: true } }, { storniert: { _neq: true } }, { storno_von: { _null: true } }, { betrag: { _lt: 0 } }] }),
      sort: 'datum', limit: 300,
    },
  })
  buchungen.push(...await freieOhneUmsatz(event))
  if (!buchungen.length) return 0
  const umsaetze = await directusPerson<UmsatzRoh[]>(event, '/items/bank_umsaetze', {
    query: { fields: UMSATZ_FELDER, filter: JSON.stringify({ _and: [{ buchung: { _null: true } }, { betrag: { _lt: 0 } }] }), sort: '-datum', limit: 500 },
  })
  if (!umsaetze.length) return 0

  // eine Gruppe = eine Überweisung; ohne Bank-Auftrag erst alle an dieselbe IBAN vom selben Tag, dann einzeln
  const gruppen = new Map<string, Kandidat[]>()
  for (const b of buchungen) {
    if (!b.auslage || !ibanNormal(b.auslage.iban)) continue
    const iban = ibanNormal(b.auslage.iban)
    const k = b.auslage.bank_auftrag ? `auftrag-${b.auslage.bank_auftrag}-${iban}` : `tag-${b.datum}-${iban}`
    gruppen.set(k, [...(gruppen.get(k) ?? []), b])
  }
  for (const [k, g] of [...gruppen]) {
    if (k.startsWith('tag-') && g.length > 1) for (const b of g) gruppen.set(`einzeln-${b.id}`, [b])
  }
  const verbunden = new Set<number>()
  const cent = (w: string | number) => Math.round(Number(w) * 100)
  const tage = (a: string, b: string) => (new Date(a).getTime() - new Date(b).getTime()) / 86_400_000
  const vergeben = new Set<number>()
  let n = 0
  for (const gruppe of gruppen.values()) {
    if (gruppe.some(b => verbunden.has(b.id))) continue
    const iban = ibanNormal(gruppe[0]!.auslage!.iban)
    const summe = gruppe.reduce((s, b) => s + cent(b.betrag), 0)
    const datum = gruppe[0]!.datum
    const passend = umsaetze.filter(u => !vergeben.has(u.id)
      && cent(u.betrag) === summe
      && tage(u.datum, datum) >= -3 && tage(u.datum, datum) <= 21
      && (ibanNormal(u.gegen_iban) === iban || (!u.gegen_iban && ibanNormal(`${u.gegenpartei ?? ''} ${u.verwendungszweck ?? ''}`).includes(iban))))
    if (passend.length !== 1) continue
    const u = passend[0]!
    for (const b of gruppe) await directusPerson(event, `/items/buchungen/${b.id}`, { method: 'PATCH', body: { bank_umsatz: u.id } })
    await directusPerson(event, `/items/bank_umsaetze/${u.id}`, { method: 'PATCH', body: { buchung: gruppe[0]!.id, ignoriert: false } })
    vergeben.add(u.id)
    for (const b of gruppe) verbunden.add(b.id)
    n++
  }
  return n
}

interface Kandidat { id: number, datum: string, betrag: string, auslage: { id: number, bank_auftrag: number | null, iban: string | null } | null }

/** Buchungen freier Überweisungen, die noch an keinem Kontoumsatz hängen – in derselben Form wie Auslagen */
async function freieOhneUmsatz(event: H3Event): Promise<Kandidat[]> {
  const buchungen = await directusPerson<{ id: number, datum: string, betrag: string, notiz: string }[]>(event, '/items/buchungen', {
    query: {
      fields: 'id,datum,betrag,notiz',
      filter: JSON.stringify({ _and: [{ notiz: { _starts_with: FREI_VERMERK } }, { auslage: { _null: true } }, { konto: { _eq: 'bank' } }, { bank_umsatz: { _null: true } }, { storniert: { _neq: true } }, { storno_von: { _null: true } }, { betrag: { _lt: 0 } }] }),
      sort: 'datum', limit: 100,
    },
  })
  const auftragVon = (notiz: string) => Number.parseInt(notiz.slice(FREI_VERMERK.length), 10) || 0
  const ids = buchungen.map(b => auftragVon(b.notiz)).filter(Boolean)
  if (!ids.length) return []
  const auftraege = await directusPerson<{ id: number, posten: AuftragPosten[] | null }[]>(event, '/items/bank_auftraege', { query: { fields: 'id,posten', filter: { id: { _in: ids } }, limit: -1 } })
  return buchungen.map(({ notiz, ...b }) => {
    const id = auftragVon(notiz)
    return { ...b, auslage: { id: 0, bank_auftrag: id, iban: auftraege.find(a => a.id === id)?.posten?.[0]?.iban ?? null } }
  })
}

export const euroText = (wert: number | string | null | undefined) => `${Number(wert ?? 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

/** Schlüssel eines Kontoumsatzes (siehe umsatzRoh in shared/utils/kasse.ts) */
export const umsatzSchluessel = (roh: string) => createHash('sha1').update(roh, 'utf8').digest('hex')


// ---------- Projekt-Töpfe: Einzahlungen einsortieren ----------

export interface UmsatzRoh { id: number, datum: string, betrag: string | number, gegenpartei: string | null, gegen_iban: string | null, verwendungszweck: string | null, buchungstext: string | null, buchung: number | null, ignoriert: boolean | null }
export interface ProjektRegel { id: number, name: string, status: string, stichwoerter: string | null, kategorie_einnahme: string | null, automatisch_buchen: boolean | null }

export const UMSATZ_FELDER = 'id,datum,betrag,gegenpartei,gegen_iban,verwendungszweck,buchungstext,buchung,ignoriert'
export const REGEL_FELDER = 'id,name,status,stichwoerter,kategorie_einnahme,automatisch_buchen'

/**
 * Einzahlung (Kontoumsatz > 0) als Einnahme eines Projekts buchen – Kategorie aus dem Projekt
 * (Standard Spende), Kontoauszug ist der Beleg. Gibt die Belegnummer zurück.
 */
export async function bucheEinzahlung(event: H3Event, kasse: KasseStand, u: UmsatzRoh, p: ProjektRegel, notiz?: string) {
  const betrag = Number(u.betrag)
  if (!(betrag > 0)) throw fail(409, 'einzahlung', 'Nur Einzahlungen lassen sich so einem Projekt zubuchen – Ausgaben bitte über „Buchen“.')
  if (u.buchung) throw fail(409, 'umsatz', 'Dieser Kontoumsatz ist schon gebucht.')
  const kategorie = projektKategorie(p)
  const zweck = (u.verwendungszweck ?? u.buchungstext ?? '').trim()
  return bucheBuchung(event, kasse, {
    datum: u.datum > (kasse.gesperrt_bis ?? '') ? u.datum : heute(),
    betrag, konto: 'bank', kategorie, bereich: KATEGORIEN[kategorie]!.bereich,
    text: `${p.name}: ${[u.gegenpartei, zweck].filter(Boolean).join(' – ') || 'Einzahlung'}`.slice(0, 200),
    gegenpartei: u.gegenpartei?.slice(0, 120) || null, bank_umsatz: u.id, projekt: p.id, notiz: notiz ?? null,
  })
}

/**
 * Offene Einzahlungen, deren Stichwort eindeutig auf ein Projekt mit „automatisch buchen“ passt,
 * gleich ins Kassenbuch – läuft bei jedem Öffnen der Kasse (wie die erledigten Überweisungen).
 */
export async function sortiereEinzahlungenEin(event: H3Event, kasse: KasseStand) {
  const projekte = await directusPerson<ProjektRegel[]>(event, '/items/projekte', { query: { fields: REGEL_FELDER, filter: { status: { _eq: 'aktiv' }, automatisch_buchen: { _eq: true } }, limit: -1 } }).catch(() => [])
  if (!projekte.some(p => stichwoerterAus(p.stichwoerter).length)) return 0
  const offen = await directusPerson<UmsatzRoh[]>(event, '/items/bank_umsaetze', {
    query: { fields: UMSATZ_FELDER, filter: JSON.stringify({ _and: [{ buchung: { _null: true } }, { ignoriert: { _neq: true } }, { betrag: { _gt: 0 } }] }), sort: 'datum,id', limit: 200 },
  })
  // eindeutig heißt: unter ALLEN aktiven Projekten passt nur eins
  const alle = await directusPerson<ProjektRegel[]>(event, '/items/projekte', { query: { fields: REGEL_FELDER, filter: { status: { _eq: 'aktiv' } }, limit: -1 } })
  let n = 0
  for (const u of offen) {
    const t = projektFuerUmsatz(u, alle)
    if (!t?.projekt.automatisch_buchen) continue
    await bucheEinzahlung(event, kasse, u, t.projekt, `automatisch einsortiert (Stichwort „${t.stichwort}“)`)
    n++
  }
  return n
}

/**
 * Geld zwischen „Verein allgemein“ und einem Projekt-Topf umbuchen, z.B. um einmal festzuhalten,
 * wie viel vom Kontostand DPAT gehört. Zwei Buchungen ohne Geldfluss (neutral), die sich aufheben:
 * Verein −X / Projekt +X (bzw. umgekehrt).
 */
export async function bucheTopfUmbuchung(event: H3Event, kasse: KasseStand, { projekt, betrag, datum, text: notiz }: { projekt: { id: number, name: string }, betrag: number, datum: string, text: string }) {
  const zumProjekt = betrag > 0
  const wert = Math.abs(betrag)
  const titel = zumProjekt ? `Topf: Verein → ${projekt.name}` : `Topf: ${projekt.name} → Verein`
  const zusatz = notiz ? ` (${notiz})` : ''
  const ab = await bucheBuchung(event, kasse, { datum, betrag: -wert, konto: 'ohne', kategorie: 'topf', bereich: 'neutral', text: `${titel}${zusatz}`.slice(0, 200), projekt: zumProjekt ? null : projekt.id })
  const zu = await bucheBuchung(event, kasse, { datum, betrag: wert, konto: 'ohne', kategorie: 'topf', bereich: 'neutral', text: `${titel}${zusatz}`.slice(0, 200), projekt: zumProjekt ? projekt.id : null, notiz: `Gegenstück zu ${ab.belegnummer}` })
  return [ab.belegnummer, zu.belegnummer]
}

/**
 * Wem gehört das Geld? Guthaben je Topf = Summe aller Buchungen des Projekts (Bank, Bar und
 * Topf-Umbuchungen); „Verein allgemein“ ist der Rest. Stornos heben sich von selbst auf.
 */
export function toepfeAus(buchungen: { betrag: string | number, projekt: number | null }[], projekte: { id: number, name: string, status?: string }[]) {
  const summe: Record<string, number> = {}
  for (const b of buchungen) summe[String(b.projekt ?? '')] = (summe[String(b.projekt ?? '')] ?? 0) + Number(b.betrag)
  const rund = (w: number) => Math.round(w * 100) / 100
  return [
    { projekt: null, name: 'Verein allgemein', guthaben: rund(summe[''] ?? 0) },
    ...projekte.filter(p => p.status === 'aktiv' || Math.abs(summe[String(p.id)] ?? 0) >= 0.005).map(p => ({ projekt: p.id, name: p.name, guthaben: rund(summe[String(p.id)] ?? 0) })),
  ]
}
