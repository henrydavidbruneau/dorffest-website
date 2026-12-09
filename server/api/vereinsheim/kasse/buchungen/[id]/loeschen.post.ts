// POST /api/vereinsheim/kasse/buchungen/:id/loeschen – Buchung endgültig löschen (nur Kasse).
// Nicht für Auslagen-Buchungen, Stornos, Topf-Umbuchungen und abgeschlossene Jahre (siehe nichtLoeschbar).
export default defineEventHandler(async (event) => {
  await nurKasse(event)
  const id = Number(getRouterParam(event, 'id'))
  const kasse = await ladeKasse(event)
  const b = await directusPerson<BuchungLoeschbar>(event, `/items/buchungen/${id}`, { query: { fields: LOESCHBAR_FELDER } })
  await loescheBuchung(event, kasse, b)
  return { ok: true, belegnummer: b.belegnummer }
})
