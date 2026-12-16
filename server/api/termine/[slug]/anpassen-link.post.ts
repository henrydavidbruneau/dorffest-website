// POST /api/termine/:slug/anpassen-link { email } – nach „Du hast dich bereits angemeldet“:
// schickt den persönlichen Link zum Anpassen an die angemeldete Adresse. Antwortet immer { ok: true }
// (keine Auskunft, wer angemeldet ist; der Link geht nur an die Adresse selbst).
export default defineEventHandler(async (event) => {
  rateLimit(event, 'anpassen-link', 3)
  const body = await leseBody(event)
  if (istBot(body)) return { ok: true }
  const mail = email(body.email)
  if (!mail) throw fail(400, 'email', 'Das sieht nicht nach einer E-Mail-Adresse aus.')

  const termin = await ladeTerminDetail(getRouterParam(event, 'slug') ?? '')
  if (!termin) return { ok: true }
  const id = await bestehendeAnmeldung(termin.slug, mail)
  const link = id ? await anpassenLink(event, id) : null
  if (!link) return { ok: true }

  await sendeMailStill({
    an: mail,
    betreff: `Deine Anmeldung: ${termin.titel}`,
    tags: ['anmeldung'],
    text: [
      'Hallo du,',
      '# Deine ==Anmeldung==',
      `du wolltest dich für „${termin.titel}“ noch einmal anmelden – du bist aber schon dabei. Hier kannst du die Personenzahl ändern oder dich austragen:`,
      `[Anmeldung anpassen](${link})`,
      'Das warst du gar nicht? Dann ignorier diese Mail einfach, es bleibt alles, wie es ist.',
      GRUSS,
    ].join('\n\n'),
  })
  return { ok: true }
})
