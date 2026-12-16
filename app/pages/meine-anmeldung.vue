<script setup lang="ts">
// Persönlicher Link aus Anmeldebestätigung bzw. Rundmail ({link}) → /meine-anmeldung?id=…&sig=…
// Nur die eigene Anmeldung: Personenzahl ändern (mehr nur bei freien Plätzen) oder ganz austragen.
definePageMeta({ layout: 'schlicht' })
useSeoMeta({ title: 'Deine Anmeldung', robots: 'noindex, nofollow' })
// die Signatur im Link soll nicht per Referrer an andere Seiten gehen
useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }] })

interface Stand {
  personen: number
  max: number
  termin: {
    titel: string
    slug: string
    beginn: string | null
    ende: string | null
    uhrzeit_folgt: boolean
    datum_text: string | null
    ort: string | null
    adresse: string | null
    vergangen: boolean
    wiederholung_text: string
  } | null
}

const route = useRoute()
const id = String(route.query.id ?? '')
const sig = String(route.query.sig ?? '')

// erst im Browser laden (Rate-Limit je echter IP, Signatur bleibt aus dem Server-Render draußen)
const { data: stand, error: standFehler } = useFetch<Stand>('/api/termine/anpassen/stand', {
  query: { id, sig },
  server: false,
})

const personen = ref(1)
watch(stand, s => (personen.value = s?.personen || 1), { immediate: true })

const sendet = ref(false)
const fehler = ref('')
const austragenFragen = ref(false)
/** gespeicherte Personenzahl (null = noch nichts geändert, 0 = ausgetragen) */
const gespeichert = ref<number | null>(null)

const vorher = computed(() => stand.value?.personen ?? 0)
const max = computed(() => stand.value?.max ?? 0)
const termin = computed(() => stand.value?.termin ?? null)
const mitPersonen = (n: number) => (n === 1 ? 'allein' : `mit ${n} Personen`)

const wann = computed(() => {
  const t = termin.value
  if (!t) return ''
  if (!t.beginn) return t.datum_text ?? 'Datum folgt'
  const zeit = t.uhrzeit_folgt ? 'Uhrzeit folgt' : t.ende ? `${uhrzeit(t.beginn)}–${uhrzeit(t.ende)} Uhr` : `ab ${uhrzeit(t.beginn)} Uhr`
  return `${datumAusgeschrieben(t.beginn)} · ${zeit}`
})
const wo = computed(() => [termin.value?.ort, termin.value?.adresse].filter(Boolean).join(', '))

function aendern(um: number) {
  personen.value = Math.min(max.value, Math.max(1, personen.value + um))
}

async function speichern(neu: number) {
  sendet.value = true
  fehler.value = ''
  try {
    const antwort = await $fetch<{ personen: number }>('/api/termine/anpassen', { method: 'POST', body: { id, sig, personen: neu } })
    gespeichert.value = antwort.personen
  }
  catch (e) {
    fehler.value = (e as { data?: { statusMessage?: string } }).data?.statusMessage ?? 'Das hat leider nicht geklappt. Probier es gleich noch einmal.'
  }
  finally {
    sendet.value = false
  }
}
</script>

<template>
  <div class="meine inhalt">
    <BasisNotizzettel farbe="creme" radius="l" tape="mitte" tape-farbe="flieder" :drehung="-1" class="meine__zettel">
      <!-- Link ungültig -->
      <template v-if="standFehler">
        <p class="meine__zusatz handschrift">hoppla!</p>
        <h1 class="meine__titel">Dieser Link stimmt nicht <BasisHervorhebung>(mehr)</BasisHervorhebung></h1>
        <p class="meine__text">Antworte einfach auf deine Bestätigungsmail, dann kümmern wir uns um deine Anmeldung.</p>
        <BasisKnopf to="/#was-kommt" class="meine__knopf">Zu den Terminen</BasisKnopf>
      </template>

      <p v-else-if="!stand" class="meine__text" role="status">Einen Moment …</p>

      <template v-else>
        <p class="meine__zusatz handschrift">
          {{ gespeichert === 0 ? 'schade!' : gespeichert !== null ? 'erledigt!' : 'deine Anmeldung' }}
        </p>
        <h1 class="meine__titel">{{ termin?.titel ?? 'Termin' }}</h1>
        <ul v-if="termin" class="meine__fakten">
          <li><span class="nur-screenreader">Wann: </span>{{ wann }}</li>
          <li v-if="termin.wiederholung_text">Regelmäßig: {{ termin.wiederholung_text }}</li>
          <li v-if="wo"><span class="nur-screenreader">Wo: </span>{{ wo }}</li>
        </ul>

        <BasisTrennlinie class="meine__linie" />

        <div aria-live="polite">
          <!-- nach dem Speichern -->
          <template v-if="gespeichert !== null">
            <p v-if="gespeichert === 0" class="meine__gross">Du bist ausgetragen.</p>
            <p v-else class="meine__gross">Du bist jetzt {{ mitPersonen(gespeichert) }} dabei.</p>
            <p class="meine__text">
              <template v-if="gespeichert === 0">Danke, dass du Bescheid sagst – so kann jemand anderes deinen Platz bekommen. Vielleicht beim nächsten Mal!</template>
              <template v-else>Danke fürs Bescheidsagen! Wir freuen uns auf euch.</template>
            </p>
          </template>

          <!-- schon ausgetragen -->
          <template v-else-if="vorher === 0">
            <p class="meine__gross">Du bist nicht mehr angemeldet.</p>
            <p class="meine__text">Magst du doch kommen? Melde dich einfach neu an.</p>
          </template>

          <!-- anpassen -->
          <template v-else>
            <form class="meine__form" @submit.prevent="speichern(personen)">
              <p class="meine__text">Du bist <strong>{{ mitPersonen(vorher) }}</strong> angemeldet.</p>
              <p id="frage" class="meine__frage">Mit wie vielen Personen kommst du?</p>
              <div class="meine__zeile">
                <div class="zaehler" role="group" aria-labelledby="frage">
                  <button type="button" class="zaehler__knopf" :disabled="personen <= 1" aria-label="Eine Person weniger" @click="aendern(-1)">−</button>
                  <output class="zaehler__zahl" aria-live="polite">{{ personen }}</output>
                  <button type="button" class="zaehler__knopf" :disabled="personen >= max" aria-label="Eine Person mehr" @click="aendern(1)">+</button>
                </div>
                <BasisKnopf type="submit" :disabled="sendet || personen === vorher">Speichern</BasisKnopf>
              </div>
              <p v-if="personen >= max && max < 10" class="meine__klein">
                {{ max > vorher ? 'Mehr Plätze sind gerade nicht frei.' : 'Mehr Personen gehen gerade leider nicht.' }}
              </p>
            </form>

            <div class="meine__austragen">
              <template v-if="!austragenFragen">
                <p class="meine__klein">Du kannst doch nicht?</p>
                <button type="button" class="meine__textknopf" @click="austragenFragen = true">Ganz austragen</button>
              </template>
              <template v-else>
                <p class="meine__klein">
                  Sicher? Dann {{ vorher === 1 ? 'ist dein Platz' : `sind alle ${vorher} Plätze` }} wieder frei.
                </p>
                <div class="meine__zeile">
                  <BasisKnopf variante="outline" groesse="klein" :disabled="sendet" @click="speichern(0)">Ja, austragen</BasisKnopf>
                  <button type="button" class="meine__textknopf" @click="austragenFragen = false">Doch nicht</button>
                </div>
              </template>
            </div>
          </template>

          <p v-if="fehler" class="meine__fehler" role="alert">{{ fehler }}</p>
        </div>

        <NuxtLink v-if="termin" :to="`/termine/${termin.slug}`" class="meine__termin handlink">Alle Infos zum Termin →</NuxtLink>
      </template>
    </BasisNotizzettel>
  </div>
</template>

<style scoped>
.meine {
  display: flex;
  justify-content: center;
  padding-top: clamp(1.5rem, 4vw, 3rem);
}

.meine__zettel {
  width: min(100%, 36rem);
  padding: clamp(1.5rem, 4vw, 2.5rem);
  color: var(--farbe-schwarz);
}

.meine__zusatz {
  margin: 0;
  font-size: var(--groesse-hand-m);
  color: var(--farbe-orange-text);
  transform: rotate(-2deg);
  transform-origin: left;
}

.meine__titel {
  margin: 0.3rem 0 0;
  font-size: var(--groesse-zettel-titel);
  line-height: 0.95;
  color: var(--farbe-lila);
}

.meine__fakten {
  margin: var(--abstand-s) 0 0;
  padding: 0;
  list-style: none;
  font-weight: var(--gewicht-text-normal);
}

.meine__linie {
  margin: var(--abstand-m) 0;
}

.meine__gross {
  margin: 0 0 var(--abstand-2xs);
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  font-size: var(--groesse-h3);
  line-height: 1.05;
  text-transform: uppercase;
  color: var(--farbe-lila);
}

.meine__text {
  margin: 0;
  font-size: var(--groesse-m);
  line-height: 1.6;
}

.meine__frage {
  margin: var(--abstand-s) 0 0;
  font-weight: var(--gewicht-text-fett);
}

.meine__zeile {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-s);
  margin-top: var(--abstand-xs);
}

.zaehler {
  display: inline-flex;
  align-items: center;
  border: var(--linie-dicke, 2px) solid var(--farbe-lila);
  border-radius: 999px;
  background: var(--farbe-weiss);
}

.zaehler__knopf {
  width: 3rem;
  height: 3rem;
  border: 0;
  border-radius: 999px;
  background: none;
  color: var(--farbe-lila);
  font-size: 1.6rem;
  line-height: 1;
  cursor: pointer;
}

.zaehler__knopf:disabled {
  opacity: 0.3;
  cursor: default;
}

.zaehler__zahl {
  min-width: 2rem;
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  font-size: 1.75rem;
  text-align: center;
  color: var(--farbe-lila);
}

.meine__klein {
  margin: var(--abstand-2xs) 0 0;
  font-size: var(--groesse-xs);
}

.meine__austragen {
  margin-top: var(--abstand-l);
  padding-top: var(--abstand-s);
  border-top: 1px dashed color-mix(in srgb, var(--farbe-lila) 35%, transparent);
}

.meine__austragen .meine__klein {
  margin-top: 0;
}

.meine__textknopf {
  padding: 0;
  border: 0;
  background: none;
  color: var(--farbe-lila);
  font: inherit;
  font-weight: var(--gewicht-text-mittel);
  text-decoration: underline;
  cursor: pointer;
}

.meine__fehler {
  margin: var(--abstand-s) 0 0;
  padding: 0.6rem 0.9rem;
  border-radius: var(--radius-m);
  background: var(--farbe-pfirsich);
  font-weight: var(--gewicht-text-mittel);
  color: #a3001b;
}

.meine__knopf {
  margin-top: var(--abstand-m);
}

.meine__termin {
  display: inline-block;
  margin-top: var(--abstand-l);
  color: var(--farbe-lila);
}
</style>
