// Mitsingen (/mitsingen): Liederliste des Abends laden und alle paar Sekunden nachsehen,
// welches Lied gerade dran ist. Nur der kleine Stand wird oft abgefragt; die ganze Liste nur neu,
// wenn sich an ihr etwas geändert hat. Im Hintergrund (Tab nicht sichtbar) wird nicht abgefragt.
import type { Mitsingen, MitsingenStand } from '#shared/types/lied'

export function useMitsingen() {
  const { data, refresh } = useFetch<Mitsingen>('/api/mitsingen', { key: 'mitsingen' })
  const verbunden = ref(true)
  let zeitgeber: ReturnType<typeof setTimeout> | undefined

  async function nachsehen() {
    if (document.visibilityState === 'visible') {
      try {
        const stand = await $fetch<MitsingenStand>('/api/mitsingen/stand')
        verbunden.value = true
        const d = data.value
        if (!d || stand.termin !== d.termin || stand.version !== d.version) await refresh()
        else if (stand.lied !== d.lied) data.value = { ...d, lied: stand.lied }
      }
      catch {
        verbunden.value = false
      }
    }
    zeitgeber = setTimeout(nachsehen, MITSINGEN_ABFRAGE_MS)
  }

  function sichtbar() {
    if (document.visibilityState !== 'visible') return
    clearTimeout(zeitgeber)
    nachsehen()
  }

  onMounted(() => {
    zeitgeber = setTimeout(nachsehen, MITSINGEN_ABFRAGE_MS)
    document.addEventListener('visibilitychange', sichtbar)
  })
  onBeforeUnmount(() => {
    clearTimeout(zeitgeber)
    document.removeEventListener('visibilitychange', sichtbar)
  })

  return { data, verbunden }
}
