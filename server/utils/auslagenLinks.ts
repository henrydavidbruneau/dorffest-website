// Auslagen-Links (/auslage/:schluessel): Auslagen für einen Termin einreichen, auch ohne Konto.
// Ein Mitglied erstellt den Link im Vereinsheim (Termin → ⋯ → Auslagen-Link) und gibt ihn weiter.
// Ohne Konto: Server-Token legt die Auslage mit `link`, `termin`, `projekt`, Name und Mail an. Damit
// der Link in eine Gruppe darf, sieht den Stand nur der Browser, der eingereicht hat: Er bekommt einen
// Geräte-Code (localStorage), in Directus steht nur dessen Hash (`geraet_hash`). Muster aus DPAT.
// Mit Konto reicht das Vereinsheim die Auslage im Namen der Person ein (siehe AuslageFormular.vue).
import { createHash, randomBytes } from 'node:crypto'
import type { AuslagenLink, AuslagenLinkOeffentlich } from '#shared/types/kasse'

const SCHLUESSEL_RE = /^[\w-]{12,64}$/
export const GERAET_CODE_RE = /^[\w-]{24}$/

export const geraetHash = (code: string) => createHash('sha256').update(`auslage:${code}`).digest('hex')
export const neuerGeraetCode = () => randomBytes(18).toString('base64url') // 24 Zeichen

/** gueltig_bis ist ein Datum: gilt bis Ende des Tages (Berlin) */
const abgelaufen = (l: Pick<AuslagenLink, 'gueltig_bis'>) => !!l.gueltig_bis && l.gueltig_bis.slice(0, 10) < heute()

/** Gültigen Link zum Schlüssel; unbekannt/widerrufen → 404, abgelaufen → 410 */
export async function ladeAuslagenLink(schluessel: string): Promise<AuslagenLink> {
  const weg = () => fail(404, 'link', 'Diesen Link gibt es nicht (mehr). Frag die Person, die ihn dir geschickt hat.')
  if (!SCHLUESSEL_RE.test(schluessel)) throw weg()
  const [link] = await directusListe<AuslagenLink>('auslagen_links', {
    fields: 'id,status,schluessel,name,termin,projekt,gueltig_bis',
    filter: { schluessel: { _eq: schluessel }, status: { _eq: 'aktiv' } },
    limit: 1,
  })
  if (!link) throw weg()
  if (abgelaufen(link)) throw fail(410, 'abgelaufen', 'Dieser Link gilt nicht mehr. Frag nach einem neuen – oder schreib uns eine Mail.')
  return link
}

export async function auslagenLinkOeffentlich(link: AuslagenLink): Promise<AuslagenLinkOeffentlich> {
  // Der Server liest nur veröffentlichte Termine – sonst eben ohne Datum
  const [termin] = link.termin
    ? await directusListe<{ beginn: string | null }>('termine', { fields: 'beginn', filter: { id: { _eq: link.termin } }, limit: 1 }).catch(() => [])
    : []
  return { id: link.id, name: link.name, termin: link.termin, beginn: termin?.beginn ?? null, projekt: link.projekt, gueltig_bis: link.gueltig_bis }
}
