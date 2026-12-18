// POST /api/helfen/:schluessel/austragen – sich wieder austragen (nur im selben Browser)
export default defineEventHandler(async (event) => {
  rateLimit(event, 'helfen-austragen', 10)
  const body = await leseBody(event)
  const id = Number(body.id)
  if (!Number.isInteger(id) || id <= 0) throw fail(400, 'id', 'Was möchtest du austragen?')
  await helfenAustragen(event, getRouterParam(event, 'schluessel') ?? '', id)
  return { ok: true }
})
