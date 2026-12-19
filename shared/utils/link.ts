// Links lesbar zeigen: Browser und URL() kennen unsere Umlaut-Domain nur als xn--…
// (Punycode). Angezeigt (und kopiert) wird immer die Umlaut-Schreibweise, z.B.
// königsdorf-rückt-zusammen.de/mitsingen. Nur für Text – QR-Codes und hrefs dürfen xn-- behalten.

/** Ersetzt den xn--Host der Seite (aus siteUrl) durch die Umlaut-Schreibweise */
export function lesbarerLink(url: string, siteUrl: string): string {
  const lesbar = siteUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  let punycode: string
  try {
    punycode = new URL(siteUrl).host
  }
  catch {
    return url
  }
  if (punycode === lesbar) return url
  return url.split(`//${punycode}`).join(`//${lesbar}`).replace(new RegExp(`^${punycode.replace(/[.-]/g, '\\$&')}`), lesbar)
}
