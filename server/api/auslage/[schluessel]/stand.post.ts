// POST /api/auslage/:schluessel/stand – Stand der Auslagen, die DIESER Browser ohne Konto eingereicht hat.
// Body: { codes: string[] } (Geräte-Codes aus localStorage). Wer nur den Link hat, sieht nichts – der
// Link darf also in eine Gruppe. Bewusst ohne IBAN und Belege. POST, damit die Codes nicht in Logs landen.
import type { AuslageStand } from '#shared/types/kasse'

export default defineEventHandler(async (event): Promise<AuslageStand[]> => {
  rateLimit(event, 'auslage-link-stand', 60, 60_000)
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const link = await ladeAuslagenLink(getRouterParam(event, 'schluessel') ?? '')
  const body = await leseBody(event)
  const codes = (Array.isArray(body.codes) ? body.codes : []).filter((c): c is string => typeof c === 'string' && GERAET_CODE_RE.test(c)).slice(0, 50)
  if (!codes.length) return []
  return directusListe<AuslageStand>('auslagen', {
    fields: 'id,status,art,titel,betrag,datum,als_spende,spende_betrag,grund',
    filter: { link: { _eq: link.id }, geraet_hash: { _in: codes.map(geraetHash) } },
    sort: '-date_created',
    limit: 50,
  })
})
