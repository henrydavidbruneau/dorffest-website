// Mitsingen: welcher Termin ist gerade live, welches Lied steht auf der Bühne, die Liederliste dazu.
// Live schaltet die Bühne im Vereinsheim (`termine.mitsingen_live`, `mitsingen_lied`, direkt über Directus).
// Die Handys fragen alle paar Sekunden /api/mitsingen/stand ab – das Netlify-CDN fängt die meisten
// Abfragen ab (wenige Sekunden zwischengespeichert), so trifft nur etwa eine je Sekunden-Fenster Directus.
import type { H3Event } from 'h3'
import type { Lied, Mitsingen, MitsingenStand } from '#shared/types/lied'

interface LiveTermin { id: number, titel: string, slug: string, mitsingen_lied: number | null, date_updated: string | null, date_created: string }

/** Termin, bei dem gerade gesungen wird (live und in den letzten Stunden angefasst) */
async function liveTermin(): Promise<LiveTermin | null> {
  const seit = new Date(Date.now() - MITSINGEN_LIVE_STUNDEN * 3_600_000).toISOString()
  const [t] = await directusListe<LiveTermin>('termine', {
    fields: 'id,titel,slug,mitsingen_lied,date_updated,date_created',
    filter: { _and: [VEROEFFENTLICHT, { mitsingen_live: { _eq: true } }, { date_updated: { _gte: seit } }] },
    sort: '-date_updated',
    limit: 1,
  })
  return t ?? null
}

/** Fingerabdruck der Liederliste: Anzahl + letzte Änderung */
async function listenVersion(terminId: number) {
  const [z] = await directusServer<{ count: { id: number | string }, max: { date_updated: string | null } }[]>('/items/lieder', {
    query: { 'aggregate[count]': 'id', 'aggregate[max]': 'date_updated', 'filter': { termin: { _eq: terminId } } },
  })
  return `${terminId}:${Number(z?.count?.id ?? 0)}:${z?.max?.date_updated ?? ''}`
}

/** kurz im Netlify-CDN zwischenspeichern, im Browser nie */
export function kurzZwischenspeichern(event: H3Event, sekunden: number) {
  setResponseHeader(event, 'Cache-Control', 'public, max-age=0, must-revalidate')
  setResponseHeader(event, 'Netlify-CDN-Cache-Control', `public, durable, s-maxage=${sekunden}, stale-while-revalidate=0`)
}

export async function mitsingenStand(): Promise<MitsingenStand> {
  const t = await liveTermin()
  if (!t) return { termin: null, lied: null, version: '' }
  return { termin: t.id, lied: t.mitsingen_lied ?? null, version: await listenVersion(t.id) }
}

/** nächster Termin (ab heute) mit Liederliste – für „Gerade wird nicht gesungen“ */
async function naechsterMitLiedern(): Promise<Mitsingen['naechster']> {
  const heute = new Date(Date.now() - 12 * 3_600_000).toISOString()
  const [l] = await directusListe<{ termin: { titel: string, slug: string, beginn: string | null, status: string } | null }>('lieder', {
    fields: 'termin.titel,termin.slug,termin.beginn,termin.status',
    filter: { _and: [{ termin: VEROEFFENTLICHT }, { termin: { beginn: { _gte: heute } } }] },
    sort: 'termin.beginn',
    limit: 1,
  })
  return l?.termin ? { titel: l.termin.titel, slug: l.termin.slug, beginn: l.termin.beginn } : null
}

export async function mitsingen(): Promise<Mitsingen> {
  const t = await liveTermin()
  if (!t) return { termin: null, lied: null, version: '', titel: null, lieder: [], naechster: await naechsterMitLiedern() }
  const [lieder, version] = await Promise.all([
    directusListe<Pick<Lied, 'id' | 'titel' | 'interpret' | 'text'>>('lieder', { fields: 'id,titel,interpret,text', filter: { termin: { _eq: t.id } }, sort: 'sort,id' }),
    listenVersion(t.id),
  ])
  return { termin: t.id, lied: t.mitsingen_lied ?? null, version, titel: t.titel, lieder, naechster: null }
}
