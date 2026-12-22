// Planung von Veranstaltungen im Vereinsheim: feste Bereiche, Schema F (Vorlage mit Fragen und
// Aufgaben je Bereich) und die Fortschritts-Rechnung für die Wimpelkette.
//
// Schema F: Beim Anlegen einer Planung entstehen alle Punkte aus PLANUNG_VORLAGE. Fragen werden
// mit einer Antwort „abgehakt“. Ja/Nein-Fragen können Aufgaben freischalten (`bedingung` = Schlüssel
// der Frage): Die Aufgabe zählt erst mit, wenn die Frage mit „ja“ beantwortet ist – bei offenen Fragen
// („Wo findet es statt?“), sobald irgendeine Antwort dasteht.
// Ändert sich Schema F, zieht vorlageAbgleich() laufende Planungen beim Öffnen nach.
// Fälligkeit: `tage_vorher` relativ zum Veranstaltungsdatum (negativ = danach), außer es ist ein
// festes Datum `faellig` gesetzt. So wandern die Fristen mit, wenn sich das Datum ändert.
import type { PlanungMaterial, PlanungPunkt } from '../types/planung'

export const PLANUNG_BEREICHE = [
  { schluessel: 'ort', name: 'Ort', kurz: 'Ort' },
  { schluessel: 'programm', name: 'Programm', kurz: 'Programm' },
  { schluessel: 'material', name: 'Technik und Bühne', kurz: 'Technik' },
  { schluessel: 'deko', name: 'Gestaltung', kurz: 'Gestaltung' },
  { schluessel: 'verpflegung', name: 'Verpflegung', kurz: 'Essen' },
  { schluessel: 'aufbau', name: 'Auf- und Abbau', kurz: 'Aufbau' },
  { schluessel: 'rechtliches', name: 'Rechtliches', kurz: 'Recht' },
  { schluessel: 'presse', name: 'Presse & Öffentlichkeit', kurz: 'Presse' },
  { schluessel: 'orga', name: 'Orga', kurz: 'Orga' },
] as const

export type PlanungBereich = typeof PLANUNG_BEREICHE[number]['schluessel']

export const bereichName = (b: string) => PLANUNG_BEREICHE.find(x => x.schluessel === b)?.name ?? ({ nachbesprechung: 'Nachbesprechung', eingang: 'Unsortiert' } as Record<string, string>)[b] ?? b

/** Bereiche mit eigener Materialliste (Technik → Technik und Bühne, Möbel → Gestaltung; Auf- und Abbau plant nur die Fahrten dafür) */
export const MATERIAL_BEREICHE: PlanungBereich[] = ['material', 'deko', 'verpflegung']

/**
 * Material entsteht als Antwort auf die Frage „Was brauchen wir?“ des jeweiligen Bereichs:
 * jede Zeile der Antwort ist ein Eintrag in `planung_material`. Die Frage ist geklärt, sobald
 * etwas eingetragen ist oder „Brauchen wir nicht“ gewählt wurde (antwort = MATERIAL_NICHTS).
 */
export const MATERIAL_FRAGEN: Partial<Record<PlanungBereich, string>> = { material: 'mat_technik', deko: 'deko_material', verpflegung: 'verp_material' }
export const MATERIAL_NICHTS = 'brauchen wir nicht'
export const istMaterialFrage = (p: Pick<PlanungPunkt, 'vorlage' | 'bereich'>) => !!p.vorlage && MATERIAL_FRAGEN[p.bereich as PlanungBereich] === p.vorlage

/** Kategorien im Lager – passen zu den Material-Bereichen */
export const INVENTAR_KATEGORIEN = [
  { schluessel: 'material', name: 'Technik & Möbel' },
  { schluessel: 'deko', name: 'Deko' },
  { schluessel: 'verpflegung', name: 'Küche & Ausschank' },
  { schluessel: 'sonstiges', name: 'Sonstiges' },
] as const
export type InventarKategorie = typeof INVENTAR_KATEGORIEN[number]['schluessel']

export const MATERIAL_ARTEN = [
  { schluessel: 'offen', name: 'woher?' },
  { schluessel: 'haben', name: 'haben wir' },
  { schluessel: 'leihen', name: 'leihen' },
  { schluessel: 'mieten', name: 'mieten' },
  { schluessel: 'kaufen', name: 'kaufen' },
] as const
/** zum Auswählen im Formular: „offen“ heißt dort einfach, dass noch nichts gewählt ist */
export const MATERIAL_ARTEN_WAHL = MATERIAL_ARTEN.filter(a => a.schluessel !== 'offen')
export type MaterialArt = typeof MATERIAL_ARTEN[number]['schluessel']

export const MATERIAL_STATUS = [
  { schluessel: 'idee', name: 'Idee' },
  { schluessel: 'angefragt', name: 'angefragt' },
  { schluessel: 'zugesagt', name: 'zugesagt' },
  { schluessel: 'da', name: 'da' },
  { schluessel: 'zurueck', name: 'zurückgegeben' },
] as const
export type MaterialStatus = typeof MATERIAL_STATUS[number]['schluessel']

/** Bei „kaufen“ heißt „da“ = gekauft; bei „haben“ heißt „Idee“ = eingeplant */
export function materialStatusName(status: MaterialStatus, art: MaterialArt) {
  if (art === 'kaufen' && status === 'da') return 'gekauft'
  if (art === 'kaufen' && status === 'zugesagt') return 'wird gekauft'
  if (art === 'haben' && status === 'idee') return 'eingeplant'
  if (art === 'offen') return 'noch offen'
  return MATERIAL_STATUS.find(s => s.schluessel === status)?.name ?? status
}

/** Status, die für eine Art Sinn ergeben (Zurückgeben gibt es nur bei Leihen/Mieten) */
export function materialStatusFuer(art: MaterialArt): MaterialStatus[] {
  if (art === 'haben') return ['idee', 'da']
  if (art === 'kaufen') return ['idee', 'zugesagt', 'da']
  if (art === 'offen') return ['idee']
  return ['idee', 'angefragt', 'zugesagt', 'da', 'zurueck']
}

/** Punkte gehören zu einem Bereich – oder zur Nachbesprechung (zählt nicht in der Wimpelkette)
 *  oder liegen als freies ToDo im Eingangskorb („Unsortiert“), bis jemand sie einem Bereich zuordnet */
export type PunktBereich = PlanungBereich | 'nachbesprechung' | 'eingang'
export const EINGANG = 'eingang' as const

/** Stichwörter für den Zuordnen-Vorschlag im Eingangskorb (klein geschrieben, Teilwörter genügen) */
const BEREICH_STICHWOERTER: Record<PlanungBereich, string[]> = {
  ort: ['raum', 'saal', 'kirche', 'location', 'schlüssel', 'halle', 'zelt', 'platz'],
  programm: ['programm', 'band', 'musik', 'lied', 'auftritt', 'rede', 'moderat', 'ablauf', 'spiel', 'kinder', 'workshop'],
  material: ['mikro', 'box', 'lautsprecher', 'technik', 'kabel', 'strom', 'beamer', 'leinwand', 'bühne', 'podest', 'licht', 'leih'],
  deko: ['bierb', 'bänke', 'tisch', 'stuhl', 'stühle', 'möbel', 'pavillon', 'lichter', 'deko', 'gestalt', 'blume', 'girlande', 'lichterkette', 'kerze', 'tischdecke', 'schmück', 'raumplan'],
  verpflegung: ['essen', 'kuchen', 'getränk', 'bier', 'kaffee', 'glühwein', 'buffet', 'grill', 'tassen', 'becher', 'geschirr', 'einkauf', 'spüle'],
  aufbau: ['aufbau', 'abbau', 'transport', 'anhänger', 'fahrt', 'fahrer', 'auto', 'abhol', 'logistik', 'werkzeug', 'müll', 'putz'],
  rechtliches: ['gema', 'genehmig', 'ordnungsamt', 'polizei', 'versicher', 'anmeld', 'hygiene', 'jugendschutz', 'erlaubnis'],
  presse: ['presse', 'flyer', 'plakat', 'zeitung', 'insta', 'facebook', 'newsletter', 'rundbrief', 'werbung', 'foto', 'aushang', 'whatsapp', 'social'],
  orga: ['helfer', 'schicht', 'treffen', 'plenum', 'kasse', 'geld', 'abrechn', 'danke', 'liste'],
}
/** Welcher Bereich passt vermutlich zu einem freien ToDo? (null = keine Ahnung) */
export function bereichVorschlag(text: string): PlanungBereich | null {
  const t = text.toLowerCase()
  let bester: PlanungBereich | null = null
  let treffer = 0
  for (const [b, woerter] of Object.entries(BEREICH_STICHWOERTER) as [PlanungBereich, string[]][]) {
    const n = woerter.filter(w => t.includes(w)).length
    if (n > treffer) {
      bester = b
      treffer = n
    }
  }
  return bester
}

export interface VorlagePunkt {
  schluessel: string
  bereich: PunktBereich
  art: 'frage' | 'aufgabe'
  titel: string
  /** kleiner Hinweis unter dem Titel */
  hinweis?: string
  /** Ja/Nein-Frage */
  janein?: boolean
  /** Aufgabe zählt erst, wenn diese Frage beantwortet ist (Ja/Nein-Frage: mit „ja“) */
  bedingung?: string
  /** Tage vor der Veranstaltung (negativ = danach) */
  tage?: number
}

const PRUEFEN = 'Fristen sind Erfahrungswerte, bitte im Einzelfall prüfen.'

/** Schema F – gilt für jede neue Planung. Ergänzen: einfach hier eintragen (neue Schlüssel!). */
export const PLANUNG_VORLAGE: VorlagePunkt[] = [
  // Ort
  { schluessel: 'ort_wo', bereich: 'ort', art: 'frage', titel: 'Wo findet es statt?' },
  { schluessel: 'ort_strom', bereich: 'ort', art: 'frage', titel: 'Gibt es Strom – wo und wie viel?' },
  { schluessel: 'ort_toiletten', bereich: 'ort', art: 'frage', titel: 'Gibt es Toiletten?' },
  { schluessel: 'ort_barrierefrei', bereich: 'ort', art: 'frage', titel: 'Ist der Ort barrierefrei erreichbar?' },
  { schluessel: 'ort_wetter', bereich: 'ort', art: 'frage', titel: 'Was machen wir bei schlechtem Wetter?' },
  { schluessel: 'ort_zusage', bereich: 'ort', art: 'aufgabe', titel: 'Ort anfragen', bedingung: 'ort_wo', tage: 42 },
  { schluessel: 'ort_schluessel', bereich: 'ort', art: 'aufgabe', titel: 'Schlüssel und Übergabe klären', bedingung: 'ort_wo', tage: 7 },

  // Programm
  { schluessel: 'prog_moderation', bereich: 'programm', art: 'frage', titel: 'Wer moderiert?' },
  { schluessel: 'prog_anliegen', bereich: 'programm', art: 'frage', titel: 'Gibt es ein Anliegen, z.B. Spenden sammeln?', janein: true },
  { schluessel: 'prog_anliegen_text', bereich: 'programm', art: 'aufgabe', titel: 'Ansprache zum Spendenanliegen vorbereiten', bedingung: 'prog_anliegen', tage: 7 },
  { schluessel: 'prog_mitwirkende', bereich: 'programm', art: 'aufgabe', titel: 'Mitwirkende anfragen', tage: 35 },
  { schluessel: 'prog_plan', bereich: 'programm', art: 'aufgabe', titel: 'Programmplan erstellen', tage: 14 },
  { schluessel: 'prog_ablauf', bereich: 'programm', art: 'aufgabe', titel: 'Ablaufplan erstellen', tage: 14 },
  { schluessel: 'prog_moderationstext', bereich: 'programm', art: 'aufgabe', titel: 'Moderation vorbereiten', tage: 5 },

  // Technik und Bühne
  { schluessel: 'mat_technik', bereich: 'material', art: 'frage', titel: 'Was brauchen wir für Technik und Bühne?', hinweis: 'z.B. Mikrofone, Lautsprecher, Licht, Leinwand' },

  // Gestaltung
  { schluessel: 'deko_material', bereich: 'deko', art: 'frage', titel: 'Welche Deko und Möbel brauchen wir?', hinweis: 'z.B. Tische, Lichterketten, Girlanden' },

  // Verpflegung
  { schluessel: 'verp_material', bereich: 'verpflegung', art: 'frage', titel: 'Was brauchen wir für Essen und Trinken?', hinweis: 'z.B. Geschirr, Tassen, Kühlung, Wasserkocher' },
  { schluessel: 'verp_essen', bereich: 'verpflegung', art: 'frage', titel: 'Gibt es Essen?', janein: true },
  { schluessel: 'verp_essen_orga', bereich: 'verpflegung', art: 'aufgabe', titel: 'Essen bzw. Kuchenspenden organisieren', bedingung: 'verp_essen', tage: 14 },
  { schluessel: 'verp_ausschank', bereich: 'verpflegung', art: 'frage', titel: 'Gibt es Ausschank (Getränke gegen Geld oder Spende)?', janein: true },
  { schluessel: 'verp_kasse', bereich: 'verpflegung', art: 'aufgabe', titel: 'Kasse und Wechselgeld für vor Ort', bedingung: 'verp_ausschank', tage: 2 },
  { schluessel: 'verp_einkauf', bereich: 'verpflegung', art: 'aufgabe', titel: 'Einkauf erledigen', tage: 2, hinweis: 'Was wir kaufen, steht oben in der Liste. Wer wann womit einkaufen fährt, steht als Einkaufsfahrt im Logistikplan.' },

  // Auf- und Abbau (Helfer*innen und Logistikplan zeigt der Bereich zusätzlich selbst an)
  { schluessel: 'ort_aufbau', bereich: 'aufbau', art: 'frage', titel: 'Ab wann aufbauen, bis wann abbauen?' },
  { schluessel: 'auf_lagern', bereich: 'aufbau', art: 'frage', titel: 'Wo lagern wir Material vorher und über Nacht?' },
  { schluessel: 'auf_muell', bereich: 'aufbau', art: 'frage', titel: 'Wohin mit dem Müll?' },
  { schluessel: 'auf_helfer', bereich: 'aufbau', art: 'aufgabe', titel: 'Genug Helfer*innen für Auf- und Abbau finden', tage: 10 },
  { schluessel: 'auf_fuhrpark', bereich: 'aufbau', art: 'aufgabe', titel: 'Fuhrpark klären: Autos, Transporter, Fahrer*innen', tage: 21 },
  { schluessel: 'auf_fahrten', bereich: 'aufbau', art: 'aufgabe', titel: 'Fahrten planen', tage: 7 },

  // Rechtliches
  { schluessel: 'recht_schank', bereich: 'rechtliches', art: 'aufgabe', titel: 'Schankgenehmigung (Gestattung) beantragen', bedingung: 'verp_ausschank', tage: 28, hinweis: `Beim Ordnungsamt. ${PRUEFEN}` },
  { schluessel: 'recht_musik', bereich: 'rechtliches', art: 'frage', titel: 'Wird öffentlich Musik gespielt oder gesungen?', janein: true },
  { schluessel: 'recht_gema', bereich: 'rechtliches', art: 'aufgabe', titel: 'Bei der GEMA anmelden', bedingung: 'recht_musik', tage: 14, hinweis: `Vor der Veranstaltung online anmelden, danach die Setlist melden. ${PRUEFEN}` },
  { schluessel: 'recht_oeffentlich', bereich: 'rechtliches', art: 'frage', titel: 'Braucht es eine Genehmigung vom Ordnungsamt?', janein: true, hinweis: 'z.B. auf öffentlichem Grund (Sondernutzung) oder mit Ausschank' },
  { schluessel: 'recht_ordnungsamt', bereich: 'rechtliches', art: 'aufgabe', titel: 'Genehmigung beim Ordnungsamt beantragen', bedingung: 'recht_oeffentlich', tage: 28, hinweis: PRUEFEN },
  { schluessel: 'recht_politisch', bereich: 'rechtliches', art: 'frage', titel: 'Ist es eine politische Veranstaltung?', janein: true, hinweis: 'z.B. Kundgebung oder Demo unter freiem Himmel' },
  { schluessel: 'recht_polizei', bereich: 'rechtliches', art: 'aufgabe', titel: 'Bei der Polizei anmelden (Versammlung)', bedingung: 'recht_politisch', hinweis: `Versammlungen unter freiem Himmel spätestens 48 Stunden vor der Bekanntgabe anmelden – also bevor ihr öffentlich dazu einladet. ${PRUEFEN}` },

  // Presse & Öffentlichkeit
  { schluessel: 'presse_melden', bereich: 'presse', art: 'frage', titel: 'Soll die Veranstaltung an die Presse gemeldet werden?', janein: true },
  { schluessel: 'presse_website', bereich: 'presse', art: 'aufgabe', titel: 'Termin auf der Website anlegen', tage: 35 },
  { schluessel: 'presse_grafik', bereich: 'presse', art: 'aufgabe', titel: 'Share-Grafik erstellen', tage: 21 },
  { schluessel: 'presse_mail', bereich: 'presse', art: 'aufgabe', titel: 'Pressemail schreiben und verschicken', tage: 21, bedingung: 'presse_melden' },
  { schluessel: 'presse_social', bereich: 'presse', art: 'aufgabe', titel: 'Social Media und Infochannel bespielen', tage: 14 },
  { schluessel: 'presse_plakate', bereich: 'presse', art: 'aufgabe', titel: 'Plakate drucken und aufhängen', tage: 14 },

  // Orga
  { schluessel: 'orga_helfer_plan', bereich: 'orga', art: 'aufgabe', titel: 'Helfer*innen-Plan aufstellen und Link teilen', tage: 14, hinweis: 'Im Reiter „Aufgaben vor Ort“: Aufgaben und Schichten anlegen, Link in die Gruppen schicken.' },
  // Treffen (Terminumfrage + TO) und Nachbesprechung haben eigene Reiter im Brett
]

/** Schema F für die Nachbesprechung – entsteht erst nach der Veranstaltung (Knopf „Nachbesprechung“) */
export const NACHBESPRECHUNG_VORLAGE: VorlagePunkt[] = [
  { schluessel: 'nach_gut', bereich: 'nachbesprechung', art: 'frage', titel: 'Was lief gut?' },
  { schluessel: 'nach_anders', bereich: 'nachbesprechung', art: 'frage', titel: 'Was machen wir nächstes Mal anders?' },
  { schluessel: 'nach_leute', bereich: 'nachbesprechung', art: 'frage', titel: 'Wie viele Leute waren da, wen haben wir erreicht?' },
  { schluessel: 'nach_geld', bereich: 'nachbesprechung', art: 'frage', titel: 'Was hat es gekostet, was kam rein (Spenden, Verkauf)?' },
  { schluessel: 'nach_wieder', bereich: 'nachbesprechung', art: 'frage', titel: 'Machen wir es wieder?', janein: true },
  // erst nach dem Fest machbar – deshalb hier und nicht im Fortschritt vor dem Fest
  { schluessel: 'mat_rueckgabe', bereich: 'nachbesprechung', art: 'aufgabe', titel: 'Alles zurückgeben, Gegenleistungen erledigen', tage: -3 },
  { schluessel: 'nach_danke', bereich: 'nachbesprechung', art: 'aufgabe', titel: 'Danke sagen: Helfer*innen, Leihgeber*innen, Location', tage: -7 },
  { schluessel: 'nach_abrechnen', bereich: 'nachbesprechung', art: 'aufgabe', titel: 'Abrechnen: alle Auslagen eingereicht?', tage: -14 },
  { schluessel: 'nach_bericht', bereich: 'nachbesprechung', art: 'aufgabe', titel: 'Kurzer Bericht mit Fotos für den Dorfanzeiger', tage: -10 },
  { schluessel: 'nach_plenum', bereich: 'nachbesprechung', art: 'aufgabe', titel: 'Im Plenum nachbesprechen', hinweis: 'Diese Seite drucken oder im Plenum zeigen.' },
]

// ---------- laufende Planungen an ein geändertes Schema F anpassen ----------

/** früher im Schema F, inzwischen raus */
const ENTFALLEN = ['prog_kern', 'mat_transport', 'orga_leitung', 'auf_parken']
/** frühere Titel: nur die werden umbenannt, selbst geänderte bleiben */
const FRUEHERE_TITEL: Record<string, string> = {
  ort_zusage: 'Ort verbindlich zusagen lassen',
  prog_anliegen_text: 'Ansprache zum Anliegen vorbereiten',
  mat_technik: 'Welche Technik und Möbel brauchen wir?',
  deko_material: 'Welche Deko brauchen wir?',
  auf_muell: 'Wohin mit dem Müll, und wer putzt?',
}
/** nachträglich dazugekommene Punkte (alle zusammen, nur wenn noch keiner davon da ist) */
const istNeu = (schluessel: string) => schluessel.startsWith('auf_') || schluessel === 'prog_plan'

/** Steht an dem Punkt schon etwas, das nicht verschwinden darf? */
const hatInhalt = (p: PlanungPunkt) => !!(p.antwort?.trim() || p.notiz?.trim() || p.kontakt || p.zustaendige?.length || p.links?.length || p.dateien?.length || p.unterpunkte?.length)

/**
 * Was an einer laufenden Planung zu ändern ist, damit sie zum heutigen Schema F passt. Entfallene
 * Punkte werden ausgeblendet; steht schon etwas drin, bleiben sie als eigene Punkte stehen.
 * Zweimal angewandt passiert beim zweiten Mal nichts.
 */
export function vorlageAbgleich(punkte: PlanungPunkt[]) {
  const aendern: { id: number, daten: Partial<PlanungPunkt> }[] = []
  for (const p of punkte) {
    if (!p.vorlage) continue
    if (ENTFALLEN.includes(p.vorlage)) {
      aendern.push({ id: p.id, daten: { vorlage: null, ...(hatInhalt(p) ? {} : { ausgeblendet: true }), ...(p.vorlage === 'mat_transport' ? { bereich: 'aufbau' as const } : {}) } })
      continue
    }
    const v = PLANUNG_VORLAGE.find(x => x.schluessel === p.vorlage)
    if (!v) continue
    const daten: Partial<PlanungPunkt> = {}
    if (p.bereich !== v.bereich) daten.bereich = v.bereich
    if ((p.bedingung ?? null) !== (v.bedingung ?? null)) daten.bedingung = v.bedingung ?? null
    if ((p.hinweis ?? null) !== (v.hinweis ?? null)) daten.hinweis = v.hinweis ?? null
    if (p.titel === FRUEHERE_TITEL[p.vorlage]) daten.titel = v.titel
    if (Object.keys(daten).length) aendern.push({ id: p.id, daten })
  }
  const start = Math.max(0, ...punkte.map(p => p.sort ?? 0)) + 1
  const anlegen = punkte.some(p => p.vorlage && istNeu(p.vorlage)) ? [] : punkteAusVorlage(PLANUNG_VORLAGE.filter(v => istNeu(v.schluessel)), start)
  return { aendern, anlegen }
}

/** Haben zwei Leute gleichzeitig geöffnet, gibt es die neuen Punkte doppelt: die späteren sind überzählig */
export function doppelteNeue(punkte: Pick<PlanungPunkt, 'id' | 'vorlage'>[]) {
  return punkte.filter(p => p.vorlage && istNeu(p.vorlage) && punkte.some(q => q.vorlage === p.vorlage && q.id < p.id)).map(p => p.id)
}

// ---------- Anfragen (Ort, Mitwirkende) ----------

export const ANFRAGE_STATUS = [
  { schluessel: 'angefragt', name: 'Angefragt' },
  { schluessel: 'absage', name: 'Absage' },
  { schluessel: 'zusage', name: 'Zusage' },
] as const
export type AnfrageStatus = typeof ANFRAGE_STATUS[number]['schluessel']

/** Aufgabe mit Status (steht in `antwort`); „Zusage“ = erledigt */
export const istAnfrage = (p: Pick<PlanungPunkt, 'vorlage' | 'art'>) => p.art === 'aufgabe' && p.vorlage === 'ort_zusage'
export function anfrageStatus(p: Pick<PlanungPunkt, 'antwort' | 'erledigt'>): AnfrageStatus | null {
  if (p.erledigt) return 'zusage'
  return ANFRAGE_STATUS.find(s => s.schluessel === p.antwort && s.schluessel !== 'zusage')?.schluessel ?? null
}

/** Aufgabe, in deren Karte die Liste der Mitwirkenden steht */
export const MITWIRKENDE_VORLAGE = 'prog_mitwirkende'
export const MITWIRKENDE_ARTEN = [
  { schluessel: 'rede', name: 'Rede' },
  { schluessel: 'musik', name: 'Musik' },
  { schluessel: 'kultur', name: 'Kulturact' },
  { schluessel: 'sonstiges', name: 'Sonstiges' },
] as const
export type MitwirkendeArt = typeof MITWIRKENDE_ARTEN[number]['schluessel']

/** Große Aufgaben mit viel Koordination: „Wer hat den Hut auf?“ statt „Wer macht's?“ */
const HUT_AUFGABEN = ['ort_zusage', 'prog_mitwirkende', 'prog_plan', 'prog_ablauf', 'verp_essen_orga', 'verp_einkauf', 'auf_helfer', 'auf_fuhrpark', 'auf_fahrten', 'orga_helfer_plan']
export const mitHut = (p: Pick<PlanungPunkt, 'vorlage'>) => !!p.vorlage && HUT_AUFGABEN.includes(p.vorlage)

// ---------- Logistikplan (Auf- und Abbau) ----------

export const FAHRZEUG_ARTEN = [
  { schluessel: 'privat', name: 'privates Auto' },
  { schluessel: 'leihen', name: 'leihen' },
  { schluessel: 'mieten', name: 'mieten' },
] as const
export type FahrzeugArt = typeof FAHRZEUG_ARTEN[number]['schluessel']

export const FAHRT_ARTEN = [
  { schluessel: 'abholen', name: 'Hinbringen' },
  { schluessel: 'einkauf', name: 'Einkauf' },
  { schluessel: 'zurueck', name: 'Zurückbringen' },
] as const
export type FahrtArt = typeof FAHRT_ARTEN[number]['schluessel']

/** Material, das noch in keiner Fahrt zur Veranstaltung steckt */
export function ohneFahrt<T extends Pick<PlanungMaterial, 'id' | 'status'>>(material: T[], fahrten: { art: FahrtArt, material: number[] | null }[]) {
  const dabei = new Set(fahrten.filter(f => f.art !== 'zurueck').flatMap(f => f.material ?? []))
  return material.filter(m => !dabei.has(m.id) && m.status !== 'da' && m.status !== 'zurueck')
}

/** Fahrt erledigt: welchen Stand bekommt das Material? (null = bleibt, wie es ist) */
export function statusNachFahrt(art: FahrtArt, m: Pick<PlanungMaterial, 'art' | 'status'>): MaterialStatus | null {
  if (m.art === 'offen' || m.status === 'zurueck') return null
  if (art === 'zurueck') return m.art === 'leihen' || m.art === 'mieten' ? 'zurueck' : null
  return m.status === 'da' ? null : 'da'
}

/** Frage mit Uhrzeiten statt Textfeld: von/bis der Aufgaben vor Ort „Aufbau“ und „Abbau“ */
export const AUFBAU_ZEITEN_VORLAGE = 'ort_aufbau'
/** Text für `antwort`; null = noch nicht geklärt (es braucht Aufbau ab und Abbau bis) */
export function aufbauZeitenText(aufbau: { von: string | null, bis: string | null } | null, abbau: { von: string | null, bis: string | null } | null) {
  if (!aufbau?.von || !abbau?.bis) return null
  return `Aufbau ${aufbau.bis ? `${aufbau.von}–${aufbau.bis}` : `ab ${aufbau.von}`} Uhr, Abbau ${abbau.von ? `${abbau.von}–${abbau.bis}` : `bis ${abbau.bis}`} Uhr`
}
/** von aufbauZeitenText() geschrieben (sonst eine frühere Freitext-Antwort) */
export const istAufbauZeitenText = (t: string | null) => !!t && /^Aufbau (ab )?\d\d:\d\d.*Uhr, Abbau .*\d\d:\d\d Uhr$/.test(t)

// ---------- Programmplan ----------

export const PROGRAMM_DAUER: Record<MitwirkendeArt | 'pause' | 'punkt', number> = { rede: 10, musik: 20, kultur: 15, sonstiges: 10, pause: 15, punkt: 5 }

type ProgrammZeile = { zeit: string | null, dauer: number | null }
/**
 * Uhrzeiten im Programmplan: Jeder Punkt fängt an, wenn der davor zu Ende ist – außer er hat eine
 * feste Uhrzeit (`zeit`). `luft` = Minuten zwischen dem Ende davor und dem Anfang (negativ = überschneidet sich).
 * Vor der ersten festen Uhrzeit bleiben Anfang und Ende leer. Über Mitternacht geht.
 */
export function programmZeiten<T extends ProgrammZeile>(zeilen: T[]) {
  let t: number | null = null
  return zeilen.map((zeile) => {
    let luft = 0
    let start = t
    if (zeile.zeit) {
      start = minuten(zeile.zeit)
      if (t !== null) {
        // nächstliegender Tag: 00:15 nach 23:50 ist später, nicht früher
        start += Math.round((t - start) / 1440) * 1440
        luft = start - t
      }
    }
    const ende: number | null = start === null ? null : start + (zeile.dauer ?? 0)
    t = ende
    return { zeile, start, von: start === null ? null : uhrzeit(start), bis: ende === null ? null : uhrzeit(ende), ende, luft }
  })
}
/** „1 Std. 20 Min.“ */
export function dauerText(min: number) {
  const h = Math.floor(min / 60)
  const m = min % 60
  return [h && `${h} Std.`, (m || !h) && `${m} Min.`].filter(Boolean).join(' ')
}

// ---------- Ablaufplan ----------

/** Schema F für den Ablaufplan: Abschnitte, in die man den Tag als Fließtext schreibt */
export const ABLAUF_VORLAGE = [
  { schluessel: 'gefuehl', titel: 'Der Tag in ein paar Sätzen', frage: 'Wie stellst du dir den Tag vor? Was sollen die Leute abends erzählen?' },
  { schluessel: 'aufbau', titel: 'Aufbau', frage: 'Wer kommt wann, was wird zuerst aufgebaut, wann ist alles fertig? Wann ist Soundcheck?' },
  { schluessel: 'ankommen', titel: 'Ankommen', frage: 'Was sehen und hören die Leute zuerst? Wer begrüßt sie, wo gehen sie hin?' },
  { schluessel: 'begruessung', titel: 'Begrüßung', frage: 'Wer sagt was? Wie geht es los?' },
  { schluessel: 'programm', titel: 'Programm', frage: 'Was passiert nacheinander? Wer ist wann dran, wer sagt an, was braucht es dafür auf der Bühne?' },
  { schluessel: 'pause', titel: 'Pause, Essen und Trinken', frage: 'Wann gibt es was? Wo stehen die Leute, wo bilden sich Schlangen?' },
  { schluessel: 'ausklang', titel: 'Ausklang', frage: 'Wie endet es? Wer verabschiedet und bedankt sich, was läuft danach noch?' },
  { schluessel: 'abbau', titel: 'Abbau', frage: 'Wer bleibt, was muss noch am selben Abend weg, wer schließt ab?' },
] as const
export const ablaufFrage = (vorlage: string | null) => ABLAUF_VORLAGE.find(a => a.schluessel === vorlage)?.frage ?? null

// ---------- Schichten im Helfer*innen-Plan ----------

/** eine Schicht innerhalb einer Helfer-Aufgabe, z.B. Ausschank 18:00–20:00 */
export interface HelferZeit { id: string, von: string, bis: string }

const minuten = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}
const uhrzeit = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
export const neueZeitId = () => Math.random().toString(36).slice(2, 8)

/** von–bis gleichmäßig in Schichten zu `dauer` Minuten teilen (die letzte darf kürzer sein; über Mitternacht geht) */
export function zeitenAufteilen(von: string, bis: string, dauer: number): HelferZeit[] {
  if (!von || !bis || dauer < 15) return []
  const start = minuten(von)
  let ende = minuten(bis)
  if (ende <= start) ende += 24 * 60
  const liste: HelferZeit[] = []
  for (let t = start; t < ende && liste.length < 24; t += dauer) liste.push({ id: neueZeitId(), von: uhrzeit(t), bis: uhrzeit(Math.min(t + dauer, ende)) })
  return liste
}

/** Schichten nach Uhrzeit (ohne leere) */
export const zeitenSortiert = (zeiten: HelferZeit[] | null | undefined) =>
  [...(zeiten ?? [])].filter(z => z.von).sort((a, b) => a.von.localeCompare(b.von))

export const zeitText = (z: { von: string | null, bis: string | null }) => (z.von ? `${z.von}${z.bis ? `–${z.bis}` : ''} Uhr` : '')

/** Ist die Aufgabe (bzw. eine Schicht darin) voll? Mit Schichten: erst, wenn alle voll sind. */
export function helferVoll(s: { plaetze: number | null, zeiten?: HelferZeit[] | null }, helfende: { zeit?: string | null }[], zeit?: string) {
  if (!s.plaetze) return false
  const zeiten = zeitenSortiert(s.zeiten)
  if (!zeiten.length) return helfende.length >= s.plaetze
  const belegt = (id: string) => helfende.filter(h => h.zeit === id).length >= s.plaetze!
  return zeit ? belegt(zeit) : zeiten.every(z => belegt(z.id))
}

/** freie Plätze einer Aufgabe (mit Schichten: Summe über alle Schichten) */
export function helferFrei(s: { plaetze: number | null, zeiten?: HelferZeit[] | null }, helfende: { zeit?: string | null }[]) {
  if (!s.plaetze) return 0
  const zeiten = zeitenSortiert(s.zeiten)
  if (!zeiten.length) return Math.max(0, s.plaetze - helfende.length)
  return zeiten.reduce((n, z) => n + Math.max(0, s.plaetze! - helfende.filter(h => h.zeit === z.id).length), 0)
}

/** Aufgabe vor Ort „Aufbau“: entsteht automatisch, sobald es in der Gestaltung etwas gibt, und zeigt das Gestaltungskonzept */
export const AUFBAU_VORLAGE = 'aufbau'
export const istAufbau = (s: { vorlage?: string | null, titel: string }) => s.vorlage === AUFBAU_VORLAGE || s.titel.trim().toLowerCase() === 'aufbau'

export const SCHICHT_VORSCHLAEGE = ['Aufbau', 'Ausschank', 'Kasse', 'Essen', 'Abbau']

/** Antwort in einer Terminumfrage */
export type TreffenAntwort = 'ja' | 'vielleicht' | 'nein'

/** Punkte aus einer Vorlage (ohne `planung`, die setzt der Aufrufer) */
export function punkteAusVorlage(vorlage: VorlagePunkt[], start = 1) {
  return vorlage.map((v, i) => ({
    bereich: v.bereich,
    art: v.art,
    titel: v.titel,
    hinweis: v.hinweis ?? null,
    janein: !!v.janein,
    bedingung: v.bedingung ?? null,
    vorlage: v.schluessel,
    // keine automatische Frist – `tage` ist nur ein Vorschlag beim Setzen („+ Fällig“)
    tage_vorher: null,
    sort: start + i,
  }))
}

/** vorgeschlagene Frist (Tage vor der Veranstaltung) aus Schema F, falls es eine gibt */
export function vorschlagTage(vorlage: string | null | undefined): number | null {
  if (!vorlage) return null
  return [...PLANUNG_VORLAGE, ...NACHBESPRECHUNG_VORLAGE].find(v => v.schluessel === vorlage)?.tage ?? null
}

/** „3 Wochen vorher“, „am Tag selbst“, „1 Woche danach“ */
export function relativTageText(t: number) {
  if (t === 0) return 'am Tag selbst'
  const n = Math.abs(t)
  const einheit = n % 7 === 0 && n >= 7 ? `${n / 7} ${n === 7 ? 'Woche' : 'Wochen'}` : `${n} ${n === 1 ? 'Tag' : 'Tage'}`
  return t > 0 ? `${einheit} vorher` : `${einheit} danach`
}

/** Punkte für eine neue Planung (ohne `planung`, die setzt der Aufrufer) */
export const vorlagePunkte = () => punkteAusVorlage(PLANUNG_VORLAGE)

// ---------- Datum ----------

const TAG = 86_400_000

/** heute als YYYY-MM-DD in Ortszeit */
export function heuteIso(jetzt = new Date()) {
  return jetzt.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
}

function plusTage(iso: string, tage: number) {
  const d = new Date(`${iso}T12:00:00Z`)
  return new Date(d.getTime() + tage * TAG).toISOString().slice(0, 10)
}

/** Tage von heute bis `iso` (YYYY-MM-DD); negativ = vorbei */
export function tageBis(iso: string, jetzt = new Date()) {
  return Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${heuteIso(jetzt)}T12:00:00Z`)) / TAG)
}

/** Fälligkeit: festes Datum, sonst relativ zum Veranstaltungsdatum */
export function faelligAm(p: Pick<PlanungPunkt, 'faellig' | 'tage_vorher'>, datum: string | null): string | null {
  if (p.faellig) return p.faellig.slice(0, 10)
  if (datum && p.tage_vorher !== null && p.tage_vorher !== undefined) return plusTage(datum.slice(0, 10), -p.tage_vorher)
  return null
}

/** „noch 12 Tage“, „morgen“, „heute!“, „vor 3 Tagen“ */
export function countdownText(datum: string | null, jetzt = new Date()) {
  if (!datum) return 'Datum steht noch nicht fest'
  const t = tageBis(datum.slice(0, 10), jetzt)
  if (t === 0) return 'heute!'
  if (t === 1) return 'morgen!'
  if (t > 1) return `noch ${t} Tage`
  return t === -1 ? 'war gestern' : `war vor ${-t} Tagen`
}

/** „bis Fr 12.06.“ bzw. „3 Tage drüber“ */
export function faelligText(iso: string, jetzt = new Date()) {
  const t = tageBis(iso, jetzt)
  const datum = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)).replace(',', '')
  if (t < 0) return `${datum} · ${t === -1 ? 'seit gestern' : `${-t} Tage`} drüber`
  if (t === 0) return 'heute'
  if (t === 1) return 'morgen'
  return datum
}

// ---------- Fortschritt ----------

type PunktFuerStand = Pick<PlanungPunkt, 'id' | 'bereich' | 'art' | 'antwort' | 'erledigt' | 'ausgeblendet' | 'bedingung' | 'vorlage' | 'faellig' | 'tage_vorher'>
type MaterialFuerStand = Pick<PlanungMaterial, 'bereich' | 'art' | 'status' | 'konditionen' | 'gegenleistung_erledigt'>

/** Antworten der Fragen nach Vorlage-Schlüssel */
function antwortenNachVorlage(punkte: PunktFuerStand[]) {
  const m = new Map<string, string>()
  for (const p of punkte) if (p.vorlage && p.art === 'frage') m.set(p.vorlage, (p.antwort ?? '').trim().toLowerCase())
  return m
}

const istOffeneFrage = (schluessel: string) => {
  const v = PLANUNG_VORLAGE.find(x => x.schluessel === schluessel)
  return !!v && !v.janein
}

/** Zählt der Punkt gerade mit? (nicht ausgeblendet, Bedingung erfüllt) */
export function punktSichtbar(p: PunktFuerStand, punkte: PunktFuerStand[]) {
  if (p.ausgeblendet) return false
  if (!p.bedingung) return true
  const antwort = antwortenNachVorlage(punkte).get(p.bedingung)
  // offene Frage (z.B. „Wo findet es statt?“): jede Antwort zählt
  return istOffeneFrage(p.bedingung) ? !!antwort : antwort === 'ja'
}

/** Erledigt? Frage = beantwortet (Material-Frage: auch, sobald Material eingetragen ist) */
/** Aufgabe „Alles zurückgeben, Gegenleistungen erledigen“: zeigt die Dinge zum Abhaken */
export const RUECKGABE_VORLAGE = 'mat_rueckgabe'
type MaterialFuerRueckgabe = Pick<PlanungMaterial, 'bereich'> & Partial<Pick<PlanungMaterial, 'id' | 'art' | 'status' | 'konditionen' | 'gegenleistung_erledigt'>>
// nur, was wir auch wirklich bekommen haben (nicht bloß angefragt)
const bekommen = (m: MaterialFuerRueckgabe) => m.status === 'zugesagt' || m.status === 'da' || m.status === 'zurueck'

/** Was nach der Veranstaltung zurück muss bzw. welche Gegenleistungen offen sind */
export function rueckgabeListe<T extends MaterialFuerRueckgabe>(material: T[]) {
  return {
    zurueck: material.filter(m => (m.art === 'leihen' || m.art === 'mieten') && bekommen(m)),
    gegen: material.filter(m => !!m.konditionen?.trim() && bekommen(m)),
  }
}

export function punktErledigt(p: Pick<PlanungPunkt, 'art' | 'antwort' | 'erledigt' | 'vorlage' | 'bereich'>, material?: MaterialFuerRueckgabe[]) {
  if (p.art !== 'frage') {
    if (p.erledigt) return true
    // Rückgabe: erledigt, sobald alles zurück ist und alle Gegenleistungen abgehakt sind
    if (p.vorlage === RUECKGABE_VORLAGE && material) {
      const { zurueck, gegen } = rueckgabeListe(material)
      return zurueck.length + gegen.length > 0 && zurueck.every(m => m.status === 'zurueck') && gegen.every(m => m.gegenleistung_erledigt)
    }
    return false
  }
  if (p.antwort?.trim()) return true
  return !!material && istMaterialFrage(p) && material.some(m => m.bereich === p.bereich)
}

/**
 * Material ist „fertig“, sobald es geregelt ist: zugesagt (bzw. „wird gekauft“), da oder zurück
 * (das Abholen steht im Logistikplan). Nach der Veranstaltung
 * zusätzlich: Geliehenes zurückgegeben, Gegenleistung erledigt.
 */
const GEREGELT: MaterialStatus[] = ['zugesagt', 'da', 'zurueck']
export function materialErledigt(m: MaterialFuerStand, vorbei: boolean) {
  const leihe = m.art === 'leihen' || m.art === 'mieten'
  if (!vorbei) return GEREGELT.includes(m.status)
  if (leihe && m.status !== 'zurueck') return false
  if (m.konditionen?.trim() && !m.gegenleistung_erledigt) return false
  return GEREGELT.includes(m.status)
}

export interface BereichStand {
  bereich: PlanungBereich
  gesamt: number
  erledigt: number
  ueberfaellig: number
  /** 0–1; ohne Punkte = 1 */
  anteil: number
  fertig: boolean
}

export interface PlanungStand {
  bereiche: BereichStand[]
  /** offene freie ToDos im Eingangskorb; solange es welche gibt, ist die Planung nicht „Startklar!“ */
  unsortiert: number
  gesamt: number
  erledigt: number
  ueberfaellig: number
  anteil: number
  startklar: boolean
}

export function planungStand(punkte: PunktFuerStand[], material: MaterialFuerStand[], datum: string | null, jetzt = new Date()): PlanungStand {
  const heute = heuteIso(jetzt)
  const vorbei = !!datum && datum.slice(0, 10) < heute
  const bereiche = PLANUNG_BEREICHE.map(({ schluessel }) => {
    const eigene = punkte.filter(p => p.bereich === schluessel && punktSichtbar(p, punkte))
    const mat = material.filter(m => m.bereich === schluessel)
    const gesamt = eigene.length + mat.length
    const fertigePunkte = eigene.filter(p => punktErledigt(p, material)).length
    const erledigt = fertigePunkte + mat.filter(m => materialErledigt(m, vorbei)).length
    const ueberfaellig = eigene.filter((p) => {
      if (punktErledigt(p, material)) return false
      const f = faelligAm(p, datum)
      return !!f && f < heute
    }).length
    return { bereich: schluessel, gesamt, erledigt, ueberfaellig, anteil: gesamt ? erledigt / gesamt : 1, fertig: erledigt >= gesamt }
  })
  const gesamt = bereiche.reduce((s, b) => s + b.gesamt, 0)
  const erledigt = bereiche.reduce((s, b) => s + b.erledigt, 0)
  const unsortiert = punkte.filter(p => p.bereich === EINGANG && punktSichtbar(p, punkte) && !punktErledigt(p, material)).length
  return {
    bereiche,
    unsortiert,
    gesamt,
    erledigt,
    ueberfaellig: bereiche.reduce((s, b) => s + b.ueberfaellig, 0),
    anteil: gesamt ? erledigt / gesamt : 0,
    startklar: gesamt > 0 && erledigt >= gesamt && !unsortiert,
  }
}
