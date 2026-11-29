// POST /api/vereinsheim/kasse/umsaetze/:id/zuordnen|ignorieren|zurueckholen (nur Vorstand)
// zuordnen { buchung } – vorhandene Bank-Buchung mit gleichem Betrag (z.B. ausgezahlte Auslage)
// ignorieren – braucht keine Buchung · zurueckholen – wieder in die Liste „offen“
interface Umsatz { id: number, betrag: string, buchung: number | null }

export default defineEventHandler(async (event) => {
  await nurVorstand(event)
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
  if (aktion !== 'zuordnen') throw fail(404, 'aktion', 'Nicht gefunden')
  if (u.buchung) throw fail(409, 'gebucht', 'Dieser Umsatz ist schon gebucht.')
  const buchungId = Number((await leseBody(event)).buchung)
  const b = await directusPerson<{ id: number, betrag: string, konto: string, bank_umsatz: number | null, storniert: boolean | null }>(event, `/items/buchungen/${buchungId}`, { query: { fields: 'id,betrag,konto,bank_umsatz,storniert' } })
  if (b.konto !== 'bank') throw fail(409, 'konto', 'Nur Buchungen auf dem Bankkonto passen zu einem Kontoumsatz.')
  if (b.bank_umsatz) throw fail(409, 'schon', 'Diese Buchung hat schon einen Kontoumsatz.')
  if (b.storniert) throw fail(409, 'storniert', 'Diese Buchung ist storniert.')
  if (Math.abs(Number(b.betrag) - Number(u.betrag)) > 0.004) throw fail(409, 'betrag', 'Die Beträge passen nicht zusammen.')
  await directusPerson(event, `/items/buchungen/${b.id}`, { method: 'PATCH', body: { bank_umsatz: id } })
  await directusPerson(event, `/items/bank_umsaetze/${id}`, { method: 'PATCH', body: { buchung: b.id, ignoriert: false } })
  return { ok: true }
})
