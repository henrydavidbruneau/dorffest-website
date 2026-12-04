// POST /api/vereinsheim/kasse/buchungen/:id/storno { grund } – Buchung aufheben (nur Kasse)
// Nichts wird gelöscht: Es entsteht eine Gegenbuchung mit umgekehrtem Betrag und heutigem Datum.
// Ein zugeordneter Kontoumsatz wird wieder frei (zum neu Buchen) – bei Sammelzuordnung samt der anderen Buchungen.
interface BuchungRoh { id: number, belegnummer: string, betrag: string, konto: 'bank' | 'bar' | 'ohne', kategorie: string, bereich: 'ideell', text: string, gegenpartei: string | null, termin: number | null, mitglied: number | null, auslage: number | null, bank_umsatz: number | null, storno_von: number | null, storniert: boolean | null }

export default defineEventHandler(async (event) => {
  await nurKasse(event)
  const id = Number(getRouterParam(event, 'id'))
  const body = await leseBody(event)
  const grund = text(body.grund, 150)
  if (!grund) throw fail(400, 'grund', 'Bitte kurz sagen, warum storniert wird.')
  const b = await directusPerson<BuchungRoh>(event, `/items/buchungen/${id}`, { query: { fields: 'id,belegnummer,betrag,konto,kategorie,bereich,text,gegenpartei,termin,mitglied,auslage,bank_umsatz,storno_von,storniert' } })
  if (b.storniert) throw fail(409, 'storniert', 'Diese Buchung ist schon storniert.')
  if (b.storno_von) throw fail(409, 'storno', 'Eine Stornobuchung lässt sich nicht stornieren – bitte neu buchen.')
  const kasse = await ladeKasse(event)
  const storno = await bucheBuchung(event, kasse, {
    datum: heute(), betrag: -Number(b.betrag), konto: b.konto, kategorie: b.kategorie, bereich: b.bereich,
    text: `Storno ${b.belegnummer}: ${grund}`.slice(0, 200), gegenpartei: b.gegenpartei, termin: b.termin, mitglied: b.mitglied, auslage: b.auslage, storno_von: b.id,
  })
  await directusPerson(event, `/items/buchungen/${id}`, { method: 'PATCH', body: { storniert: true } })
  if (b.bank_umsatz) {
    // Umsatz wieder offen; hingen mehrere Buchungen dran (Sammelzuordnung), lösen sich alle
    const andere = await directusPerson<{ id: number }[]>(event, '/items/buchungen', { query: { fields: 'id', filter: { _and: [{ bank_umsatz: { _eq: b.bank_umsatz } }, { id: { _neq: id } }] }, limit: -1 } })
    for (const x of andere) await directusPerson(event, `/items/buchungen/${x.id}`, { method: 'PATCH', body: { bank_umsatz: null } })
    await directusPerson(event, `/items/bank_umsaetze/${b.bank_umsatz}`, { method: 'PATCH', body: { buchung: null } })
  }
  return { ok: true, belegnummer: storno.belegnummer }
})
