// POST /api/vereinsheim/planung/mail – Mail aus einer Planungs-Aufgabe (alle Mitglieder)
// { punkt, an, betreff, text } → über das Kontakt-Postfach (kontakt@…, wie unter „Post“), Kopie in
// „Gesendet“; Antworten landen im gemeinsamen Postfach. An der Aufgabe erscheint ein Eintrag
// „Mail an …“ im Verlauf (Directus `planung_kommentare`, art = mail, im Namen der Person).
export default defineEventHandler(async (event) => {
  rateLimit(event, 'vereinsheim-planung-mail', 20, 60 * 60 * 1000)
  const body = await leseBody(event)
  const punktId = Number(body.punkt)
  const an = email(body.an)
  const betreff = text(body.betreff, 200)
  const inhalt = typeof body.text === 'string' ? body.text.replace(/\r\n?/g, '\n').trim().slice(0, 20_000) : ''
  if (!Number.isInteger(punktId) || punktId < 1) throw fail(400, 'punkt', 'Zu welcher Aufgabe gehört die Mail?')
  if (!an) throw fail(400, 'an', 'Die Empfänger-Adresse sieht nicht richtig aus.')
  if (!betreff) throw fail(400, 'betreff', 'Bitte einen Betreff eingeben.')
  if (!inhalt) throw fail(400, 'text', 'Die Mail ist noch leer.')

  // Darf die Person die Aufgabe sehen? (= Mitglied mit Planungs-Rechten)
  const punkt = await directusPerson<{ id: number }>(event, `/items/planung_punkte/${punktId}`, { query: { fields: 'id' } })

  await sendePost({ an: [an], betreff, text: inhalt })

  await directusPerson(event, '/items/planung_kommentare', {
    method: 'POST',
    body: { punkt: punkt.id, art: 'mail', text: `An ${an}: „${betreff}“\n\n${inhalt}`.slice(0, 20_000) },
  }).catch(e => console.error('[planung] Mail-Vermerk', e?.data ?? e))

  return { ok: true }
})
