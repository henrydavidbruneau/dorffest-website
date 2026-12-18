// GET /api/mitsingen – Liederliste des Termins, bei dem gerade gesungen wird (sonst der nächste Termin mit Liedern)
export default defineEventHandler(async (event) => {
  kurzZwischenspeichern(event, 5)
  return mitsingen()
})
