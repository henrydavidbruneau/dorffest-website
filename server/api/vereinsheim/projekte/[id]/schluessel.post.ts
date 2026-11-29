// POST /api/vereinsheim/projekte/:id/schluessel – neuen Projektschlüssel erzeugen (nur Vorstand).
// Der Schlüssel wird genau einmal angezeigt; gespeichert wird nur sein Hash. Ein neuer Schlüssel
// macht den alten sofort ungültig.
export default defineEventHandler(async (event) => {
  await nurVorstand(event)
  const id = Number(getRouterParam(event, 'id'))
  const projekt = await directusPerson<{ id: number, slug: string }>(event, `/items/projekte/${id}`, { query: { fields: 'id,slug' } })
  const schluessel = neuerSchluessel(projekt.slug)
  await directusPerson(event, `/items/projekte/${id}`, { method: 'PATCH', body: { api_schluessel_hash: schluesselHash(schluessel) } })
  return { schluessel }
})
