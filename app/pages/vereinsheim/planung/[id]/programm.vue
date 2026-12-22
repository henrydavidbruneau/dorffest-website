<script setup lang="ts">
// Programmplan zum Drucken und fürs iPad hinter der Bühne: große Schrift, ohne Navigation. Gleicht sich
// alle 20 s ab, hebt am Tag der Veranstaltung hervor, wer gerade dran ist, und hält den Bildschirm an.
import type { Planung, PlanungMitwirkende, PlanungProgramm } from '#shared/types/planung'

definePageMeta({ layout: false, middleware: 'vereinsheim' })

const id = Number(useRoute().params.id)
const { data, refresh, status, error } = useAsyncData(`vh-programmplan-${id}`, async () => {
  const filter = { planung: { _eq: id } }
  const [planung, programm, mitwirkende] = await Promise.all([
    vh.eins<Pick<Planung, 'id' | 'titel' | 'datum'>>('planungen', id, { fields: 'id,titel,datum' }),
    vh.liste<PlanungProgramm>('planung_programm', { fields: 'id,art,titel,zeit,dauer,mitwirkende,notiz,sort', filter, sort: 'sort,id', limit: -1 }),
    vh.liste<PlanungMitwirkende>('planung_mitwirkende', { fields: 'id,name', filter, limit: -1 }),
  ])
  return { planung, programm, mitwirkende }
}, { server: false })
useSeoMeta({ title: () => `Programm · ${data.value?.planung.titel ?? 'Planung'}`, robots: 'noindex, nofollow' })

const uhr = ref(new Date())
const uhrText = computed(() => uhr.value.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }))
const zeilen = computed(() => programmZeiten(data.value?.programm ?? []))
const jetzt = computed(() => {
  const datum = data.value?.planung.datum?.slice(0, 10)
  if (!datum) return null
  // Minuten seit Beginn des Veranstaltungstags; nach Mitternacht zählt es weiter
  const [h, m] = uhrText.value.split(':').map(Number)
  const minute = -tageBis(datum, uhr.value) * 1440 + (h ?? 0) * 60 + (m ?? 0)
  return zeilen.value.find(z => z.start !== null && z.ende !== null && z.start <= minute && minute < z.ende)?.zeile.id ?? null
})
const datumText = computed(() => (data.value?.planung.datum ? datumAusgeschrieben(`${data.value.planung.datum.slice(0, 10)}T12:00:00Z`) : ''))
const ende = computed(() => zeilen.value.at(-1)?.bis ?? null)

let sperre: { release: () => Promise<void> } | null = null
async function wachBleiben() {
  if (document.visibilityState !== 'visible') return
  uhr.value = new Date()
  refresh()
  // manche Browser erlauben es nicht (Akku, alte iPads) – dann geht der Bildschirm eben aus
  sperre = await (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<typeof sperre> } }).wakeLock?.request('screen').catch(() => null) ?? null
}
const takte: ReturnType<typeof setInterval>[] = []
onMounted(() => {
  wachBleiben()
  document.addEventListener('visibilitychange', wachBleiben)
  takte.push(setInterval(() => (uhr.value = new Date()), 5000), setInterval(() => document.visibilityState === 'visible' && refresh(), 20_000))
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', wachBleiben)
  takte.forEach(clearInterval)
  sperre?.release().catch(() => {})
})
const drucken = () => window.print()
</script>

<template>
  <main class="pa">
    <p v-if="!data && (status === 'pending' || status === 'idle')">Wird geladen …</p>
    <p v-else-if="!data">{{ error ? 'Der Programmplan konnte nicht geladen werden. Bitte lade die Seite neu.' : 'Diese Planung gibt es nicht.' }}</p>
    <template v-else>
      <header class="pa__kopf">
        <div>
          <h1 class="pa__titel">{{ data.planung.titel }}</h1>
          <p class="pa__meta">Programm<template v-if="datumText"> · {{ datumText }}</template><template v-if="zeilen[0]?.von"> · {{ zeilen[0].von }}–{{ ende }} Uhr</template></p>
        </div>
        <div class="pa__seite">
          <span class="pa__uhr" aria-label="Uhrzeit">{{ uhrText }}</span>
          <BasisKnopf groesse="klein" variante="outline" @click="drucken">Drucken</BasisKnopf>
          <NuxtLink :to="`/vereinsheim/planung/${id}?reiter=programm`" class="pa__zurueck">Bearbeiten</NuxtLink>
        </div>
      </header>
      <VereinsheimPlanungProgrammListe v-if="data.programm.length" gross :programm="data.programm" :mitwirkende="data.mitwirkende" :jetzt="jetzt" />
      <p v-else>Noch nichts im Programmplan.</p>
    </template>
  </main>
</template>

<style scoped>
.pa {
  max-width: 60rem;
  min-height: 100svh;
  margin: 0 auto;
  padding: clamp(1rem, 4vw, 2.5rem);
}

.pa__kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem 2rem;
  margin-bottom: var(--abstand-m);
}

.pa__titel {
  margin: 0;
  font-size: clamp(1.75rem, 4.5vw, 3rem);
  line-height: 1.05;
  color: var(--farbe-lila);
}

.pa__meta {
  margin: 0.4rem 0 0;
}

.pa__seite {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1.25rem;
}

.pa__uhr {
  font-size: clamp(1.5rem, 3.5vw, 2.25rem);
  font-weight: var(--gewicht-text-fett);
  font-variant-numeric: tabular-nums;
}

.pa__zurueck {
  color: var(--farbe-lila);
}

@media print {
  .pa {
    max-width: none;
    padding: 0;
  }

  .pa__seite {
    display: none;
  }
}
</style>
