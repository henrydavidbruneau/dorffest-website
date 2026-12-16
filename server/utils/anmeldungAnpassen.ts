// Anmeldung über den signierten Link (Bestätigungsmail, Rundmail mit {link}) anpassen:
// mit mehr oder weniger Personen kommen oder ganz austragen.
import type { H3Event } from 'h3'

export interface AnmeldungMitLink {
  id: number
  termin: number
  personen: number
  status: 'angemeldet' | 'abgemeldet'
  /** Slug des Termins, falls er (noch) veröffentlicht ist */
  slug: string | null
  /** höchstens möglich: mehr nur, solange der Termin noch kommt, die Anmeldung offen ist und Plätze frei sind */
  max: number
  /** der Termin (nächstes Datum bei regelmäßigen), falls veröffentlicht */
  termin_detail: TerminDetail | null
}

/** persönlicher Link zum Anpassen (führt über die GET-Route auf /meine-anmeldung) */
export async function anpassenLink(event: H3Event, id: number): Promise<string | null> {
  if (!linkSchluesselDa()) return null
  return `${seitenUrl(event)}/api/termine/austragen?id=${id}&sig=${await signiere('anmeldung-austragen', id)}`
}

/** Anmeldung zum signierten Link laden; null = Link ungültig oder Anmeldung weg */
export async function ladeAnmeldungMitLink(id: unknown, sig: unknown): Promise<AnmeldungMitLink | null> {
  if (!await pruefeSignatur('anmeldung-austragen', id, sig)) return null
  const anmeldung = await directusServer<{ id: number, termin: number, personen: number, status: string, date_created: string | null } | null>(
    `/items/anmeldungen/${Number(id)}`, { query: { fields: 'id,termin,personen,status,date_created' } },
  ).catch(() => null)
  if (!anmeldung) return null
  const [roh] = await directusServer<{ slug: string }[]>('/items/termine', {
    query: { fields: 'slug', filter: { id: { _eq: anmeldung.termin }, status: { _eq: 'published' } }, limit: 1 },
  }).catch(() => [])
  const personen = Number(anmeldung.personen) || 1
  const slug = roh?.slug ?? null

  // Spielraum nach oben
  let max = personen
  const termin = slug ? await ladeTerminRoh(slug) : null
  const detail = slug ? await ladeTerminDetail(slug) : null
  if (termin && detail && detail.anmeldung_aktiv && !detail.vergangen) {
    // regelmäßige Termine: nur Anmeldungen der aktuellen Runde dürfen wachsen
    const seit = anmeldeRundeSeit(termin)
    const aktuelleRunde = !seit || !anmeldung.date_created || Date.parse(anmeldung.date_created) > Date.parse(seit)
    if (aktuelleRunde) max = Math.min(10, detail.plaetze_frei === null ? 10 : personen + detail.plaetze_frei)
  }
  return {
    id: anmeldung.id,
    termin: anmeldung.termin,
    personen,
    status: anmeldung.status === 'abgemeldet' ? 'abgemeldet' : 'angemeldet',
    slug,
    max: Math.max(personen, max),
    termin_detail: detail,
  }
}

/** neue Personenzahl speichern; 0 = austragen */
export async function setzePersonen(anmeldung: AnmeldungMitLink, personen: number) {
  await directusServer(`/items/anmeldungen/${anmeldung.id}`, {
    method: 'PATCH',
    body: personen === 0 ? { status: 'abgemeldet' } : { personen },
  })
}

/** aktive Anmeldung mit dieser Adresse zum Termin (bei regelmäßigen Terminen nur aus der aktuellen Runde) */
export async function bestehendeAnmeldung(slug: string, mail: string): Promise<number | null> {
  const roh = await ladeTerminRoh(slug)
  if (!roh) return null
  const seit = anmeldeRundeSeit(roh)
  const [treffer] = await directusServer<{ id: number }[]>('/items/anmeldungen', {
    query: {
      fields: 'id',
      filter: { termin: { _eq: roh.id }, status: { _eq: 'angemeldet' }, email: { _eq: mail }, ...(seit ? { date_created: { _gt: seit } } : {}) },
      limit: 1,
    },
  }).catch((e) => {
    // Server darf `email` noch nicht lesen (Setup-Skript nicht gelaufen) → nicht prüfen statt Anmeldung blockieren
    console.error('[anmeldung] doppelte Anmeldung nicht prüfbar', e?.data ?? e)
    return []
  })
  return treffer?.id ?? null
}
