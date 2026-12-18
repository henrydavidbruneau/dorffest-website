import type { DirectusEintrag } from './directus'

/** Directus-Collection `lieder`: Liederliste eines Termins (z.B. „Königsdorf singt zusammen“).
 *  Texte für /mitsingen (Handys) und die Bühne im Vereinsheim. */
export interface Lied extends Omit<DirectusEintrag, 'status'> {
  termin: number
  sort: number | null
  titel: string
  interpret: string | null
  /** Zeilen untereinander, Strophen durch eine Leerzeile getrennt */
  text: string | null
  /** Link zu einem Karaoke- oder Lyric-Video (nur Bühne) */
  youtube: string | null
}

/** Lied, wie die Handys es bekommen */
export type MitsingenLied = Pick<Lied, 'id' | 'titel' | 'interpret' | 'text'>

/** GET /api/mitsingen/stand – klein, wird alle paar Sekunden abgefragt */
export interface MitsingenStand {
  /** Termin, bei dem gerade gesungen wird (null = gerade nicht) */
  termin: number | null
  /** aktuelles Lied (null = geht gleich los) */
  lied: number | null
  /** ändert sich, sobald sich an der Liederliste etwas ändert → dann /api/mitsingen neu laden */
  version: string
}

/** GET /api/mitsingen – alles für die Handy-Seite */
export interface Mitsingen extends MitsingenStand {
  titel: string | null
  lieder: MitsingenLied[]
  /** wenn gerade nicht gesungen wird: der nächste Termin mit Liederliste */
  naechster: { titel: string, slug: string, beginn: string | null } | null
}
