// POST /api/vereinsheim/kasse/sperren { bis: JJJJ-MM-TT } – Jahresabschluss: bis zu diesem Tag
// keine neuen Buchungen mehr (nur Vorstand). Zurücknehmen geht nur in Directus (Admin).
export default defineEventHandler(async (event) => {
  await nurVorstand(event)
  const { bis } = await leseBody(event)
  if (typeof bis !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(bis)) throw fail(400, 'bis', 'Bitte ein Datum angeben.')
  if (bis >= heute()) throw fail(400, 'bis', 'Abschließen geht nur für vergangene Tage.')
  const kasse = await ladeKasse(event)
  if (kasse.gesperrt_bis && bis <= kasse.gesperrt_bis) throw fail(409, 'schon', `Bis ${datumLang(kasse.gesperrt_bis)} ist schon abgeschlossen.`)
  await directusPerson(event, '/items/kasse', { method: 'PATCH', body: { gesperrt_bis: bis } })
  return { ok: true }
})
