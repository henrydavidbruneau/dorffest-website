// GET /api/vereinsheim/termine/:id/rundmail-statistik – Öffnungen und Klicks der Rundmails
// dieses Termins aus Brevo. Die Rundmails liest die Person mit dem eigenen Token (gleiches Recht
// wie die Liste „Schon verschickt“); Brevo-Fehler machen nur die Zahlen leer.
export default defineEventHandler(async (event) => {
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id)) throw fail(400, 'termin', 'Termin fehlt')
  setHeader(event, 'Cache-Control', 'private, no-store')
  const rundmails = await directusPerson<RundmailFuerStatistik[]>(event, '/items/termin_rundmails', {
    query: { fields: 'id,betreff,gesendet_am', filter: { termin: { _eq: id } }, limit: -1 },
  })
  const zahlen = await rundmailStatistik(rundmails).catch((e) => {
    console.error('[rundmail-statistik]', e?.data ?? e)
    return {}
  })
  return { zahlen }
})
