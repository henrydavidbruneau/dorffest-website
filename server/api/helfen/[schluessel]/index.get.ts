// GET /api/helfen/:schluessel – Helfer*innen-Plan einer Veranstaltung (Link ohne Konto)
export default defineEventHandler(async (event) => {
  rateLimit(event, 'helfen-lesen', 60)
  return helfenOeffentlich(event, getRouterParam(event, 'schluessel') ?? '')
})
