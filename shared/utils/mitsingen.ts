// Mitsingen (/mitsingen + Bühne im Vereinsheim): kleine Helfer für Website, Vereinsheim und Server.

/** Ohne Weiterklicken endet „live“ nach so vielen Stunden von selbst (falls jemand vergisst, die Bühne zu beenden) */
export const MITSINGEN_LIVE_STUNDEN = 8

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
