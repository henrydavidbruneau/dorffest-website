// POST /api/vereinsheim/kasse/topf { projekt, betrag, datum?, text? } – Geld zwischen „Verein
// allgemein“ und einem Projekt-Topf umbuchen (nur Kasse). betrag > 0: Verein → Projekt,
// betrag < 0: Projekt → Verein. Zwei neutrale Buchungen ohne Geldfluss, die sich aufheben – damit
// lässt sich z.B. einmal festhalten, wie viel vom Kontostand DPAT gehört.
export default defineEventHandler(async (event) => {
  await nurKasse(event)
  const body = await leseBody(event)
  const projektId = Number(body.projekt)
  const betrag = Math.round(Number(body.betrag) * 100) / 100
  const datum = typeof body.datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.datum) ? body.datum : heute()
  if (!Number.isInteger(projektId) || projektId <= 0) throw fail(400, 'projekt', 'Bitte ein Projekt wählen.')
  if (!Number.isFinite(betrag) || betrag === 0) throw fail(400, 'betrag', 'Bitte einen Betrag angeben.')
  if (Math.abs(betrag) > 1_000_000) throw fail(400, 'betrag', 'Der Betrag ist unrealistisch hoch.')
  const projekt = await directusPerson<{ id: number, name: string }>(event, `/items/projekte/${projektId}`, { query: { fields: 'id,name' } })
  const kasse = await ladeKasse(event)
  const belegnummern = await bucheTopfUmbuchung(event, kasse, { projekt, betrag, datum, text: text(body.text, 120) })
  return { ok: true, belegnummern }
})
