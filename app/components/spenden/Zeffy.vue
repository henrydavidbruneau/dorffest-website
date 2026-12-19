<script setup lang="ts">
// Spendenformular von Zeffy als iframe – ohne Zeffys Einbett-Skript (zeffy.com/embed/v2/zeffy-embed.js):
// Wir sprechen dasselbe Protokoll selbst. Das Formular meldet per postMessage seine Höhe
// („zeffy-embed:resized“), wir passen das iframe an. Kommt nach 10 s nichts, bleibt es bei
// fester Höhe mit Scrollbalken (so macht es Zeffys Skript auch).
const props = defineProps<{ url: string, titel?: string }>()

const ZEFFY = 'https://www.zeffy.com'
const KENNUNG = 'krz-spende'

const quelle = computed(() => {
  const u = new URL(props.url, ZEFFY)
  u.searchParams.set('embed-version', 'v2')
  u.searchParams.set('embedId', KENNUNG)
  return u.toString()
})

const rahmen = ref<HTMLElement | null>(null)
const hoehe = ref<number | null>(null)
const verbunden = ref(false)
const ersatz = ref(false)
let wartet: ReturnType<typeof setTimeout> | undefined

// Nur hochscrollen, wenn der Anfang des Formulars oben aus dem Bild ist (z.B. nach „Weiter“ am Handy).
// Zeffy meldet „step-changed“ schon beim Laden – ohne diese Prüfung spränge die Seite dann zum Formular.
function obenZeigen() {
  const r = rahmen.value
  if (r && r.getBoundingClientRect().top < 0) r.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function nachricht(e: MessageEvent) {
  if (e.origin !== ZEFFY) return
  const d = e.data as { type?: string, embedId?: string, height?: number, step?: string } | null
  if (!d || typeof d !== 'object' || d.embedId !== KENNUNG || !d.type?.startsWith('zeffy-embed:')) return
  switch (d.type) {
    case 'zeffy-embed:connected':
      verbunden.value = true
      clearTimeout(wartet)
      break
    case 'zeffy-embed:resized':
      if (d.height) {
        verbunden.value = true
        hoehe.value = d.height
      }
      break
    case 'zeffy-embed:step-changed':
    case 'zeffy-embed:thank-you-page-shown':
      obenZeigen()
      break
  }
}

onMounted(() => {
  window.addEventListener('message', nachricht)
  wartet = setTimeout(() => {
    if (!verbunden.value) ersatz.value = true
  }, 10_000)
})

onBeforeUnmount(() => {
  window.removeEventListener('message', nachricht)
  clearTimeout(wartet)
})
</script>

<template>
  <div
    ref="rahmen"
    class="zeffy"
    :class="{ 'zeffy--bereit': verbunden, 'zeffy--ersatz': ersatz }"
    :style="hoehe && !ersatz ? { height: `${hoehe}px` } : undefined"
  >
    <p v-if="!verbunden" class="zeffy__laedt" aria-hidden="true">Spendenformular lädt …</p>
    <iframe
      :src="quelle"
      :title="titel ?? 'Spendenformular (Zeffy)'"
      class="zeffy__frame"
      :scrolling="verbunden && !ersatz ? 'no' : 'auto'"
      allow="payment"
      allowpaymentrequest
    />
  </div>
</template>

<style scoped>
.zeffy {
  position: relative;
  scroll-margin-top: calc(var(--kopf-hoehe) + 1rem);
  width: 100%;
  max-width: 600px;
  /* ungefähr die Höhe des ersten Schritts, bis Zeffy seine echte Höhe meldet */
  height: 520px;
  margin-inline: auto;
  overflow: hidden;
  border-radius: var(--radius-xl);
  background: var(--farbe-weiss);
}

.zeffy--ersatz {
  /* keine Meldung von Zeffy: feste Höhe mit Scrollbalken */
  height: 800px;
}

.zeffy--bereit {
  transition: height 0.4s ease-in-out;
}

.zeffy__laedt {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: 0;
  font-size: var(--groesse-s);
  color: var(--farbe-lila);
}

.zeffy__frame {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: transparent;
}

@media (prefers-reduced-motion: reduce) {
  .zeffy--bereit {
    transition: none;
  }
}
</style>
