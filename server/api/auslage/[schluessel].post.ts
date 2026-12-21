// POST /api/auslage/:schluessel – Auslage über einen Auslagen-Link einreichen, OHNE Konto (multipart).
// Felder: art (auslage · rechnung), titel, betrag, datum, name, email, kontoinhaber_in, iban, als_spende, spende_betrag, notiz,
// bei Rechnungen rechnungsnummer, faellig_am, verwendungszweck (kontoinhaber_in/iban = Rechnungssteller*in, Beleg Pflicht),
// website (Honeypot), turnstile + Dateien „beleg“ (im Browser verkleinert). Wer im Vereinsheim
// angemeldet ist, reicht über das Vereinsheim ein (eigene Kasse, Push) – nicht hierüber.
// Rate-Limit → Link → Honeypot → Validierung → Turnstile → Belege + Auslage (Server-Token) → Mails.
// Zurück kommt ein Geräte-Code: Nur damit sieht dieser Browser später den Stand.
import { ibanGueltig, ibanNormal } from '#shared/utils/kasse'
import { datumAusgeschrieben } from '#shared/utils/datum'

export default defineEventHandler(async (event) => {
  rateLimit(event, 'auslage-link', 8)
  const link = await ladeAuslagenLink(getRouterParam(event, 'schluessel') ?? '')

  if (!(getRequestHeader(event, 'content-type') ?? '').startsWith('multipart/form-data')) throw fail(415, 'format', 'Das Formular kam nicht richtig an. Bitte versuch es noch einmal.')
  const teile = await readMultipartFormData(event).catch(() => undefined)
  if (!teile) throw fail(400, 'format', 'Das Formular kam nicht richtig an. Bitte versuch es noch einmal.')
  const body: Record<string, string> = {}
  for (const t of teile) {
    if (t.name && !t.filename) body[t.name] = new TextDecoder().decode(t.data)
  }
  const dateien = teile.filter(t => t.name === 'beleg' && t.filename)
  if (istBot(body)) return { ok: true, code: neuerGeraetCode() }

  const rechnung = body.art === 'rechnung'
  const titel = text(body.titel, 160)
  const betrag = Math.round(Number(String(body.betrag).replace(',', '.')) * 100) / 100
  const datum = /^\d{4}-\d{2}-\d{2}$/.test(body.datum ?? '') ? body.datum! : ''
  const name = text(body.name, 120)
  const mail = email(body.email)
  const alsSpende = !rechnung && body.als_spende === 'true'
  const spendeRoh = !rechnung && body.spende_betrag ? Math.round(Number(body.spende_betrag) * 100) / 100 : 0
  const iban = ibanNormal(body.iban ?? '')
  const kontoinhaber = text(body.kontoinhaber_in, 120) || (rechnung ? '' : name)
  const rechnungsnummer = rechnung ? text(body.rechnungsnummer, 60) || null : null
  const faelligAm = rechnung && /^\d{4}-\d{2}-\d{2}$/.test(body.faellig_am ?? '') ? body.faellig_am! : null
  const verwendungszweck = rechnung ? text(body.verwendungszweck, 140) || null : null
  const notiz = typeof body.notiz === 'string' ? body.notiz.trim().slice(0, 2000) || null : null

  if (!titel) throw fail(400, 'titel', rechnung ? 'Wofür ist die Rechnung?' : 'Wofür war die Ausgabe?')
  if (!(betrag > 0 && betrag <= 10_000)) throw fail(400, 'betrag', 'Bitte einen Betrag zwischen 0,01 und 10.000 € eintragen.')
  if (!datum || datum > heute()) throw fail(400, 'datum', 'Das Datum fehlt oder liegt in der Zukunft.')
  if (!name) throw fail(400, 'name', 'Bitte gib deinen Namen an.')
  if (!mail) throw fail(400, 'email', 'Das sieht nicht nach einer E-Mail-Adresse aus.')
  if (!alsSpende && !(spendeRoh >= 0 && spendeRoh < betrag)) throw fail(400, 'spende', 'Der gespendete Teil muss kleiner als der Betrag sein.')
  if (rechnung && !kontoinhaber) throw fail(400, 'kontoinhaber_in', 'Wer hat die Rechnung gestellt?')
  if (rechnung && !ibanGueltig(iban)) throw fail(400, 'iban', 'Bitte die IBAN von der Rechnung prüfen.')
  if (rechnung && !dateien.length) throw fail(400, 'beleg', 'Bitte die Rechnung als Foto oder PDF anhängen.')
  if (!rechnung && !alsSpende && !ibanGueltig(iban)) throw fail(400, 'iban', 'Für die Erstattung brauchen wir eine gültige IBAN – oder du spendest den Betrag.')
  pruefeBelegDateien(dateien)
  await pruefeTurnstile(event, body)

  const ids = await belegeHochladenServer(dateien, `${rechnung ? 'Rechnung' : 'Auslage'} ${link.name}: ${titel}`)
  const code = neuerGeraetCode()
  const spendeBetrag = alsSpende ? null : spendeRoh || null
  await directusServer('/items/auslagen', {
    method: 'POST',
    body: {
      titel, betrag, datum, termin: link.termin, projekt: link.projekt, link: link.id,
      einreicher_name: name, einreicher_email: mail, geraet_hash: geraetHash(code),
      kontoinhaber_in: alsSpende ? null : kontoinhaber, iban: alsSpende ? null : iban,
      als_spende: alsSpende, spende_betrag: spendeBetrag, notiz,
      ...(rechnung ? { art: 'rechnung', rechnungsnummer, faellig_am: faelligAm, verwendungszweck } : {}),
      // Ausführliche Form: bei einer Liste „bereinigt“ Directus bestehende Verknüpfungen (der Server darf dort nur anlegen)
      belege: { create: ids.map(id => ({ directus_files_id: id })), update: [], delete: [] },
    },
  })

  if (rechnung) {
    await Promise.all([
      mailAnVerein(`Neue Rechnung über „${link.name}“: ${titel}`, `${name} hat über den Auslagen-Link „${link.name}“ eine Rechnung zum Bezahlen eingereicht: „${titel}“ von ${kontoinhaber}, ${euroText(betrag)}${faelligAm ? `, zahlbar bis ${datumAusgeschrieben(faelligAm)}` : ''}.\n\n[Zur Kasse](${mailBasis()}/vereinsheim/kassenbuch?reiter=auslagen)`, mail),
      sendeMailStill({
        an: mail,
        betreff: `Deine Rechnung ist angekommen: ${titel}`,
        rubrik: 'Rechnung',
        text: `Hallo ${name},\n\ndanke, dass du dich für „${link.name}“ darum kümmerst! Die Rechnung ist bei uns angekommen:\n\n**${titel}** · ${kontoinhaber} · ${euroText(betrag)}${faelligAm ? ` · zahlbar bis ${datumAusgeschrieben(faelligAm)}` : ''}\n\nJemand aus der Kasse schaut bald drüber und überweist sie direkt. Sobald sie bezahlt ist, bekommst du wieder eine Mail.\n\nFragen? Antworte einfach auf diese Mail.`,
      }),
    ])
    setResponseStatus(event, 201)
    return { ok: true, code }
  }

  const spendeText = alsSpende ? ' (als Spende)' : spendeBetrag ? ` (davon ${euroText(spendeBetrag)} als Spende)` : ''
  await Promise.all([
    mailAnVerein(`Neue Auslage über „${link.name}“: ${titel}`, `${name} hat über den Auslagen-Link „${link.name}“ eine Auslage eingereicht: „${titel}“, ${euroText(betrag)}${spendeText}${ids.length ? '' : ' – ohne Beleg'}.\n\n[Zur Kasse](${mailBasis()}/vereinsheim/kassenbuch?reiter=auslagen)`, mail),
    sendeMailStill({
      an: mail,
      betreff: `Deine Auslage ist angekommen: ${titel}`,
      rubrik: 'Auslage',
      text: `Hallo ${name},\n\ndanke, dass du für „${link.name}“ Geld ausgelegt hast! Deine Auslage ist bei uns angekommen:\n\n**${titel}** · ${euroText(betrag)}${spendeText} · gekauft am ${datumAusgeschrieben(datum)}\n\nJemand aus der Kasse schaut bald drüber. Sobald sie genehmigt und ${alsSpende ? 'als Spende verbucht' : 'überwiesen'} ist, bekommst du wieder eine Mail.\n\nFragen? Antworte einfach auf diese Mail.`,
    }),
  ])
  setResponseStatus(event, 201)
  return { ok: true, code }
})
