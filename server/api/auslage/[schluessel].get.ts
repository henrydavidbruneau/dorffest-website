// GET /api/auslage/:schluessel – wofür der Auslagen-Link ist (Name, Termin, gültig bis)
export default defineEventHandler(async (event) => {
  rateLimit(event, 'auslage-link-get', 60, 60_000)
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  return auslagenLinkOeffentlich(await ladeAuslagenLink(getRouterParam(event, 'schluessel') ?? ''))
})
