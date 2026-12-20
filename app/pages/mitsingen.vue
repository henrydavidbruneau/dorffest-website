<script setup lang="ts">
// Mitsingen am Handy: zeigt den Text des Lieds, das gerade auf der Bühne dran ist, und springt mit,
// sobald im Vereinsheim „Weiter“ geklickt wird. Wer will, blättert selbst in der Liste – dann springt
// die Seite nicht mehr mit, sondern zeigt oben „Jetzt dran: …“ zum Zurückholen.
definePageMeta({ layout: 'schlicht' })
useSeoMeta({
  title: 'Mitsingen',
  description: 'Die Liedtexte zum Mitsingen bei „Königsdorf singt zusammen“ – immer das Lied, das gerade dran ist.',
})

const { data, verbunden } = useMitsingen()

/** selbst gewähltes Lied; null = dem Live-Lied folgen */
const gewaehlt = ref<number | null>(null)
const listeOffen = ref(false)

const lieder = computed(() => data.value?.lieder ?? [])
const live = computed(() => !!data.value?.termin)
const liveLied = computed(() => lieder.value.find(l => l.id === data.value?.lied) ?? null)
const angezeigt = computed(() => (gewaehlt.value !== null ? lieder.value.find(l => l.id === gewaehlt.value) : null) ?? liveLied.value)
/** Pause- oder Schluss-Kachel auf der Bühne */
const KACHELN: Record<number, 'film' | 'pause' | 'ende'> = { [MITSINGEN_FILM]: 'film', [MITSINGEN_PAUSE]: 'pause', [MITSINGEN_ENDE]: 'ende' }
const kachel = computed(() => KACHELN[data.value?.lied ?? 0] ?? null)
const folgt = computed(() => gewaehlt.value === null || gewaehlt.value === liveLied.value?.id)
const nummer = (id: number | undefined) => lieder.value.findIndex(l => l.id === id) + 1

function zeige(id: number | null) {
  gewaehlt.value = id === liveLied.value?.id ? null : id
  listeOffen.value = false
  nachOben()
}

function blaettern(schritt: number) {
  const i = lieder.value.findIndex(l => l.id === angezeigt.value?.id)
  const neu = lieder.value[i + schritt]
  if (neu) zeige(neu.id)
}

function nachOben() {
  if (import.meta.client) window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}

// neues Lied auf der Bühne → wer mitliest, springt mit nach oben
watch(() => data.value?.lied, (neu, alt) => {
  if (neu !== alt && gewaehlt.value === null) nachOben()
  if (gewaehlt.value === neu) gewaehlt.value = null
})

// Schriftgröße (für alle, die ohne Brille singen), im Browser gemerkt
const schrift = ref(1)
const SCHRIFT_MIN = 0.8
const SCHRIFT_MAX = 1.8
function schriftAendern(schritt: number) {
  schrift.value = Math.round(Math.min(SCHRIFT_MAX, Math.max(SCHRIFT_MIN, schrift.value + schritt)) * 10) / 10
  localStorage.setItem('mitsingen-schrift', String(schrift.value))
}

// Bildschirm nicht ausgehen lassen, solange gesungen wird
let sperre: { release: () => Promise<void> } | null = null
async function wachHalten() {
  const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
  if (!wl || !live.value || document.visibilityState !== 'visible' || sperre) return
  try {
    sperre = await wl.request('screen')
    ;(sperre as unknown as EventTarget).addEventListener?.('release', () => { sperre = null })
  }
  catch {
    sperre = null
  }
}
watch(live, (an) => {
  if (an) wachHalten()
  else sperre?.release().catch(() => {})
})
const beiSichtbar = () => wachHalten()

onMounted(() => {
  const gemerkt = Number(localStorage.getItem('mitsingen-schrift'))
  if (gemerkt >= SCHRIFT_MIN && gemerkt <= SCHRIFT_MAX) schrift.value = gemerkt
  wachHalten()
  document.addEventListener('visibilitychange', beiSichtbar)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', beiSichtbar)
  sperre?.release().catch(() => {})
})
</script>

<template>
  <div class="ms" :style="{ '--ms-schrift': schrift }">
    <!-- Gerade wird nicht gesungen -->
    <div v-if="!live" class="ms__pause">
      <p class="ms__zusatz handschrift">psst …</p>
      <h1 class="ms__pause-titel">Gerade wird nicht gesungen</h1>
      <p v-if="data?.naechster">
        Nächstes Mal:
        <NuxtLink :to="`/termine/${data.naechster.slug}`" class="ms__link">{{ data.naechster.titel }}</NuxtLink><template v-if="data.naechster.beginn">
          am {{ datumAusgeschrieben(data.naechster.beginn) }}</template>.
      </p>
      <p>Lass die Seite einfach offen – sobald es losgeht, erscheint hier der Text.</p>
    </div>

    <template v-else>
      <div class="ms__leiste">
        <span class="ms__live" :class="{ 'ms__live--weg': !verbunden }">
          <span class="ms__punkt" aria-hidden="true" />{{ verbunden ? 'Live' : 'Verbindung weg …' }}
        </span>
        <span class="ms__wo">{{ data?.titel }}</span>
        <span class="ms__werkzeug">
          <button type="button" class="ms__knopf" :disabled="schrift <= SCHRIFT_MIN" aria-label="Schrift kleiner" @click="schriftAendern(-0.1)">A−</button>
          <button type="button" class="ms__knopf ms__knopf--gross" :disabled="schrift >= SCHRIFT_MAX" aria-label="Schrift größer" @click="schriftAendern(0.1)">A+</button>
          <button type="button" class="ms__knopf" :aria-expanded="listeOffen" aria-controls="ms-liste" @click="listeOffen = !listeOffen">Alle Lieder</button>
        </span>
      </div>

      <nav v-if="listeOffen" id="ms-liste" class="ms__liste" aria-label="Alle Lieder">
        <ol>
          <li v-for="(l, i) in lieder" :key="l.id">
            <button type="button" class="ms__eintrag" :class="{ 'ms__eintrag--live': l.id === liveLied?.id, 'ms__eintrag--hier': l.id === angezeigt?.id }" :aria-current="l.id === angezeigt?.id ? 'true' : undefined" @click="zeige(l.id)">
              <span class="ms__nr">{{ i + 1 }}</span>
              <span class="ms__eintrag-titel">{{ l.titel }}<small v-if="l.interpret">{{ l.interpret }}</small></span>
              <span v-if="l.id === liveLied?.id" class="ms__marke">jetzt</span>
            </button>
          </li>
        </ol>
      </nav>

      <button v-if="!folgt && liveLied" type="button" class="ms__zurueck" @click="zeige(null)">
        Jetzt dran: <strong>{{ liveLied.titel }}</strong> →
      </button>

      <article v-if="angezeigt" :key="angezeigt.id" class="ms__lied" aria-live="polite">
        <p class="ms__nummer">Lied {{ nummer(angezeigt.id) }} von {{ lieder.length }}</p>
        <h1 class="ms__titel">{{ angezeigt.titel }}</h1>
        <p v-if="angezeigt.interpret" class="ms__interpret">{{ angezeigt.interpret }}</p>
        <MitsingenLiedtext :text="angezeigt.text" class="ms__text" />
        <p class="ms__blaettern">
          <button type="button" class="ms__knopf" :disabled="nummer(angezeigt.id) <= 1" @click="blaettern(-1)">‹ vorheriges</button>
          <button type="button" class="ms__knopf" :disabled="nummer(angezeigt.id) >= lieder.length" @click="blaettern(1)">nächstes ›</button>
        </p>
      </article>

      <div v-else-if="kachel === 'film'" class="ms__pause">
        <p class="ms__zusatz handschrift">Film ab!</p>
        <h1 class="ms__pause-titel">{{ MITSINGEN_SPENDE.name }}</h1>
        <p>Schau mal nach vorn – ein kurzer Film zu „{{ MITSINGEN_SPENDE.titel }}“. Danach machen wir Pause.</p>
        <p><a :href="MITSINGEN_FILM_INFO.link" class="ms__link" target="_blank" rel="noopener">Film auf Instagram ↗</a></p>
      </div>

      <div v-else-if="kachel === 'pause'" class="ms__pause">
        <p class="ms__zusatz handschrift">Pause!</p>
        <h1 class="ms__pause-titel">{{ MITSINGEN_SPENDE.titel }}</h1>
        <p>{{ MITSINGEN_SPENDE.text }}</p>
        <p><a :href="MITSINGEN_SPENDE.link" class="ms__spenden" target="_blank" rel="noopener">Jetzt spenden bei {{ MITSINGEN_SPENDE.name }} ↗</a></p>
        <p>Gleich geht's weiter – der nächste Text erscheint dann hier von selbst.</p>
      </div>

      <div v-else-if="kachel === 'ende'" class="ms__pause">
        <p class="ms__zusatz handschrift">Danke fürs Mitsingen!</p>
        <h1 class="ms__pause-titel">Schön, dass ihr da wart!</h1>
        <p>Bis zum nächsten Mal! Unter „Alle Lieder“ kannst du die Texte noch mal nachlesen.</p>
      </div>

      <div v-else class="ms__pause">
        <p class="ms__zusatz handschrift">gleich geht's los!</p>
        <h1 class="ms__pause-titel">{{ data?.titel }}</h1>
        <p>Sobald das erste Lied dran ist, steht hier sein Text. Bis dahin kannst du unter „Alle Lieder“ schon mal reinschauen.</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.ms {
  --liedtext-akzent: var(--farbe-gelb);
  width: 100%;
  max-width: 42rem;
  margin-inline: auto;
  padding-inline: var(--seitenrand);
}

.ms__pause {
  padding-block: clamp(2rem, 8vw, 5rem);
  text-align: center;
  font-size: var(--groesse-l);
}

.ms__zusatz {
  margin: 0;
  font-size: 2rem;
  color: var(--farbe-pfirsich);
}

.ms__pause-titel {
  margin: 0 0 var(--abstand-m);
  color: var(--farbe-creme);
  font-family: var(--schrift-display);
  font-size: clamp(2rem, 9vw, 3.5rem);
  font-weight: 900;
  line-height: 1;
  text-transform: uppercase;
}

.ms__link {
  color: var(--farbe-gelb);
}

.ms__spenden {
  display: inline-block;
  margin-block: var(--abstand-s, 0.75rem);
  padding: 0.8em 1.4em;
  border-radius: 999px;
  background: var(--farbe-gelb);
  color: var(--farbe-lila);
  font-family: var(--schrift-display);
  font-weight: 900;
  text-decoration: none;
  text-transform: uppercase;
}

/* Leiste oben, bleibt beim Scrollen stehen */
.ms__leiste {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
  margin-inline: calc(-1 * var(--seitenrand));
  padding: 0.6rem var(--seitenrand);
  background: var(--farbe-lila);
  border-bottom: 1px solid color-mix(in srgb, var(--farbe-creme) 25%, transparent);
}

.ms__live {
  display: inline-flex;
  gap: 0.4rem;
  align-items: center;
  font-size: var(--groesse-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--farbe-gelb);
}

.ms__punkt {
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 50%;
  background: currentcolor;
  animation: ms-puls 1.6s ease-in-out infinite;
}

.ms__live--weg {
  color: var(--farbe-pfirsich);
}

.ms__live--weg .ms__punkt {
  animation: none;
  opacity: 0.5;
}

@keyframes ms-puls {
  50% { opacity: 0.3; }
}

.ms__wo {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: var(--groesse-xs);
  white-space: nowrap;
  text-overflow: ellipsis;
  opacity: 0.8;
}

.ms__werkzeug {
  display: flex;
  gap: 0.4rem;
}

.ms__knopf {
  min-height: 2.5rem;
  padding: 0.35rem 0.8rem;
  border: 1.5px solid color-mix(in srgb, var(--farbe-creme) 60%, transparent);
  border-radius: var(--radius-m, 0.5rem);
  background: transparent;
  color: var(--farbe-creme);
  font: inherit;
  font-size: var(--groesse-xs);
  font-weight: 500;
  cursor: pointer;
}

.ms__knopf--gross {
  font-size: var(--groesse-s);
}

.ms__knopf:disabled {
  opacity: 0.4;
  cursor: default;
}

.ms__knopf:not(:disabled):hover {
  background: color-mix(in srgb, var(--farbe-creme) 12%, transparent);
}

/* Liste aller Lieder */
.ms__liste ol {
  margin: 0;
  padding: 0.5rem 0;
  list-style: none;
  border-bottom: 1px solid color-mix(in srgb, var(--farbe-creme) 25%, transparent);
}

.ms__eintrag {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr) auto;
  gap: 0.75rem;
  align-items: center;
  width: 100%;
  padding: 0.6rem 0.25rem;
  border: 0;
  border-radius: 0.4rem;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.ms__eintrag:hover,
.ms__eintrag--hier {
  background: color-mix(in srgb, var(--farbe-creme) 12%, transparent);
}

.ms__nr {
  font-family: var(--schrift-display);
  font-size: 1.25rem;
  text-align: right;
  color: var(--farbe-pfirsich);
}

.ms__eintrag-titel {
  display: flex;
  flex-direction: column;
  font-weight: 500;
}

.ms__eintrag-titel small {
  font-weight: 300;
  opacity: 0.75;
}

.ms__eintrag--live .ms__nr {
  color: var(--farbe-gelb);
}

.ms__marke {
  padding: 0.1rem 0.5rem;
  border-radius: 1rem;
  background: var(--farbe-gelb);
  color: var(--farbe-lila);
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
}

/* „Jetzt dran: …“ – klebt unter der Leiste */
.ms__zurueck {
  position: sticky;
  top: 3.6rem;
  z-index: 4;
  display: block;
  width: 100%;
  margin-top: 0.75rem;
  padding: 0.7rem 1rem;
  border: 0;
  border-radius: 0.6rem;
  background: var(--farbe-gelb);
  color: var(--farbe-lila);
  font: inherit;
  text-align: left;
  cursor: pointer;
  box-shadow: 0 0.3rem 1rem rgb(0 0 0 / 25%);
}

/* das Lied */
.ms__lied {
  padding-block: clamp(1.25rem, 5vw, 2.5rem);
}

.ms__nummer {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--farbe-pfirsich);
}

.ms__titel {
  margin: 0.2rem 0 0;
  color: var(--farbe-creme);
  font-family: var(--schrift-display);
  font-size: calc(clamp(2rem, 9vw, 3rem) * var(--ms-schrift));
  font-weight: 900;
  line-height: 1;
  text-transform: uppercase;
  overflow-wrap: anywhere;
}

.ms__interpret {
  margin: 0.3rem 0 0;
  font-family: var(--schrift-hand);
  font-size: calc(1.75rem * var(--ms-schrift));
  line-height: 1.1;
  color: var(--farbe-pfirsich);
}

.ms__text {
  margin-top: 1.5rem;
  font-size: calc(1.2rem * var(--ms-schrift));
  font-weight: 400;
  line-height: 1.5;
}

.ms__blaettern {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  margin: 2rem 0 0;
}
</style>
