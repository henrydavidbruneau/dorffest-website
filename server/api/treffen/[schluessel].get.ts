// GET /api/treffen/:schluessel – Terminumfrage fürs Orga-Treffen (Link ohne Konto)
export default defineEventHandler(async (event) => {
  rateLimit(event, 'treffen-lesen', 60)
  return treffenOeffentlich(event, getRouterParam(event, 'schluessel') ?? '')
})
