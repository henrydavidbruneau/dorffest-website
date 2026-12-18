<script setup lang="ts">
// Zeichnet einen Raumplan als SVG (Einheit: Meter). Ohne `bearbeiten` nur Vorschau;
// mit `bearbeiten` meldet sie Zeiger-Ereignisse an den Editor (verschieben, Größe ziehen, abwählen).
import type { RaumElement, Raumplan } from '#shared/utils/raumplan'

const props = defineProps<{ plan: Raumplan, auswahl?: string | null, bearbeiten?: boolean }>()
const emit = defineEmits<{
  greifen: [e: PointerEvent, id: string]
  ziehen: [e: PointerEvent, id: string]
  leer: []
  waehlen: [id: string]
  taste: [e: KeyboardEvent, id: string]
}>()

const id = useId()
const RAND = 0.6
const viewBox = computed(() => `${-RAND} ${-RAND} ${props.plan.breite + 2 * RAND} ${props.plan.tiefe + 2 * RAND}`)

const typ = (el: RaumElement) => RAUM_TYPEN[el.typ] ?? RAUM_TYPEN.material
const mitte = (el: RaumElement) => ({ x: el.x + el.b / 2, y: el.y + el.h / 2 })
const name = (el: RaumElement) => el.text.trim() || typ(el).name
// Beschriftung passt sich der Breite an; reicht der Platz nicht, steht nur das Symbol da
const ZEICHEN = 0.58 // ungefähre Zeichenbreite in em
function label(el: RaumElement) {
  const t = typ(el)
  if (t.form === 'text') return { text: el.text.trim() || 'Text', groesse: Math.max(0.25, el.h * 0.6) }
  const voll = `${t.symbol} ${name(el)}`
  const hoehe = t.form === 'linie' ? 0.3 : el.h * 0.5
  const passt = Math.min(0.38, hoehe, (el.b * 0.92) / (ZEICHEN * voll.length))
  if (passt >= 0.17) return { text: voll, groesse: passt }
  return { text: t.symbol, groesse: Math.min(0.38, Math.max(0.18, Math.min(el.b, el.h) * 0.6)) }
}

function greifen(e: PointerEvent, el: RaumElement) {
  if (!props.bearbeiten) return
  e.stopPropagation()
  emit('greifen', e, el.id)
}
function ziehen(e: PointerEvent, el: RaumElement) {
  e.stopPropagation()
  emit('ziehen', e, el.id)
}
</script>

<template>
  <svg
    class="rz"
    :class="{ 'rz--bearbeiten': bearbeiten }"
    :viewBox="viewBox"
    role="img"
    :aria-label="`Raumplan ${plan.breite} mal ${plan.tiefe} Meter mit ${plan.elemente.length} Elementen`"
    @pointerdown="bearbeiten && emit('leer')"
  >
    <defs>
      <pattern :id="`${id}-raster`" width="1" height="1" patternUnits="userSpaceOnUse">
        <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#e4dccd" stroke-width="0.015" />
      </pattern>
    </defs>

    <!-- Raum -->
    <rect x="0" y="0" :width="plan.breite" :height="plan.tiefe" fill="#fffdf7" />
    <rect x="0" y="0" :width="plan.breite" :height="plan.tiefe" :fill="`url(#${id}-raster)`" />
    <rect x="0" y="0" :width="plan.breite" :height="plan.tiefe" fill="none" stroke="#3a2a3a" stroke-width="0.08" />
    <text :x="plan.breite / 2" :y="-0.2" class="rz__mass" text-anchor="middle">{{ meter(plan.breite) }}</text>
    <text :x="-0.2" :y="plan.tiefe / 2" class="rz__mass" text-anchor="middle" :transform="`rotate(-90 ${-0.2} ${plan.tiefe / 2})`">{{ meter(plan.tiefe) }}</text>

    <!-- Elemente -->
    <g
      v-for="el in plan.elemente"
      :key="el.id"
      class="rz__el"
      :class="{ 'rz__el--aktiv': el.id === auswahl }"
      :tabindex="bearbeiten ? 0 : undefined"
      :role="bearbeiten ? 'button' : undefined"
      :aria-label="bearbeiten ? `${name(el)}, ${meter(el.b)} mal ${meter(el.h)}. Pfeiltasten verschieben, R drehen, Entf löschen` : undefined"
      :aria-pressed="bearbeiten ? el.id === auswahl : undefined"
      @pointerdown="greifen($event, el)"
      @keydown="bearbeiten && emit('taste', $event, el.id)"
      @focus="bearbeiten && el.id !== auswahl && emit('waehlen', el.id)"
    >
      <title>{{ name(el) }} · {{ meter(el.b) }} × {{ meter(el.h) }}</title>
      <g :transform="`rotate(${el.drehung} ${mitte(el).x} ${mitte(el).y})`">
        <ellipse
          v-if="typ(el).form === 'rund'"
          :cx="mitte(el).x" :cy="mitte(el).y" :rx="el.b / 2" :ry="el.h / 2"
          :fill="typ(el).farbe" stroke="#5a4a3a" stroke-width="0.02"
        />
        <template v-else-if="typ(el).form === 'linie'">
          <rect :x="el.x" :y="el.y - 0.15" :width="el.b" :height="el.h + 0.3" fill="transparent" />
          <line
            :x1="el.x" :y1="mitte(el).y" :x2="el.x + el.b" :y2="mitte(el).y"
            stroke="#5a4a3a" stroke-width="0.015"
          />
          <line
            :x1="el.x" :y1="mitte(el).y" :x2="el.x + el.b" :y2="mitte(el).y"
            :stroke="typ(el).farbe" stroke-width="0.12" stroke-linecap="round" stroke-dasharray="0.001 0.25"
          />
        </template>
        <rect
          v-else-if="typ(el).form === 'text'"
          :x="el.x" :y="el.y" :width="el.b" :height="el.h" fill="transparent"
          :stroke="el.id === auswahl ? '#8e6fe0' : 'none'" stroke-width="0.02"
        />
        <rect
          v-else
          :x="el.x" :y="el.y" :width="el.b" :height="el.h" rx="0.05"
          :fill="typ(el).farbe" stroke="#5a4a3a" stroke-width="0.02"
        />
        <!-- Auswahl + Griff zum Größe-Ziehen (unten rechts) -->
        <template v-if="bearbeiten && el.id === auswahl">
          <rect
            :x="el.x - 0.06" :y="el.y - 0.06" :width="el.b + 0.12" :height="el.h + 0.12"
            fill="none" stroke="#7a2a7e" stroke-width="0.04" stroke-dasharray="0.12 0.08"
            pointer-events="none"
          />
          <circle
            class="rz__griff"
            :cx="el.x + el.b + 0.06" :cy="el.y + el.h + 0.06" r="0.16"
            @pointerdown="ziehen($event, el)"
          >
            <title>Größe ziehen</title>
          </circle>
        </template>
      </g>
      <text
        :x="mitte(el).x" :y="typ(el).form === 'linie' ? mitte(el).y - 0.32 : mitte(el).y"
        class="rz__label"
        :class="{ 'rz__label--weiss': el.typ === 'tuer' }"
        :font-size="label(el).groesse"
        text-anchor="middle" dominant-baseline="central"
        pointer-events="none"
      >{{ label(el).text }}</text>
    </g>
  </svg>
</template>

<style scoped>
.rz {
  display: block;
  width: 100%;
  height: auto;
  font-family: var(--schrift-text);
  user-select: none;
}

.rz__mass {
  font-size: 0.3px;
  fill: var(--vh-gedaempft, #6b6470);
}

.rz__label {
  fill: #2a1f2a;
}

.rz__label--weiss {
  fill: #fff;
}

.rz--bearbeiten .rz__el {
  cursor: grab;
  touch-action: none;
}

.rz--bearbeiten .rz__el:active {
  cursor: grabbing;
}

.rz__el:focus {
  outline: none;
}

.rz__el:focus-visible > g > :first-child {
  stroke: #7a2a7e;
  stroke-width: 0.06;
}

.rz__griff {
  fill: #fff;
  stroke: #7a2a7e;
  stroke-width: 0.04;
  cursor: nwse-resize;
  touch-action: none;
}
</style>
