// GET /api/termine/anpassen/stand?id=…&sig=… – Stand der Anmeldung hinter dem persönlichen Link
// (Personen, höchstens möglich) für <TerminAnmeldungAnpassen> auf der Terminseite.
export default defineEventHandler(async (event) => {
  rateLimit(event, 'anpassen', 20)
  const { id, sig } = getQuery(event)
  const anmeldung = await ladeAnmeldungMitLink(id, sig)
  if (!anmeldung) throw fail(403, 'link', 'Der Link stimmt leider nicht (mehr).')
  return anmeldung.status === 'abgemeldet' ? { personen: 0, max: 0 } : { personen: anmeldung.personen, max: anmeldung.max }
})
