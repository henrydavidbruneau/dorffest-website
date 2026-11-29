// POST /api/vereinsheim/post/senden – Mail aus dem Vereinsheim schicken (nur Vorstand)
// { an, cc?, betreff, text, antwortAuf?, weiterleitenVon? } – an/cc = Liste oder kommagetrennt (z.B. „Allen antworten“)
// antwortAuf = UID im Eingang (für Verlauf + „beantwortet“)
// weiterleitenVon = { ordner, uid, anhaenge: [nr…] } – diese Anhänge der Originalmail gehen mit
// Mit Anhängen kommt die Anfrage als multipart/form-data: Feld „daten“ (JSON wie oben) + Dateien „anhang“.
// Netlify nimmt höchstens ~6 MB je Anfrage – hochgeladene Anhänge zusammen also bis ca. 4 MB.
import type { MultiPartData } from 'h3'

const HOCHLADEN_GRENZE = 4_200_000
const MAX_ANHAENGE = 10

const dateiname = (name: string) => name.replace(/[\r\n"\\/]+/g, '_').trim().slice(0, 120) || 'anhang'

export default defineEventHandler(async (event) => {
  rateLimit(event, 'vereinsheim-post', 30, 60 * 60 * 1000)
  if (!(await istVorstand(event))) throw fail(403, 'rechte', 'Senden darf nur der Vorstand.')

  let body: Record<string, unknown>
  let dateien: MultiPartData[] = []
  if ((getRequestHeader(event, 'content-type') ?? '').startsWith('multipart/form-data')) {
    const teile = (await readMultipartFormData(event)) ?? []
    const daten = teile.find(t => t.name === 'daten' && !t.filename)
    try {
      body = JSON.parse(daten?.data.toString('utf8') ?? '{}')
    }
    catch {
      throw fail(400, 'daten', 'Die Mail kam unvollständig an.')
    }
    dateien = teile.filter(t => t.name === 'anhang' && t.filename)
  }
  else body = await leseBody(event)

  // Adressliste aus Array oder „a@b.de, c@d.de“; leere Einträge weg, ungültige werden zu ''
  const liste = (wert: unknown) => (Array.isArray(wert) ? wert : typeof wert === 'string' ? wert.split(/[,;\s]+/) : [])
    .filter(a => typeof a === 'string' && a.trim())
    .map(email)
  const an = liste(body.an)
  const betreff = text(body.betreff, 200)
  const inhalt = typeof body.text === 'string' ? body.text.replace(/\r\n?/g, '\n').trim().slice(0, 50_000) : ''
  const antwortAuf = Number(body.antwortAuf) || undefined
  const cc = liste(body.cc)
  if (!an.length) throw fail(400, 'an', 'Bitte mindestens eine Empfänger-Adresse eingeben.')
  if (an.some(a => !a)) throw fail(400, 'an', 'Eine Adresse unter „An“ sieht nicht richtig aus.')
  if (an.length > 20) throw fail(400, 'an', 'Höchstens 20 Adressen unter „An“.')
  if (cc.some(a => !a)) throw fail(400, 'cc', 'Eine Adresse unter „Kopie an“ sieht nicht richtig aus.')
  if (cc.length > 20) throw fail(400, 'cc', 'Höchstens 20 Adressen unter „Kopie an“.')
  if (!betreff) throw fail(400, 'betreff', 'Bitte einen Betreff eingeben.')
  if (!inhalt) throw fail(400, 'text', 'Die Mail ist noch leer.')

  // hochgeladene Anhänge
  if (dateien.length > MAX_ANHAENGE) throw fail(400, 'anhang', `Höchstens ${MAX_ANHAENGE} Anhänge.`)
  if (dateien.reduce((s, d) => s + d.data.length, 0) > HOCHLADEN_GRENZE) throw fail(413, 'anhang', 'Die Anhänge sind zusammen zu groß (höchstens ca. 4 MB). Größere Dateien bitte übers Webmail schicken.')
  const anhaenge = dateien.map(d => ({ name: dateiname(d.filename!), typ: d.type || 'application/octet-stream', inhalt: d.data }))

  // Anhänge der weitergeleiteten Mail (holt der Server selbst aus dem Postfach)
  const weiter = body.weiterleitenVon as { ordner?: unknown, uid?: unknown, anhaenge?: unknown } | undefined
  if (weiter && Array.isArray(weiter.anhaenge) && weiter.anhaenge.length) {
    const ordner = weiter.ordner === 'gesendet' ? 'gesendet' : 'eingang'
    const uid = Number(weiter.uid)
    const nrs = [...new Set(weiter.anhaenge.map(Number).filter(n => Number.isInteger(n) && n >= 0))].slice(0, MAX_ANHAENGE)
    if (uid > 0 && nrs.length) anhaenge.push(...(await ladeAnhaenge(ordner, uid, nrs)).map(a => ({ ...a, name: dateiname(a.name) })))
  }
  if (anhaenge.length > MAX_ANHAENGE) throw fail(400, 'anhang', `Höchstens ${MAX_ANHAENGE} Anhänge.`)
  if (anhaenge.reduce((s, a) => s + a.inhalt.length, 0) > SENDE_ANHANG_GRENZE) throw fail(413, 'anhang', 'Die Anhänge sind zusammen zu groß (höchstens 10 MB). Bitte übers Webmail schicken.')

  return { ok: true, ...(await sendePost({ an, cc, betreff, text: inhalt, antwortAuf, anhaenge })) }
})
