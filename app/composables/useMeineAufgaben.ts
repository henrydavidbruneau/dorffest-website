// Zahl der offenen Aufgaben, für die ich zuständig bin (alle laufenden Planungen) – als Abzeichen über „Termine“.
import type { PlanungMaterial, PlanungPunkt } from '#shared/types/planung'

export function useMeineAufgaben() {
  const anzahl = useState<number>('vh-meine-aufgaben', () => 0)
  const { ich } = useVereinsheimIch()

  async function aktualisieren() {
    const meinId = ich.value?.id
    if (!meinId) return
    try {
      const aktiv = { planung: { status: { _eq: 'aktiv' } } }
      const [punkte, material] = await Promise.all([
        vh.liste<PlanungPunkt>('planung_punkte', { fields: 'id,planung,bereich,art,antwort,erledigt,ausgeblendet,bedingung,vorlage,zustaendige.directus_users_id', filter: aktiv, limit: -1 }),
        vh.liste<PlanungMaterial>('planung_material', { fields: 'id,planung,bereich,art,status,konditionen,gegenleistung_erledigt', filter: aktiv, limit: -1 }),
      ])
      anzahl.value = punkte.filter((p) => {
        if (!zustaendigeIds(p).includes(meinId)) return false
        const gleichePlanung = punkte.filter(q => q.planung === p.planung)
        return punktSichtbar(p, gleichePlanung) && !punktErledigt(p, material.filter(m => m.planung === p.planung))
      }).length
    }
    catch {
      // Abzeichen ist nur ein Hinweis – Fehler nicht anzeigen
    }
  }

  return { anzahl, aktualisieren }
}
