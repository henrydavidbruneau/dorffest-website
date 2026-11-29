// GET /api/projekte/auslagen – Stand der Auslagen eines Projekts (Authorization: Bearer <Projektschlüssel>)
// ?extern_id=a,b,c  bestimmte Auslagen · ?seit=2026-11-01T00:00:00Z  alle seitdem eingereichten · sonst die letzten 100
// Antwort: { auslagen: [{ id, extern_id, status, titel, betrag, grund, ausgezahlt_am }] }
// status: eingereicht · genehmigt · ausgezahlt · gespendet · abgelehnt (grund = Begründung)
export default defineEventHandler(async (event) => {
  const projekt = await projektAusSchluessel(event)
  const q = getQuery(event)
  const ids = typeof q.extern_id === 'string' ? q.extern_id.split(',').map(s => s.trim()).filter(s => /^[\w.:-]{1,64}$/.test(s)).slice(0, 100) : []
  const seit = typeof q.seit === 'string' && !Number.isNaN(Date.parse(q.seit)) ? new Date(q.seit).toISOString() : null
  const filter: Record<string, unknown> = { projekt: { _eq: projekt.id } }
  if (ids.length) filter.extern_id = { _in: ids }
  else if (seit) filter.date_created = { _gte: seit }
  const auslagen = await directusServer<{ id: number, extern_id: string | null, status: string, titel: string, betrag: string, grund: string | null, ausgezahlt_am: string | null }[]>('/items/auslagen', {
    query: { fields: 'id,extern_id,status,titel,betrag,grund,ausgezahlt_am', filter, sort: '-date_created', limit: 100 },
  })
  return { projekt: projekt.slug, auslagen: auslagen.map(a => ({ ...a, betrag: Number(a.betrag) })) }
})
