// Schlichte Mails (Brunos Wunsch, Dezember 2026, Vorbild Campact): weißer Grund, Logo klein oben
// links über einer feinen Linie, Systemschrift, lila Knopf über die ganze Breite, Kontakt und
// Impressum klein und grau am Ende. Geschrieben wird Klartext (Leerzeile = Absatz) mit wenigen Zeichen:
//   Hallo Marta,               normale Anrede
//   # Du bist ==dabei!==       Überschrift, ==…== = lila hervorgehoben (geht auch im Text)
//   ## Zwischenüberschrift
//   **fett** · *kursiv* · [Linktext](https://…)
//   [Knopftext](https://…)     allein in einer Zeile = lila Knopf (volle Breite), auch mehrere untereinander
//   [A](…) · [B](…) · [C](…)   allein im Absatz = Reihe kleiner grauer Knöpfe (z.B. Google · Outlook · .ics)
//   ![Beschreibung](/bilder/… "Bildunterschrift")   allein im Absatz = Bild
//   - Punkt                    Aufzählung
//   ---                        feine Trennlinie
// Läuft auf dem Server (Versand) und im Vereinsheim (Vorschau) – nur Inline-Styles und Tabellen.

const LILA = '#7A2A7E'
const TEXT = '#1F1D1A'
const GRAU = '#6B665E'
const LINIE = '#E4E0D8'
const KNOPF_GRAU = '#F2F0EC'
const SCHRIFT = '\'Helvetica Neue\', Helvetica, Arial, sans-serif'

// Adresse in (…); geschweifte Klammern drumherum werden geschluckt – der Hinweis „[Anmeldung anpassen]({link})“
// verleitet zu „[Jetzt spenden]({https://…})“
const LINK = /\[([^\]\n]+)\]\(\{?((?:https?:\/\/|\/)[^\s)}]+)\}?\)/g
const KNOPF = /^\[([^\]\n]+)\]\(\{?((?:https?:\/\/|\/)[^\s)}]+)\}?\)$/
const BILD = /^!\[([^\]\n]*)\]\(((?:https?:\/\/|\/)[^\s)]+)(?:\s+"([^"\n]*)")?\)$/

function esc(text: string) {
  return text.replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[z]!)
}

/** Klartext-Fassung für Mailprogramme ohne HTML */
export function mailText(text: string) {
  return text
    .replace(/^!\[([^\]\n]*)\]\([^)]*\)$/gm, (_, alt: string) => (alt ? `[Bild: ${alt}]` : ''))
    .replace(LINK, '$1: $2')
    .replace(/^#{1,2}\s+/gm, '')
    .replace(/^---$/gm, '— — —')
    .replace(/==([^=\n]+)==/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
}

/**
 * Vorschautext im Postfach: der Anfang der Mail als schlichter Text (Links nur mit Knopftext).
 * Nicht der Betreff – den zeigt das Mailprogramm ohnehin daneben. Danach Füllzeichen, damit
 * keine Kopfzeile oder Linkadresse nachrutscht.
 */
export function vorschauText(text: string) {
  return text
    .replace(/^!\[[^\]\n]*\]\([^)]*\)$/gm, '')
    .replace(LINK, '$1')
    .replace(/^(#{1,2}\s+|-\s+)/gm, '')
    .replace(/^---$/gm, '')
    .replace(/==([^=\n]+)==/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
}

/** ==…== → fett in Lila (früher Flieder-Kasten wie auf der Website) */
function hervorhebung(html: string) {
  return `<strong style="font-weight:700;color:${LILA}">${html}</strong>`
}

function absolut(url: string, basis: string) {
  return url.startsWith('/') ? `${basis}${url}` : url
}

/** Text einer Zeile: Links, fett, kursiv, Hervorhebung – alles andere escaped */
function zeile(absatz: string, basis: string) {
  const teile: string[] = []
  const merke = (html: string) => `${teile.push(html) - 1}`
  let t = absatz
    .replace(LINK, (_, text: string, url: string) => merke(`<a href="${esc(absolut(url, basis))}" style="color:${LILA};text-decoration:underline">${esc(text)}</a>`))
    .replace(/https?:\/\/[^\s<]+/g, url => merke(`<a href="${esc(url)}" style="color:${LILA};word-break:break-all">${esc(url)}</a>`))
  t = esc(t)
    .replace(/==([^=\n]+)==/g, (_, w: string) => hervorhebung(w))
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong style="font-weight:700">$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>')
    .replace(/\n/g, '<br>')
  return t.replace(/(\d+)/g, (_, i: string) => teile[Number(i)]!)
}

function knopf(text: string, url: string) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 26px"><tr><td align="center" style="background:${LILA};border-radius:4px">`
    + `<a href="${esc(url)}" style="display:block;padding:16px 20px;font-family:${SCHRIFT};font-size:18px;font-weight:700;line-height:1.3;color:#FFFFFF;text-decoration:none;border-radius:4px">${esc(text)}</a>`
    + '</td></tr></table>'
}

/** Reihe kleiner grauer Knöpfe (z.B. „Zum Kalender hinzufügen“: Google · Outlook · Apple) */
function knopfReihe(knoepfe: [string, string][]) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px"><tr>${knoepfe.map(([text, url]) =>
    `<td style="padding:0 8px 8px 0"><a href="${esc(url)}" style="display:inline-block;padding:10px 16px;background:${KNOPF_GRAU};border-radius:4px;font-family:${SCHRIFT};font-size:15px;font-weight:700;color:${LILA};text-decoration:none">${esc(text)}</a></td>`).join('')}</tr></table>`
}

function absatzHtml(roh: string, basis: string): string {
  const a = roh.trim()
  if (a.startsWith('## ')) return `<h2 style="margin:30px 0 10px;font-size:20px;line-height:1.3;font-weight:700;color:${TEXT}">${zeile(a.slice(3), basis)}</h2>`
  if (a.startsWith('# ')) return `<h1 style="margin:0 0 20px;font-size:26px;line-height:1.25;font-weight:700;color:${TEXT}">${zeile(a.slice(2), basis)}</h1>`
  if (a === '---') return `<div style="margin:26px 0;border-top:1px solid ${LINIE};line-height:0;font-size:0">&nbsp;</div>`
  const bild = a.match(BILD)
  if (bild) {
    const [, alt, url, unterschrift] = bild
    return `<div style="margin:4px 0 24px"><img src="${esc(absolut(url!, basis))}" alt="${esc(alt ?? '')}" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0">`
      + (unterschrift ? `<p style="margin:8px 0 0;font-size:14px;line-height:1.5;color:${GRAU}">${esc(unterschrift)}</p>` : '')
      + '</div>'
  }
  // Knopf-Zeilen ohne Leerzeile davor/danach (z.B. zwei Knöpfe untereinander): Absatz an ihnen aufteilen
  const zeilenRoh = a.split('\n').map(z => z.trim())
  if (zeilenRoh.length > 1 && zeilenRoh.some(z => KNOPF.test(z))) {
    const teile: string[] = []
    for (const z of zeilenRoh) {
      if (KNOPF.test(z) || !teile.length || KNOPF.test(teile.at(-1)!)) teile.push(z)
      else teile[teile.length - 1] += `\n${z}`
    }
    return teile.filter(Boolean).map(t => absatzHtml(t, basis)).join('\n')
  }
  const k = a.match(KNOPF)
  if (k) return knopf(k[1]!, absolut(k[2]!, basis))
  const reihe = a.split(/\s+·\s+/).map(teil => teil.match(KNOPF))
  if (reihe.length > 1 && reihe.every(Boolean)) return knopfReihe(reihe.map(m => [m![1]!, absolut(m![2]!, basis)]))
  if (/^https?:\/\/\S+$/.test(a)) return knopf('Link öffnen', a)
  const zeilen = a.split('\n')
  if (zeilen.every(z => /^[-•]\s+/.test(z))) {
    return `<ul style="margin:0 0 20px;padding-left:22px">${zeilen.map(z => `<li style="margin:0 0 6px">${zeile(z.replace(/^[-•]\s+/, ''), basis)}</li>`).join('')}</ul>`
  }
  return `<p style="margin:0 0 20px">${zeile(a, basis)}</p>`
}

export interface MailHtmlOptionen {
  /** Adresse der Website (Logo, Bilder, Links im Fuß) */
  basis: string
  /** klein und grau rechts neben dem Logo, z.B. „Rundbrief“ */
  rubrik?: string
  /** Abmelde-Link im Fuß (Newsletter: Brevo-Platzhalter `{{ unsubscribe }}`) */
  abmelden?: string
  /** „Bis bald im Dorf!“ größer und fett (Rundbrief) */
  grosserGruss?: boolean
  /** Betreff als <title>; der Vorschautext im Postfach ist der Anfang der Mail (`vorschauText()`) */
  vorschau?: string
}

export function mailHtml(text: string, { basis, rubrik, abmelden, grosserGruss, vorschau }: MailHtmlOptionen): string {
  const absaetze = text.replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/)
  // Gruß: „Bis bald im Dorf!“ als letzter Satz (Rundbrief fett), Verein + Kontakt klein und grau unter einer feinen Linie
  const grussDa = absaetze.at(-1)?.trim() === GRUSS
  const inhalt = (grussDa ? absaetze.slice(0, -1) : absaetze).map(a => absatzHtml(a, basis)).join('\n')
  const [gruss1, ...kontakt] = GRUSS.split('\n')
  const gruss = !grussDa
    ? ''
    : `<p style="margin:0;${grosserGruss ? 'font-size:20px;font-weight:700' : ''}">${esc(gruss1!)}</p>`
      + `<div style="margin-top:30px;padding-top:20px;border-top:1px solid ${LINIE}"><p style="margin:0;font-size:14px;line-height:1.6;color:${GRAU}">${kontakt.map(z => zeile(z, basis)).join('<br>')}</p></div>`
  const fuss = [
    `<a href="${esc(basis)}/impressum" style="color:${GRAU}">Impressum</a>`,
    `<a href="${esc(basis)}/datenschutz" style="color:${GRAU}">Datenschutz</a>`,
    ...(abmelden ? [`<a href="${esc(abmelden)}" style="color:${GRAU}">Abmelden</a>`] : []),
  ].join(' &nbsp;·&nbsp; ')

  return `<!doctype html>
<html lang="de">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(vorschau ?? '')}</title></head>
<body style="margin:0;padding:0;background:#FFFFFF">
<div style="display:none;max-height:0;overflow:hidden">${esc(vorschauText(text))}${'&#847;&zwnj;&nbsp;'.repeat(90)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFFFFF">
<tr><td align="center" style="padding:24px 16px 32px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;font-family:${SCHRIFT};color:${TEXT}">
    <tr><td style="padding:0 0 16px;border-bottom:1px solid ${LINIE}">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td><a href="${esc(basis)}"><img src="${esc(basis)}/mail/logo.png" width="84" height="40" alt="Königsdorf rückt zusammen" style="display:block;border:0;font-size:16px;font-weight:700;color:${LILA}"></a></td>
        ${rubrik ? `<td align="right" style="font-size:13px;color:${GRAU}">${esc(rubrik)}</td>` : ''}
      </tr></table>
    </td></tr>
    <tr><td style="padding:28px 0 0;font-size:17px;font-weight:400;line-height:1.6;color:${TEXT}">
${inhalt}
${gruss}
    </td></tr>
    <tr><td style="padding:28px 0 0;font-size:12px;line-height:1.6;color:${GRAU}">${fuss}</td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`
}
