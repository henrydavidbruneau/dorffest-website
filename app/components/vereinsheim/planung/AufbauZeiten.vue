<script setup lang="ts">
// „Ab wann aufbauen, bis wann abbauen?“ mit Uhrzeiten: setzt von/bis der Aufgaben vor Ort „Aufbau“ und
// „Abbau“ (legt sie bei Bedarf an) und merkt sich die Antwort als Text. Geklärt, sobald „Aufbau ab“ und
// „Abbau bis“ feststehen. Eine frühere Freitext-Antwort wandert in die Beschreibung.
import type { PlanungPunkt } from '#shared/types/planung'

const props = defineProps<{ punkt: PlanungPunkt }>()
const pl = usePlanungKontext()
const hf = inject(PLANUNG_HELFENDE_KEY)!

const aufbau = computed(() => hf.schichten.value.find(istAufbau) ?? null)
const abbau = computed(() => hf.schichten.value.find(s => s.titel.trim().toLowerCase() === 'abbau') ?? null)
const zeilen = computed(() => [
  { titel: 'Aufbau', vorlage: AUFBAU_VORLAGE as string | null, schicht: aufbau.value },
  { titel: 'Abbau', vorlage: null, schicht: abbau.value },
])
const freitext = computed(() => (props.punkt.antwort && !istAufbauZeitenText(props.punkt.antwort) ? props.punkt.antwort : null))

async function setzen(z: { titel: string, vorlage: string | null, schicht: { id: number } | null }, feld: 'von' | 'bis', e: Event) {
  const wert = (e.target as HTMLInputElement).value || null
  const ok = z.schicht
    ? await hf.schichtAendern(z.schicht.id, { [feld]: wert })
    : !wert || await hf.schichtAnlegen({ titel: z.titel, vorlage: z.vorlage, [feld]: wert, beschreibung: null })
  if (!ok) return
  const antwort = aufbauZeitenText(aufbau.value, abbau.value)
  const alt = freitext.value
  if (alt && !antwort) return // erst ersetzen, wenn beide Zeiten stehen
  if (antwort !== props.punkt.antwort) await pl.punktAendern(props.punkt.id, { antwort, ...(alt ? { notiz: [props.punkt.notiz, alt].filter(Boolean).join('\n\n') } : {}) })
}
</script>

<template>
  <div class="az">
    <div v-for="z in zeilen" :key="z.titel" class="az__zeile" role="group" :aria-label="z.titel">
      <span class="az__name">{{ z.titel }}</span>
      <label>von <input type="time" :value="z.schicht?.von ?? ''" @change="setzen(z, 'von', $event)"></label>
      <label>bis <input type="time" :value="z.schicht?.bis ?? ''" @change="setzen(z, 'bis', $event)"></label>
    </div>
    <p v-if="freitext" class="az__alt">Bisher notiert: {{ freitext }}</p>
  </div>
</template>

<style scoped>
.az {
  display: grid;
  gap: 0.4rem;
}

.az__zeile {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.9rem;
  font-size: var(--groesse-xs);
}

.az__name {
  width: 3.6rem;
  font-weight: var(--gewicht-text-mittel);
}

.az input {
  min-height: 2.4rem;
  padding: 0.25rem 0.5rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.5rem;
  background: var(--farbe-weiss);
  font: inherit;
}

.az input:focus {
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

.az__alt {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

@media (max-width: 40rem) {
  .az__name {
    width: 100%;
  }
}
</style>
