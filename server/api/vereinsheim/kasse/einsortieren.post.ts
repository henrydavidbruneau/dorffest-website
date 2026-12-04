// POST /api/vereinsheim/kasse/einsortieren { posten: [{ umsatz, projekt }] } – Einzahlungen
// (Kontoumsätze > 0) als Einnahmen eines Projekt-Topfs buchen, z.B. PayPal- oder Zeffy-Auszahlungen
// für DPAT (nur Kasse). Kategorie kommt aus dem Projekt (Standard Spende). Bis zu 100 auf einmal;
// was schon gebucht ist oder nicht passt, wird übersprungen und gemeldet.
export default defineEventHandler(async (event) => {
  await nurKasse(event)
  const { posten } = await leseBody(event)
  if (!Array.isArray(posten) || !posten.length) throw fail(400, 'posten', 'Nichts zum Einsortieren.')
  const liste = posten.slice(0, 100).map(p => ({ umsatz: Number(p?.umsatz), projekt: Number(p?.projekt) })).filter(p => Number.isInteger(p.umsatz) && p.umsatz > 0 && Number.isInteger(p.projekt) && p.projekt > 0)
  if (!liste.length) throw fail(400, 'posten', 'Nichts zum Einsortieren.')
  const kasse = await ladeKasse(event)
  const [umsaetze, projekte] = await Promise.all([
    directusPerson<UmsatzRoh[]>(event, '/items/bank_umsaetze', { query: { fields: UMSATZ_FELDER, filter: { id: { _in: liste.map(p => p.umsatz) } }, limit: -1 } }),
    directusPerson<ProjektRegel[]>(event, '/items/projekte', { query: { fields: REGEL_FELDER, filter: { id: { _in: [...new Set(liste.map(p => p.projekt))] } }, limit: -1 } }),
  ])
  const gebucht: string[] = []
  const fehler: string[] = []
  // ältere zuerst, damit die Belegnummern zur Reihenfolge auf dem Konto passen
  for (const p of liste.sort((a, b) => (umsaetze.find(u => u.id === a.umsatz)?.datum ?? '').localeCompare(umsaetze.find(u => u.id === b.umsatz)?.datum ?? ''))) {
    const u = umsaetze.find(x => x.id === p.umsatz)
    const projekt = projekte.find(x => x.id === p.projekt)
    if (!u || !projekt) { fehler.push(`Umsatz ${p.umsatz}: nicht gefunden`); continue }
    if (projekt.status !== 'aktiv') { fehler.push(`${projekt.name} ist beendet`); continue }
    if (u.buchung) continue
    try {
      gebucht.push((await bucheEinzahlung(event, kasse, u, projekt)).belegnummer)
    }
    catch (e) {
      fehler.push(`${u.gegenpartei ?? 'Umsatz'} (${euroText(u.betrag)}): ${(e as { statusMessage?: string }).statusMessage ?? 'Fehler'}`)
      if (gebucht.length === 0 && liste.length === 1) throw e
    }
  }
  return { ok: true, gebucht, fehler }
})
