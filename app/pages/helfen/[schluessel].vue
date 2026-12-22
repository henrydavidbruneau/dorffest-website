<script setup lang="ts">
// Helfer*innen-Plan einer Veranstaltung (/helfen/:schluessel) – ohne Konto eintragen und wieder austragen.
import type { HelfenOeffentlich } from '#shared/types/planung'

definePageMeta({ layout: 'schlicht' })
useSeoMeta({ title: 'Hilfst du mit?', robots: 'noindex, nofollow' })
useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }] })

const route = useRoute()
const schluessel = computed(() => String(route.params.schluessel))
const url = computed(() => `/api/helfen/${encodeURIComponent(schluessel.value)}`)
const { data, error, refresh } = await useFetch<HelfenOeffentlich>(url, { key: `helfen-${schluessel.value}` })

// gewählt: Aufgabe + ggf. Schicht („12:ab3cd“ bzw. „12:“ ohne Schichten)
const gewaehlt = ref<string | null>(null)
const schluesselVon = (s: Aufgabe, f: Fenster) => `${s.id}:${f.id ?? ''}`
const form = reactive({ name: '', kontakt: '', website: '', turnstile: '' })
watch(data, (d) => {
  if (d?.ichName && !form.name) form.name = d.ichName
}, { immediate: true })

type Aufgabe = HelfenOeffentlich['schichten'][number]
interface Fenster { id: string | null, von: string | null, bis: string | null }
const zeit = (s: { von: string | null, bis: string | null }) => zeitText(s)
// ohne Schichten gibt es genau ein „Fenster“ für die ganze Aufgabe
const fenster = (s: Aufgabe): Fenster[] => (s.zeiten.length ? s.zeiten : [{ id: null, von: null, bis: null }])
const leuteIn = (s: Aufgabe, f: Fenster) => s.helfende.filter(h => (h.zeit ?? null) === f.id)
const voll = (s: Aufgabe, f?: Fenster) => helferVoll(s, s.helfende, f?.id ?? undefined)
const dabei = (s: Aufgabe, f?: Fenster) => (f ? leuteIn(s, f) : s.helfende).some(h => h.meine)

const { status, fehler, senden } = useFormular(url)
async function absenden() {
  const [schicht, zeitId] = (gewaehlt.value ?? ':').split(':')
  await senden({ ...form, schicht: Number(schicht), zeit: zeitId })
  if (status.value === 'fertig') {
    gewaehlt.value = null
    await refresh()
  }
}

const austragenFehler = ref('')
async function austragen(id: number) {
  austragenFehler.value = ''
  try {
    await $fetch(`${url.value}/austragen`, { method: 'POST', body: { id } })
    await refresh()
  }
  catch (e) {
    austragenFehler.value = (e as { data?: { statusMessage?: string } }).data?.statusMessage ?? 'Das hat nicht geklappt.'
  }
}
</script>

<template>
  <div class="hf">
    <div class="hf__karte">
      <div v-if="error || !data">
        <p class="hf__zusatz handschrift">schade!</p>
        <h1 class="hf__titel">Diesen Link gibt es nicht (mehr)</h1>
        <p class="hf__text">Frag am besten nochmal in der Gruppe nach dem aktuellen Link.</p>
      </div>

      <template v-else>
        <p class="hf__zusatz handschrift">Hilfst du mit?</p>
        <h1 class="hf__titel">{{ data.titel }}</h1>
        <p v-if="data.datum" class="hf__datum">{{ datumAusgeschrieben(data.datum) }}</p>
        <p class="hf__text">
          Viele Hände, schnelles Ende! Such dir aus, wobei du helfen magst – du kannst dich auch für mehrere Sachen eintragen.
        </p>

        <p v-if="!data.schichten.length" class="hf__text"><em>Hier stehen bald die Aufgaben für den Tag.</em></p>

        <ul class="hf__liste">
          <li v-for="s in data.schichten" :key="s.id" class="hf__schicht" :class="{ 'hf__schicht--voll': voll(s), 'hf__schicht--dabei': dabei(s) }">
            <div class="hf__kopf">
              <h2 class="hf__name">{{ s.titel }}</h2>
              <span v-if="zeit(s)" class="hf__zeit">{{ zeit(s) }}</span>
              <span v-if="!s.zeiten.length" class="hf__plaetze">{{ s.helfende.length }}{{ s.plaetze ? ` von ${s.plaetze}` : '' }} dabei</span>
            </div>
            <p v-if="s.beschreibung" class="hf__beschreibung">{{ s.beschreibung }}</p>
            <p v-if="s.zeiten.length" class="hf__beschreibung">In Schichten – such dir eine (oder mehrere) aus:</p>

            <div v-for="f in fenster(s)" :key="f.id ?? 'ganz'" class="hf__fenster" :class="{ 'hf__fenster--mit': f.id }">
              <div v-if="f.id" class="hf__kopf">
                <span class="hf__zeit">{{ zeit(f) }}</span>
                <span class="hf__plaetze">{{ leuteIn(s, f).length }}{{ s.plaetze ? ` von ${s.plaetze}` : '' }} dabei</span>
              </div>
              <ul v-if="leuteIn(s, f).length" class="hf__leute">
                <li v-for="h in leuteIn(s, f)" :key="h.id" :class="{ 'hf__ich': h.meine }">
                  {{ h.name }}
                  <button v-if="h.meine" type="button" class="hf__austragen" :aria-label="`${h.name} bei ${s.titel}${f.id ? ` ${zeit(f)}` : ''} austragen`" @click="austragen(h.id)">✕</button>
                </li>
              </ul>
              <p v-if="dabei(s, f)" class="hf__ok">Du bist dabei ✋</p>
              <BasisKnopf v-else-if="!voll(s, f) && gewaehlt !== schluesselVon(s, f)" variante="outline" groesse="klein" type="button" @click="gewaehlt = schluesselVon(s, f)">
                {{ f.id ? 'Diese Schicht übernehm ich' : 'Ich helfe hier mit' }}
              </BasisKnopf>
              <p v-else-if="voll(s, f)" class="hf__ok">Schon genug Leute – danke!</p>

              <form v-if="gewaehlt === schluesselVon(s, f)" class="hf__formular" novalidate @submit.prevent="absenden">
                <BasisFeld v-model="form.name" label="Dein Name" name="name" required autocomplete="name" :maxlength="80" />
                <BasisFeld v-model="form.kontakt" label="Telefon oder E-Mail" name="kontakt" :maxlength="120" hinweis="Damit wir dich für die Planung erreichen können. Sieht nur der Verein." />
                <div class="nur-screenreader" aria-hidden="true">
                  <label>Website <input v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off"></label>
                </div>
                <BasisTurnstile v-model="form.turnstile" />
                <p v-if="status === 'fehler'" class="hf__fehler" role="alert">{{ fehler }}</p>
                <div class="hf__aktionen">
                  <BasisKnopf type="submit" :disabled="status === 'sendet'">{{ status === 'sendet' ? 'Wird eingetragen …' : 'Eintragen' }}</BasisKnopf>
                  <button type="button" class="handlink" @click="gewaehlt = null">Abbrechen</button>
                </div>
              </form>
            </div>
            <details v-if="s.dekokonzept || s.raumplan" class="hf__konzept">
              <summary>Gestaltungskonzept ansehen</summary>
              <p v-if="s.dekokonzept">{{ s.dekokonzept }}</p>
              <p v-if="s.raumplan" class="hf__konzept-titel">Raumplan</p>
              <VereinsheimPlanungRaumplanZeichnung v-if="s.raumplan" :plan="s.raumplan" class="hf__raum" />
            </details>
          </li>
        </ul>
        <p v-if="austragenFehler" class="hf__fehler" role="alert">{{ austragenFehler }}</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.hf {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-items: start center;
  padding: var(--abstand-l) var(--abstand-m) var(--abstand-xl);
}

.hf__karte {
  width: min(100%, 40rem);
  padding: clamp(1.25rem, 4vw, 2.5rem);
  border-radius: var(--radius-m);
  background: var(--farbe-creme);
  color: var(--farbe-schwarz);
  box-shadow: var(--schatten-karte);
}

.hf__zusatz {
  margin: 0;
  font-size: var(--groesse-hand-m);
  color: var(--farbe-orange-text);
  transform: rotate(-2deg);
  transform-origin: left;
}

.hf__titel {
  margin: 0.2rem 0 0;
  font-size: clamp(2rem, 4vw, 3rem);
  line-height: 0.95;
  color: var(--farbe-lila);
}

.hf__datum {
  margin: 0.4rem 0 0;
  font-weight: 500;
}

.hf__text {
  margin: var(--abstand-s) 0 0;
  line-height: 1.6;
}

.hf__liste {
  display: grid;
  gap: var(--abstand-s);
  margin: var(--abstand-m) 0 0;
  padding: 0;
  list-style: none;
}

.hf__schicht {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
  padding: var(--abstand-s) var(--abstand-m);
  border: 1.5px solid color-mix(in srgb, var(--farbe-lila) 25%, transparent);
  border-radius: var(--radius-m);
  background: #fff;
}

.hf__schicht--dabei {
  border-color: var(--farbe-lila);
}

.hf__schicht--voll {
  opacity: 0.75;
}

.hf__kopf {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem 0.8rem;
  align-items: baseline;
  width: 100%;
}

.hf__name {
  margin: 0;
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  font-size: var(--groesse-h3);
  text-transform: uppercase;
  color: var(--farbe-lila);
}

.hf__zeit {
  font-weight: 500;
}

.hf__plaetze {
  margin-left: auto;
  font-size: var(--groesse-s);
}

.hf__beschreibung {
  margin: 0;
  font-size: var(--groesse-s);
  line-height: 1.5;
}

.hf__konzept {
  width: 100%;
  font-size: var(--groesse-s);
}

.hf__konzept summary {
  font-weight: 500;
  color: var(--farbe-lila);
  cursor: pointer;
}

.hf__konzept p {
  margin: 0.4rem 0 0;
  line-height: 1.5;
  white-space: pre-line;
}

.hf__konzept-titel {
  margin: 0.8rem 0 0;
  font-weight: 500;
}

.hf__raum {
  margin-top: 0.6rem;
  border: 1px solid color-mix(in srgb, var(--farbe-lila) 20%, transparent);
  border-radius: 0.5rem;
  background: #fff;
}

.hf__fenster {
  display: grid;
  gap: 0.5rem;
  justify-items: start;
  width: 100%;
}

.hf__fenster--mit {
  padding: 0.6rem 0.8rem;
  border-left: 3px solid var(--farbe-flieder);
  border-radius: 0 var(--radius-s, 0.5rem) var(--radius-s, 0.5rem) 0;
  background: color-mix(in srgb, var(--farbe-flieder) 8%, transparent);
}

.hf__leute {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hf__leute li {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.15rem 0.6rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--farbe-flieder) 22%, transparent);
  font-size: var(--groesse-s);
}

.hf__ich {
  background: var(--farbe-gelb) !important;
}

.hf__austragen {
  padding: 0 0.2rem;
  border: 0;
  background: none;
  font: inherit;
  cursor: pointer;
}

.hf__ok {
  margin: 0;
  font-weight: 500;
  color: var(--farbe-lila);
}

.hf__formular {
  display: grid;
  gap: var(--abstand-s);
  width: 100%;
}

.hf__aktionen {
  display: flex;
  flex-wrap: wrap;
  gap: var(--abstand-m);
  align-items: center;
}

.hf__fehler {
  margin: 0;
  color: #a12222;
}

.hf__aktionen button.handlink {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  cursor: pointer;
}

@media (max-width: 40rem) {
  .hf {
    padding-inline: 1rem;
  }

  .hf__schicht {
    grid-template-columns: minmax(0, 1fr);
    padding-inline: 1rem;
  }

  .hf__fenster {
    grid-template-columns: minmax(0, 1fr);
  }

  .hf__fenster :deep(.knopf--klein) {
    padding-inline: 1.1rem;
  }
}
</style>
