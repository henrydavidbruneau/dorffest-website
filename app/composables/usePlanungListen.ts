// Weitere Listen einer Planung: Mitwirkende (Tabelle bei „Mitwirkende anfragen“), Fuhrpark und Fahrten
// (Logistikplan), Programmplan und Ablaufplan. Jede Zeile ist ein eigener Eintrag in Directus, damit mehrere
// Leute gleichzeitig arbeiten können. Änderungen gelten sofort lokal, bei einem Fehler wird neu geladen.
import type { PlanungAblauf, PlanungFahrt, PlanungFahrzeug, PlanungMitwirkende, PlanungProgramm } from '#shared/types/planung'
import type { InjectionKey } from 'vue'

function usePlanungListe<T extends { id: number, sort: number | null }>(planungId: number, collection: string, felder: string) {
  const { fehler } = useVereinsheimMeldung()
  const liste = ref([]) as Ref<T[]>
  const geladen = ref(false)
  /** konnte nicht geladen werden – dann lieber nichts anlegen lassen */
  const gestoert = ref(false)

  async function laden() {
    try {
      liste.value = await vh.liste<T>(collection, { fields: `id,planung,${felder},sort`, filter: { planung: { _eq: planungId } }, sort: 'sort,id', limit: -1 })
      gestoert.value = false
    }
    catch {
      gestoert.value = true
    }
    geladen.value = true
  }

  const naechsteSort = () => Math.max(0, ...liste.value.map(x => x.sort ?? 0)) + 1

  async function anlegen(daten: Partial<T>) {
    try {
      const neu = await vh.anlegen<T>(collection, { planung: planungId, sort: naechsteSort(), ...daten } as Record<string, unknown>)
      liste.value = [...liste.value, neu]
      return neu
    }
    catch (e) {
      fehler(e)
      return null
    }
  }

  async function anlegenViele(daten: Partial<T>[]) {
    const start = naechsteSort()
    try {
      await vh.anlegenViele(collection, daten.map((d, i) => ({ planung: planungId, sort: start + i, ...d })) as Record<string, unknown>[])
      await laden()
      return true
    }
    catch (e) {
      fehler(e)
      return false
    }
  }

  async function aendern(id: number, daten: Partial<T>) {
    liste.value = liste.value.map(x => (x.id === id ? { ...x, ...daten } : x))
    try {
      await vh.aendern(collection, id, daten as Record<string, unknown>)
      return true
    }
    catch (e) {
      fehler(e)
      await laden()
      return false
    }
  }

  async function loeschen(id: number) {
    liste.value = liste.value.filter(x => x.id !== id)
    try {
      await vh.loeschen(collection, id)
      return true
    }
    catch (e) {
      fehler(e)
      await laden()
      return false
    }
  }

  return { liste, geladen, gestoert, laden, anlegen, anlegenViele, aendern, loeschen }
}

export function usePlanungListen(planungId: number) {
  const mitwirkende = usePlanungListe<PlanungMitwirkende>(planungId, 'planung_mitwirkende', 'name,art,kontaktdaten,kontaktiert,status')
  const fahrzeuge = usePlanungListe<PlanungFahrzeug>(planungId, 'planung_fahrzeuge', 'name,art,geklaert,fahrer,kosten,notiz')
  const fahrten = usePlanungListe<PlanungFahrt>(planungId, 'planung_fahrten', 'art,von,nach,datum,zeit,fahrzeug,fahrer,material,notiz,erledigt')
  const ablauf = usePlanungListe<PlanungAblauf>(planungId, 'planung_ablauf', 'zeit,titel,text,vorlage')
  const programm = usePlanungListe<PlanungProgramm>(planungId, 'planung_programm', 'art,titel,zeit,dauer,mitwirkende,notiz')
  const laden = () => Promise.all([programm.laden(), mitwirkende.laden(), fahrzeuge.laden(), fahrten.laden(), ablauf.laden()])
  return { mitwirkende, programm, fahrzeuge, fahrten, ablauf, laden }
}

export type PlanungListen = ReturnType<typeof usePlanungListen>
export const PLANUNG_LISTEN_KEY: InjectionKey<PlanungListen> = Symbol('planung-listen')
export const PLANUNG_HELFENDE_KEY: InjectionKey<ReturnType<typeof usePlanungHelfende>> = Symbol('planung-helfende')

/** im Brett: Mitwirkende, Fuhrpark, Fahrten, Ablaufplan */
export function usePlanungListenKontext() {
  const k = inject(PLANUNG_LISTEN_KEY)
  if (!k) throw new Error('usePlanungListenKontext() nur innerhalb einer Planungsseite')
  return k
}
