// Projekte in Trägerschaft des Vereins (z.B. DPAT): eigene Töpfe in der Kasse und eine Schnittstelle,
// über die das System des Projekts (z.B. das DPAT-Hinterzimmer) Auslagen einreicht und ihren Status
// abfragt. Anmeldung mit dem Projektschlüssel (Bearer); in Directus liegt nur sein sha256.
// Anleitung für die Gegenseite: docs/projekt-schnittstelle.md
import { createHash, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'

export interface ProjektRoh {
  id: number
  name: string
  slug: string
  status: string
  webhook_url: string | null
}

export const schluesselHash = (schluessel: string) => createHash('sha256').update(schluessel, 'utf8').digest('hex')

/** Neuer Projektschlüssel: „rz_<slug>_<zufall>“ (der Präfix hilft beim Erkennen, z.B. in Logs) */
export const neuerSchluessel = (slug: string) => `rz_${slug.replace(/[^a-z0-9]/g, '').slice(0, 12)}_${randomBytes(24).toString('base64url')}`

/** Projekt zum Bearer-Schlüssel der Anfrage; sonst 401 */
export async function projektAusSchluessel(event: H3Event): Promise<ProjektRoh> {
  rateLimit(event, 'projekt-api', 120, 60 * 60 * 1000)
  const kopf = getRequestHeader(event, 'authorization') ?? ''
  const schluessel = kopf.match(/^Bearer\s+(rz_[\w-]{20,120})$/)?.[1]
  if (!schluessel) throw fail(401, 'schluessel', 'Projektschlüssel fehlt (Authorization: Bearer rz_…).')
  const [projekt] = await directusServer<ProjektRoh[]>('/items/projekte', {
    query: { fields: 'id,name,slug,status,webhook_url', filter: { api_schluessel_hash: { _eq: schluesselHash(schluessel) } }, limit: 1 },
  })
  if (!projekt) throw fail(401, 'schluessel', 'Unbekannter Projektschlüssel.')
  if (projekt.status !== 'aktiv') throw fail(403, 'beendet', `Das Projekt „${projekt.name}“ ist beendet – keine neuen Einreichungen.`)
  return projekt
}

/**
 * Dem System des Projekts Bescheid geben, dass sich bei einer Auslage etwas getan hat. Der Ping
 * enthält nur Kennungen – den Stand holt die Gegenseite mit ihrem Schlüssel (GET /api/projekte/auslagen).
 * So braucht es keine Signatur, und ein gefälschter Ping richtet nichts an.
 */
export async function projektPing(auslageId: number) {
  try {
    const [a] = await directusServer<{ id: number, extern_id: string | null, status: string, projekt: { webhook_url: string | null } | null }[]>('/items/auslagen', {
      query: { fields: 'id,extern_id,status,projekt.webhook_url', filter: { id: { _eq: auslageId }, projekt: { _nnull: true } }, limit: 1 },
    })
    const url = a?.projekt?.webhook_url
    if (!a || !url || !/^https:\/\//.test(url)) return
    await $fetch(url, { method: 'POST', body: { art: 'auslage', id: a.id, extern_id: a.extern_id, status: a.status }, timeout: 5000 })
  }
  catch (e) {
    console.error('[projekt] Ping', auslageId, (e as Error)?.message ?? e)
  }
}

/** Belegordner-ID (für Uploads mit dem Server-Token), einmal je Funktions-Instanz gesucht */
let belegOrdner: string | null | undefined
export async function belegOrdnerId(): Promise<string | null> {
  if (belegOrdner === undefined) {
    const [o] = await directusServer<{ id: string }[]>('/folders', { query: { fields: 'id', filter: { name: { _eq: 'belege' }, parent: { _null: true } }, limit: 1 } }).catch(() => [])
    if (!o?.id) {
      // Nicht merken: beim nächsten Mal nochmal suchen. Ohne Ordner landet der Beleg im Preset-Ordner (gastbeitraege).
      console.error('[projekt] Ordner „belege" nicht gefunden – Beleg landet im Standardordner')
      return null
    }
    belegOrdner = o.id
  }
  return belegOrdner
}

// Belege, die mit dem Server-Token hochgeladen werden (Projekt-Schnittstelle, Auslagen-Links ohne Konto).
// Dateityp an den ersten Bytes prüfen, nicht nur an der Angabe des Absenders.
const BELEG_TYPEN: Record<string, (d: Uint8Array) => boolean> = {
  'application/pdf': d => d[0] === 0x25 && d[1] === 0x50 && d[2] === 0x44 && d[3] === 0x46,
  'image/jpeg': d => d[0] === 0xFF && d[1] === 0xD8 && d[2] === 0xFF,
  'image/png': d => d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4E && d[3] === 0x47,
  'image/webp': d => d[8] === 0x57 && d[9] === 0x45 && d[10] === 0x42 && d[11] === 0x50,
}
const BELEGE_MAX = 4_200_000 // Netlify nimmt je Anfrage höchstens ca. 6 MB

type BelegTeil = { filename?: string, type?: string, data: Uint8Array }

export function pruefeBelegDateien(dateien: BelegTeil[]) {
  if (dateien.length > 6) throw fail(400, 'beleg', 'Höchstens 6 Belege.')
  if (dateien.reduce((s, f) => s + f.data.length, 0) > BELEGE_MAX) throw fail(413, 'beleg', 'Belege zusammen höchstens ca. 4 MB – Fotos bitte vorher verkleinern.')
  for (const f of dateien) {
    if (!BELEG_TYPEN[f.type ?? '']?.(f.data)) throw fail(400, 'beleg', `„${f.filename}“: nur JPG, PNG, WebP oder PDF.`)
  }
}

/** In den Ordner `belege` hochladen (vorher pruefeBelegDateien); liefert die Datei-IDs */
export async function belegeHochladenServer(dateien: BelegTeil[], titel: string): Promise<string[]> {
  const ordner = await belegOrdnerId()
  const ids: string[] = []
  for (const f of dateien) {
    const dateiname = (f.filename ?? 'beleg').replace(/[^\wäöüÄÖÜß.-]+/g, '_').slice(0, 100)
    ids.push((await directusDateiHochladen({ daten: f.data, typ: f.type!, name: dateiname }, { ...(ordner ? { folder: ordner } : {}), title: titel.slice(0, 200) })).id)
  }
  return ids
}
