import type { InventarKategorie, MaterialArt, MaterialStatus, PlanungBereich } from '../utils/planung'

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
  bereich: PlanungBereich
  art: 'frage' | 'aufgabe'
  titel: string
  /** Beschreibung (Markdown) */
  notiz: string | null
  /** Hinweis aus der Vorlage */
  hinweis: string | null
  /** Antwort auf eine Frage (bei Ja/Nein: „ja“/„nein“) */
  antwort: string | null
  janein: boolean
  /** Vorlage-Schlüssel einer Ja/Nein-Frage: zählt erst, wenn die mit „ja“ beantwortet ist */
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
