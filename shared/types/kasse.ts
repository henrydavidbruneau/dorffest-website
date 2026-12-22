// Kasse im Vereinsheim: Formen, wie die Seiten sie aus Directus bzw. /api/vereinsheim/kasse/* lesen
export interface KasseAuslage {
  id: number
  status: 'eingereicht' | 'genehmigt' | 'ausgezahlt' | 'gespendet' | 'abgelehnt'
  titel: string
  betrag: string | number
  datum: string
  notiz: string | null
  kontoinhaber_in: string | null
  iban: string | null
  als_spende: boolean | null
  /** Teilspende in € – erstattet wird nur der Rest */
  spende_betrag: string | number | null
  kategorie: string | null
  bereich: string | null
  grund: string | null
  ausgezahlt_am: string | null
  bank_auftrag: { id: number, status: string } | null
  buchung: { belegnummer: string } | null
  termin: { titel: string } | null
  genehmigt_von: { first_name: string | null } | null
  user_created: { id: string, first_name: string | null, last_name: string | null } | null
  belege: { directus_files_id: { id: string, filename_download: string } | null }[]
  /** Projekt/Topf (leer = Verein allgemein) */
  projekt: number | null
  /** über die Projekt-Schnittstelle eingereicht (z.B. DPAT-Hinterzimmer) */
  einreicher_name: string | null
  einreicher_email: string | null
  projekt_freigabe: string | null
  /** über einen Auslagen-Link eingereicht (/auslage/:schluessel) */
  link?: { name: string } | null
  /** `rechnung`: der Verein bezahlt direkt an kontoinhaber_in/iban (Rechnungsstellerin), keine Spende */
  art?: 'auslage' | 'rechnung' | null
  rechnungsnummer?: string | null
  /** Zahlungsziel (ISO-Datum) */
  faellig_am?: string | null
  /** wie auf der Rechnung vorgegeben – geht so in die Überweisung */
  verwendungszweck?: string | null
}

/** Projekt in Trägerschaft des Vereins mit eigenem Topf (z.B. DPAT) */
export interface KasseProjekt {
  id: number
  status: 'aktiv' | 'beendet'
  name: string
  slug: string
  beschreibung?: string | null
  budget?: string | number | null
  verantwortliche?: string | null
  beschluss_am?: string | null
  laeuft_bis?: string | null
  webhook_url?: string | null
  api_schluessel_hash?: string | null
  /** Stichwörter, an denen Kontoumsätze dem Projekt zugeordnet werden (eins je Zeile), z.B. Zeffy, PayPal */
  stichwoerter?: string | null
  /** Kategorie für erkannte Einzahlungen (Standard: spende) */
  kategorie_einnahme?: string | null
  /** erkannte Einzahlungen ohne Nachfrage buchen */
  automatisch_buchen?: boolean | null
}

/** Wie viel vom Geld (Bank + Bar laut Kassenbuch) gehört wem */
export interface KasseTopf { projekt: number | null, name: string, guthaben: number }

export interface KasseBuchung {
  id: number
  belegnummer: string
  datum: string
  betrag: string | number
  konto: 'bank' | 'bar' | 'ohne'
  kategorie: string
  bereich: string
  text: string
  gegenpartei: string | null
  notiz: string | null
  storniert: boolean | null
  storno_von: { belegnummer: string } | null
  bank_umsatz: number | null
  termin: { titel: string } | null
  auslage: number | null
  projekt: number | null
  user_created: { first_name: string | null } | null
  belege: { directus_files_id: { id: string, filename_download: string } | null }[]
}

export interface KasseUmsatz {
  id: number
  datum: string
  betrag: string | number
  gegenpartei: string | null
  gegen_iban: string | null
  verwendungszweck: string | null
  buchungstext: string | null
  ignoriert: boolean | null
  buchung: number | null
}

/** Ein Posten in `bank_auftraege.posten`: gehört zu einer Auslage/Rechnung … */
export interface AuftragPosten { auslage?: number, name: string, iban: string, betrag: number, zweck: string, frei?: FreieUeberweisung }
/** … oder ist eine freie Überweisung (Kasse → „Neue Überweisung“) – damit wird sie gebucht, sobald sie durch ist */
export interface FreieUeberweisung { kategorie: string, bereich: string, text: string, projekt: number | null, termin: number | null, belege: string[] }

export interface KasseAuftrag { id: number, art: 'abruf' | 'ueberweisung', status: 'offen' | 'laeuft' | 'tan' | 'erledigt' | 'fehler', meldung: string | null, summe: string | null, zugang: string | null, date_created: string, posten?: AuftragPosten[] | null }

/** Online-Banking-Zugang laut Bank-Dienst (wessen S-pushTAN-App freigibt) */
export interface BankZugang { schluessel: string, name: string, eingerichtet: boolean, /** zugehörige Vereinsheim-Logins (Benutzername/E-Mail) */ vereinsheim?: string[] }

export interface KasseUeberblick {
  kasse: {
    freigabe_ab: number | string | null
    gesperrt_bis: string | null
    kontostand: number | string | null
    kontostand_am: string | null
    bank_status: 'nicht_eingerichtet' | 'ok' | 'tan_noetig' | 'fehler' | null
    bank_meldung: string | null
    bank_lebenszeichen: string | null
    bank_zugaenge: BankZugang[]
  }
  bank: number
  bar: number
  /** Verein allgemein zuerst, dann je Projekt */
  toepfe: KasseTopf[]
  /** gerade automatisch gebuchte Einzahlungen (Projekte mit „automatisch buchen“) */
  einsortiert: number
  /** Auslagen und Rechnungen; faellig = Rechnungen in höchstens 3 Tagen fällig, ueberfaellig = schon drüber */
  offeneAuslagen: { anzahl: number, summe: number, zuGenehmigen: number, faellig?: number, ueberfaellig?: number }
  umsaetzeOffen: number
  auftraege: KasseAuftrag[]
  uebernommen: number
}

/** Vorbelegung für eine neue Buchung (z.B. aus einem Kontoumsatz) */
export interface BuchungVorlage {
  datum?: string
  betrag?: number
  konto?: 'bank' | 'bar' | 'ohne'
  text?: string
  gegenpartei?: string | null
  bank_umsatz?: number
  kategorie?: string
  mitglied?: number
  projekt?: number
}

/** Directus-Collection `auslagen_links`: Link `/auslage/:schluessel` – Auslagen für einen Termin einreichen, auch ohne Konto */
export interface AuslagenLink {
  id: number
  status: 'aktiv' | 'widerrufen'
  /** zufälliger, nicht erratbarer Schlüssel im Link */
  schluessel: string
  /** wofür (z.B. „Dorffest 2027“), steht oben auf der Seite */
  name: string
  /** Auslagen werden diesem Termin zugeordnet */
  termin: number | null
  /** Projekt/Topf (leer = Verein allgemein) */
  projekt: number | null
  /** ISO-Datum; danach ist der Link ungültig. null = unbegrenzt */
  gueltig_bis: string | null
}

/** Was die Seite /auslage/:schluessel über den Link erfährt */
export interface AuslagenLinkOeffentlich {
  id: number
  name: string
  termin: number | null
  /** Beginn des Termins (nur bei veröffentlichten Terminen) */
  beginn: string | null
  projekt: number | null
  gueltig_bis: string | null
}

/** Stand einer über den Link eingereichten Auslage (nur für den Browser, der sie eingereicht hat) */
export interface AuslageStand {
  id: number
  status: KasseAuslage['status']
  titel: string
  betrag: string | number
  datum: string
  als_spende: boolean | null
  spende_betrag: string | number | null
  grund: string | null
  art?: 'auslage' | 'rechnung' | null
  faellig_am?: string | null
}
