// Videodateien für die Bühne – nur im Browser des Laptops (IndexedDB), nie auf dem Server.
// Schlüssel ist die YouTube-ID: yt-dlp schreibt sie in eckigen Klammern in den Dateinamen
// („Titel [dQw4w9WgXcQ].mp4“), darüber ordnet die Bühne die Dateien den Liedern zu.

const DB = 'buehne-videos'
const ABLAGE = 'videos'

function oeffnen(): Promise<IDBDatabase> {
  return new Promise((ok, fehler) => {
    const anfrage = indexedDB.open(DB, 1)
    anfrage.onupgradeneeded = () => anfrage.result.createObjectStore(ABLAGE)
    anfrage.onsuccess = () => ok(anfrage.result)
    anfrage.onerror = () => fehler(anfrage.error)
  })
}

async function mitAblage<T>(modus: IDBTransactionMode, tun: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await oeffnen()
  return new Promise((ok, fehler) => {
    const anfrage = tun(db.transaction(ABLAGE, modus).objectStore(ABLAGE))
    anfrage.onsuccess = () => ok(anfrage.result)
    anfrage.onerror = () => fehler(anfrage.error)
  })
}

/** YouTube-ID aus einem yt-dlp-Dateinamen („… [ID].mp4“) */
export function videoIdAusDateiname(name: string): string | null {
  return name.match(/\[([\w-]{11})\]\.[a-z0-9]+$/i)?.[1] ?? null
}

export const videoAblage = {
  ids: () => mitAblage('readonly', s => s.getAllKeys()).then(k => k.map(String)),
  holen: (videoId: string) => mitAblage<Blob | undefined>('readonly', s => s.get(videoId)),
  speichern: (videoId: string, datei: Blob) => mitAblage('readwrite', s => s.put(datei, videoId)),
  loeschen: (videoId: string) => mitAblage('readwrite', s => s.delete(videoId)),
}
