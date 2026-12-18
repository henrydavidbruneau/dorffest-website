<script setup lang="ts">
// Lager (Inventar): alles, was der Verein besitzt – mit Lagerort bzw. bei wem es liegt.
// Beim Material einer Planung wird das Lager vorgeschlagen; hier sieht man, wo etwas gerade eingeplant ist.
import type { Inventar } from '#shared/types/planung'

definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })
useSeoMeta({ title: 'Lager · Vereinsheim', robots: 'noindex, nofollow' })

const { zeige, fehler } = useVereinsheimMeldung()
const { inventar, laden } = useInventar()
const { personen, laden: personenLaden, name } = usePlanungPersonen()

const { status, refresh } = useAsyncData('vh-lager', async () => {
  await Promise.all([laden(), personenLaden().catch(() => [])])
  return true
}, { server: false })

// Wo ist es gerade eingeplant? (aktive Planungen)
const { data: eingeplant } = useAsyncData('vh-lager-eingeplant', async () => {
  const material = await vh.liste<{ inventar: number, planung: { id: number, titel: string } }>('planung_material', {
    fields: 'inventar,planung.id,planung.titel', filter: { _and: [{ inventar: { _nnull: true } }, { planung: { status: { _eq: 'aktiv' } } }] },
  }).catch(() => [])
  const m: Record<number, { id: number, titel: string }[]> = {}
  for (const x of material) {
    if (!x.planung) continue
    m[x.inventar] ??= []
    if (!m[x.inventar]!.some(p => p.id === x.planung.id)) m[x.inventar]!.push(x.planung)
  }
  return m
}, { server: false, default: () => ({}) as Record<number, { id: number, titel: string }[]> })

const KATEGORIEN: Record<string, string> = Object.fromEntries(INVENTAR_KATEGORIEN.map(k => [k.schluessel, k.name]))
const filter = ref('')
const suche = ref('')
const gefiltert = computed(() => {
  const s = suche.value.trim().toLowerCase()
  return inventar.value.filter(i => (!filter.value || i.kategorie === filter.value)
    && (!s || [i.name, i.lagerort, i.notiz, personName(i)].some(f => f?.toLowerCase().includes(s))))
})
const gruppen = computed(() => INVENTAR_KATEGORIEN
  .map(k => ({ ...k, dinge: gefiltert.value.filter(i => i.kategorie === k.schluessel) }))
  .filter(g => g.dinge.length))

const personId = (i: Inventar) => (typeof i.bei_person === 'object' ? i.bei_person?.id : i.bei_person) ?? null
const personName = (i: Inventar) => (personId(i) ? name(personId(i)) : '')

const leer = () => ({ name: '', menge: '', kategorie: (filter.value || 'material') as string, lagerort: '', bei_person: '', notiz: '' })
const form = reactive(leer())
const bearbeitet = ref<number | null>(null)
const formEl = ref<HTMLElement>()
const speichert = ref(false)
const kategorieOptionen = Object.fromEntries(INVENTAR_KATEGORIEN.map(k => [k.schluessel, k.name]))
const personOptionen = computed(() => ({ '': '– niemand, liegt im Lager –', ...Object.fromEntries(personen.value.map(p => [p.id, [p.first_name, p.last_name].filter(Boolean).join(' ')])) }))

function bearbeiten(i: Inventar) {
  bearbeitet.value = i.id
  Object.assign(form, { name: i.name, menge: i.menge ?? '', kategorie: i.kategorie, lagerort: i.lagerort ?? '', bei_person: personId(i) ?? '', notiz: i.notiz ?? '' })
  formEl.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
function abbrechen() {
  bearbeitet.value = null
  Object.assign(form, leer())
}

async function speichern() {
  const daten = {
    name: form.name.trim(),
    menge: form.menge.trim() || null,
    kategorie: form.kategorie,
    lagerort: form.lagerort.trim() || null,
    bei_person: form.bei_person || null,
    notiz: form.notiz.trim() || null,
  }
  if (!daten.name) return fehler({ statusMessage: 'Was ist es?' })
  speichert.value = true
  try {
    if (bearbeitet.value) await vh.aendern('inventar', bearbeitet.value, daten)
    else await vh.anlegen('inventar', daten)
    zeige(bearbeitet.value ? 'Gespeichert.' : `${daten.name} steht jetzt im Lager.`)
    abbrechen()
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
  speichert.value = false
}

async function loeschen(i: Inventar) {
  if (!window.confirm(`${i.name} aus dem Lager löschen?`)) return
  try {
    await vh.loeschen('inventar', i.id)
    if (bearbeitet.value === i.id) abbrechen()
    zeige('Gelöscht.')
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
}

function csv() {
  csvHerunterladen('lager.csv', ['Was', 'Menge', 'Kategorie', 'Lagerort', 'Liegt bei', 'Notiz'],
    inventar.value.map(i => [i.name, i.menge, KATEGORIEN[i.kategorie] ?? i.kategorie, i.lagerort, personName(i), i.notiz]))
}
</script>

<template>
  <div class="la">
    <VereinsheimKopf titel="Unser" hervorhebung="Lager" zusatz="Was dem Verein gehört und wo es ist: im Lager oder bei wem.">
      <BasisKnopf v-if="inventar.length" variante="hell" groesse="klein" @click="csv">CSV</BasisKnopf>
    </VereinsheimKopf>

    <form ref="formEl" class="vh-karte la__form" novalidate @submit.prevent="speichern">
      <h2 class="vh-karte__titel">{{ bearbeitet ? 'Ändern' : 'Neu ins Lager' }}</h2>
      <div class="la__felder">
        <BasisFeld v-model="form.name" label="Was?" name="name" required :maxlength="160" placeholder="z.B. Bierzeltgarnitur" />
        <BasisFeld v-model="form.menge" label="Menge" name="menge" :maxlength="60" placeholder="z.B. 6 Stück" />
        <BasisFeld v-model="form.kategorie" label="Kategorie" name="kategorie" :optionen="kategorieOptionen" />
        <BasisFeld v-model="form.lagerort" label="Lagerort" name="lagerort" :maxlength="160" placeholder="z.B. Keller Gemeindehaus, Regal 2" />
        <BasisFeld v-model="form.bei_person" label="Liegt bei" name="bei_person" :optionen="personOptionen" />
        <BasisFeld v-model="form.notiz" label="Notiz" name="notiz" :maxlength="1000" hinweis="z.B. Zustand, ein Bein wackelt" />
      </div>
      <div class="la__knoepfe">
        <BasisKnopf type="submit" groesse="klein" :disabled="speichert">{{ bearbeitet ? 'Speichern' : '+ Hinzufügen' }}</BasisKnopf>
        <button v-if="bearbeitet" type="button" class="vh-aktion" @click="abbrechen">Abbrechen</button>
      </div>
    </form>

    <div class="la__kopf">
      <h2>Im Lager · {{ inventar.length }}</h2>
      <div class="la__werkzeuge">
        <label>
          <span class="nur-screenreader">Kategorie</span>
          <select v-model="filter">
            <option value="">alle Kategorien</option>
            <option v-for="k in INVENTAR_KATEGORIEN" :key="k.schluessel" :value="k.schluessel">{{ k.name }}</option>
          </select>
        </label>
        <label v-if="inventar.length > 6">
          <span class="nur-screenreader">Suchen</span>
          <input v-model="suche" type="search" placeholder="Suchen …">
        </label>
      </div>
    </div>

    <p v-if="status === 'pending'" class="vh-leer">Wird geladen …</p>
    <p v-else-if="!inventar.length" class="vh-leer vh-karte">Noch leer. Tragt ein, was der Verein besitzt – dann schlägt die Planung es beim Material vor.</p>
    <p v-else-if="!gefiltert.length" class="vh-leer">Nichts gefunden.</p>
    <section v-for="g in gruppen" v-else :key="g.schluessel" class="la__gruppe">
      <h3 class="la__gruppe-titel">{{ g.name }}</h3>
      <ul class="la__liste">
        <li v-for="i in g.dinge" :key="i.id" class="vh-karte la__eintrag" :class="{ 'la__eintrag--bearbeitet': bearbeitet === i.id }">
          <div class="la__text">
            <p class="la__name">{{ i.name }}<span v-if="i.menge" class="la__menge"> · {{ i.menge }}</span></p>
            <p class="la__meta">
              <span v-if="i.lagerort">📦 {{ i.lagerort }}</span>
              <span v-if="personId(i)">bei {{ personName(i) }}</span>
              <span v-if="!i.lagerort && !personId(i)" class="la__offen">Wo ist es? Bitte eintragen</span>
            </p>
            <p v-if="i.notiz" class="la__notiz">{{ i.notiz }}</p>
            <p v-if="eingeplant[i.id]?.length" class="la__notiz">
              Eingeplant bei:
              <template v-for="(p, n) in eingeplant[i.id]" :key="p.id"><template v-if="n">, </template><NuxtLink :to="`/vereinsheim/planung/${p.id}?reiter=material`">{{ p.titel }}</NuxtLink></template>
            </p>
          </div>
          <div class="la__aktionen">
            <button type="button" class="vh-aktion" @click="bearbeiten(i)">Bearbeiten</button>
            <button type="button" class="vh-aktion vh-aktion--gefahr" @click="loeschen(i)">Löschen</button>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.la {
  max-width: 56rem;
  margin-inline: auto;
}

.la__felder {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
  gap: var(--abstand-s);
}

.la__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-s);
  margin-top: var(--abstand-s);
}

.la__kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--abstand-xs);
  margin-top: var(--abstand-xl);
}

.la__kopf h2 {
  margin: 0 0 var(--abstand-s);
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.la__werkzeuge {
  display: flex;
  flex-wrap: wrap;
  gap: var(--abstand-xs);
}

.la__werkzeuge select,
.la__werkzeuge input {
  padding: 0.4rem 0.7rem;
  border: 1px solid var(--vh-rand);
  border-radius: var(--vh-radius);
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-s);
}

.la__gruppe + .la__gruppe {
  margin-top: var(--abstand-m);
}

.la__gruppe-titel {
  margin: 0 0 var(--abstand-xs);
  font-family: var(--schrift-text);
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--vh-gedaempft);
}

.la__liste {
  display: grid;
  gap: var(--abstand-xs);
  margin: 0;
  padding: 0;
  list-style: none;
}

.la__eintrag {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--abstand-xs) var(--abstand-m);
}

.la__eintrag--bearbeitet {
  outline: 2px solid var(--farbe-flieder);
}

.la__text {
  min-width: 0;
}

.la__name {
  margin: 0;
  font-weight: var(--gewicht-text-mittel);
}

.la__menge {
  font-weight: var(--gewicht-text);
  color: var(--vh-gedaempft);
}

.la__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--abstand-s);
  margin: 0.15rem 0 0;
  font-size: var(--groesse-s);
}

.la__offen {
  color: var(--farbe-orange-text);
}

.la__notiz {
  margin: 0.25rem 0 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
  white-space: pre-wrap;
}

.la__aktionen {
  display: flex;
  gap: var(--abstand-s);
}
</style>
