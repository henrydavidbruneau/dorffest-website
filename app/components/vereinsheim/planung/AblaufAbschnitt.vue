<script setup lang="ts">
// Ein Abschnitt im Ablaufplan: Uhrzeit, Überschrift, Fließtext. Speichert beim Verlassen und
// kurz nach dem Tippen; der eigene Entwurf wird nie von außen überschrieben.
import type { PlanungAblauf } from '#shared/types/planung'

const props = defineProps<{ abschnitt: PlanungAblauf, erster: boolean, letzter: boolean }>()
const emit = defineEmits<{ speichern: [daten: Partial<PlanungAblauf>], hoch: [], runter: [], loeschen: [] }>()

const a = props.abschnitt
const entwurf = reactive({ zeit: a.zeit ?? '', titel: a.titel ?? '', text: a.text ?? '' })
const id = useId()
let warten: ReturnType<typeof setTimeout> | undefined
let zuletzt = JSON.stringify(entwurf)

function sichern() {
  clearTimeout(warten)
  const jetzt = JSON.stringify(entwurf)
  if (jetzt === zuletzt) return
  zuletzt = jetzt
  emit('speichern', { zeit: entwurf.zeit || null, titel: entwurf.titel.trim() || null, text: entwurf.text.trim() || null })
}
watch(entwurf, () => {
  clearTimeout(warten)
  warten = setTimeout(sichern, 1500)
})
onBeforeUnmount(sichern)
</script>

<template>
  <section class="aa vh-karte">
    <div class="aa__kopf">
      <label class="nur-screenreader" :for="`${id}-zeit`">Uhrzeit</label>
      <input :id="`${id}-zeit`" v-model="entwurf.zeit" type="time" class="aa__zeit" @blur="sichern">
      <label class="nur-screenreader" :for="`${id}-titel`">Überschrift</label>
      <input :id="`${id}-titel`" v-model="entwurf.titel" class="aa__titel" maxlength="160" placeholder="Überschrift" @blur="sichern">
      <span class="aa__knoepfe">
        <button type="button" :disabled="erster" aria-label="Nach oben" title="Nach oben" @click="emit('hoch')">↑</button>
        <button type="button" :disabled="letzter" aria-label="Nach unten" title="Nach unten" @click="emit('runter')">↓</button>
        <button type="button" aria-label="Abschnitt löschen" title="Löschen" @click="emit('loeschen')">✕</button>
      </span>
    </div>
    <label class="nur-screenreader" :for="`${id}-text`">Text</label>
    <textarea :id="`${id}-text`" v-model="entwurf.text" v-mitwachsen class="aa__text" rows="4" :placeholder="ablaufFrage(abschnitt.vorlage) ?? 'Was passiert?'" @blur="sichern" />
  </section>
</template>

<style scoped>
.aa {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.6rem;
}

.aa__kopf {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.aa input,
.aa__text {
  min-width: 0;
  border: 1.5px solid transparent;
  border-radius: 0.5rem;
  background: none;
  color: inherit;
  font: inherit;
}

.aa .aa__zeit {
  flex: none;
  width: 7rem;
  min-height: 2.4rem;
  padding: 0.3rem 0.5rem;
  border-color: var(--vh-rand-stark);
  font-size: var(--groesse-s);
}

.aa .aa__titel {
  flex: 1;
  min-height: 2.4rem;
  padding: 0.3rem 0.5rem;
  color: var(--farbe-lila);
  font-size: var(--groesse-m);
  font-weight: var(--gewicht-text-fett);
}

.aa__text {
  width: 100%;
  padding: 0.6rem 0.75rem;
  min-height: 7rem;
  border-color: var(--vh-rand);
  line-height: 1.65;
  resize: vertical;
  field-sizing: content;
}

.aa input:hover,
.aa__text:hover {
  border-color: var(--vh-rand-stark);
}

.aa input:focus,
.aa__text:focus {
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

.aa__knoepfe {
  display: inline-flex;
  flex: none;
}

.aa__knoepfe button {
  width: 2.1rem;
  height: 2.1rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--vh-gedaempft);
  font: inherit;
  cursor: pointer;
}

.aa__knoepfe button:hover:not(:disabled) {
  background: var(--vh-rand);
}

.aa__knoepfe button:disabled {
  opacity: 0.3;
  cursor: default;
}

@media (max-width: 40rem) {
  .aa__kopf {
    flex-wrap: wrap;
    justify-content: space-between;
  }

  .aa .aa__titel {
    flex: 1 1 100%;
    order: 3;
    border-color: var(--vh-rand);
  }
}
</style>
