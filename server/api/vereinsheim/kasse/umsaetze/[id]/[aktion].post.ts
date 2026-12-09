// POST /api/vereinsheim/kasse/umsaetze/:id/zuordnen|loesen|ignorieren|zurueckholen (nur Kasse)
// zuordnen { buchungen: [id…] } (oder { buchung }) – vorhandene Bank-Buchungen, deren Summe genau dem
//   Umsatz entspricht (z.B. vier Auslagen, die als eine Überweisung rausgingen)
// loesen { loeschen? } – Zuordnung aufheben, der Umsatz ist wieder offen; mit loeschen: true werden die
//   Buchungen auch gelöscht (außer Auslagen-Buchungen u.ä., siehe nichtLoeschbar – die bleiben, nur getrennt)
// ignorieren – braucht keine Buchung (erledigt ohne Buchung) · zurueckholen – wieder offen
interface Umsatz { id: number, betrag: string, buchung: number | null }
interface BuchungKurz { id: number, belegnummer: string, betrag: string, konto: string, bank_umsatz: number | null, storniert: boolean | null }

export default defineEventHandler(async (event) => {
  await nurKasse(event)
  const id = Number(getRouterParam(event, 'id'))
  const aktion = getRouterParam(event, 'aktion')
  const u = await directusPerson<Umsatz>(event, `/items/bank_umsaetze/${id}`, { query: { fields: 'id,betrag,buchung' } })

  if (aktion === 'ignorieren') {
    if (u.buchung) throw fail(409, 'gebucht', 'Dieser Umsatz ist schon gebucht.')
    await directusPerson(event, `/items/bank_umsaetze/${id}`, { method: 'PATCH', body: { ignoriert: true } })
    return { ok: true }
  }
  if (aktion === 'zurueckholen') {
    await directusPerson(event, `/items/bank_umsaetze/${id}`, { method: 'PATCH', body: { ignoriert: false } })
    return { ok: true }
  }
  if (aktion === 'loesen') {
    const kasse = (await leseBody(event)).loeschen === true ? await ladeKasse(event) : null
    const geloescht: string[] = []
    const behalten: string[] = []
    const buchungen = await directusPerson<BuchungLoeschbar[]>(event, '/items/buchungen', { query: { fields: LOESCHBAR_FELDER, filter: { bank_umsatz: { _eq: id } }, limit: -1 } })
    for (const b of buchungen) {
      await directusPerson(event, `/items/buchungen/${b.id}`, { method: 'PATCH', body: { bank_umsatz: null } })
      if (!kasse) continue
      if (nichtLoeschbar(b, kasse)) {
        behalten.push(b.belegnummer)
        continue
      }
      await loescheBuchung(event, kasse, { ...b, bank_umsatz: null })
      geloescht.push(b.belegnummer)
    }
    await directusPerson(event, `/items/bank_umsaetze/${id}`, { method: 'PATCH', body: { buchung: null } })
    return { ok: true, geloescht, behalten }
  }
  if (aktion !== 'zuordnen') throw fail(404, 'aktion', 'Nicht gefunden')
  if (u.buchung) throw fail(409, 'gebucht', 'Dieser Umsatz ist schon gebucht.')

  const body = await leseBody(event)
  const ids = [...new Set((Array.isArray(body.buchungen) ? body.buchungen : [body.buchung]).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 50)
  if (!ids.length) throw fail(400, 'buchungen', 'Bitte mindestens eine Buchung wählen.')
  const buchungen = await directusPerson<BuchungKurz[]>(event, '/items/buchungen', { query: { fields: 'id,belegnummer,betrag,konto,bank_umsatz,storniert', filter: { id: { _in: ids } }, limit: -1 } })
  if (buchungen.length !== ids.length) throw fail(404, 'buchungen', 'Eine der Buchungen gibt es nicht.')
  for (const b of buchungen) {
    if (b.konto !== 'bank') throw fail(409, 'konto', `${b.belegnummer}: nur Buchungen auf dem Bankkonto passen zu einem Kontoumsatz.`)
    if (b.bank_umsatz) throw fail(409, 'schon', `${b.belegnummer} hat schon einen Kontoumsatz.`)
    if (b.storniert) throw fail(409, 'storniert', `${b.belegnummer} ist storniert.`)
  }
  const cent = (w: string | number) => Math.round(Number(w) * 100)
  const summe = buchungen.reduce((s, b) => s + cent(b.betrag), 0)
  if (summe !== cent(u.betrag)) throw fail(409, 'betrag', `Die Summe der Buchungen (${euroText(summe / 100)}) passt nicht zum Umsatz (${euroText(u.betrag)}).`)
  for (const b of buchungen) await directusPerson(event, `/items/buchungen/${b.id}`, { method: 'PATCH', body: { bank_umsatz: id } })
  // `buchung` am Umsatz = Merker „erledigt“ (erste Buchung); alle hängen über buchungen.bank_umsatz dran
  await directusPerson(event, `/items/bank_umsaetze/${id}`, { method: 'PATCH', body: { buchung: buchungen[0]!.id, ignoriert: false } })
  return { ok: true, anzahl: buchungen.length }
})
