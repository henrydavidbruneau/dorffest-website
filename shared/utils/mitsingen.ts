// Mitsingen (/mitsingen + Bühne im Vereinsheim): kleine Helfer für Website, Vereinsheim und Server.

/** Ohne Weiterklicken endet „live“ nach so vielen Stunden von selbst (falls jemand vergisst, die Bühne zu beenden) */
export const MITSINGEN_LIVE_STUNDEN = 8

/** Sonder-Kacheln zwischen den Liedern: stehen statt einer Lied-ID in `termine.mitsingen_lied` (Handys sehen sie mit) */
export const MITSINGEN_PAUSE = -1
export const MITSINGEN_ENDE = -2
export const MITSINGEN_FILM = -3
/** Pause-Kachel nach diesem Lied (Brunos Wunsch für „Königsdorf singt zusammen“, 20.12.2026) */
export const MITSINGEN_PAUSE_NACH = 9
/** Spendenaktion, die in der Pause gezeigt wird (QR-Code auf der Bühne, Knopf am Handy) */
// Deutsche Fassung der Seite (Bruno hatte ?lang=en geschickt; der Abend ist auf Deutsch)
export const MITSINGEN_SPENDE = {
  name: 'Under One Tent',
  titel: 'Wärme für Kiew',
  text: 'Kiew steht vor einem lebensbedrohlichen Winter: Bei bis zu −20 °C sitzen Menschen in Wohnungen, die sie nicht heizen können. Under One Tent bringt beheizte Notfallzelte mit Strom, Licht und Wärme in die Stadt – Ziel sind mindestens 20 Zelte.',
  link: 'https://www.dbjw.org/under-one-tent',
}

/**
 * Film vor der Pause (Brunos Wunsch, 20.12.2026): Reel von Under One Tent auf Instagram.
 * Die Bühne bettet den Post ein; liegt über „Videos laden“ eine Datei „… [DhFjRuJByB3].mp4“ im Browser
 * (yt-dlp mit dem Instagram-Link), läuft stattdessen die Datei – groß, mit Leertaste, auch offline.
 */
export const MITSINGEN_FILM_INFO = {
  /** Kurzcode des Posts (instagram.com/p/<code>/), zugleich Schlüssel in der Video-Ablage */
  instagram: 'DhFjRuJByB3',
  link: 'https://www.instagram.com/p/DhFjRuJByB3/',
}

/** So oft fragen die Handys nach, ob es ein neues Lied gibt (ms) */
export const MITSINGEN_ABFRAGE_MS = 3000

/** Video-ID aus einem YouTube-Link (watch?v=, youtu.be/, /embed/, /shorts/, /live/), sonst null */
export function youtubeId(link: string | null | undefined): string | null {
  if (!link) return null
  const roh = link.trim()
  if (/^[\w-]{11}$/.test(roh)) return roh
  try {
    const url = new URL(roh)
    const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '')
    let id: string | null = null
    if (host === 'youtu.be') id = url.pathname.slice(1)
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = url.searchParams.get('v') ?? url.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/)?.[1] ?? null
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null
  }
  catch {
    return null
  }
}

/** Startzeit aus dem Link (t=90 / t=1m30s / start=90) in Sekunden */
export function youtubeStart(link: string | null | undefined): number {
  if (!link) return 0
  try {
    const url = new URL(link.trim())
    const t = url.searchParams.get('t') ?? url.searchParams.get('start')
    if (!t) return 0
    if (/^\d+$/.test(t)) return Number(t)
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
    return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
  }
  catch {
    return 0
  }
}

/** Liedtext in Strophen (Leerzeile = neue Strophe), jede Strophe in Zeilen */
export function strophen(text: string | null | undefined): string[][] {
  return (text ?? '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map(s => s.split('\n').map(z => z.trimEnd()).filter(z => z.trim()))
    .filter(s => s.length)
}
