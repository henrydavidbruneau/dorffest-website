// POST /api/vereinsheim/kasse/abrufen – Kontostand und Umsätze jetzt holen (nur Vorstand).
// Legt einen Auftrag für den Bank-Dienst an; verlangt die Bank eine Freigabe, kommt eine pushTAN.
export default defineEventHandler(async (event) => {
  await nurVorstand(event)
  const kasse = await ladeKasse(event)
  if (!kasse.bank_status || kasse.bank_status === 'nicht_eingerichtet') throw fail(409, 'bank', 'Die Bankanbindung ist noch nicht eingerichtet – bis dahin bitte den Kontoauszug als CSV hochladen.')
  const laufend = await directusPerson<{ id: number }[]>(event, '/items/bank_auftraege', { query: { fields: 'id', filter: { art: { _eq: 'abruf' }, status: { _in: ['offen', 'laeuft', 'tan'] } }, limit: 1 } })
  if (laufend[0]) return { ok: true, auftrag: laufend[0].id }
  const auftrag = await directusPerson<{ id: number }>(event, '/items/bank_auftraege', { method: 'POST', body: { art: 'abruf', status: 'offen' } })
  return { ok: true, auftrag: auftrag.id }
})
