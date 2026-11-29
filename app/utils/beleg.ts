// Belege hochladen (Directus-Ordner `belege`): Fotos vorher auf 2000 px verkleinern (Netlify nimmt je
// Anfrage höchstens 6 MB, Handyfotos sind oft größer), PDFs unverändert. Gibt die Datei-IDs zurück.
export async function belegeHochladen(dateien: File[]): Promise<string[]> {
  const ids: string[] = []
  for (const d of dateien) {
    const foto = d.type.startsWith('image/')
    const datei = foto ? await fotoVerkleinern(d, 2000) : d
    if (datei.size > 5_500_000) throw new Error(`„${d.name}“ ist zu groß (höchstens 5 MB).`)
    ids.push(await vh.hochladen(datei, foto ? d.name.replace(/\.\w+$/, '') + '.jpg' : d.name, 'belege'))
  }
  return ids
}
