<script setup lang="ts">
// Status einer Anfrage („Ort anfragen“): Angefragt · Absage · Zusage. Nochmal antippen nimmt ihn zurück.
import type { PlanungPunkt } from '#shared/types/planung'

const props = defineProps<{ punkt: PlanungPunkt }>()
const pl = usePlanungKontext()
const { zeige } = useVereinsheimMeldung()
const status = computed(() => anfrageStatus(props.punkt))

async function setzen(s: AnfrageStatus) {
  const neu = status.value === s ? null : s
  if (!await pl.anfrageSetzen(props.punkt.id, neu)) return
  if (neu === 'zusage') zeige('Zusage! 🎉')
  if (neu === 'absage') zeige('Schade. Trag bei „Wo findet es statt?“ den nächsten Ort ein, dann fängt die Anfrage neu an.')
}
</script>

<template>
  <span class="an" role="group" aria-label="Status der Anfrage">
    <button v-for="s in ANFRAGE_STATUS" :key="s.schluessel" type="button" :class="`an--${s.schluessel}`" :aria-pressed="status === s.schluessel" @click="setzen(s.schluessel)">{{ s.name }}</button>
  </span>
</template>

<style scoped>
.an {
  display: inline-flex;
  border: 1.5px solid var(--farbe-lila);
  border-radius: 999px;
  overflow: hidden;
}

.an button {
  padding: 0.25rem 0.75rem;
  border: 0;
  background: var(--farbe-weiss);
  color: var(--farbe-lila);
  font: inherit;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
  cursor: pointer;
}

.an button + button {
  border-left: 1.5px solid var(--farbe-lila);
}

.an button:focus-visible {
  outline: 2px solid var(--farbe-fokus);
  outline-offset: -3px;
}

.an button[aria-pressed='true'] {
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.an button.an--absage[aria-pressed='true'] {
  background: #a1260d;
}

.an button.an--zusage[aria-pressed='true'] {
  background: #1f7a3a;
}

@media (max-width: 40rem) {
  .an button {
    min-height: 2.5rem;
    padding-inline: 0.55rem;
  }
}
</style>
