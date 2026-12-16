// POST /api/termine/anpassen { id, sig, personen } – Anmeldung über den persönlichen Link ändern:
// neue Personenzahl (mehr nur, wenn Plätze frei sind) oder 0 = austragen.
export default defineEventHandler(async (event) => {
  rateLimit(event, 'anpassen', 20)
  const body = await leseBody(event)
  const anmeldung = await ladeAnmeldungMitLink(body.id, body.sig)
  if (!anmeldung) throw fail(403, 'link', 'Der Link stimmt leider nicht (mehr). Antworte einfach auf deine Bestätigungsmail, dann kümmern wir uns.')

  const personen = Number(body.personen)
  if (!Number.isInteger(personen) || personen < 0 || personen > 10) throw fail(400, 'personen', 'Bitte gib an, mit wie vielen Personen du kommst (1–10).')
  if (anmeldung.status === 'abgemeldet') {
    if (personen === 0) return { ok: true, personen: 0 }
    throw fail(409, 'abgemeldet', 'Du bist schon ausgetragen. Melde dich einfach neu an.')
  }
  if (personen > anmeldung.max) {
    throw fail(409, 'plaetze', anmeldung.max > anmeldung.personen
      ? `Es sind nur noch ${anmeldung.max - anmeldung.personen} Plätze frei – also höchstens ${anmeldung.max} Personen.`
      : 'Mehr Plätze sind gerade nicht frei.')
  }
  if (personen !== anmeldung.personen) await setzePersonen(anmeldung, personen)
  return { ok: true, personen }
})
