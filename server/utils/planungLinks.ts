// Planung ohne Konto: Terminumfrage fürs Orga-Treffen (/treffen/:schluessel) und Helfer*innen-Plan
// (/helfen/:schluessel). Zugriff nur mit dem Schlüssel aus dem Link, alles über den Server-Token.
// Wer ohne Konto abstimmt oder sich einträgt, bekommt ein zufälliges Cookie; in Directus steht nur
// dessen Hash (`waehler`) – so lässt sich die eigene Antwort ändern bzw. man kann sich wieder austragen.
// Angemeldete im Vereinsheim werden erkannt (Name vorausgefüllt, `person`).
import { createHash, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import type { Raumplan } from '#shared/utils/raumplan'
import type { HelfenOeffentlich, PlanungSchicht, PlanungTreffen, TreffenOeffentlich } from '#shared/types/planung'

const COOKIE = 'planung_kennung'
const SCHLUESSEL_RE = /^[\w-]{12,64}$/
const ANTWORTEN = new Set(['ja', 'vielleicht', 'nein'])

/** Hash der Browser-Kennung; `anlegen` setzt das Cookie, falls es noch keins gibt */
export function planungWaehler(event: H3Event, anlegen = false): string | null {
  let kennung = getCookie(event, COOKIE)
  if (!kennung || !/^[a-f0-9]{32}$/.test(kennung)) {
    if (!anlegen) return null
    kennung = randomBytes(16).toString('hex')
    setCookie(event, COOKIE, kennung, { httpOnly: true, secure: !import.meta.dev, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 400 })
  }
  return createHash('sha256').update(`planung:${kennung}`).digest('hex')
}

/** im Vereinsheim angemeldet? (nur wenn das Hinweis-Cookie da ist, sonst keine Anfrage) */
async function angemeldet(event: H3Event): Promise<{ id: string, name: string } | null> {
  if (!getCookie(event, HINWEIS_COOKIE)) return null
  try {
    const u = await directusPerson<{ id: string, first_name: string | null, last_name: string | null }>(event, '/users/me', { query: { fields: 'id,first_name,last_name' } })
    return u?.id ? { id: u.id, name: [u.first_name, u.last_name].filter(Boolean).join(' ') } : null
  }
  catch {
    return null
  }
}

// ---------- Terminumfrage ----------

async function treffenVon(schluessel: string) {
  if (!SCHLUESSEL_RE.test(schluessel)) throw fail(404, 'link', 'Diesen Link gibt es nicht (mehr).')
  const [t] = await directusListe<PlanungTreffen>('planung_treffen', { fields: 'id,planung,titel,ort,beginn,schluessel,umfrage_offen', filter: { schluessel: { _eq: schluessel } }, limit: 1 })
  if (!t) throw fail(404, 'link', 'Diesen Link gibt es nicht (mehr).')
  return t
}

interface StimmeRoh { id: number, name: string, person: string | null, waehler: string | null, antworten: Record<string, string> | null }

export async function treffenOeffentlich(event: H3Event, schluessel: string): Promise<TreffenOeffentlich> {
  const t = await treffenVon(schluessel)
  const [planungen, optionen, stimmen, ich] = await Promise.all([
    directusListe<{ titel: string }>('planungen', { fields: 'titel', filter: { id: { _eq: t.planung } }, limit: 1 }),
    directusListe<{ id: number, beginn: string }>('planung_treffen_optionen', { fields: 'id,beginn', filter: { treffen: { _eq: t.id } }, sort: 'beginn' }),
    directusListe<StimmeRoh>('planung_treffen_stimmen', { fields: 'id,name,person,waehler,antworten', filter: { treffen: { _eq: t.id } }, sort: 'id' }),
    angemeldet(event),
  ])
  const waehler = planungWaehler(event)
  return {
    titel: t.titel,
    planung: planungen[0]?.titel ?? '',
    ort: t.ort,
    beginn: t.beginn,
    offen: t.umfrage_offen && !t.beginn,
    optionen,
    stimmen: stimmen.map(s => ({
      name: s.name,
      antworten: (s.antworten ?? {}) as TreffenOeffentlich['stimmen'][number]['antworten'],
      meine: (!!ich && s.person === ich.id) || (!!waehler && s.waehler === waehler),
    })),
    ichName: ich?.name || null,
  }
}

/** Antwort speichern – dieselbe Person (Konto bzw. Browser) ändert ihre Zeile statt eine neue anzulegen */
export async function treffenAbstimmen(event: H3Event, schluessel: string, name: string, roh: unknown) {
  const t = await treffenVon(schluessel)
  if (!t.umfrage_offen || t.beginn) throw fail(410, 'zu', 'Die Umfrage ist schon geschlossen – der Termin steht.')
  const optionen = await directusListe<{ id: number }>('planung_treffen_optionen', { fields: 'id', filter: { treffen: { _eq: t.id } } })
  const ids = new Set(optionen.map(o => String(o.id)))
  const antworten: Record<string, string> = {}
  if (roh && typeof roh === 'object') {
    for (const [k, v] of Object.entries(roh as Record<string, unknown>)) {
      if (ids.has(k) && typeof v === 'string' && ANTWORTEN.has(v)) antworten[k] = v
    }
  }
  if (!Object.keys(antworten).length) throw fail(400, 'antworten', 'Klick bei mindestens einem Termin an, ob du kannst.')

  const ich = await angemeldet(event)
  const waehler = planungWaehler(event, true)!
  const filter = ich
    ? { _and: [{ treffen: { _eq: t.id } }, { _or: [{ person: { _eq: ich.id } }, { waehler: { _eq: waehler } }] }] }
    : { _and: [{ treffen: { _eq: t.id } }, { waehler: { _eq: waehler } }] }
  const [vorhanden] = await directusListe<{ id: number }>('planung_treffen_stimmen', { fields: 'id', filter, limit: 1 })
  if (vorhanden) await directusServer(`/items/planung_treffen_stimmen/${vorhanden.id}`, { method: 'PATCH', body: { name, antworten } })
  else await directusAnlegen('planung_treffen_stimmen', { treffen: t.id, name, antworten, waehler, person: ich?.id ?? null })
}

// ---------- Helfer*innen-Plan ----------

async function planungVon(schluessel: string) {
  if (!SCHLUESSEL_RE.test(schluessel)) throw fail(404, 'link', 'Diesen Link gibt es nicht (mehr).')
  const [p] = await directusListe<{ id: number, titel: string, datum: string | null, status: string, dekokonzept: string | null, raumplan: Raumplan | null }>('planungen', { fields: 'id,titel,datum,status,dekokonzept,raumplan', filter: { helfer_schluessel: { _eq: schluessel } }, limit: 1 })
  if (!p || p.status !== 'aktiv') throw fail(404, 'link', 'Diesen Link gibt es nicht (mehr).')
  return p
}

async function schichtenVon(planungId: number) {
  const schichten = await directusListe<PlanungSchicht>('planung_schichten', { fields: 'id,titel,von,bis,plaetze,beschreibung,sort,vorlage,zeiten,konzept_intern', filter: { planung: { _eq: planungId }, intern: { _neq: true } }, sort: 'sort,von,id' })
  const helfende = schichten.length
    ? await directusListe<{ id: number, schicht: number, zeit: string | null, name: string, waehler: string | null, person: string | null }>('planung_helfende', { fields: 'id,schicht,zeit,name,waehler,person', filter: { schicht: { _in: schichten.map(s => s.id) } }, sort: 'id' })
    : []
  return { schichten, helfende }
}

/** Gestaltungskonzept auf /helfen/… nur bei „Aufbau“ und nur, wenn es im Vereinsheim nicht auf intern steht */
const konzeptZeigen = (s: PlanungSchicht) => istAufbau(s) && !s.konzept_intern

export async function helfenOeffentlich(event: H3Event, schluessel: string): Promise<HelfenOeffentlich> {
  const p = await planungVon(schluessel)
  const [{ schichten, helfende }, ich] = await Promise.all([schichtenVon(p.id), angemeldet(event)])
  const waehler = planungWaehler(event)
  return {
    titel: p.titel,
    datum: p.datum,
    schichten: schichten.map(s => ({
      id: s.id, titel: s.titel, von: s.von, bis: s.bis, plaetze: s.plaetze, beschreibung: s.beschreibung,
      zeiten: zeitenSortiert(s.zeiten),
      dekokonzept: konzeptZeigen(s) ? (p.dekokonzept?.trim() || null) : null,
      raumplan: konzeptZeigen(s) && p.raumplan?.elemente?.length ? p.raumplan : null,
      helfende: helfende.filter(h => h.schicht === s.id).map(h => ({ id: h.id, name: h.name, zeit: h.zeit, meine: (!!waehler && h.waehler === waehler) || (!!ich && h.person === ich.id) })),
    })),
    ichName: ich?.name || null,
  }
}

export async function helfenEintragen(event: H3Event, schluessel: string, schichtId: number, zeitId: string, name: string, kontakt: string) {
  const p = await planungVon(schluessel)
  const { schichten, helfende } = await schichtenVon(p.id)
  const schicht = schichten.find(s => s.id === schichtId)
  if (!schicht) throw fail(404, 'schicht', 'Diese Aufgabe gibt es nicht (mehr).')
  const waehler = planungWaehler(event, true)!
  const ich = await angemeldet(event)
  // mit Schichten: genau eine davon wählen; Plätze gelten je Schicht
  const zeiten = zeitenSortiert(schicht.zeiten)
  const zeit = zeiten.length ? zeiten.find(z => z.id === zeitId) : null
  if (zeiten.length && !zeit) throw fail(400, 'zeit', 'Welche Schicht magst du übernehmen?')
  const dabei = helfende.filter(h => h.schicht === schicht.id && (h.zeit ?? null) === (zeit?.id ?? null))
  if (dabei.some(h => h.waehler === waehler || (!!ich && h.person === ich.id))) return { schon: true }
  if (schicht.plaetze && dabei.length >= schicht.plaetze) throw fail(409, 'voll', zeit ? 'In dieser Schicht sind schon genug Leute – vielleicht passt eine andere?' : 'Da sind schon genug Leute – schau, ob dich eine andere Aufgabe reizt.')
  await directusAnlegen('planung_helfende', { schicht: schicht.id, zeit: zeit?.id ?? null, name, kontakt: kontakt || null, waehler, person: ich?.id ?? null })
  return { schon: false, planung: p, schicht: { titel: zeit ? `${schicht.titel} ${zeitText(zeit)}` : schicht.titel } }
}

export async function helfenAustragen(event: H3Event, schluessel: string, helfendeId: number) {
  const p = await planungVon(schluessel)
  const waehler = planungWaehler(event)
  const ich = await angemeldet(event)
  const { helfende } = await schichtenVon(p.id)
  const eintrag = helfende.find(h => h.id === helfendeId)
  const eigener = !!eintrag && ((!!waehler && eintrag.waehler === waehler) || (!!ich && eintrag.person === ich.id))
  if (!eigener) throw fail(403, 'fremd', 'Austragen geht nur in dem Browser, mit dem du dich eingetragen hast.')
  await directusServer(`/items/planung_helfende/${eintrag!.id}`, { method: 'DELETE' })
}

/** Push an alle im Vereinsheim, die bei dieser Planung zuständig sind – hier: an alle mit Push (wie Wünsche) */
export async function helfendeMelden(planung: { id: number, titel: string }, schicht: { titel: string }, name: string) {
  try {
    const abos = await directusListe<PushAbo>('push_abos', { fields: 'id,endpoint,p256dh,auth', filter: { user_created: { _nnull: true } } })
    if (!abos.length) return
    await sendePush(abos, { titel: `${name} hilft mit ✋`, text: `${planung.titel} · ${schicht.titel}`, url: `/vereinsheim/planung/${planung.id}?reiter=helfende` })
  }
  catch (e) {
    console.error('[helfen] Push nicht geschickt:', (e as Error)?.message ?? e)
  }
}
