// GET /api/mitsingen/stand – welches Lied gerade dran ist (die Handys fragen das alle paar Sekunden ab)
export default defineEventHandler(async (event) => {
  kurzZwischenspeichern(event, 2)
  return mitsingenStand()
})
