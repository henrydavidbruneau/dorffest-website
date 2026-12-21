// POST /api/projekte/auslagen – Auslage aus dem System eines Projekts einreichen (z.B. DPAT-Hinterzimmer)
// Authorization: Bearer <Projektschlüssel> · multipart/form-data: Feld „daten“ (JSON) + Dateien „beleg“
// daten: { extern_id, titel, betrag, datum, name, email?, kontoinhaber_in?, iban?, als_spende?, spende_betrag?, notiz?, freigegeben_von? }
// spende_betrag = Teilspende in € (größer 0, kleiner betrag): Rest wird erstattet, der Teil als Aufwandsspende verbucht.
// Gleiche extern_id nochmal = keine zweite Auslage, Antwort mit der vorhandenen (sicher bei Wiederholungen).
// Belege: JPG/PNG/WebP/PDF, zusammen bis ca. 4 MB (Netlify). Anleitung: docs/projekt-schnittstelle.md
export default defineEventHandler(async (event) => {
  const projekt = await projektAusSchluessel(event)
  if (!(getRequestHeader(event, 'content-type') ?? '').startsWith('multipart/form-data')) throw fail(415, 'format', 'Bitte als multipart/form-data schicken (Feld „daten“ + Dateien „beleg“).')
  const teile = (await readMultipartFormData(event)) ?? []
  let d: Record<string, unknown>
  try {
    d = JSON.parse(teile.find(t => t.name === 'daten' && !t.filename)?.data.toString('utf8') ?? '')
  }
  catch {
    throw fail(400, 'daten', 'Feld „daten“ fehlt oder ist kein JSON.')
  }
  const dateien = teile.filter(t => t.name === 'beleg' && t.filename)

  const extern_id = typeof d.extern_id === 'string' && /^[\w.:-]{1,64}$/.test(d.extern_id) ? d.extern_id : ''
  if (!extern_id) throw fail(400, 'extern_id', 'extern_id fehlt (1–64 Zeichen: a–z, 0–9, . _ : -).')
  const [schon] = await directusServer<{ id: number, status: string }[]>('/items/auslagen', { query: { fields: 'id,status', filter: { projekt: { _eq: projekt.id }, extern_id: { _eq: extern_id } }, limit: 1 } })
  if (schon) return { ok: true, id: schon.id, status: schon.status, schonDa: true }

  const titel = text(d.titel, 160)
  const betrag = Math.round(Number(d.betrag) * 100) / 100
  const datum = typeof d.datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.datum) ? d.datum : ''
  const name = text(d.name, 120)
  const mail = d.email ? email(d.email) : ''
  const alsSpende = d.als_spende === true
  const spendeRoh = d.spende_betrag == null || d.spende_betrag === '' ? 0 : Math.round(Number(d.spende_betrag) * 100) / 100
  const iban = ibanNormal(typeof d.iban === 'string' ? d.iban : '')
  const kontoinhaber = text(d.kontoinhaber_in, 120) || name
  if (!titel) throw fail(400, 'titel', 'titel fehlt.')
  if (!(betrag > 0 && betrag <= 10_000)) throw fail(400, 'betrag', 'betrag muss zwischen 0,01 und 10.000 liegen.')
  if (!datum || datum > new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) throw fail(400, 'datum', 'datum fehlt oder liegt in der Zukunft (JJJJ-MM-TT).')
  if (!name) throw fail(400, 'name', 'name (wer eingereicht hat) fehlt.')
  if (d.email && !mail) throw fail(400, 'email', 'email sieht nicht richtig aus.')
  if (!alsSpende && !(spendeRoh >= 0 && spendeRoh < betrag)) throw fail(400, 'spende_betrag', 'spende_betrag muss zwischen 0 und dem Betrag liegen (alles spenden: als_spende: true).')
  const spendeBetrag = alsSpende ? null : spendeRoh || null
  if (!alsSpende && !ibanGueltig(iban)) throw fail(400, 'iban', 'Für die Erstattung braucht es eine gültige IBAN (oder als_spende: true).')
  pruefeBelegDateien(dateien)

  const ids = await belegeHochladenServer(dateien, `${projekt.name}: ${titel}`)
  await directusServer('/items/auslagen', {
    method: 'POST',
    body: {
      titel, betrag, datum, projekt: projekt.id, extern_id, einreicher_name: name, einreicher_email: mail || null,
      kontoinhaber_in: alsSpende ? null : kontoinhaber, iban: alsSpende ? null : iban, als_spende: alsSpende, spende_betrag: spendeBetrag,
      notiz: typeof d.notiz === 'string' ? d.notiz.trim().slice(0, 2000) || null : null,
      projekt_freigabe: text(d.freigegeben_von, 160) || null,
      // Ausführliche Form statt Liste: Bei einer Liste „bereinigt" Directus zusätzlich bestehende
      // Verknüpfungen (Lesen + Ändern auf auslagen_belege) – der Server darf dort nur anlegen.
      belege: { create: ids.map(id => ({ directus_files_id: id })), update: [], delete: [] },
    },
  })
  // Anlegen liefert ohne vollständiges Leserecht nichts zurück → ID nachschlagen
  const [neu] = await directusServer<{ id: number, status: string }[]>('/items/auslagen', { query: { fields: 'id,status', filter: { projekt: { _eq: projekt.id }, extern_id: { _eq: extern_id } }, limit: 1 } })
  await mailAnVerein(`Neue Auslage aus ${projekt.name}: ${titel}`, `${name} hat über ${projekt.name} eine Auslage eingereicht: „${titel}“, ${euroText(betrag)}${alsSpende ? ' (als Spende)' : spendeBetrag ? ` (davon ${euroText(spendeBetrag)} als Spende)` : ''}${d.freigegeben_von ? `, im Projekt freigegeben von ${text(d.freigegeben_von, 160)}` : ''}.\n\n[Zur Kasse](${mailBasis()}/vereinsheim/kassenbuch?reiter=auslagen)`)
  setResponseStatus(event, 201)
  return { ok: true, id: neu?.id ?? null, status: neu?.status ?? 'eingereicht', schonDa: false }
})
