// POST /api/vereinsheim/planung/benachrichtigen – Push an Zuständige einer Aufgabe
// { punkt, art: 'zugewiesen' | 'kommentar', an?: [userId…] }
// zugewiesen: an die neu Eingetragenen (müssen wirklich zuständig sein); kommentar: an alle Zuständigen.
// Nie an die Person selbst. Fehler beim Pushen sind egal (pushAn fängt sie ab).
interface PunktKurz {
  id: number
  titel: string
  planung: { id: number, titel: string } | null
  zustaendige: { directus_users_id: string | null }[]
}

export default defineEventHandler(async (event) => {
  rateLimit(event, 'vereinsheim-planung-push', 120, 60 * 60 * 1000)
  const body = await leseBody(event)
  const punktId = Number(body.punkt)
  const art = body.art === 'kommentar' ? 'kommentar' : 'zugewiesen'
  if (!Number.isInteger(punktId) || punktId < 1) throw fail(400, 'punkt', 'Welche Aufgabe?')

  const [punkt, ich] = await Promise.all([
    directusPerson<PunktKurz>(event, `/items/planung_punkte/${punktId}`, { query: { fields: 'id,titel,planung.id,planung.titel,zustaendige.directus_users_id' } }),
    directusPerson<{ id: string, first_name: string | null }>(event, '/users/me', { query: { fields: 'id,first_name' } }),
  ])
  const zustaendig = new Set(punkt.zustaendige.map(z => z.directus_users_id).filter((id): id is string => !!id))
  const gewuenscht = Array.isArray(body.an) ? body.an.filter((id): id is string => typeof id === 'string') : [...zustaendig]
  const empfaenger = [...new Set(gewuenscht)].filter(id => zustaendig.has(id) && id !== ich.id).slice(0, 20)

  const wer = ich.first_name || 'Jemand'
  const wo = punkt.planung?.titel ? ` (${punkt.planung.titel})` : ''
  const nachricht = art === 'kommentar'
    ? { titel: `${wer} hat kommentiert`, text: `${punkt.titel}${wo}` }
    : { titel: `${wer} hat dir etwas zugeteilt`, text: `${punkt.titel}${wo}` }
  await Promise.all(empfaenger.map(id => pushAn(id, {
    ...nachricht,
    url: `/vereinsheim/planung/${punkt.planung?.id ?? ''}?punkt=${punkt.id}`,
    kennung: `planung-${punkt.id}-${art}`,
  })))
  return { ok: true, an: empfaenger.length }
})
