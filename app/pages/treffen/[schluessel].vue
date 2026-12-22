<script setup lang="ts">
// Terminumfrage fürs Orga-Treffen einer Planung (/treffen/:schluessel) – ohne Konto.
// Angemeldete im Vereinsheim haben ihren Namen schon drin; abstimmen ändert die eigene Zeile.
import type { TreffenOeffentlich } from '#shared/types/planung'

definePageMeta({ layout: 'schlicht' })
useSeoMeta({ title: 'Wann treffen wir uns?', robots: 'noindex, nofollow' })
useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }] })

const route = useRoute()
const schluessel = computed(() => String(route.params.schluessel))
const url = computed(() => `/api/treffen/${encodeURIComponent(schluessel.value)}`)
const { data, error, refresh } = await useFetch<TreffenOeffentlich>(url, { key: `treffen-${schluessel.value}` })

const meine = computed(() => data.value?.stimmen.find(s => s.meine) ?? null)
const form = reactive({ name: '', website: '', turnstile: '' })
const antworten = ref<Record<string, TreffenAntwort>>({})
const bearbeiten = ref(false)

watch(data, (d) => {
  if (!d) return
  form.name = meine.value?.name || form.name || d.ichName || ''
  antworten.value = { ...(meine.value?.antworten ?? {}) }
  bearbeiten.value = !meine.value
}, { immediate: true })

const REIHE: TreffenAntwort[] = ['ja', 'vielleicht', 'nein']
const ZEICHEN: Record<TreffenAntwort, string> = { ja: '✓', vielleicht: '(✓)', nein: '✗' }
const WORT: Record<TreffenAntwort, string> = { ja: 'kann', vielleicht: 'wenn’s sein muss', nein: 'kann nicht' }

function weiter(id: number) {
  const jetzt = antworten.value[id]
  antworten.value = { ...antworten.value, [id]: REIHE[(jetzt ? REIHE.indexOf(jetzt) + 1 : 0) % REIHE.length]! }
}

const zusagen = (id: number) => data.value?.stimmen.filter(s => s.antworten[id] === 'ja').length ?? 0
const vielleicht = (id: number) => data.value?.stimmen.filter(s => s.antworten[id] === 'vielleicht').length ?? 0
const beste = computed(() => {
  const o = data.value?.optionen ?? []
  const punkte = o.map(x => zusagen(x.id) * 2 + vielleicht(x.id))
  const max = Math.max(0, ...punkte)
  return new Set(max ? o.filter((_, i) => punkte[i] === max).map(x => x.id) : [])
})

const { status, fehler, senden } = useFormular(url)
async function absenden() {
  await senden({ ...form, antworten: antworten.value })
  if (status.value === 'fertig') await refresh()
}
</script>

<template>
  <div class="tr">
    <div class="tr__karte">
      <div v-if="error || !data" class="tr__leer">
        <p class="tr__zusatz handschrift">schade!</p>
        <h1 class="tr__titel">Diesen Link gibt es nicht (mehr)</h1>
        <p>Frag am besten nochmal in der Gruppe nach dem aktuellen Link.</p>
      </div>

      <template v-else>
        <p class="tr__zusatz handschrift">{{ data.planung }}</p>
        <h1 class="tr__titel">{{ data.titel }}</h1>
        <p v-if="data.ort" class="tr__ort">📍 {{ data.ort }}</p>

        <div v-if="data.beginn" class="tr__fest" role="status">
          <p class="tr__fest-label">Der Termin steht:</p>
          <p class="tr__fest-datum">{{ datumAusgeschrieben(data.beginn) }}, {{ uhrzeit(data.beginn) }} Uhr</p>
        </div>

        <template v-else>
          <p class="tr__text">
            Wann kannst du? Klick bei jedem Termin so lange, bis es passt:
            <strong>✓ kann</strong> · <strong>(✓) wenn’s sein muss</strong> · <strong>✗ kann nicht</strong>.
          </p>

          <div class="tr__tabelle-rahmen">
            <table class="tr__tabelle">
              <thead>
                <tr>
                  <th scope="col" class="tr__namekopf">Wer</th>
                  <th v-for="o in data.optionen" :key="o.id" scope="col" :class="{ 'tr__beste': beste.has(o.id) }">
                    <span class="tr__wtag">{{ wochentagKurz(o.beginn) }}</span>
                    <span class="tr__tag">{{ tagMonat(o.beginn) }}</span>
                    <span class="tr__zeit">{{ uhrzeit(o.beginn) }}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(s, i) in data.stimmen.filter(x => !x.meine || !bearbeiten)" :key="i" :class="{ 'tr__meine': s.meine }">
                  <th scope="row">{{ s.name }}<span v-if="s.meine"> (du)</span></th>
                  <td v-for="o in data.optionen" :key="o.id" :class="`tr__a tr__a--${s.antworten[o.id] ?? 'leer'}`">
                    <span :title="s.antworten[o.id] ? WORT[s.antworten[o.id]!] : 'keine Angabe'">{{ s.antworten[o.id] ? ZEICHEN[s.antworten[o.id]!] : '·' }}</span>
                  </td>
                </tr>
                <tr v-if="bearbeiten && data.offen" class="tr__eingabe">
                  <th scope="row">
                    <label class="nur-screenreader" for="tr-name">Dein Name</label>
                    <input id="tr-name" v-model="form.name" class="tr__name" placeholder="Dein Name" maxlength="80" autocomplete="name">
                  </th>
                  <td v-for="o in data.optionen" :key="o.id">
                    <button
                      type="button"
                      :class="`tr__knopf tr__a--${antworten[o.id] ?? 'leer'}`"
                      :aria-label="`${datumAusgeschrieben(o.beginn)}, ${uhrzeit(o.beginn)}: ${antworten[o.id] ? WORT[antworten[o.id]!] : 'noch nichts'}`"
                      @click="weiter(o.id)"
                    >
                      {{ antworten[o.id] ? ZEICHEN[antworten[o.id]!] : '?' }}
                    </button>
                  </td>
                </tr>
                <tr class="tr__summe">
                  <th scope="row">Zusagen</th>
                  <td v-for="o in data.optionen" :key="o.id" :class="{ 'tr__beste': beste.has(o.id) }">
                    {{ zusagen(o.id) }}<span v-if="vielleicht(o.id)" class="tr__klein"> +{{ vielleicht(o.id) }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <form v-if="data.offen && bearbeiten" class="tr__formular" novalidate @submit.prevent="absenden">
            <div class="nur-screenreader" aria-hidden="true">
              <label>Website <input v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off"></label>
            </div>
            <BasisTurnstile v-model="form.turnstile" />
            <p v-if="status === 'fehler'" class="tr__fehler" role="alert">{{ fehler }}</p>
            <BasisKnopf type="submit" :disabled="status === 'sendet'">{{ status === 'sendet' ? 'Wird gespeichert …' : (meine ? 'Änderung speichern' : 'Abstimmen') }}</BasisKnopf>
          </form>
          <p v-else-if="data.offen" class="tr__danke" role="status">
            Danke, {{ meine?.name }}! <button type="button" class="handlink" @click="bearbeiten = true">Antwort ändern</button>
          </p>
          <p v-else class="tr__text">Die Umfrage ist geschlossen.</p>
        </template>
      </template>
    </div>
  </div>
</template>

<style scoped>
.tr {
  display: grid;
  /* minmax: sonst macht die breite Tabelle am Handy die ganze Karte breiter als den Bildschirm */
  grid-template-columns: minmax(0, 1fr);
  place-items: start center;
  padding: var(--abstand-l) var(--abstand-m) var(--abstand-xl);
}

.tr__karte {
  width: min(100%, 46rem);
  padding: clamp(1.25rem, 4vw, 2.5rem);
  border-radius: var(--radius-m);
  background: var(--farbe-creme);
  color: var(--farbe-schwarz);
  box-shadow: var(--schatten-karte);
}

.tr__zusatz {
  margin: 0;
  font-size: var(--groesse-hand-m);
  color: var(--farbe-orange-text);
  transform: rotate(-2deg);
  transform-origin: left;
}

.tr__titel {
  margin: 0.2rem 0 0;
  font-size: clamp(2rem, 4vw, 3rem);
  line-height: 0.95;
  color: var(--farbe-lila);
}

.tr__ort,
.tr__text {
  margin: var(--abstand-s) 0 0;
  line-height: 1.6;
}

.tr__fest {
  margin-top: var(--abstand-m);
  padding: var(--abstand-m);
  border-radius: var(--radius-m);
  background: var(--farbe-gelb);
}

.tr__fest-label {
  margin: 0;
  font-size: var(--groesse-s);
}

.tr__fest-datum {
  margin: 0.2rem 0 0;
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  font-size: var(--groesse-h3);
  text-transform: uppercase;
}

.tr__tabelle-rahmen {
  margin-top: var(--abstand-m);
  overflow-x: auto;
}

.tr__tabelle {
  border-collapse: collapse;
  min-width: 100%;
  font-size: var(--groesse-s);
}

.tr__tabelle th,
.tr__tabelle td {
  padding: 0.45rem 0.5rem;
  border-bottom: 1px solid color-mix(in srgb, var(--farbe-lila) 15%, transparent);
  text-align: center;
}

.tr__tabelle tbody th,
.tr__namekopf {
  text-align: left;
  font-weight: 500;
  white-space: nowrap;
}

.tr__tabelle thead th {
  vertical-align: bottom;
  font-weight: 400;
  line-height: 1.2;
}

.tr__wtag,
.tr__zeit {
  display: block;
  font-size: var(--groesse-xs);
}

.tr__tag {
  display: block;
  font-weight: 700;
}

.tr__beste {
  background: color-mix(in srgb, var(--farbe-gelb) 55%, transparent);
}

.tr__meine th {
  color: var(--farbe-lila);
}

.tr__a--ja { color: #1d6b34; font-weight: 700; }
.tr__a--vielleicht { color: var(--farbe-orange-text); }
.tr__a--nein { color: #a12222; }
.tr__a--leer { color: #888; }

.tr__name {
  width: 9rem;
  padding: 0.35rem 0.5rem;
  border: 1.5px solid var(--farbe-lila);
  border-radius: 0.4rem;
  font: inherit;
}

.tr__knopf {
  min-width: 2.6rem;
  min-height: 2.4rem;
  border: 1.5px solid currentColor;
  border-radius: 0.5rem;
  background: #fff;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.tr__knopf.tr__a--ja { background: #dcf1e1; }
.tr__knopf.tr__a--vielleicht { background: #fdeeda; }
.tr__knopf.tr__a--nein { background: #f7dcdc; }

.tr__summe th,
.tr__summe td {
  border-bottom: 0;
  font-weight: 700;
}

.tr__klein {
  font-weight: 400;
  font-size: var(--groesse-xs);
}

.tr__formular {
  display: grid;
  justify-items: start;
  gap: var(--abstand-s);
  margin-top: var(--abstand-m);
}

.tr__fehler {
  margin: 0;
  color: #a12222;
}

.tr__danke {
  margin-top: var(--abstand-m);
}

.tr__leer p:not(.tr__zusatz) {
  line-height: 1.6;
}

.tr__danke button {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  cursor: pointer;
}

/* Handy: Namen bleiben beim seitlichen Wischen durch die Termine stehen */
@media (max-width: 40rem) {
  .tr {
    padding-inline: 1rem;
  }

  .tr__tabelle tr > :first-child {
    position: sticky;
    left: 0;
    z-index: 1;
    max-width: 7.5rem;
    background: var(--farbe-creme);
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .tr__tabelle th,
  .tr__tabelle td {
    padding-inline: 0.35rem;
  }

  .tr__name {
    width: 7rem;
  }

  .tr__knopf {
    min-width: 2.75rem;
    min-height: 2.75rem;
  }
}
</style>
