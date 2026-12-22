import type { Raumplan } from '../utils/raumplan'
import type { AnfrageStatus, FahrtArt, FahrzeugArt, InventarKategorie, MitwirkendeArt, MaterialArt, MaterialStatus, PlanungBereich, HelferZeit, PunktBereich, TreffenAntwort } from '../utils/planung'

/** Person im Vereinsheim (Auswahl für Zuständige) */
export interface PlanungPerson {
  id: string
  first_name: string | null
  last_name: string | null
  avatar: string | null
}

/** Directus-Collection `kontakte`: Adressbuch des Vereins (Location, Pfadis, Presse, Ämter …) */
export interface Kontakt {
  id: number
  /** Organisation oder Person */
  name: string
  ansprechperson: string | null
  email: string | null
  telefon: string | null
  /** wer aus dem Verein den Draht hat */
  gepflegt_von: string | PlanungPerson | null
  notiz: string | null
  date_created?: string
}

/** Directus-Collection `planungen`: eine Veranstaltung in Planung */
export interface Planung {
  id: number
  status: 'aktiv' | 'abgeschlossen'
  titel: string
  /** Veranstaltungsdatum YYYY-MM-DD (null = steht noch nicht fest) */
  datum: string | null
  termin: number | { id: number, titel: string, slug: string, beginn?: string | null } | null
  notiz: string | null
  /** Link zum Helfer*innen-Plan: /helfen/<schluessel> */
  helfer_schluessel?: string | null
  /** Gestaltung: Gestaltungskonzept (Deko, Stimmung …) */
  dekokonzept?: string | null
  /** Gestaltung: Raumplan (Grundriss mit Elementen) */
  raumplan?: Raumplan | null
  /** wer in welchem Bereich „den Hut aufhat“: { bereich: User-ID } */
  huete?: Record<string, string> | null
  date_created?: string
}

export interface PlanungLink {
  titel: string
  url: string
}

export interface PlanungUnterpunkt {
  text: string
  erledigt: boolean
  /** YYYY-MM-DD */
  faellig: string | null
}

export interface PlanungDatei {
  id: string
  name: string
}

/** Directus-Collection `planung_punkte`: Frage („zu klären“) oder Aufgabe („zu organisieren“) */
export interface PlanungPunkt {
  id: number
  planung: number
  bereich: PunktBereich
  art: 'frage' | 'aufgabe'
  titel: string
  /** Beschreibung (Markdown) */
  notiz: string | null
  /** Hinweis aus der Vorlage */
  hinweis: string | null
  /** Antwort auf eine Frage (bei Ja/Nein: „ja“/„nein“); bei „Ort anfragen“ der Status (`anfrageStatus()`) */
  antwort: string | null
  janein: boolean
  /** Vorlage-Schlüssel einer Frage: zählt erst, wenn die beantwortet ist (Ja/Nein-Frage: mit „ja“) */
  bedingung: string | null
  /** Schlüssel aus PLANUNG_VORLAGE (null = selbst angelegt) */
  vorlage: string | null
  erledigt: boolean
  ausgeblendet: boolean
  /** festes Datum YYYY-MM-DD */
  faellig: string | null
  /** relativ zum Veranstaltungsdatum (negativ = danach) */
  tage_vorher: number | null
  kontakt: number | Kontakt | null
  zustaendige: { directus_users_id: string | PlanungPerson }[]
  links: PlanungLink[] | null
  dateien: PlanungDatei[] | null
  /** Unteraufgaben, z.B. „Playlist an die GEMA nachreichen“ */
  unterpunkte: PlanungUnterpunkt[] | null
  sort: number | null
  date_created?: string
}

/** Directus-Collection `planung_kommentare` */
export interface PlanungKommentar {
  id: number
  punkt: number
  art: 'kommentar' | 'mail'
  text: string
  user_created: string | PlanungPerson | null
  date_created: string
}

/** Directus-Collection `planung_material` */
export interface PlanungMaterial {
  id: number
  planung: number
  bereich: PlanungBereich
  was: string
  menge: string | null
  art: MaterialArt
  status: MaterialStatus
  /** woher (Kontakt) */
  quelle: number | Kontakt | null
  /** aus unserem Lager */
  inventar: number | Inventar | null
  /** Konditionen/Gegenleistung, z.B. „2 Kästen Bier“ */
  konditionen: string | null
  gegenleistung_erledigt: boolean
  kosten: string | number | null
  zustaendig: string | PlanungPerson | null
  notiz: string | null
  sort: number | null
}

/** Directus-Collection `inventar`: was der Verein besitzt und wo es ist */
export interface Inventar {
  id: number
  name: string
  menge: string | null
  kategorie: InventarKategorie
  /** z.B. „Keller Gemeindehaus, Regal 2“ */
  lagerort: string | null
  /** liegt bei dieser Person */
  bei_person: string | PlanungPerson | null
  notiz: string | null
  date_created?: string
}

/** Directus-Collection `planung_treffen`: Orga-Treffen mit Terminumfrage und TO */
export interface PlanungTreffen {
  id: number
  planung: number
  titel: string
  ort: string | null
  /** festgelegter Termin (null = Umfrage läuft) */
  beginn: string | null
  schluessel: string | null
  umfrage_offen: boolean
  notiz: string | null
  date_created?: string
}

export interface TreffenOption {
  id: number
  treffen: number
  beginn: string
  sort: number | null
}

export interface TreffenStimme {
  id: number
  treffen: number
  name: string
  person: string | null
  antworten: Record<string, TreffenAntwort> | null
}

export interface TreffenTo {
  id: number
  treffen: number
  text: string
  erledigt: boolean
  /** Ausführung bzw. Protokoll */
  notiz: string | null
  unterpunkte: { text: string, erledigt: boolean }[] | null
  sort: number | null
  user_created?: string | PlanungPerson | null
}

/** Directus-Collection `planung_schichten` */
export interface PlanungSchicht {
  id: number
  planung: number
  titel: string
  /** HH:MM */
  von: string | null
  bis: string | null
  plaetze: number | null
  /** hat den Hut auf (Person aus der Orga) */
  verantwortlich: string | null
  /** automatisch angelegt (z.B. `dekorieren`) */
  vorlage?: string | null
  /** Schichten innerhalb der Aufgabe – dann gelten `plaetze` je Schicht */
  zeiten?: HelferZeit[] | null
  /** nur im Vereinsheim verteilen (nicht auf der Seite zum Eintragen) */
  intern?: boolean
  /** „Aufbau“: Gestaltungskonzept nur im Vereinsheim, nicht auf /helfen/… */
  konzept_intern?: boolean
  beschreibung: string | null
  sort: number | null
}

/** Directus-Collection `planung_helfende` */
export interface PlanungHelfende {
  id: number
  schicht: number
  /** ID der Schicht aus `zeiten` (leer = Aufgabe ohne Schichten) */
  zeit?: string | null
  name: string
  person: string | null
  kontakt: string | null
}

/** öffentliche Sicht (Links ohne Konto) */
export interface TreffenOeffentlich {
  titel: string
  planung: string
  ort: string | null
  beginn: string | null
  offen: boolean
  optionen: { id: number, beginn: string }[]
  stimmen: { name: string, antworten: Record<string, TreffenAntwort>, meine: boolean }[]
  /** Name der angemeldeten Person (Vereinsheim) zum Vorausfüllen */
  ichName: string | null
}

export interface HelfenOeffentlich {
  titel: string
  datum: string | null
  schichten: {
    id: number
    titel: string
    von: string | null
    bis: string | null
    plaetze: number | null
    beschreibung: string | null
    zeiten: HelferZeit[]
    /** nur bei „Aufbau“: das Gestaltungskonzept zum Aufklappen */
    dekokonzept: string | null
    /** nur bei „Aufbau“: der Raumplan */
    raumplan: Raumplan | null
    helfende: { id: number, name: string, meine: boolean, zeit: string | null }[]
  }[]
  ichName: string | null
}

/** Directus-Collection `planung_mitwirkende`: Redner*innen, Musik, Kulturacts (Tabelle bei „Mitwirkende anfragen“) */
export interface PlanungMitwirkende {
  id: number
  planung: number
  name: string
  art: MitwirkendeArt
  /** Telefon, Mail … */
  kontaktdaten: string | null
  /** wer aus dem Verein kontaktiert (User-ID) */
  kontaktiert: string | null
  /** null = noch nicht angefragt */
  status: AnfrageStatus | null
  sort: number | null
}

/** Directus-Collection `planung_fahrzeuge`: Fuhrpark im Logistikplan */
export interface PlanungFahrzeug {
  id: number
  planung: number
  name: string
  art: FahrzeugArt
  /** steht fest (zugesagt bzw. gebucht) */
  geklaert: boolean
  fahrer: string | null
  kosten: string | number | null
  notiz: string | null
  sort: number | null
}

/** Directus-Collection `planung_fahrten`: eine Fahrt im Logistikplan */
export interface PlanungFahrt {
  id: number
  planung: number
  art: FahrtArt
  von: string | null
  nach: string | null
  /** YYYY-MM-DD */
  datum: string | null
  /** HH:MM */
  zeit: string | null
  fahrzeug: number | null
  /** leer = wer das Fahrzeug fährt */
  fahrer: string | null
  /** IDs aus `planung_material` */
  material: number[] | null
  notiz: string | null
  erledigt: boolean
  sort: number | null
}

/** Directus-Collection `planung_programm`: Zeile im Programmplan (Uhrzeiten rechnet programmZeiten()) */
export interface PlanungProgramm {
  id: number
  planung: number
  art: 'punkt' | 'pause'
  titel: string
  /** feste Uhrzeit HH:MM (null = direkt nach dem Punkt davor) */
  zeit: string | null
  /** Minuten */
  dauer: number | null
  /** wer dran ist (ID aus `planung_mitwirkende`) */
  mitwirkende: number | null
  notiz: string | null
  sort: number | null
}

/** Directus-Collection `planung_ablauf`: Abschnitt im Ablaufplan */
export interface PlanungAblauf {
  id: number
  planung: number
  /** HH:MM */
  zeit: string | null
  titel: string | null
  text: string | null
  /** Schlüssel aus ABLAUF_VORLAGE (für die Leitfrage) */
  vorlage: string | null
  sort: number | null
}
