<script setup lang="ts">
// Auslagen-Link (/auslage/:schluessel): Auslagen für einen Termin einreichen, auch ohne Konto.
// Den Link erstellt ein Mitglied im Vereinsheim (Termin → ⋯ → Auslagen-Link) und gibt ihn weiter.
// Ohne Konto: Name + Mail, der Stand ist nur in diesem Browser sichtbar (Geräte-Codes im localStorage).
// Angemeldet: Bankverbindung aus dem Profil, die Auslage landet in der eigenen Kasse im Vereinsheim.
// Auch Rechnungen, die der Verein direkt bezahlen soll (Formular fragt: Auslage oder Rechnung).
import type { AuslageStand, AuslagenLinkOeffentlich } from '#shared/types/kasse'
import { erstattung, spendeTeil } from '#shared/utils/kasse'

definePageMeta({ layout: 'schlicht' })
useSeoMeta({
  title: 'Auslage einreichen',
  description: 'Geld für den Verein ausgelegt? Beleg knipsen, IBAN rein, fertig.',
  robots: 'noindex, nofollow',
})
useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }] })

const route = useRoute()
const schluessel = String(route.params.schluessel)
const { data: link, error } = await useFetch<AuslagenLinkOeffentlich>(`/api/auslage/${encodeURIComponent(schluessel)}`, { key: `auslage-link-${schluessel}` })

const fehlerText = computed(() => {
  const e = error.value as { statusCode?: number, data?: { statusMessage?: string } } | null
  if (!e) return null
  return {
    titel: e.statusCode === 410 ? 'Dieser Link gilt nicht mehr' : e.statusCode === 404 ? 'Diesen Link gibt es nicht (mehr)' : 'Gerade klemmt es',
    text: e.data?.statusMessage || 'Versuch es bitte später noch einmal.',
  }
})

// Im Vereinsheim angemeldet? (Hinweis-Cookie, sonst gar nicht erst fragen)
const { ich, laden } = useVereinsheimIch()
const geprueft = ref(false)
onMounted(async () => {
  if (!ich.value && document.cookie.split('; ').some(c => c.startsWith('vh_angemeldet='))) await laden()
  geprueft.value = true
  await ladeStand()
})
const loginZiel = `/vereinsheim/tuer?weiter=${encodeURIComponent(`/auslage/${schluessel}`)}`

// ---------- Stand der eigenen Auslagen ----------
const SPEICHER = `auslagen-link:${schluessel}`
function codes(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SPEICHER) || '[]')
    return Array.isArray(v) ? v.filter(c => typeof c === 'string') : []
  }
  catch {
    return []
  }
}
function merke(code: string) {
  try {
    localStorage.setItem(SPEICHER, JSON.stringify([code, ...codes().filter(c => c !== code)].slice(0, 50)))
  }
  catch { /* privater Modus – dann eben nur per Mail */ }
}

const meine = ref<AuslageStand[]>([])
async function ladeStand() {
  if (!link.value) return
  try {
    if (ich.value) {
      // angemeldet: die eigenen Auslagen über diesen Link (Directus zeigt nur eigene)
      meine.value = await vh.liste<AuslageStand>('auslagen', { fields: 'id,status,art,titel,betrag,datum,als_spende,spende_betrag,grund', filter: { link: { _eq: link.value.id } }, sort: '-date_created' })
    }
    const c = codes()
    if (c.length) {
      const ohne = await $fetch<AuslageStand[]>(`/api/auslage/${encodeURIComponent(schluessel)}/stand`, { method: 'POST', body: { codes: c } })
      meine.value = [...meine.value, ...ohne.filter(a => !meine.value.some(m => m.id === a.id))]
    }
  }
  catch { /* Stand ist Beiwerk */ }
}

const eingereicht = ref(false)
async function fertig(code?: string) {
  eingereicht.value = true
  if (code) merke(code)
  await ladeStand()
  document.getElementById('meine')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const termine = computed(() => (link.value?.termin ? { [String(link.value.termin)]: link.value.name } : {}))
const formularLink = computed(() => (link.value ? { ...link.value, schluessel } : undefined))
const STATUS: Record<AuslageStand['status'], string> = {
  eingereicht: 'wird geprüft',
  genehmigt: 'genehmigt, Geld kommt bald',
  ausgezahlt: 'überwiesen',
  gespendet: 'gespendet – danke!',
  abgelehnt: 'abgelehnt',
}
const statusText = (a: AuslageStand) => (a.art === 'rechnung' ? { ...STATUS, genehmigt: 'genehmigt, wird bald bezahlt', ausgezahlt: 'bezahlt' } : STATUS)[a.status] ?? a.status
const { meldung } = useVereinsheimMeldung()
</script>

<template>
  <div class="al">
    <div class="al__karte">
      <div v-if="fehlerText || !link">
        <p class="al__zusatz handschrift">schade!</p>
        <h1 class="al__titel">{{ fehlerText?.titel ?? 'Diesen Link gibt es nicht (mehr)' }}</h1>
        <p class="al__text">{{ fehlerText?.text }}</p>
      </div>

      <template v-else>
        <p class="al__zusatz handschrift">Geld ausgelegt?</p>
        <h1 class="al__titel">{{ link.name }}</h1>
        <p v-if="link.beginn" class="al__datum">{{ datumAusgeschrieben(link.beginn) }}</p>
        <p class="al__text">
          Danke, dass du für uns eingekauft hast! Hier bekommst du das Geld zurück: Beleg knipsen, Betrag und
          IBAN rein, fertig. Jemand aus der Kasse schaut drüber und überweist es dir. Gern kannst du den Betrag
          auch ganz oder teilweise spenden – dafür gibt es eine Spendenquittung. Hast du eine Rechnung, die der
          Verein bezahlen soll? Die kannst du hier genauso einreichen.
        </p>
        <p v-if="link.gueltig_bis" class="al__klein">Der Link gilt bis {{ datumAusgeschrieben(link.gueltig_bis) }}.</p>

        <p v-if="geprueft && ich" class="al__konto al__konto--an">
          Du bist als <strong>{{ ich.first_name || ich.benutzername }}</strong> im Vereinsheim angemeldet: Kontoinhaber*in und
          IBAN aus deinem Profil sind schon eingetragen, und die Auslage findest du danach auch in deiner
          <NuxtLink to="/vereinsheim/kassenbuch">Kasse im Vereinsheim</NuxtLink>.
        </p>
        <p v-else-if="geprueft" class="al__konto">
          <strong>Du hast ein Konto im Vereinsheim?</strong> <NuxtLink :to="loginZiel">Melde dich an</NuxtLink> – dann
          sind Name und Bankverbindung schon ausgefüllt, und du siehst die Auslage danach in deiner Kasse.
          Ohne Konto geht es aber genauso.
        </p>

        <section v-if="meine.length || eingereicht" id="meine" class="al__meine" aria-labelledby="al-meine">
          <h2 id="al-meine" class="al__h2">Deine Auslagen und Rechnungen</h2>
          <p v-if="eingereicht" class="al__ok" role="status">
            Angekommen, danke! <template v-if="!ich">Du bekommst eine Bestätigung per Mail und wieder Bescheid, sobald sich etwas tut.</template>
          </p>
          <ul class="al__liste">
            <li v-for="a in meine" :key="a.id" class="al__zeile">
              <div>
                <strong><template v-if="a.art === 'rechnung'">Rechnung: </template>{{ a.titel }}</strong>
                <span class="al__klein">
                  {{ euro(a.betrag) }}<template v-if="a.als_spende"> (gespendet)</template><template v-else-if="spendeTeil(a) > 0"> (davon {{ euro(spendeTeil(a)) }} gespendet, {{ euro(erstattung(a)) }} zurück)</template>
                  · {{ a.art === 'rechnung' ? 'vom' : 'gekauft' }} {{ datumLang(a.datum) }}
                </span>
                <span v-if="a.status === 'abgelehnt' && a.grund" class="al__klein">Grund: {{ a.grund }}</span>
              </div>
              <span class="al__status" :class="`al__status--${a.status}`">{{ statusText(a) }}</span>
            </li>
          </ul>
          <p v-if="!ich" class="al__klein">Hier steht nur, was du von diesem Gerät eingereicht hast.</p>
        </section>

        <ClientOnly>
          <div class="al__formular">
            <VereinsheimKasseAuslageFormular v-if="geprueft" :key="ich?.id ?? 'ohne'" :termine="termine" :link="formularLink" @fertig="fertig" />
            <p v-else class="al__klein">Formular wird geladen …</p>
          </div>
          <template #fallback>
            <p class="al__klein al__formular">Formular wird geladen …</p>
          </template>
        </ClientOnly>
        <p v-if="meldung && meldung.art === 'gut'" :key="meldung.nr" class="al__meldung" role="status">{{ meldung.text }}</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.al {
  display: grid;
  place-items: start center;
  padding: var(--abstand-l) var(--abstand-m) var(--abstand-xl);
}

.al__karte {
  /* Werte, die das Formular aus dem Vereinsheim mitbringt */
  --vh-rand: #e4dccf;
  --vh-rand-stark: #c9bfb0;
  --vh-gedaempft: #6b6259;

  width: min(100%, 42rem);
  padding: clamp(1.25rem, 4vw, 2.5rem);
  border-radius: var(--radius-m);
  background: var(--farbe-creme);
  color: var(--farbe-schwarz);
  box-shadow: var(--schatten-karte);
}

.al__zusatz {
  margin: 0;
  font-size: var(--groesse-hand-m);
  color: var(--farbe-orange-text);
  transform: rotate(-2deg);
  transform-origin: left;
}

.al__titel {
  margin: 0.2rem 0 0;
  font-size: clamp(2rem, 4vw, 3rem);
  line-height: 0.95;
  color: var(--farbe-lila);
}

.al__datum {
  margin: 0.4rem 0 0;
  font-weight: 500;
}

.al__text {
  margin: var(--abstand-s) 0 0;
  line-height: 1.6;
}

.al__klein {
  display: block;
  margin: 0.3rem 0 0;
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}

.al__konto {
  margin: var(--abstand-m) 0 0;
  padding: var(--abstand-s) var(--abstand-m);
  border: 1.5px dashed var(--farbe-lila);
  border-radius: var(--radius-m);
  font-size: var(--groesse-xs);
  line-height: 1.55;
}

.al__konto--an {
  border-style: solid;
  background: color-mix(in srgb, var(--farbe-flieder) 12%, transparent);
}

.al__konto a {
  color: var(--farbe-lila);
  font-weight: 500;
}

.al__meine {
  margin-top: var(--abstand-l);
  scroll-margin-top: var(--abstand-m);
}

.al__h2 {
  margin: 0 0 var(--abstand-s);
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.al__ok {
  margin: 0 0 var(--abstand-s);
  font-weight: 500;
  color: var(--farbe-lila);
}

.al__liste {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.al__zeile {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem var(--abstand-s);
  padding: 0.7rem 0;
  border-bottom: 1.5px dashed var(--vh-rand-stark);
  overflow-wrap: anywhere;
}

.al__status {
  padding: 0.15rem 0.7rem;
  border-radius: 999px;
  background: #f1ece4;
  font-size: var(--groesse-xs);
  font-weight: 500;
  white-space: nowrap;
}

.al__status--genehmigt { background: #dde9f5; color: #1f5f9a; }
.al__status--ausgezahlt,
.al__status--gespendet { background: #dcefe1; color: #1f7a3a; }
.al__status--abgelehnt { background: #f6dcd6; color: #a1260d; }

.al__formular {
  margin-top: var(--abstand-l);
}

.al__formular :deep(.auslage-neu h2) {
  color: var(--farbe-lila);
}

.al__formular :deep(.feld__eingabe) {
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.6rem;
  background-color: #fff;
}

.al__meldung {
  margin: var(--abstand-s) 0 0;
  font-weight: 500;
  color: var(--farbe-lila);
}
</style>
