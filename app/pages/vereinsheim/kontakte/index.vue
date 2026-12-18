<script setup lang="ts">
// Adressbuch des Vereins: Locations, Leihgeber*innen, Presse, Ämter, Musiker*innen …
// Mit „Draht hat“ (wer aus dem Verein den Kontakt pflegt) und bei welchen Planungen er dabei war.
import type { Kontakt } from '#shared/types/planung'

definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })
useSeoMeta({ title: 'Kontakte · Vereinsheim', robots: 'noindex, nofollow' })

const { ich } = useVereinsheimIch()
const { zeige, fehler } = useVereinsheimMeldung()
const { kontakte, laden } = useKontakte()
const { personen, laden: personenLaden, name } = usePlanungPersonen()

const { status, refresh } = useAsyncData('vh-kontakte', async () => {
  await Promise.all([laden(), personenLaden().catch(() => [])])
  return true
}, { server: false })

// Bei welchen Planungen kam der Kontakt vor? (Aufgaben + Material)
const { data: einsaetze } = useAsyncData('vh-kontakte-einsaetze', async () => {
  const [punkte, material] = await Promise.all([
    vh.liste<{ kontakt: number, planung: { id: number, titel: string } }>('planung_punkte', { fields: 'kontakt,planung.id,planung.titel', filter: { kontakt: { _nnull: true } } }).catch(() => []),
    vh.liste<{ quelle: number, planung: { id: number, titel: string } }>('planung_material', { fields: 'quelle,planung.id,planung.titel', filter: { quelle: { _nnull: true } } }).catch(() => []),
  ])
  const m = new Map<number, Map<number, string>>()
  for (const [k, p] of [...punkte.map(x => [x.kontakt, x.planung] as const), ...material.map(x => [x.quelle, x.planung] as const)]) {
    if (!p) continue
    if (!m.has(k)) m.set(k, new Map())
    m.get(k)!.set(p.id, p.titel)
  }
  return Object.fromEntries([...m].map(([k, v]) => [k, [...v].map(([id, titel]) => ({ id, titel }))])) as Record<number, { id: number, titel: string }[]>
}, { server: false, default: () => ({}) as Record<number, { id: number, titel: string }[]> })

const suche = ref('')
const gefiltert = computed(() => {
  const s = suche.value.trim().toLowerCase()
  if (!s) return kontakte.value
  return kontakte.value.filter(k => [k.name, k.ansprechperson, k.email, k.telefon, k.notiz].some(f => f?.toLowerCase().includes(s)))
})

const leer = () => ({ name: '', ansprechperson: '', email: '', telefon: '', gepflegt_von: ich.value?.id ?? '', notiz: '' })
const form = reactive(leer())
const bearbeitet = ref<number | null>(null)
const formEl = ref<HTMLElement>()
const speichert = ref(false)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const personOptionen = computed(() => ({ '': '– niemand –', ...Object.fromEntries(personen.value.map(p => [p.id, [p.first_name, p.last_name].filter(Boolean).join(' ')])) }))
const gepflegtId = (k: Kontakt) => (typeof k.gepflegt_von === 'object' ? k.gepflegt_von?.id : k.gepflegt_von) ?? null

function bearbeiten(k: Kontakt) {
  bearbeitet.value = k.id
  Object.assign(form, { name: k.name, ansprechperson: k.ansprechperson ?? '', email: k.email ?? '', telefon: k.telefon ?? '', gepflegt_von: gepflegtId(k) ?? '', notiz: k.notiz ?? '' })
  formEl.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
function abbrechen() {
  bearbeitet.value = null
  Object.assign(form, leer())
}

async function speichern() {
  const daten = {
    name: form.name.trim(),
    ansprechperson: form.ansprechperson.trim() || null,
    email: form.email.trim() || null,
    telefon: form.telefon.trim() || null,
    gepflegt_von: form.gepflegt_von || null,
    notiz: form.notiz.trim() || null,
  }
  if (!daten.name) return fehler({ statusMessage: 'Wie heißt der Kontakt?' })
  if (daten.email && !EMAIL_RE.test(daten.email)) return fehler({ statusMessage: 'Das sieht nicht nach einer E-Mail-Adresse aus.' })
  speichert.value = true
  try {
    if (bearbeitet.value) await vh.aendern('kontakte', bearbeitet.value, daten)
    else await vh.anlegen('kontakte', daten)
    zeige(bearbeitet.value ? 'Gespeichert.' : `${daten.name} steht jetzt im Adressbuch.`)
    abbrechen()
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
  speichert.value = false
}

async function loeschen(k: Kontakt) {
  if (!window.confirm(`${k.name} aus dem Adressbuch löschen? In Planungen steht er dann nicht mehr als Kontakt.`)) return
  try {
    await vh.loeschen('kontakte', k.id)
    if (bearbeitet.value === k.id) abbrechen()
    zeige('Gelöscht.')
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
}

function csv() {
  csvHerunterladen('kontakte.csv', ['Name', 'Ansprechperson', 'E-Mail', 'Telefon', 'Draht hat', 'Notiz'],
    kontakte.value.map(k => [k.name, k.ansprechperson, k.email, k.telefon, gepflegtId(k) ? name(gepflegtId(k)) : '', k.notiz]))
}
</script>

<template>
  <div class="ko">
    <VereinsheimKopf hervorhebung="Kontakte" zusatz="Wer leiht uns was, wer ist bei der Location erreichbar, wer schreibt für die Zeitung?">
      <BasisKnopf v-if="kontakte.length" variante="hell" groesse="klein" @click="csv">CSV</BasisKnopf>
    </VereinsheimKopf>

    <form ref="formEl" class="vh-karte ko__form" novalidate @submit.prevent="speichern">
      <h2 class="vh-karte__titel">{{ bearbeitet ? 'Kontakt ändern' : 'Neu ins Adressbuch' }}</h2>
      <div class="ko__felder">
        <BasisFeld v-model="form.name" label="Name / Organisation" name="name" required :maxlength="160" placeholder="z.B. Pfadfinder*innen Königsdorf" />
        <BasisFeld v-model="form.ansprechperson" label="Ansprechperson" name="ansprechperson" :maxlength="120" />
        <BasisFeld v-model="form.email" label="E-Mail" type="email" name="email" :maxlength="254" />
        <BasisFeld v-model="form.telefon" label="Telefon" type="tel" name="telefon" :maxlength="60" />
        <BasisFeld v-model="form.gepflegt_von" label="Draht hat" name="gepflegt_von" :optionen="personOptionen" hinweis="wer aus dem Verein den Kontakt pflegt" />
        <BasisFeld v-model="form.notiz" label="Notiz" name="notiz" :maxlength="1000" hinweis="z.B. Konditionen, Erfahrungen" />
      </div>
      <div class="ko__knoepfe">
        <BasisKnopf type="submit" groesse="klein" :disabled="speichert">{{ bearbeitet ? 'Speichern' : '+ Hinzufügen' }}</BasisKnopf>
        <button v-if="bearbeitet" type="button" class="vh-aktion" @click="abbrechen">Abbrechen</button>
      </div>
    </form>

    <div class="ko__kopf">
      <h2>Im Adressbuch · {{ kontakte.length }}</h2>
      <label v-if="kontakte.length > 6" class="ko__suche">
        <span class="nur-screenreader">Suchen</span>
        <input v-model="suche" type="search" placeholder="Suchen …">
      </label>
    </div>

    <p v-if="status === 'pending'" class="vh-leer">Wird geladen …</p>
    <p v-else-if="!kontakte.length" class="vh-leer vh-karte">Noch leer. Kontakte kommen auch direkt aus den Planungen hierher.</p>
    <p v-else-if="!gefiltert.length" class="vh-leer">Nichts gefunden.</p>
    <ul v-else class="ko__liste">
      <li v-for="k in gefiltert" :key="k.id" class="vh-karte ko__eintrag" :class="{ 'ko__eintrag--bearbeitet': bearbeitet === k.id }">
        <div class="ko__text">
          <p class="ko__name">{{ k.name }}<span v-if="k.ansprechperson" class="ko__person"> · {{ k.ansprechperson }}</span></p>
          <p class="ko__meta">
            <a v-if="k.email" :href="`mailto:${k.email}`">{{ k.email }}</a>
            <a v-if="k.telefon" :href="`tel:${k.telefon.replace(/\s/g, '')}`">{{ k.telefon }}</a>
            <span v-if="gepflegtId(k)">Draht hat: {{ name(gepflegtId(k)) }}</span>
          </p>
          <p v-if="k.notiz" class="ko__notiz">{{ k.notiz }}</p>
          <p v-if="einsaetze[k.id]?.length" class="ko__notiz">
            Dabei bei:
            <template v-for="(p, i) in einsaetze[k.id]" :key="p.id"><template v-if="i">, </template><NuxtLink :to="`/vereinsheim/planung/${p.id}`">{{ p.titel }}</NuxtLink></template>
          </p>
        </div>
        <div class="ko__aktionen">
          <button type="button" class="vh-aktion" @click="bearbeiten(k)">Bearbeiten</button>
          <button type="button" class="vh-aktion vh-aktion--gefahr" @click="loeschen(k)">Löschen</button>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.ko {
  max-width: 56rem;
  margin-inline: auto;
}

.ko__felder {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: var(--abstand-s);
}

.ko__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-s);
  margin-top: var(--abstand-s);
}

.ko__kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--abstand-xs);
  margin-top: var(--abstand-xl);
}

.ko__kopf h2 {
  margin: 0 0 var(--abstand-s);
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.ko__suche input {
  padding: 0.4rem 0.7rem;
  border: 1px solid var(--vh-rand);
  border-radius: var(--vh-radius);
  font: inherit;
  font-size: var(--groesse-s);
}

.ko__liste {
  display: grid;
  gap: var(--abstand-xs);
  margin: 0;
  padding: 0;
  list-style: none;
}

.ko__eintrag {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--abstand-xs) var(--abstand-m);
}

.ko__eintrag--bearbeitet {
  outline: 2px solid var(--farbe-flieder);
}

.ko__text {
  min-width: 0;
}

.ko__name {
  margin: 0;
  font-weight: var(--gewicht-text-mittel);
}

.ko__person {
  font-weight: var(--gewicht-text);
}

.ko__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--abstand-s);
  margin: 0.15rem 0 0;
  font-size: var(--groesse-s);
  overflow-wrap: anywhere;
}

.ko__notiz {
  margin: 0.25rem 0 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
  white-space: pre-wrap;
}

.ko__aktionen {
  display: flex;
  gap: var(--abstand-s);
}
</style>
