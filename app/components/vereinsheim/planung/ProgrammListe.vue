<script setup lang="ts">
// Programmplan zum Lesen: Uhrzeit, was, wer, wie lange. Klein im Bereich „Programm“, `gross` in der
// Ansicht für Druck und iPad (mit Notizen; `jetzt` = ID des Punkts, der gerade dran ist).
import type { PlanungMitwirkende, PlanungProgramm } from '#shared/types/planung'

const props = defineProps<{ programm: PlanungProgramm[], mitwirkende: PlanungMitwirkende[], gross?: boolean, jetzt?: number | null }>()
const zeilen = computed(() => programmZeiten([...props.programm].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id)))
/** nur, wenn der Name nicht schon im Titel steht */
const wer = (p: PlanungProgramm) => {
  const m = props.mitwirkende.find(x => x.id === p.mitwirkende)
  return m && !p.titel.toLowerCase().includes(m.name.toLowerCase()) ? m.name : ''
}
</script>

<template>
  <ol class="pr" :class="{ 'pr--gross': gross }">
    <li v-for="z in zeilen" :key="z.zeile.id" class="pr__zeile" :class="{ 'pr__zeile--pause': z.zeile.art === 'pause', 'pr__zeile--jetzt': jetzt === z.zeile.id }" :aria-current="jetzt === z.zeile.id ? 'time' : undefined">
      <span class="pr__zeit">{{ z.von ?? '–' }}</span>
      <span class="pr__was">
        <strong>{{ z.zeile.titel }}</strong><template v-if="wer(z.zeile)"> · {{ wer(z.zeile) }}</template>
        <span v-if="jetzt === z.zeile.id" class="pr__jetzt">jetzt</span>
        <span v-if="gross && z.zeile.notiz" class="pr__notiz">{{ z.zeile.notiz }}</span>
      </span>
      <span class="pr__dauer">{{ z.zeile.dauer ? dauerText(z.zeile.dauer) : '' }}</span>
    </li>
  </ol>
</template>

<style scoped>
.pr {
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--vh-rand, #e5dfd3);
  list-style: none;
  font-size: var(--groesse-s);
}

.pr__zeile {
  display: grid;
  grid-template-columns: 3.5em minmax(0, 1fr) auto;
  gap: 0.75em;
  padding: 0.4em 0.5em;
  border-bottom: 1px solid var(--vh-rand, #e5dfd3);
  break-inside: avoid;
}

.pr__zeile--pause {
  background: var(--farbe-creme);
}

.pr__zeile--pause strong {
  font-weight: var(--gewicht-text);
}

.pr__zeit {
  font-weight: var(--gewicht-text-fett);
  font-variant-numeric: tabular-nums;
  color: var(--farbe-lila);
}

.pr__was {
  min-width: 0;
  overflow-wrap: anywhere;
}

.pr__dauer {
  font-size: 0.85em;
  color: #6b6258;
  white-space: nowrap;
}

.pr__notiz {
  display: block;
  font-size: 0.8em;
  color: #6b6258;
  white-space: pre-wrap;
}

.pr--gross {
  font-size: clamp(1.1rem, 2.2vw, 1.6rem);
}

.pr--gross .pr__zeile {
  padding-block: 0.6em;
}

.pr--gross .pr__zeile--pause {
  background: var(--farbe-pfirsich);
}

.pr--gross .pr__zeile--jetzt {
  background: var(--farbe-gelb);
}

.pr__jetzt {
  display: inline-block;
  margin-left: 0.5em;
  padding: 0 0.6em;
  border-radius: 999px;
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
  font-size: 0.7em;
}

@media print {
  .pr--gross {
    font-size: 13pt;
  }

  .pr--gross .pr__zeile {
    background: none;
  }

  .pr__jetzt {
    display: none;
  }
}
</style>
