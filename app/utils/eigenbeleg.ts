// Eigenbeleg (Ersatzbeleg) als PDF, wenn der Kassenzettel verloren ist. Entsteht im Browser
// (pdf-lib, erst bei Bedarf geladen) und wird wie ein normaler Beleg hochgeladen. Der Dateiname
// beginnt mit „Eigenbeleg“ – daran erkennt der Vorstand ihn in der Kasse.
export interface EigenbelegDaten {
  datum: string // JJJJ-MM-TT der Ausgabe
  betrag: number
  empfaenger: string // Geschäft / bei wem gekauft
  gegenstand: string // was genau
  zweck: string // wofür (Titel der Auslage, ggf. Termin)
  grund: string // warum kein Originalbeleg
  name: string // wer ausstellt
  kennung: string // Login (Benutzername/E-Mail) – ersetzt die Unterschrift
}

export async function eigenbelegPdf(d: EigenbelegDaten): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  pdf.setTitle(`Eigenbeleg ${d.datum}`)
  pdf.setAuthor(d.name)
  pdf.setCreator('Vereinsheim – Königsdorf rückt zusammen e.V.')
  const seite = pdf.addPage([595.28, 841.89]) // A4
  const normal = await pdf.embedFont(StandardFonts.Helvetica)
  const fett = await pdf.embedFont(StandardFonts.HelveticaBold)
  // Standardschriften können nur WinAnsi – alles andere (z.B. Emojis) weglassen
  const sicher = (t: string) => t.replace(/\u00D7/g, 'x').replace(/[^\n\x20-\x7E\u00A0-\u00FF\u20AC\u2013\u2014\u201E\u201C\u201D\u2018\u2019\u2026]/gu, '').replace(/ {2,}/g, ' ')

  const rand = 56
  const breite = seite.getWidth() - 2 * rand
  let y = seite.getHeight() - rand

  function zeilen(text: string, schrift = normal, groesse = 11, max = breite - 150): string[] {
    const ergebnis: string[] = []
    for (const absatz of sicher(text).split('\n')) {
      let zeile = ''
      for (const wort of absatz.split(' ')) {
        const probe = zeile ? `${zeile} ${wort}` : wort
        if (schrift.widthOfTextAtSize(probe, groesse) > max && zeile) {
          ergebnis.push(zeile)
          zeile = wort
        }
        else zeile = probe
      }
      ergebnis.push(zeile)
    }
    return ergebnis
  }
  function feld(label: string, wert: string) {
    seite.drawText(sicher(label), { x: rand, y, size: 10, font: fett, color: rgb(0.35, 0.3, 0.3) })
    for (const z of zeilen(wert)) {
      seite.drawText(z, { x: rand + 150, y, size: 11, font: normal })
      y -= 16
    }
    y -= 8
  }

  seite.drawText('Königsdorf rückt zusammen e.V.', { x: rand, y, size: 10, font: normal, color: rgb(0.48, 0.16, 0.49) })
  y -= 30
  seite.drawText('Eigenbeleg (Ersatzbeleg)', { x: rand, y, size: 20, font: fett })
  y -= 18
  seite.drawText('für eine Ausgabe, deren Originalbeleg nicht mehr vorliegt', { x: rand, y, size: 10, font: normal, color: rgb(0.35, 0.3, 0.3) })
  y -= 34

  const betrag = d.betrag.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  feld('Datum der Ausgabe', datumLang(d.datum))
  feld('Betrag', `${betrag} EUR`)
  feld('Gezahlt an', d.empfaenger)
  feld('Gekauft wurde', d.gegenstand)
  feld('Wofür / Anlass', d.zweck)
  feld('Kein Originalbeleg, weil', d.grund)
  y -= 10
  seite.drawLine({ start: { x: rand, y }, end: { x: rand + breite, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) })
  y -= 22
  for (const z of zeilen(`Ich versichere, dass ich die oben genannte Ausgabe für den Verein getätigt habe, dass die Angaben vollständig und richtig sind und dass ich sie nicht anderweitig (z.B. bei einem Arbeitgeber oder in der eigenen Steuererklärung) geltend mache.`, normal, 10, breite)) {
    seite.drawText(z, { x: rand, y, size: 10, font: normal })
    y -= 14
  }
  y -= 14
  const jetzt = new Date().toISOString()
  feld('Ausgestellt von', d.name)
  feld('Bestätigt am', `${datumLang(jetzt)}, ${uhrzeit(jetzt)} Uhr im Vereinsheim (angemeldet als ${d.kennung})`)
  y -= 30
  seite.drawLine({ start: { x: rand, y }, end: { x: rand + 220, y }, thickness: 0.5 })
  seite.drawText('Unterschrift (optional, falls ausgedruckt)', { x: rand, y: y - 12, size: 8, font: normal, color: rgb(0.45, 0.45, 0.45) })

  const bytes = await pdf.save()
  const name = `Eigenbeleg_${d.datum}_${d.empfaenger.replace(/[^\wäöüÄÖÜß-]+/g, '-').slice(0, 30) || 'Ausgabe'}.pdf`
  return new File([bytes as BlobPart], name, { type: 'application/pdf' })
}

export const istEigenbeleg = (dateiname: string | null | undefined) => /^eigenbeleg/i.test(dateiname ?? '')
