// POST /api/treffen/:schluessel – abstimmen (gleiche Person bzw. gleicher Browser ändert die eigene Zeile)
// Rate-Limit → Honeypot → Validierung → Turnstile → Directus
export default defineEventHandler(async (event) => {
  rateLimit(event, 'treffen', 15)
  const body = await leseBody(event)
  if (istBot(body)) return { ok: true }
  const name = text(body.name, 80)
  if (name.length < 2) throw fail(400, 'name', 'Wie heißt du?')
  await pruefeTurnstile(event, body)
  await treffenAbstimmen(event, getRouterParam(event, 'schluessel') ?? '', name, body.antworten)
  return { ok: true }
})
