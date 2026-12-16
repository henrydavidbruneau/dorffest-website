// GET /api/termine/anpassen/stand?id=…&sig=… – Stand der Anmeldung hinter dem persönlichen Link
// (Personen, höchstens möglich, Eckdaten des Termins) für die Seite /meine-anmeldung.
export default defineEventHandler(async (event) => {
  rateLimit(event, 'anpassen', 20)
  const { id, sig } = getQuery(event)
  const anmeldung = await ladeAnmeldungMitLink(id, sig)
  if (!anmeldung) throw fail(403, 'link', 'Der Link stimmt leider nicht (mehr).')
  const t = anmeldung.termin_detail
  return {
    personen: anmeldung.status === 'abgemeldet' ? 0 : anmeldung.personen,
    max: anmeldung.status === 'abgemeldet' ? 0 : anmeldung.max,
    termin: t
      ? { titel: t.titel, slug: t.slug, beginn: t.beginn, ende: t.ende, uhrzeit_folgt: t.uhrzeit_folgt, datum_text: t.datum_text, ort: t.ort, adresse: t.adresse, vergangen: t.vergangen, wiederholung_text: t.wiederholung_text }
      : null,
  }
})
