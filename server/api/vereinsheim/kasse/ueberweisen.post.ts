// POST /api/vereinsheim/kasse/ueberweisen { auslagen: [id…] } – genehmigte Auslagen über die
// Bankanbindung überweisen (nur Kasse). Legt einen Auftrag für den Bank-Dienst an; der schickt
// eine pushTAN an die angemeldete Person – über ihren eigenen Online-Banking-Zugang (bei mehreren
// Auslagen: eine Sammelüberweisung).
// Ist die Überweisung durch, übernimmt /api/vereinsheim/kasse/stand sie ins Kassenbuch.
export default defineEventHandler(async (event) => {
  const person = await nurKasse(event)
  const kasse = await ladeKasse(event)
  if (!kasse.bank_status || kasse.bank_status === 'nicht_eingerichtet') throw fail(409, 'bank', 'Die Bankanbindung ist noch nicht eingerichtet – bitte per GiroCode überweisen.')
  const body = await leseBody(event)
  const ids = Array.isArray(body.auslagen) ? [...new Set(body.auslagen.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 30) : []
  if (!ids.length) throw fail(400, 'auslagen', 'Bitte mindestens eine Auslage auswählen.')
  const laufend = await directusPerson<{ id: number }[]>(event, '/items/bank_auftraege', { query: { fields: 'id', filter: { art: { _eq: 'ueberweisung' }, status: { _in: ['offen', 'laeuft', 'tan'] } }, limit: 1 } })
  if (laufend.length) throw fail(409, 'laeuft', 'Es läuft schon eine Überweisung – bitte erst in der S-pushTAN-App freigeben.')

  const auslagen = await directusPerson<AuslageRoh[]>(event, '/items/auslagen', { query: { fields: AUSLAGE_FELDER, filter: { id: { _in: ids } }, limit: -1 } })
  const posten = auslagen.map((a) => {
    if (a.status !== 'genehmigt') throw fail(409, 'status', `„${a.titel}“ ist nicht genehmigt.`)
    if (a.als_spende) throw fail(409, 'spende', `„${a.titel}“ ist eine Aufwandsspende – da wird nichts überwiesen.`)
    if (a.bank_auftrag) throw fail(409, 'schon', `Für „${a.titel}“ gab es schon einen Überweisungsauftrag. Wenn er fehlgeschlagen ist: auf „per GiroCode“ ausweichen.`)
    if (!a.kontoinhaber_in || !ibanGueltig(a.iban)) throw fail(409, 'iban', `Bei „${a.titel}“ fehlen Kontoinhaber*in oder eine gültige IBAN.`)
    return { auslage: a.id, name: a.kontoinhaber_in.slice(0, 70), iban: ibanNormal(a.iban), betrag: Math.round(Number(a.betrag) * 100) / 100, zweck: `Erstattung Auslage ${a.titel}`.slice(0, 140) }
  })
  const summe = Math.round(posten.reduce((s, p) => s + p.betrag, 0) * 100) / 100
  const zugang = zugangFuer(kasse, person, 'ueberweisung')
  const auftrag = await directusPerson<{ id: number }>(event, '/items/bank_auftraege', { method: 'POST', body: { art: 'ueberweisung', status: 'offen', posten, summe, zugang } })
  for (const p of posten) await directusPerson(event, `/items/auslagen/${p.auslage}`, { method: 'PATCH', body: { bank_auftrag: auftrag.id } })
  return { ok: true, auftrag: auftrag.id, summe }
})
