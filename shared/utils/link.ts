// Links lesbar zeigen: Browser und URL() kennen unsere Umlaut-Domain nur als xn--…
// (Punycode). Angezeigt (und kopiert) wird immer die Umlaut-Schreibweise, z.B.
// königsdorf-rückt-zusammen.de/mitsingen. Nur für Text – QR-Codes und hrefs dürfen xn-- behalten.
// Übersetzt jeden xn--Teil selbst zurück (RFC 3492), unabhängig von siteUrl.

function punycodeLesen(eingabe: string): string {
  const basis = 36
  const trenner = eingabe.lastIndexOf('-')
  const ausgabe = trenner > 0 ? [...eingabe.slice(0, trenner)].map(z => z.codePointAt(0)!) : []
  let n = 128
  let bias = 72
  let i = 0
  for (let pos = trenner > 0 ? trenner + 1 : 0; pos < eingabe.length;) {
    const alt = i
    for (let w = 1, k = basis; ; k += basis) {
      if (pos >= eingabe.length) throw new Error('punycode')
      const c = eingabe.charCodeAt(pos++)
      const ziffer = c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : basis
      if (ziffer >= basis) throw new Error('punycode')
      i += ziffer * w
      const t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias
      if (ziffer < t) break
      w *= basis - t
    }
    const anzahl = ausgabe.length + 1
    let delta = alt === 0 ? Math.floor((i - alt) / 700) : (i - alt) >> 1
    delta += Math.floor(delta / anzahl)
    let k = 0
    for (; delta > 455; k += basis) delta = Math.floor(delta / 35)
    bias = k + Math.floor(36 * delta / (delta + 38))
    n += Math.floor(i / anzahl)
    i %= anzahl
    ausgabe.splice(i++, 0, n)
  }
  return String.fromCodePoint(...ausgabe)
}

/** Ersetzt xn--Namensteile im Link durch die Umlaut-Schreibweise */
export function lesbarerLink(url: string): string {
  return url.replace(/(^|[/.@])xn--([a-z0-9-]+)/gi, (ganz, vor: string, rest: string) => {
    try {
      return vor + punycodeLesen(rest.toLowerCase())
    }
    catch {
      return ganz
    }
  })
}
