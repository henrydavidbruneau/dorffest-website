// POST /api/vereinsheim/kasse/auslagen/:id/genehmigen|ablehnen|ausgezahlt|gespendet (nur Kasse)
// genehmigen { kategorie, bereich?, projekt? } – ab `kasse.freigabe_ab` nicht durch die einreichende Person;
//   projekt = Projekt-ID oder null (Verein allgemein), fehlt es, bleibt die Zuordnung wie eingereicht
// ablehnen { grund? } · ausgezahlt { konto: bank|bar, datum? } (von Hand eingetragen: schon überwiesen oder bar;
//   ist die Bankanbindung in Betrieb, nur mit eigenem pushTAN-Zugang – Standard ist dann /kasse/ueberweisen)
// gespendet { datum? } – Aufwandsspende: Ausgabe + Spende ohne Geldfluss
// Teilspende (spende_betrag): „ausgezahlt“ – erstattet wird nur der Rest, der Teil wird als Spende gebucht
// Rechnungen (art = rechnung) laufen genauso; „ausgezahlt“ heißt dort: an die Rechnungsstellerin bezahlt.
// Die einreichende Person bekommt jeweils Bescheid (Push, Mail oder Ping ans Projekt, meldeAuslage()).
import { KATEGORIEN, BEREICHE, istRechnung, type Bereich } from '#shared/utils/kasse'

export default defineEventHandler(async (event) => {
  const person = await nurKasse(event)
  const id = Number(getRouterParam(event, 'id'))
  const aktion = getRouterParam(event, 'aktion')
  if (!['genehmigen', 'ablehnen', 'ausgezahlt', 'gespendet'].includes(aktion ?? '')) throw fail(404, 'aktion', 'Nicht gefunden')
  const body = await leseBody(event)
  const kasse = await ladeKasse(event)
  const a = await directusPerson<AuslageRoh>(event, `/items/auslagen/${id}`, { query: { fields: AUSLAGE_FELDER } })
  const betrag = Number(a.betrag)
  const erstattet = erstattung(a)
  const spende = spendeTeil(a)
  const davonSpende = spende > 0 && !a.als_spende ? ` – ${euroText(spende)} spendest du, danke!` : ''
  // Mitglied: Push aufs Handy · Projekt-Schnittstelle: Ping an das Projekt · Auslagen-Link ohne Konto: Mail
  const push = (titel: string, text: string) => meldeAuslage(a, titel, text)
  const rechnung = istRechnung(a)
  const art = rechnung ? 'Rechnung' : 'Auslage'

  if (aktion === 'genehmigen') {
    if (a.status !== 'eingereicht') throw fail(409, 'status', `Diese ${art} ist schon bearbeitet.`)
    const kategorie = String(body.kategorie ?? '')
    if (!KATEGORIEN[kategorie] || KATEGORIEN[kategorie].art !== 'ausgabe') throw fail(400, 'kategorie', 'Bitte eine Kategorie wählen.')
    const bereich = String(body.bereich || KATEGORIEN[kategorie].bereich) as Bereich
    if (!(bereich in BEREICHE)) throw fail(400, 'bereich', 'Bitte einen Bereich wählen.')
    const grenze = freigabeGrenze(kasse)
    if (a.user_created === person.id && betrag >= grenze) throw fail(409, 'vier_augen', `Ab ${euroText(grenze)} muss jemand anderes aus der Kasse deine eigene ${art} genehmigen.`)
    // Projekt beim Prüfen setzen/korrigieren (z.B. vergessen beim Einreichen)
    let projekt: number | null | undefined
    if ('projekt' in body) {
      projekt = body.projekt === null || body.projekt === '' ? null : Number(body.projekt)
      if (projekt !== null && !(Number.isInteger(projekt) && projekt > 0)) throw fail(400, 'projekt', 'Unbekanntes Projekt.')
      if (projekt !== null && projekt !== a.projekt) {
        const p = await directusPerson<{ status: string }>(event, `/items/projekte/${projekt}`, { query: { fields: 'status' } })
        if (p.status !== 'aktiv') throw fail(409, 'projekt', 'Dieses Projekt ist beendet.')
      }
    }
    await directusPerson(event, `/items/auslagen/${id}`, { method: 'PATCH', body: { status: 'genehmigt', kategorie, bereich, ...(projekt !== undefined ? { projekt } : {}), genehmigt_von: person.id, genehmigt_am: new Date().toISOString() } })
    if (rechnung) await push('Rechnung genehmigt', `„${a.titel}“ (${euroText(betrag)}) ist genehmigt – die Kasse bezahlt sie${a.faellig_am ? ` bis ${datumLang(a.faellig_am)}` : ' bald'}.`)
    else await push('Auslage genehmigt', a.als_spende ? `„${a.titel}“ ist genehmigt – danke für deine Spende!` : `„${a.titel}“ (${euroText(erstattet)}) ist genehmigt und wird bald überwiesen${davonSpende || '.'}`)
    return { ok: true }
  }

  if (aktion === 'ablehnen') {
    if (a.status !== 'eingereicht' && a.status !== 'genehmigt') throw fail(409, 'status', `Diese ${art} ist schon abgeschlossen.`)
    if (a.bank_auftrag) throw fail(409, 'bank', `Für diese ${art} läuft eine Überweisung.`)
    const grund = typeof body.grund === 'string' ? body.grund.trim().slice(0, 1000) || null : null
    await directusPerson(event, `/items/auslagen/${id}`, { method: 'PATCH', body: { status: 'abgelehnt', grund } })
    await push(`${art} abgelehnt`, `„${a.titel}“ wurde abgelehnt${grund ? `: ${grund}` : '.'}`)
    return { ok: true }
  }

  // ausgezahlt / gespendet
  if (a.status !== 'genehmigt') throw fail(409, 'status', 'Erst genehmigen, dann auszahlen.')
  if (aktion === 'gespendet' && rechnung) throw fail(409, 'spende', 'Eine Rechnung kann nicht gespendet werden.')
  if (aktion === 'gespendet' && !a.als_spende) throw fail(409, 'spende', 'Diese Auslage soll erstattet werden, nicht gespendet.')
  if (aktion === 'ausgezahlt' && a.als_spende) throw fail(409, 'spende', 'Das ist eine Aufwandsspende – bitte „gespendet“ wählen.')
  // Geld fließt nur über Leute mit eigenem pushTAN-Zugang (Aufwandsspenden ohne Geldfluss darf die ganze Kasse buchen)
  if (aktion === 'ausgezahlt') pruefeAuszahlRecht(kasse, person)
  if (a.bank_auftrag) {
    const auftrag = await directusPerson<{ status: string }>(event, `/items/bank_auftraege/${a.bank_auftrag}`, { query: { fields: 'status' } }).catch(() => null)
    if (auftrag && ['offen', 'laeuft', 'tan', 'erledigt'].includes(auftrag.status)) throw fail(409, 'bank', `Für diese ${art} läuft schon eine Überweisung über die Bank.`)
  }
  const konto = body.konto === 'bar' ? 'bar' : 'bank'
  const datum = typeof body.datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.datum) ? body.datum : heute()
  const buchung = await verbucheAuslage(event, kasse, a, { konto, datum, von: person.id })
  if (rechnung) await push('Rechnung bezahlt', `„${a.titel}“ (${euroText(betrag)}) ist ${konto === 'bar' ? 'bar bezahlt' : `an ${a.kontoinhaber_in ?? 'die Rechnungsstellerin'} überwiesen`}.`)
  else if (aktion === 'gespendet') await push('Danke für deine Spende!', `„${a.titel}“ ist als Aufwandsspende verbucht. Die Zuwendungsbestätigung kommt vom Verein.`)
  else await push(konto === 'bar' ? 'Auslage bar erstattet' : 'Geld ist unterwegs', `„${a.titel}“ (${euroText(erstattet)}) ist ${konto === 'bar' ? 'bar erstattet' : 'an dich überwiesen'}${davonSpende || '.'}`)
  return { ok: true, belegnummer: buchung.belegnummer }
})
