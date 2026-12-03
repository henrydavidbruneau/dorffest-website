// GET /api/vereinsheim/kasse/stand – Überblick für die Kasse: Kontostand (Bank-Dienst und laut
// Kassenbuch), Barkasse, offene Auslagen, Kontoumsätze ohne Buchung, laufende Bank-Aufträge.
// Übernimmt nebenbei Überweisungen, die der Bank-Dienst inzwischen erledigt hat, ins Kassenbuch.
export default defineEventHandler(async (event) => {
  const person = await nurKasse(event)
  const kasse = await ladeKasse(event)
  const uebernommen = await uebernimmErledigteUeberweisungen(event, kasse, person.id).catch((e) => {
    console.error('[kasse] Überweisungen übernehmen', e?.data ?? e)
    return 0
  })
  const [buchungen, auslagen, umsaetze, auftraege] = await Promise.all([
    directusPerson<{ betrag: string, konto: string }[]>(event, '/items/buchungen', { query: { fields: 'betrag,konto', limit: -1 } }),
    directusPerson<{ betrag: string, status: string }[]>(event, '/items/auslagen', { query: { fields: 'betrag,status', filter: { status: { _in: ['eingereicht', 'genehmigt'] } }, limit: -1 } }),
    directusPerson<{ id: number }[]>(event, '/items/bank_umsaetze', { query: { fields: 'id', filter: { _and: [{ buchung: { _null: true } }, { ignoriert: { _neq: true } }] }, limit: -1 } }),
    directusPerson<{ id: number, art: string, status: string, meldung: string | null, summe: string | null, date_created: string }[]>(event, '/items/bank_auftraege', {
      query: { fields: 'id,art,status,meldung,summe,zugang,date_created', filter: { _or: [{ status: { _in: ['offen', 'laeuft', 'tan'] } }, { _and: [{ status: { _eq: 'fehler' } }, { date_created: { _gte: '$NOW(-1 day)' } }] }] }, sort: '-date_created', limit: 10 },
    }),
  ])
  kasse.bank_zugaenge = await mitProfilnamen(event, kasse.bank_zugaenge)
  const saldo = (konto: string) => Math.round(buchungen.filter(b => b.konto === konto).reduce((s, b) => s + Number(b.betrag), 0) * 100) / 100
  return {
    kasse,
    bank: saldo('bank'),
    bar: saldo('bar'),
    offeneAuslagen: { anzahl: auslagen.length, summe: auslagen.reduce((s, a) => s + Number(a.betrag), 0), zuGenehmigen: auslagen.filter(a => a.status === 'eingereicht').length },
    umsaetzeOffen: umsaetze.length,
    auftraege,
    uebernommen,
  }
})
