<script setup lang="ts">
// Fortschritt einer Planung als Wimpelkette: ein Wimpel je Bereich, füllt sich (von der Spitze her) mit Farbe.
// Fertig = voll + ✓. Überfällig = hängt schief, roter Punkt. Alles fertig = Stempel „Startklar!“
// (und einmal Konfetti, wenn es gerade passiert – nicht bei prefers-reduced-motion).
const props = withDefaults(defineProps<{
  stand: PlanungStand
  /** klein für Listen und Dashboard: ohne Beschriftung, nicht klickbar */
  klein?: boolean
}>(), { klein: false })
// eigene IDs je Kette (mehrere Ketten auf einer Seite, z.B. in der Terminliste)
const uid = `wk${useId()}`
const emit = defineEmits<{ bereich: [schluessel: PlanungBereich] }>()

const FARBEN = ['var(--farbe-lila)', 'var(--farbe-orange)', 'var(--farbe-flieder)', '#d8a400']
const B = 100 // Abstand der Wimpel im SVG
const breite = PLANUNG_BEREICHE.length * B
const durchhang = 14
// Schnur als sanfter Bogen; y an Stelle x
const schnurY = (x: number) => 10 + durchhang * Math.sin(Math.PI * (x / breite))
const schnur = `M0 10 Q ${breite / 2} ${10 + durchhang * 2} ${breite} 10`

const wimpel = computed(() => props.stand.bereiche.map((b, i) => {
  const x = i * B + B / 2
  const y = schnurY(x)
  return {
    ...b,
    name: PLANUNG_BEREICHE[i]!.name,
    kurz: PLANUNG_BEREICHE[i]!.kurz,
    x, y,
    farbe: FARBEN[i % FARBEN.length]!,
    drehung: b.ueberfaellig ? (i % 2 ? 9 : -9) : 0,
    leer: b.gesamt === 0,
    // füllt sich von der Spitze her; Höhe so, dass die gefärbte Fläche dem Anteil entspricht
    hoehe: Math.sqrt(b.anteil),
  }
}))

// Wimpel-Dreieck (lokale Koordinaten, Aufhängung oben in der Mitte)
const W = 72
const H = 84
const dreieck = `M${-W / 2} 0 L${W / 2} 0 L0 ${H} Z`

const konfetti = ref(false)
watch(() => props.stand.startklar, (jetzt, vorher) => {
  if (props.klein || !jetzt || vorher !== false) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  konfetti.value = true
  setTimeout(() => (konfetti.value = false), 2600)
})
const schnipsel = Array.from({ length: 36 }, (_, i) => ({
  links: `${(i * 37) % 100}%`,
  farbe: FARBEN[i % FARBEN.length],
  verzoegerung: `${(i % 9) * 60}ms`,
  drehung: `${(i * 47) % 360}deg`,
}))

const beschreibung = computed(() => `${props.stand.erledigt} von ${props.stand.gesamt} erledigt${props.stand.startklar ? ', startklar' : ''}`)
</script>

<template>
  <div class="wk" :class="{ 'wk--klein': klein, 'wk--startklar': stand.startklar }">
    <svg :viewBox="`-4 0 ${breite + 8} ${H + 40}`" class="wk__svg" role="img" :aria-label="`Fortschritt: ${beschreibung}`">
      <defs>
        <clipPath v-for="w in wimpel" :id="`${uid}-${w.bereich}`" :key="w.bereich">
          <rect :x="-W / 2" :y="H * (1 - w.hoehe)" :width="W" :height="H * w.hoehe + 1" />
        </clipPath>
      </defs>
      <path :d="schnur" class="wk__schnur" />
      <g
        v-for="w in wimpel"
        :key="w.bereich"
        class="wk__wimpel"
        :class="{ 'wk__wimpel--fertig': w.fertig && !w.leer, 'wk__wimpel--leer': w.leer }"
        :style="{ transform: `translate(${w.x}px, ${w.y}px) rotate(${w.drehung}deg)` }"
      >
        <path :d="dreieck" class="wk__stoff" />
        <path :d="dreieck" :fill="w.farbe" :clip-path="`url(#${uid}-${w.bereich})`" class="wk__fuellung" />
        <path :d="dreieck" class="wk__rand" :stroke="w.farbe" />
        <text v-if="w.fertig && !w.leer" x="0" :y="H * 0.42" class="wk__haken" text-anchor="middle">✓</text>
        <circle v-if="w.ueberfaellig" :cx="W / 2 - 6" cy="10" r="7" class="wk__punkt" />
      </g>
    </svg>

    <ul v-if="!klein" class="wk__namen">
      <li v-for="w in wimpel" :key="w.bereich">
        <button type="button" class="wk__name" :style="{ '--wk-farbe': w.farbe }" :title="`${w.name}: ${w.erledigt} von ${w.gesamt}${w.ueberfaellig ? `, ${w.ueberfaellig} überfällig` : ''}`" @click="emit('bereich', w.bereich)">
          <span class="wk__kurz">{{ w.kurz }}</span>
          <span class="wk__zahl" :class="{ 'wk__zahl--rot': w.ueberfaellig }">{{ w.leer ? '–' : `${w.erledigt}/${w.gesamt}` }}</span>
        </button>
      </li>
    </ul>

    <p v-if="stand.startklar" class="wk__stempel" :class="{ 'wk__stempel--klein': klein }" aria-hidden="true">Startklar!</p>

    <div v-if="konfetti" class="wk__konfetti" aria-hidden="true">
      <span v-for="(s, i) in schnipsel" :key="i" :style="{ left: s.links, background: s.farbe, animationDelay: s.verzoegerung, rotate: s.drehung }" />
    </div>
  </div>
</template>

<style scoped>
.wk {
  position: relative;
}

.wk__svg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}

.wk__schnur {
  fill: none;
  stroke: #8a7d6b;
  stroke-width: 2.5;
}

.wk__wimpel {
  transform-box: view-box;
  transition: transform 0.5s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.wk__stoff {
  fill: var(--farbe-weiss);
}

.wk clipPath rect {
  transition: y 0.6s ease, height 0.6s ease;
}

.wk__rand {
  fill: none;
  stroke-width: 3;
  stroke-linejoin: round;
}

.wk__wimpel--leer .wk__rand {
  stroke: var(--vh-rand-stark);
  stroke-dasharray: 5 5;
}

.wk__haken {
  fill: var(--farbe-weiss);
  font-family: var(--schrift-text);
  font-weight: 700;
  font-size: 30px;
}

.wk__punkt {
  fill: #c0261a;
  stroke: var(--farbe-weiss);
  stroke-width: 2.5;
}

.wk__namen {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  margin: 0.25rem 0 0;
  padding: 0;
  list-style: none;
}

.wk__name {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding: 0.2rem 0;
  border: 0;
  border-radius: 0.4rem;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.wk__name:hover {
  background: rgb(122 42 126 / 0.08);
}

.wk__kurz {
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
}

.wk__zahl {
  font-size: 0.75rem;
  color: var(--vh-gedaempft);
}

.wk__zahl--rot {
  color: #a1260d;
  font-weight: var(--gewicht-text-fett);
  opacity: 1;
}

.wk__stempel {
  position: absolute;
  top: 38%;
  left: 50%;
  margin: 0;
  padding: 0.15em 0.5em;
  border: 0.12em solid #1f7a3a;
  border-radius: 0.3em;
  background: rgb(255 255 255 / 0.9);
  color: #1f7a3a;
  font-family: var(--schrift-display);
  font-size: clamp(2rem, 6vw, 3.75rem);
  text-transform: uppercase;
  transform: translate(-50%, -50%) rotate(-8deg);
  animation: stempeln 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
  pointer-events: none;
}

.wk__stempel--klein {
  top: 40%;
  font-size: 1.1rem;
  animation: none;
}

@keyframes stempeln {
  from {
    opacity: 0;
    transform: translate(-50%, -50%) rotate(-8deg) scale(2.2);
  }
}

.wk__konfetti {
  position: absolute;
  inset: -2rem 0 auto;
  height: 20rem;
  overflow: hidden;
  pointer-events: none;
}

.wk__konfetti span {
  position: absolute;
  top: -1rem;
  width: 0.5rem;
  height: 0.9rem;
  border-radius: 2px;
  animation: fallen 2.2s ease-in forwards;
}

@keyframes fallen {
  to {
    transform: translateY(20rem) rotate(540deg);
    opacity: 0;
  }
}

/* klein: Listen, Dashboard */
.wk--klein .wk__schnur {
  stroke-width: 4;
}

/* am Handy ist es für acht Namen unter den Wimpeln zu eng: Namen als 4×2-Raster,
   je mit einem kleinen Wimpel in der Farbe davor */
@media (max-width: 40rem) {
  .wk__namen {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.15rem 0.1rem;
    margin-top: 0.5rem;
  }

  .wk__name {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: 0.2rem;
    align-items: baseline;
    justify-items: start;
    padding: 0.25rem 0.1rem;
    text-align: left;
  }

  .wk__name::before {
    content: '';
    grid-row: span 2;
    align-self: start;
    width: 0.5rem;
    height: 0.6rem;
    margin-top: 0.2rem;
    background: var(--wk-farbe);
    clip-path: polygon(0 0, 100% 0, 50% 100%);
  }

  .wk__kurz {
    max-width: 100%;
    overflow: hidden;
    font-size: 0.7rem;
    letter-spacing: -0.01em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .wk__zahl {
    font-size: 0.68rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .wk__wimpel,
  .wk clipPath rect {
    transition: none;
  }

  .wk__stempel {
    animation: none;
  }
}
</style>
