/** reine Textabsätze eines Markdown-Texts (ohne Überschriften, Bilder, Zitate) – für Vorschauen */
export function textAbsaetze(markdown: string): string[] {
  return markdown
    .split(/\n\s*\n/)
    .map(a => a.trim())
    .filter(a => a && !/^(#|>|!\[)/.test(a))
}

/** Überschrift eines Leserbriefs, wenn niemand eine eigene schreibt */
export const ANREDE_STANDARD = 'Liebe Nachbar*innen,'

/** Vorname aus einem freien Namensfeld („Dr. Marta Schmidt“ → „Marta“), sonst null */
export function vorname(name: string | null | undefined): string | null {
  const teile = (name ?? '').trim().split(/\s+/).filter(t => t && !/^\p{L}{1,4}\.$/u.test(t))
  return teile[0] ?? null
}
