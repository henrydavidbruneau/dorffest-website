// GET /api/termine/austragen?id=…&sig=… – persönlicher Link aus der Anmeldebestätigung bzw. Rundmail ({link}).
// Führt zur Terminseite, dort Personenzahl anpassen oder austragen (<TerminAnmeldungAnpassen>, POST /api/termine/anpassen).
// Ist der Termin nicht mehr veröffentlicht, wird gleich ausgetragen (wie früher).
export default defineEventHandler(async (event) => {
  rateLimit(event, 'anpassen', 20)
  const { id, sig } = getQuery(event)
  const anmeldung = await ladeAnmeldungMitLink(id, sig)
  if (!anmeldung) return sendRedirect(event, '/?austragen=ungueltig#was-kommt')
  if (anmeldung.slug) return sendRedirect(event, `/termine/${anmeldung.slug}?anpassen=${anmeldung.id}&sig=${encodeURIComponent(String(sig))}#anpassen`)
  if (anmeldung.status === 'angemeldet') await setzePersonen(anmeldung, 0)
  return sendRedirect(event, '/?ausgetragen=1#was-kommt')
})
