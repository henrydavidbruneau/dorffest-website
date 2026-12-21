// Öffnungen und Klicks der Rundmails an Angemeldete, aus dem Ereignis-Log von Brevo.
// Jede Rundmail geht einzeln raus (Tag `rundmail`); welche Mails zu welchem Versand gehören,
// erkennen wir am Betreff und an der Zeit (kurz vor `gesendet_am`, das nach dem Versand gesetzt
// wird). Öffnungen und Klicks hängen über die messageId an genau diesen Mails.
// Brevo gibt höchstens 90 Tage auf einmal heraus; ältere Rundmails haben keine Zahlen mehr.
import { lesbarerLink } from '#shared/utils/link'

const BREVO = 'https://api.brevo.com/v3'
const TAGE = 89
/** so lange vor `gesendet_am` darf der Versand begonnen haben (300 Mails ≈ 2 min) */
const VORLAUF_MS = 30 * 60 * 1000

interface BrevoEreignis { email: string, date: string, messageId: string, event: string, subject?: string, link?: string }

export interface RundmailZahlen {
  /** Mails, die Brevo angenommen hat */
  empfaenger: number
  /** sicher geöffnet (Bilder geladen) */
  geoeffnet: number
  /** nur von Apple Mail vorgeladen – ob gelesen, weiß man nicht */
  nurApple: number
  /** Personen mit mindestens einem Klick */
  geklickt: number
  /** Klicks je Link (Personen), meiste zuerst */
  links: { link: string, personen: number }[]
}

export interface RundmailFuerStatistik { id: number, betreff: string, gesendet_am: string | null }

/** Zahlen je Rundmail-ID; fehlt eine ID, ist sie zu alt oder nicht bei Brevo zu finden */
export async function rundmailStatistik(rundmails: RundmailFuerStatistik[]): Promise<Record<number, RundmailZahlen>> {
  const { brevoApiKey } = useRuntimeConfig()
  const grenze = Date.now() - TAGE * 24 * 60 * 60 * 1000
  const offen = rundmails.filter(r => r.gesendet_am && Date.parse(r.gesendet_am) > grenze)
  if (!brevoApiKey || !offen.length) return {}

  const ereignisse = await ladeEreignisse(brevoApiKey, Math.min(...offen.map(r => Date.parse(r.gesendet_am!))) - VORLAUF_MS)
  const eigeneHosts = eigeneHostnamen()
  const ergebnis: Record<number, RundmailZahlen> = {}
  // jede Mail nur einer Rundmail zuordnen (bei gleichem Betreff zweimal hintereinander die jüngere)
  const vergeben = new Set<string>()
  for (const r of [...offen].sort((a, b) => Date.parse(b.gesendet_am!) - Date.parse(a.gesendet_am!))) {
    const ende = Date.parse(r.gesendet_am!) + 60 * 1000
    const ids = new Set(ereignisse
      .filter(e => e.event === 'requests' && e.subject === r.betreff && !vergeben.has(e.messageId))
      .filter((e) => { const t = Date.parse(e.date); return t <= ende && t >= ende - VORLAUF_MS })
      .map(e => e.messageId))
    if (!ids.size) continue
    ids.forEach(id => vergeben.add(id))
    const dazu = ereignisse.filter(e => ids.has(e.messageId))
    const personen = (art: string) => new Set(dazu.filter(e => e.event === art).map(e => e.messageId))
    const geoeffnet = personen('opened')
    const apple = personen('loadedByProxy')
    const klicks = dazu.filter(e => e.event === 'clicks' && e.link)
    const links = new Map<string, Set<string>>()
    for (const k of klicks) {
      const name = linkName(k.link!, eigeneHosts)
      links.set(name, (links.get(name) ?? new Set()).add(k.messageId))
    }
    ergebnis[r.id] = {
      empfaenger: ids.size,
      geoeffnet: geoeffnet.size,
      nurApple: [...apple].filter(m => !geoeffnet.has(m)).length,
      geklickt: new Set(klicks.map(k => k.messageId)).size,
      links: [...links].map(([link, m]) => ({ link, personen: m.size })).sort((a, b) => b.personen - a.personen),
    }
  }
  return ergebnis
}

async function ladeEreignisse(schluessel: string, ab: number): Promise<BrevoEreignis[]> {
  const tag = (t: number) => new Date(t).toISOString().slice(0, 10)
  const alle: BrevoEreignis[] = []
  for (let offset = 0; offset < 50_000; offset += 5000) {
    const seite = await $fetch<{ events?: BrevoEreignis[] }>(`${BREVO}/smtp/statistics/events`, {
      headers: { 'api-key': schluessel, 'accept': 'application/json' },
      query: { tags: 'rundmail', startDate: tag(ab), endDate: tag(Date.now()), limit: 5000, offset, sort: 'asc' },
    })
    alle.push(...(seite.events ?? []))
    if ((seite.events?.length ?? 0) < 5000) break
  }
  return alle
}

function eigeneHostnamen() {
  const { mailBasis, public: { siteUrl } } = useRuntimeConfig()
  return new Set([mailBasis, siteUrl].filter(Boolean).map(u => lesbarerLink(new URL(u).hostname)))
}

/** Link ohne persönliche Teile (Signaturen, IDs), eigene Seiten nur mit Pfad */
function linkName(link: string, eigeneHosts: Set<string>) {
  let url: URL
  try {
    url = new URL(link)
  }
  catch {
    return link
  }
  const host = lesbarerLink(url.hostname)
  if (!eigeneHosts.has(host) && !host.endsWith('netlify.app')) return `${host}${url.pathname === '/' ? '' : url.pathname}`
  if (url.pathname === '/api/termine/austragen') return 'Persönlicher Link: Anmeldung anpassen'
  if (url.pathname.startsWith('/helfen/')) return 'Seite zum Eintragen (Aufgaben vor Ort)'
  if (url.pathname.startsWith('/treffen/')) return 'Terminumfrage'
  if (url.pathname === '/') return 'Startseite'
  return url.pathname
}
