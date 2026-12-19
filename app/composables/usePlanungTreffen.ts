// Planung im Vereinsheim: Orga-Treffen (Terminumfrage + TO) und Helfer*innen-Plan einer Veranstaltung.
// Abstimmen und Eintragen ohne Konto laufen über die öffentlichen Links /treffen/:schluessel und /helfen/:schluessel.
import type { PlanungHelfende, PlanungSchicht, PlanungTreffen, TreffenOption, TreffenStimme, TreffenTo } from '#shared/types/planung'

/** zufälliger Link-Schlüssel (24 Zeichen, URL-sicher) */
export function neuerLinkSchluessel() {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Link zum Kopieren (volle Adresse) */
export const planungLink = (pfad: string) => lesbarerLink(`${window.location.origin}${pfad}`, useRuntimeConfig().public.siteUrl)

export interface TreffenVoll extends PlanungTreffen {
  optionen: TreffenOption[]
  stimmen: TreffenStimme[]
  to: TreffenTo[]
}

/** Treffen ist vorbei: Termin steht und liegt mehr als 6 Stunden zurück */
export const treffenVorbei = (t: Pick<PlanungTreffen, 'beginn'>) => !!t.beginn && Date.parse(t.beginn) < Date.now() - 6 * 3600_000

export function usePlanungTreffen(planungId: number) {
  const { fehler } = useVereinsheimMeldung()
  const treffen = ref<TreffenVoll[]>([])
  const geladen = ref(false)

  async function laden() {
    try {
      treffen.value = await vh.liste<TreffenVoll>('planung_treffen', {
        fields: 'id,planung,titel,ort,beginn,schluessel,umfrage_offen,notiz,date_created,optionen.id,optionen.treffen,optionen.beginn,optionen.sort,stimmen.id,stimmen.treffen,stimmen.name,stimmen.person,stimmen.antworten,to.id,to.treffen,to.text,to.erledigt,to.notiz,to.unterpunkte,to.sort,to.user_created',
        filter: { planung: { _eq: planungId } },
        sort: '-date_created',
        deep: { optionen: { _sort: 'beginn' }, to: { _sort: 'sort,id' }, stimmen: { _sort: 'id' } },
      })
    }
    catch (e) {
      fehler(e)
    }
    geladen.value = true
  }

  /** das nächste (oder laufende) Treffen: Umfrage offen oder Termin noch nicht vorbei */
  const naechstes = computed(() => {
    const kommend = treffen.value.filter(t => !treffenVorbei(t))
    return kommend.sort((a, b) => (a.beginn ?? '9999').localeCompare(b.beginn ?? '9999'))[0] ?? null
  })
  const fruehere = computed(() => treffen.value.filter(t => treffenVorbei(t)).sort((a, b) => b.beginn!.localeCompare(a.beginn!)))

  async function anlegen(daten: { titel: string, ort: string, optionen: string[], beginn?: string | null }) {
    try {
      const neu = await vh.anlegen<{ id: number }>('planung_treffen', {
        planung: planungId,
        titel: daten.titel,
        ort: daten.ort || null,
        beginn: daten.beginn ?? null,
        schluessel: neuerLinkSchluessel(),
        umfrage_offen: !daten.beginn,
      })
      if (daten.optionen.length) await vh.anlegenViele('planung_treffen_optionen', daten.optionen.map((beginn, i) => ({ treffen: neu.id, beginn, sort: i + 1 })))
      await laden()
      return neu.id
    }
    catch (e) {
      fehler(e)
      return null
    }
  }

  async function aendern(id: number, daten: Partial<PlanungTreffen>) {
    try {
      await vh.aendern('planung_treffen', id, daten as Record<string, unknown>)
      await laden()
    }
    catch (e) {
      fehler(e)
    }
  }

  async function loeschen(id: number) {
    try {
      await vh.loeschen('planung_treffen', id)
      await laden()
    }
    catch (e) {
      fehler(e)
    }
  }

  async function optionDazu(treffenId: number, beginn: string) {
    try {
      await vh.anlegen('planung_treffen_optionen', { treffen: treffenId, beginn })
      await laden()
    }
    catch (e) {
      fehler(e)
    }
  }

  async function optionWeg(optionId: number) {
    try {
      await vh.loeschen('planung_treffen_optionen', optionId)
      await laden()
    }
    catch (e) {
      fehler(e)
    }
  }

  async function toDazu(treffenId: number, text: string) {
    const t = treffen.value.find(x => x.id === treffenId)
    try {
      const sort = Math.max(0, ...(t?.to ?? []).map(x => x.sort ?? 0)) + 1
      await vh.anlegen('planung_to', { treffen: treffenId, text, sort })
      await laden()
    }
    catch (e) {
      fehler(e)
    }
  }

  async function toAendern(toId: number, daten: Partial<TreffenTo>) {
    for (const t of treffen.value) {
      const i = t.to.findIndex(x => x.id === toId)
      if (i >= 0) t.to[i] = { ...t.to[i]!, ...daten }
    }
    try {
      await vh.aendern('planung_to', toId, daten as Record<string, unknown>)
    }
    catch (e) {
      fehler(e)
      await laden()
    }
  }

  async function toWeg(toId: number) {
    for (const t of treffen.value) t.to = t.to.filter(x => x.id !== toId)
    try {
      await vh.loeschen('planung_to', toId)
    }
    catch (e) {
      fehler(e)
      await laden()
    }
  }

  return { treffen, geladen, naechstes, fruehere, laden, anlegen, aendern, loeschen, optionDazu, optionWeg, toDazu, toAendern, toWeg }
}

export interface SchichtVoll extends PlanungSchicht {
  helfende: PlanungHelfende[]
}

export function usePlanungHelfende(planungId: number) {
  const { fehler } = useVereinsheimMeldung()
  const schichten = ref<SchichtVoll[]>([])
  const geladen = ref(false)

  async function laden() {
    try {
      schichten.value = await vh.liste<SchichtVoll>('planung_schichten', {
        fields: 'id,planung,titel,von,bis,plaetze,verantwortlich,vorlage,zeiten,intern,beschreibung,sort,helfende.id,helfende.schicht,helfende.zeit,helfende.name,helfende.person,helfende.kontakt',
        filter: { planung: { _eq: planungId } },
        sort: 'sort,von,id',
        deep: { helfende: { _sort: 'id' } },
      })
    }
    catch (e) {
      fehler(e)
    }
    geladen.value = true
  }

  const anzahl = computed(() => new Set(schichten.value.flatMap(s => s.helfende.map(h => h.person ?? h.name.toLowerCase()))).size)
  const offenePlaetze = computed(() => schichten.value.reduce((n, s) => n + helferFrei(s, s.helfende), 0))

  async function mache(fn: () => Promise<unknown>) {
    try {
      await fn()
      await laden()
      return true
    }
    catch (e) {
      fehler(e)
      return false
    }
  }

  const schichtAnlegen = (daten: Partial<PlanungSchicht>) => mache(() => vh.anlegen('planung_schichten', {
    planung: planungId,
    sort: Math.max(0, ...schichten.value.map(s => s.sort ?? 0)) + 1,
    ...daten,
  } as Record<string, unknown>))
  const schichtAendern = (id: number, daten: Partial<PlanungSchicht>) => mache(() => vh.aendern('planung_schichten', id, daten as Record<string, unknown>))
  const schichtLoeschen = (id: number) => mache(() => vh.loeschen('planung_schichten', id))
  const eintragen = (schicht: number, daten: { name: string, person?: string | null, kontakt?: string | null, zeit?: string | null }) =>
    mache(() => vh.anlegen('planung_helfende', { schicht, ...daten }))
  const austragen = (id: number) => mache(() => vh.loeschen('planung_helfende', id))

  return { schichten, geladen, anzahl, offenePlaetze, laden, schichtAnlegen, schichtAendern, schichtLoeschen, eintragen, austragen }
}
