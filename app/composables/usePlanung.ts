// Planung im Vereinsheim: eine Veranstaltung mit Punkten (Schema F), Material, Kommentaren.
// Alles über /api/vereinsheim/d/… mit dem Token der angemeldeten Person. Änderungen gehen sofort
// in den lokalen Stand (fühlt sich flott an) und werden bei einem Fehler neu geladen.
import type { Inventar, Kontakt, Planung, PlanungKommentar, PlanungMaterial, PlanungPerson, PlanungPunkt } from '#shared/types/planung'
import type { InjectionKey } from 'vue'

export const PUNKT_FELDER = 'id,planung,bereich,art,titel,notiz,hinweis,antwort,janein,bedingung,vorlage,erledigt,ausgeblendet,faellig,tage_vorher,kontakt,zustaendige.directus_users_id,links,dateien,unterpunkte,sort,date_created'
export const MATERIAL_FELDER = 'id,planung,bereich,was,menge,art,status,quelle,inventar,konditionen,gegenleistung_erledigt,kosten,zustaendig,notiz,sort'
export const INVENTAR_FELDER = 'id,name,menge,kategorie,lagerort,bei_person,notiz'
const KONTAKT_FELDER = 'id,name,ansprechperson,email,telefon,gepflegt_von,notiz'

/** Zuständige als ID-Liste (Directus liefert die Junction) */
export const zustaendigeIds = (p: Pick<PlanungPunkt, 'zustaendige'>) => (p.zustaendige ?? [])
  .map(z => (typeof z.directus_users_id === 'string' ? z.directus_users_id : z.directus_users_id?.id))
  .filter((id): id is string => !!id)

/** Personen im Vereinsheim (Konten mit Benutzernamen) – einmal geladen */
export function usePlanungPersonen() {
  const personen = useState<PlanungPerson[]>('planung-personen', () => [])
  const geladen = useState('planung-personen-geladen', () => false)
  async function laden() {
    if (geladen.value) return personen.value
    personen.value = await vh.users<PlanungPerson>({
      fields: 'id,first_name,last_name,avatar',
      filter: { _and: [{ status: { _eq: 'active' } }, { benutzername: { _nnull: true } }] },
      sort: 'first_name',
      limit: -1,
    }).catch(() => vh.users<PlanungPerson>({ fields: 'id,first_name,last_name,avatar', filter: { benutzername: { _nnull: true } }, sort: 'first_name', limit: -1 }))
    geladen.value = true
    return personen.value
  }
  const { ich } = useVereinsheimIch()
  // die angemeldete Person auch dann, wenn sie keinen Benutzernamen hat (z.B. Admin)
  const person = (id: string | null | undefined): PlanungPerson | null => personen.value.find(p => p.id === id)
    ?? (ich.value && ich.value.id === id ? { id, first_name: ich.value.first_name, last_name: ich.value.last_name, avatar: ich.value.avatar } : null)
  const name = (id: string | null | undefined) => person(id)?.first_name || 'Jemand'
  return { personen, laden, person, name }
}

/** Adressbuch */
export function useKontakte() {
  const kontakte = useState<Kontakt[]>('planung-kontakte', () => [])
  async function laden() {
    kontakte.value = await vh.liste<Kontakt>('kontakte', { fields: KONTAKT_FELDER, sort: 'name' })
    return kontakte.value
  }
  async function anlegen(daten: Partial<Kontakt>) {
    const neu = await vh.anlegen<Kontakt>('kontakte', daten as Record<string, unknown>)
    kontakte.value = [...kontakte.value, neu].sort((a, b) => a.name.localeCompare(b.name, 'de'))
    return neu
  }
  const kontakt = (id: number | Kontakt | null | undefined) => (typeof id === 'object' ? id : kontakte.value.find(k => k.id === id) ?? null)
  return { kontakte, laden, anlegen, kontakt }
}

/** Lager: was der Verein besitzt */
export function useInventar() {
  const inventar = useState<Inventar[]>('planung-inventar', () => [])
  async function laden() {
    inventar.value = await vh.liste<Inventar>('inventar', { fields: INVENTAR_FELDER, sort: 'name', limit: -1 })
    return inventar.value
  }
  const stueck = (id: number | Inventar | null | undefined) => (id && typeof id === 'object' ? id : inventar.value.find(i => i.id === id) ?? null)
  /** passende Dinge aus dem Lager zu einem Suchwort (Teilwörter, Groß/klein egal) */
  function suchen(wort: string, kategorie?: string) {
    const w = wort.trim().toLowerCase()
    if (w.length < 2) return []
    return inventar.value
      .filter(i => i.name.toLowerCase().includes(w) || w.split(/\s+/).some(t => t.length > 3 && i.name.toLowerCase().includes(t)))
      .sort((a, b) => Number(b.kategorie === kategorie) - Number(a.kategorie === kategorie))
      .slice(0, 5)
  }
  return { inventar, laden, stueck, suchen }
}

export function usePlanung(id: number) {
  const { fehler } = useVereinsheimMeldung()
  const planung = ref<Planung | null>(null)
  const punkte = ref<PlanungPunkt[]>([])
  const material = ref<PlanungMaterial[]>([])
  const kommentarAnzahl = ref<Record<number, number>>({})
  const laedt = ref(true)
  const nichtGefunden = ref(false)

  const hueteLesen = async () => (await vh.eins<Pick<Planung, 'huete'>>('planungen', id, { fields: 'huete' })).huete ?? null
  /** „Wer hat den Hut auf?“ je Bereich; liest vorher neu, damit gleichzeitige Änderungen an anderen Bereichen bleiben */
  async function hutSetzen(bereich: string, person: string | null) {
    if (!planung.value) return false
    try {
      const huete = Object.fromEntries(Object.entries({ ...await hueteLesen(), [bereich]: person }).filter(([, p]) => p)) as Record<string, string>
      await vh.aendern('planungen', id, { huete })
      planung.value.huete = huete
      return true
    }
    catch (e) {
      fehler(e)
      return false
    }
  }

  async function laden() {
    try {
      const [p, pk, m, k, h] = await Promise.all([
        vh.eins<Planung>('planungen', id, { fields: 'id,status,titel,datum,termin.id,termin.titel,termin.slug,termin.beginn,notiz,helfer_schluessel,dekokonzept,raumplan,date_created' }),
        vh.liste<PlanungPunkt>('planung_punkte', { fields: PUNKT_FELDER, filter: { planung: { _eq: id } }, sort: 'sort,id' }),
        vh.liste<PlanungMaterial>('planung_material', { fields: MATERIAL_FELDER, filter: { planung: { _eq: id } }, sort: 'sort,id' }),
        vh.liste<{ punkt: number, count: { id: number } }>('planung_kommentare', { 'filter': { punkt: { planung: { _eq: id } } }, 'aggregate[count]': 'id', 'groupBy': 'punkt' }).catch(() => []),
        hueteLesen().catch(() => null),
      ])
      // Titel und Datum kommen vom Termin, wenn es einen gibt (Fristen wandern so mit)
      const t = typeof p.termin === 'object' ? p.termin : null
      if (t) {
        const tDatum = t.beginn ? new Date(t.beginn).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }) : null
        if (t.titel !== p.titel || tDatum !== p.datum) {
          vh.aendern('planungen', id, { titel: t.titel, datum: tDatum }).catch(() => {})
          p.titel = t.titel
          p.datum = tDatum
        }
      }
      p.huete = h
      planung.value = p
      punkte.value = await abgleichen(p, pk)
      material.value = m
      kommentarAnzahl.value = Object.fromEntries(k.map(z => [z.punkt, Number(z.count.id)]))
    }
    catch (e) {
      if ((e as { statusCode?: number }).statusCode === 404 || (e as { statusCode?: number }).statusCode === 403) nichtGefunden.value = true
      else fehler(e)
    }
    laedt.value = false
  }

  /** Schema F hat sich geändert, seit die Planung angelegt wurde? Einmalig nachziehen (nur laufende, vor dem Fest) */
  async function abgleichen(p: Planung, alle: PlanungPunkt[]) {
    if (p.status !== 'aktiv' || (p.datum && p.datum < heuteIso())) return alle
    const { aendern, anlegen } = vorlageAbgleich(alle)
    if (!aendern.length && !anlegen.length) return alle
    const lesen = () => vh.liste<PlanungPunkt>('planung_punkte', { fields: PUNKT_FELDER, filter: { planung: { _eq: id } }, sort: 'sort,id' })
    try {
      await Promise.all(aendern.map(a => vh.aendern('planung_punkte', a.id, a.daten as Record<string, unknown>)))
      if (anlegen.length) await vh.anlegenViele('planung_punkte', anlegen.map(x => ({ ...x, planung: id })))
      const neu = await lesen()
      const zuviel = doppelteNeue(neu)
      await Promise.all(zuviel.map(x => vh.loeschen('planung_punkte', x).catch(() => {})))
      return neu.filter(x => !zuviel.includes(x.id))
    }
    catch {
      // beim nächsten Öffnen nochmal
      return lesen().catch(() => alle)
    }
  }

  const datum = computed(() => planung.value?.datum ?? null)
  const stand = computed(() => planungStand(punkte.value, material.value, datum.value))

  /** Änderung sofort lokal, dann speichern; bei Fehler neu laden. Zuständige kommen danach frisch vom Server. */
  async function speichere<T extends { id: number }>(liste: Ref<T[]>, collection: string, eintragId: number, daten: Partial<T>, felder: string) {
    const i = liste.value.findIndex(x => x.id === eintragId)
    if (i >= 0) liste.value[i] = { ...liste.value[i]!, ...daten }
    try {
      await vh.aendern(collection, eintragId, daten as Record<string, unknown>)
      if ('zustaendige' in daten) {
        const voll = await vh.eins<T>(collection, eintragId, { fields: felder })
        const j = liste.value.findIndex(x => x.id === eintragId)
        if (j >= 0) liste.value[j] = voll
      }
      return true
    }
    catch (e) {
      fehler(e)
      await laden()
      return false
    }
  }

  async function punktAendern(punktId: number, daten: Partial<PlanungPunkt>) {
    const p = punkte.value.find(x => x.id === punktId)
    const ok = await speichere(punkte, 'planung_punkte', punktId, daten, PUNKT_FELDER)
    // nach einer Absage ein anderer Ort: die Anfrage fängt von vorn an
    if (ok && p?.vorlage === 'ort_wo' && daten.antwort && daten.antwort !== p.antwort) {
      const anfrage = punkte.value.find(istAnfrage)
      if (anfrage && anfrageStatus(anfrage) === 'absage') await speichere(punkte, 'planung_punkte', anfrage.id, { antwort: null }, PUNKT_FELDER)
    }
    return ok
  }
  /** Status einer Anfrage („Ort anfragen“); „Zusage“ = erledigt */
  const anfrageSetzen = (punktId: number, status: AnfrageStatus | null) => punktAendern(punktId, { antwort: status, erledigt: status === 'zusage' })
  const materialAendern = (materialId: number, daten: Partial<PlanungMaterial>) => speichere(material, 'planung_material', materialId, daten, MATERIAL_FELDER)

  async function punktAnlegen(daten: Partial<PlanungPunkt>) {
    try {
      const sort = Math.max(0, ...punkte.value.map(p => p.sort ?? 0)) + 1
      const neu = await vh.anlegen<{ id: number }>('planung_punkte', { planung: id, sort, ...daten } as Record<string, unknown>)
      punkte.value.push(await vh.eins<PlanungPunkt>('planung_punkte', neu.id, { fields: PUNKT_FELDER }))
      return punkte.value.at(-1)!
    }
    catch (e) {
      fehler(e)
      return null
    }
  }

  async function punktLoeschen(punktId: number) {
    punkte.value = punkte.value.filter(p => p.id !== punktId)
    try {
      await vh.loeschen('planung_punkte', punktId)
    }
    catch (e) {
      fehler(e)
      await laden()
    }
  }

  async function materialAnlegen(daten: Partial<PlanungMaterial>) {
    try {
      const sort = Math.max(0, ...material.value.map(m => m.sort ?? 0)) + 1
      const neu = await vh.anlegen<{ id: number }>('planung_material', { planung: id, sort, ...daten } as Record<string, unknown>)
      material.value.push(await vh.eins<PlanungMaterial>('planung_material', neu.id, { fields: MATERIAL_FELDER }))
      return material.value.at(-1)!
    }
    catch (e) {
      fehler(e)
      return null
    }
  }

  async function materialLoeschen(materialId: number) {
    material.value = material.value.filter(m => m.id !== materialId)
    try {
      await vh.loeschen('planung_material', materialId)
    }
    catch (e) {
      fehler(e)
      await laden()
    }
  }

  /** Zuständige setzen; neu Eingetragene bekommen einen Push */
  async function zustaendigeSetzen(punkt: PlanungPunkt, ids: string[]) {
    const vorher = new Set(zustaendigeIds(punkt))
    const ok = await punktAendern(punkt.id, { zustaendige: ids.map(directus_users_id => ({ directus_users_id })) })
    const neu = ids.filter(i => !vorher.has(i))
    if (ok && neu.length) $fetch('/api/vereinsheim/planung/benachrichtigen', { method: 'POST', body: { punkt: punkt.id, art: 'zugewiesen', an: neu } }).catch(() => {})
  }

  async function planungAendern(daten: Partial<Planung>) {
    if (!planung.value) return false
    planung.value = { ...planung.value, ...daten } as Planung
    try {
      await vh.aendern('planungen', id, daten as Record<string, unknown>)
      if ('termin' in daten) await laden()
      return true
    }
    catch (e) {
      fehler(e)
      await laden()
      return false
    }
  }

  async function kommentareLaden(punktId: number) {
    return vh.liste<PlanungKommentar>('planung_kommentare', { fields: 'id,punkt,art,text,date_created,user_created.id,user_created.first_name,user_created.avatar', filter: { punkt: { _eq: punktId } }, sort: 'date_created' })
  }

  async function kommentieren(punktId: number, text: string) {
    const neu = await vh.anlegen<PlanungKommentar>('planung_kommentare', { punkt: punktId, art: 'kommentar', text })
    kommentarAnzahl.value = { ...kommentarAnzahl.value, [punktId]: (kommentarAnzahl.value[punktId] ?? 0) + 1 }
    $fetch('/api/vereinsheim/planung/benachrichtigen', { method: 'POST', body: { punkt: punktId, art: 'kommentar' } }).catch(() => {})
    return neu
  }

  function kommentarGezaehlt(punktId: number, plus: number) {
    kommentarAnzahl.value = { ...kommentarAnzahl.value, [punktId]: Math.max(0, (kommentarAnzahl.value[punktId] ?? 0) + plus) }
  }

  /** Nachbesprechung nach der Veranstaltung: Punkte aus NACHBESPRECHUNG_VORLAGE anlegen (nur einmal) */
  async function nachbesprechungStarten() {
    if (punkte.value.some(p => p.bereich === 'nachbesprechung')) return
    try {
      const start = Math.max(0, ...punkte.value.map(p => p.sort ?? 0)) + 1
      await vh.anlegenViele('planung_punkte', punkteAusVorlage(NACHBESPRECHUNG_VORLAGE, start).map(p => ({ ...p, planung: id })))
      await laden()
    }
    catch (e) {
      fehler(e)
    }
  }

  return {
    nachbesprechungStarten,
    planung, punkte, material, kommentarAnzahl, laedt, nichtGefunden, datum, stand,
    laden, punktAendern, anfrageSetzen, punktAnlegen, punktLoeschen, zustaendigeSetzen,
    materialAendern, materialAnlegen, materialLoeschen, planungAendern,
    kommentareLaden, kommentieren, kommentarGezaehlt, hutSetzen,
  }
}

/** Neue Planung mit allen Punkten aus Schema F */
export async function planungAnlegen(daten: { titel: string, datum: string | null, termin: number }) {
  const neu = await vh.anlegen<{ id: number }>('planungen', { ...daten, status: 'aktiv' })
  await vh.anlegenViele('planung_punkte', vorlagePunkte().map(p => ({ ...p, planung: neu.id })))
  return neu.id
}

export type PlanungKontext = ReturnType<typeof usePlanung>
export const PLANUNG_KEY: InjectionKey<PlanungKontext> = Symbol('planung')
/** im Brett: zu einem Reiter springen (z.B. aus einer Aufgabe zum Helfer*innen-Plan) */
export const PLANUNG_REITER_KEY: InjectionKey<(reiter: string) => void> = Symbol('planung-reiter')
/** Aufgaben aus Schema F, die eine eigene Funktion im Brett haben */
export const AUFGABE_ZU_REITER: Record<string, { reiter: string, text: string }> = {
  orga_helfer_plan: { reiter: 'helfende', text: 'Zu den Aufgaben vor Ort' },
  auf_helfer: { reiter: 'helfende', text: 'Zu den Aufgaben vor Ort' },
  prog_plan: { reiter: 'programm', text: 'Zum Programmplan' },
  prog_ablauf: { reiter: 'ablauf', text: 'Zum Ablaufplan' },
  auf_fuhrpark: { reiter: 'logistik', text: 'Zum Logistikplan' },
  auf_fahrten: { reiter: 'logistik', text: 'Zum Logistikplan' },
  verp_einkauf: { reiter: 'logistik', text: 'Einkaufsfahrt planen' },
}

/** im Brett: den Planungs-Stand der Seite holen */
export function usePlanungKontext() {
  const k = inject(PLANUNG_KEY)
  if (!k) throw new Error('usePlanungKontext() nur innerhalb einer Planungsseite')
  return k
}
