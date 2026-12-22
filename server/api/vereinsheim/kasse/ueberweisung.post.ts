// POST /api/vereinsheim/kasse/ueberweisung – freie Überweisung ohne Auslage oder Rechnung (nur Kasse,
// mit eigenem pushTAN-Zugang), z.B. Mitgliedsbeitrag an einen Verband, Rückzahlung, Miete.
// { name, iban, betrag, zweck, kategorie, bereich?, projekt?, termin?, belege?: [Datei-IDs] }
// Legt einen Auftrag für den Bank-Dienst an; ist die Überweisung durch, bucht sie
// /api/vereinsheim/kasse/stand ins Kassenbuch (uebernimmErledigteUeberweisungen()).
import { KATEGORIEN, ibanGueltig, ibanNormal } from '#shared/utils/kasse'
import type { AuftragPosten } from '#shared/types/kasse'

export default defineEventHandler(async (event) => {
  const person = await nurKasse(event)
  const kasse = await ladeKasse(event)
  if (!kasse.bank_status || kasse.bank_status === 'nicht_eingerichtet') throw fail(409, 'bank', 'Die Bankanbindung ist noch nicht eingerichtet – bitte in der Banking-App überweisen.')
  const zugang = zugangFuer(kasse, person, 'ueberweisung')

  const body = await leseBody(event)
  const name = text(body.name, 70)
  const iban = ibanNormal(typeof body.iban === 'string' ? body.iban : '')
  const zweck = text(body.zweck, 140)
  const betrag = Math.round(Number(body.betrag) * 100) / 100
  if (!name) throw fail(400, 'name', 'Bitte angeben, an wen überwiesen wird.')
  if (!ibanGueltig(iban)) throw fail(400, 'iban', 'Diese IBAN stimmt nicht – bitte nochmal prüfen.')
  if (!(betrag > 0)) throw fail(400, 'betrag', 'Bitte einen Betrag angeben.')
  if (!zweck) throw fail(400, 'zweck', 'Bitte einen Verwendungszweck angeben.')
  if (KATEGORIEN[String(body.kategorie)]?.art !== 'ausgabe') throw fail(400, 'kategorie', 'Bitte eine Kategorie wählen.')
  // prüft Kategorie, Bereich, Projekt, Termin und Belege wie bei jeder Buchung
  const b = leseBuchung({ ...body, datum: heute(), betrag: -betrag, konto: 'bank', text: `${name}: ${zweck}`.slice(0, 200) })
  // Vier-Augen-Prinzip wie bei Auslagen: ab der Grenze nicht allein an sich selbst
  const grenze = freigabeGrenze(kasse)
  if (iban === ibanNormal(person.iban) && betrag >= grenze) throw fail(409, 'vier_augen', `Ab ${euroText(grenze)} kannst du dir nicht selbst überweisen – bitte als Auslage einreichen, dann genehmigt jemand anderes aus der Kasse.`)
  await pruefeKeineLaufende(event)

  const posten: AuftragPosten[] = [{ name, iban, betrag, zweck, frei: { kategorie: b.kategorie, bereich: b.bereich, text: b.text, projekt: b.projekt ?? null, termin: b.termin ?? null, belege: b.belege ?? [] } }]
  const auftrag = await directusPerson<{ id: number }>(event, '/items/bank_auftraege', { method: 'POST', body: { art: 'ueberweisung', status: 'offen', posten, summe: betrag, zugang } })
  return { ok: true, auftrag: auftrag.id }
})
