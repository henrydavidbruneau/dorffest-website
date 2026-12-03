// POST /api/vereinsheim/kasse/abrufen – Kontostand und Umsätze jetzt holen (nur Vorstand).
// { zugang? } – über wessen Online-Banking-Zugang (dessen S-pushTAN-App bekommt eine Freigabe, falls nötig)
export default defineEventHandler(async (event) => {
  await nurVorstand(event)
  const kasse = await ladeKasse(event)
  if (!kasse.bank_status || kasse.bank_status === 'nicht_eingerichtet') throw fail(409, 'bank', 'Die Bankanbindung ist noch nicht eingerichtet – bis dahin bitte den Kontoauszug als CSV hochladen.')
  const laufend = await directusPerson<{ id: number }[]>(event, '/items/bank_auftraege', { query: { fields: 'id', filter: { art: { _eq: 'abruf' }, status: { _in: ['offen', 'laeuft', 'tan'] } }, limit: 1 } })
  if (laufend[0]) return { ok: true, auftrag: laufend[0].id }
  const zugang = zugangAus(kasse, (await leseBody(event).catch(() => ({} as Record<string, unknown>))).zugang)
  const auftrag = await directusPerson<{ id: number }>(event, '/items/bank_auftraege', { method: 'POST', body: { art: 'abruf', status: 'offen', zugang } })
  return { ok: true, auftrag: auftrag.id }
})
