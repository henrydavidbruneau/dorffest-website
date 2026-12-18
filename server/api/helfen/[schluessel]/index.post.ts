// POST /api/helfen/:schluessel – in eine Aufgabe eintragen, Push ans Vereinsheim
// Rate-Limit → Honeypot → Validierung → Turnstile → Directus
export default defineEventHandler(async (event) => {
  rateLimit(event, 'helfen', 10)
  const body = await leseBody(event)
  if (istBot(body)) return { ok: true }
  const schicht = Number(body.schicht)
  const name = text(body.name, 80)
  const kontakt = text(body.kontakt, 120)
  const zeit = text(body.zeit, 12)
  if (!Number.isInteger(schicht) || schicht <= 0) throw fail(400, 'schicht', 'Wobei möchtest du helfen?')
  if (name.length < 2) throw fail(400, 'name', 'Wie heißt du?')
  await pruefeTurnstile(event, body)
  const ergebnis = await helfenEintragen(event, getRouterParam(event, 'schluessel') ?? '', schicht, zeit, name, kontakt)
  if (!ergebnis.schon && ergebnis.planung && ergebnis.schicht) await helfendeMelden(ergebnis.planung, ergebnis.schicht, name)
  return { ok: true }
})
