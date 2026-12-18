// Raumplan einer Planung (Gestaltung): Grundriss in Metern mit verschiebbaren Elementen.
// Gespeichert als JSON in `planungen.raumplan`.

export interface RaumElement {
  id: string
  typ: RaumTyp
  /** Beschriftung (leer = Name des Typs) */
  text: string
  /** linke obere Ecke in Metern (vor der Drehung) */
  x: number
  y: number
  /** Breite/Tiefe in Metern */
  b: number
  h: number
  /** Grad, im Uhrzeigersinn um die Mitte */
  drehung: number
}

export interface Raumplan {
  /** Raum in Metern */
  breite: number
  tiefe: number
  elemente: RaumElement[]
}

export type RaumForm = 'rechteck' | 'rund' | 'linie' | 'text'

export const RAUM_TYPEN = {
  tisch: { name: 'Tisch', symbol: '▭', form: 'rechteck', b: 2, h: 0.8, farbe: '#e9d9c3' },
  rundtisch: { name: 'Runder Tisch', symbol: '◯', form: 'rund', b: 1.2, h: 1.2, farbe: '#e9d9c3' },
  garnitur: { name: 'Bierbank-Garnitur', symbol: '☰', form: 'rechteck', b: 2.2, h: 1.6, farbe: '#d9c2a0' },
  stuhlreihe: { name: 'Stuhlreihe', symbol: '⋯', form: 'rechteck', b: 3, h: 0.5, farbe: '#d6cdea' },
  buehne: { name: 'Bühne', symbol: '🎤', form: 'rechteck', b: 4, h: 3, farbe: '#c9b6ef' },
  theke: { name: 'Theke / Ausschank', symbol: '🍺', form: 'rechteck', b: 3, h: 0.8, farbe: '#f6c48b' },
  buffet: { name: 'Buffet', symbol: '🥗', form: 'rechteck', b: 3, h: 0.8, farbe: '#f9dc9a' },
  kasse: { name: 'Kasse', symbol: '💶', form: 'rechteck', b: 1, h: 0.6, farbe: '#bfe3c6' },
  technik: { name: 'Technik', symbol: '🎛', form: 'rechteck', b: 1.2, h: 0.8, farbe: '#c7d3e0' },
  box: { name: 'Lautsprecher', symbol: '🔊', form: 'rechteck', b: 0.5, h: 0.5, farbe: '#9fb0c2' },
  licht: { name: 'Lichterkette', symbol: '✨', form: 'linie', b: 4, h: 0.15, farbe: '#e8820c' },
  deko: { name: 'Deko', symbol: '🌿', form: 'rund', b: 0.7, h: 0.7, farbe: '#b9dfb0' },
  strom: { name: 'Steckdose', symbol: '⚡', form: 'rund', b: 0.35, h: 0.35, farbe: '#fadf84' },
  tuer: { name: 'Tür / Eingang', symbol: '🚪', form: 'rechteck', b: 1, h: 0.2, farbe: '#7a2a7e' },
  material: { name: 'Aus der Materialliste', symbol: '📦', form: 'rechteck', b: 1, h: 1, farbe: '#fce0c5' },
  text: { name: 'Beschriftung', symbol: 'T', form: 'text', b: 2, h: 0.6, farbe: 'transparent' },
} as const satisfies Record<string, { name: string, symbol: string, form: RaumForm, b: number, h: number, farbe: string }>

export type RaumTyp = keyof typeof RAUM_TYPEN

/** Typen in der Werkzeugleiste – ohne „aus der Materialliste“ (kommt aus den Chips) und ohne
 *  Deko/Lichterkette (Deko steht in der Materialliste; die Typen bleiben, damit alte Pläne sich zeichnen) */
const NICHT_IN_LEISTE: RaumTyp[] = ['material', 'deko', 'licht']
export const RAUM_PALETTE = (Object.keys(RAUM_TYPEN) as RaumTyp[]).filter(t => !NICHT_IN_LEISTE.includes(t))

export const RAUM_RASTER = 0.25
export const leererRaumplan = (): Raumplan => ({ breite: 12, tiefe: 8, elemente: [] })

/** auf das Raster runden */
export const aufRaster = (n: number, raster = RAUM_RASTER) => Number((Math.round(n / raster) * raster).toFixed(2))

/** Zahl mit höchstens 2 Nachkommastellen, deutsch */
export const meter = (n: number) => `${n.toLocaleString('de-DE', { maximumFractionDigits: 2 })} m`
