// POST /api/vereinsheim/kasse/buchungen – neue Buchung (nur Vorstand)
// { datum, betrag (Einnahme +, Ausgabe −), konto, kategorie, bereich?, text, gegenpartei?, termin?, mitglied?, bank_umsatz?, belege?: [Datei-IDs], notiz? }
export default defineEventHandler(async (event) => {
  await nurVorstand(event)
  const b = leseBuchung(await leseBody(event))
  const kasse = await ladeKasse(event)
  return { ok: true, ...(await bucheBuchung(event, kasse, b)) }
})
