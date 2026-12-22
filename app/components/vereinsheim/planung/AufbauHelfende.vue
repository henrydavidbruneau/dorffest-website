<script setup lang="ts">
// Im Bereich „Auf- und Abbau“: Haben wir genug Leute für Aufbau und Abbau? Zieht die Zahlen aus den
// „Aufgaben vor Ort“; „Wie viele braucht es?“ setzt dort die Plätze (und legt die Aufgabe bei Bedarf an).
import type { SchichtVoll } from '~/composables/usePlanungTreffen'

const hf = inject(PLANUNG_HELFENDE_KEY)!
const zuReiter = inject(PLANUNG_REITER_KEY, null)

const zeilen = computed(() => [
  { titel: 'Aufbau', vorlage: AUFBAU_VORLAGE as string | null, schicht: hf.schichten.value.find(istAufbau) ?? null },
  { titel: 'Abbau', vorlage: null, schicht: hf.schichten.value.find(s => s.titel.trim().toLowerCase() === 'abbau') ?? null },
])

function stand(s: SchichtVoll | null) {
  if (!s) return { text: 'noch keine Aufgabe', art: 'offen' }
  const dabei = `${s.helfende.length} dabei`
  if (!s.plaetze) return { text: dabei, art: 'offen' }
  const frei = helferFrei(s, s.helfende)
  return frei ? { text: `${dabei}, ${frei} ${frei === 1 ? 'fehlt' : 'fehlen'} noch`, art: 'fehlt' } : { text: `${dabei}, reicht ✓`, art: 'voll' }
}

async function brauchen(z: { titel: string, vorlage: string | null, schicht: SchichtVoll | null }, e: Event) {
  const zahl = Math.floor(Number((e.target as HTMLInputElement).value)) || null
  const plaetze = zahl && zahl > 0 ? Math.min(zahl, 99) : null
  if (z.schicht) {
    if (plaetze !== z.schicht.plaetze) await hf.schichtAendern(z.schicht.id, { plaetze })
  }
  else if (plaetze) await hf.schichtAnlegen({ titel: z.titel, vorlage: z.vorlage, plaetze, beschreibung: null })
}
</script>

<template>
  <div class="ah">
    <h3 class="ah__titel">Haben wir genug Helfer*innen?</h3>
    <ul class="ah__liste">
      <li v-for="z in zeilen" :key="z.titel" class="ah__zeile">
        <strong>{{ z.titel }}</strong>
        <label class="ah__zahl">
          braucht
          <input type="number" inputmode="numeric" min="1" max="99" placeholder="?" :value="z.schicht?.plaetze ?? ''" :aria-label="`${z.titel}: Wie viele Leute braucht es?`" @change="brauchen(z, $event)">
          Leute{{ z.schicht?.zeiten?.length ? ' je Schicht' : '' }}
        </label>
        <span class="ah__stand" :class="`ah__stand--${stand(z.schicht).art}`">{{ stand(z.schicht).text }}</span>
      </li>
    </ul>
    <button v-if="zuReiter" type="button" class="vh-aktion" @click="zuReiter('helfende')">Leute eintragen oder Link teilen →</button>
  </div>
</template>

<style scoped>
.ah {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: start;
  gap: 0.5rem;
}

.ah__titel {
  margin: 0;
  font-family: var(--schrift-text);
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-fett);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--vh-gedaempft);
}

.ah__liste {
  display: grid;
  gap: 0.4rem;
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ah__zeile {
  display: grid;
  grid-template-columns: 5rem auto minmax(0, 1fr);
  align-items: center;
  gap: 0.3rem 1rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
  font-size: var(--groesse-s);
}

.ah__zahl {
  white-space: nowrap;
}

.ah__zahl input {
  width: 3.6rem;
  min-height: 2.25rem;
  margin-inline: 0.25rem;
  padding: 0.25rem 0.4rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.5rem;
  background: var(--farbe-weiss);
  font: inherit;
  text-align: center;
}

.ah__stand {
  justify-self: end;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.ah__stand--fehlt {
  color: var(--farbe-orange-text);
  font-weight: var(--gewicht-text-mittel);
}

.ah__stand--voll {
  color: #1f7a3a;
  font-weight: var(--gewicht-text-mittel);
}

@media (max-width: 40rem) {
  .ah__zeile {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .ah__stand {
    grid-column: 1 / -1;
    justify-self: start;
  }
}
</style>
