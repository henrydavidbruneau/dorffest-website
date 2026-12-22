<script setup lang="ts">
// Materialliste einer Planung: haben / leihen / mieten / kaufen, mit Quelle (Kontakt), Konditionen,
// Kosten und wer sich kümmert. Ohne `bereich` = alles, mit Filter (Reiter „Material“).
// `schnell` (in der Frage „Was brauchen wir?“): jedes Enter legt einen Eintrag an, Treffer aus dem Lager
// werden vorgeschlagen („haben wir“, mit Lagerort).
// Gekauft → „Auslage einreichen“ (Kasse, vorausgefüllt). Nach der Veranstaltung: Zurückgeben und
// Gegenleistungen zählen erst, wenn sie erledigt sind.
import type { Inventar, PlanungMaterial } from '#shared/types/planung'

const props = defineProps<{ bereich?: PlanungBereich, schnell?: boolean }>()
const emit = defineEmits<{ angelegt: [] }>()

const pl = usePlanungKontext()
const { ich } = useVereinsheimIch()
const { name } = usePlanungPersonen()
const { kontakt: kontaktVon } = useKontakte()
const { stueck, suchen } = useInventar()
const { zeige } = useVereinsheimMeldung()

const filterBereich = ref<'' | PlanungBereich>('')
const filterArt = ref<'' | MaterialArt>('')
const liste = computed(() => pl.material.value.filter(m =>
  (props.bereich ? m.bereich === props.bereich : !filterBereich.value || m.bereich === filterBereich.value)
  && (!filterArt.value || m.art === filterArt.value)))
const summe = computed(() => liste.value.reduce((s, m) => s + (Number(m.kosten) || 0), 0))
const euro = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
const vorbei = computed(() => !!pl.datum.value && pl.datum.value < heuteIso())

const ARTEN: Record<string, string> = Object.fromEntries(MATERIAL_ARTEN.map(a => [a.schluessel, a.name]))
const BEREICHE_MAT = computed(() => PLANUNG_BEREICHE.filter(b => MATERIAL_BEREICHE.includes(b.schluessel)))

// ---------- anlegen / bearbeiten ----------
const offen = ref<'neu' | number | null>(null)

async function speichern(daten: Partial<PlanungMaterial>) {
  if (offen.value === 'neu') {
    if (await pl.materialAnlegen(daten)) zeige(`${daten.was} steht auf der Liste.`)
  }
  else if (offen.value) await pl.materialAendern(offen.value, daten)
  offen.value = null
}

async function loeschen(m: PlanungMaterial) {
  if (!window.confirm(`„${m.was}“ von der Liste nehmen?`)) return
  offen.value = null
  await pl.materialLoeschen(m.id)
}

const zustaendigId = (m: PlanungMaterial) => (typeof m.zustaendig === 'object' ? m.zustaendig?.id : m.zustaendig) ?? null
function ichKuemmere(m: PlanungMaterial) {
  if (!ich.value) return
  const ichBins = zustaendigId(m) === ich.value.id
  pl.materialAendern(m.id, { zustaendig: ichBins ? null : ich.value.id })
  if (!ichBins) zeige(m.art === 'kaufen' ? 'Danke fürs Besorgen!' : 'Danke, dass du dich kümmerst!')
}

function auslageLink(m: PlanungMaterial) {
  const q = new URLSearchParams({ reiter: 'auslagen', neu: '1', titel: `${m.was}${pl.planung.value ? ` (${pl.planung.value.titel})` : ''}` })
  if (m.kosten) q.set('betrag', String(m.kosten))
  const termin = pl.planung.value?.termin
  if (termin) q.set('termin', String(typeof termin === 'object' ? termin.id : termin))
  return `/vereinsheim/kassenbuch?${q}`
}

// ---------- schnell eintragen (mit Lager-Vorschlägen) ----------
const schnellText = ref('')
const vorschlaege = computed(() => (props.schnell ? suchen(schnellText.value, props.bereich) : []))
const schnellFeld = ref<HTMLInputElement | null>(null)
async function schnellAnlegen(aus?: Inventar) {
  const was = aus?.name ?? schnellText.value.trim()
  if (!was || !props.bereich) return
  schnellText.value = ''
  const ok = await pl.materialAnlegen(aus
    ? { bereich: props.bereich, was, menge: aus.menge, art: 'haben', status: 'idee', inventar: aus.id }
    : { bereich: props.bereich, was, art: 'offen', status: 'idee' })
  if (ok) emit('angelegt')
  schnellFeld.value?.focus()
}
const wo = (i: Inventar | null) => {
  if (!i) return ''
  const person = i.bei_person ? name(typeof i.bei_person === 'object' ? i.bei_person.id : i.bei_person) : ''
  return [i.lagerort, person && `bei ${person}`].filter(Boolean).join(' · ')
}
const lagerVon = (m: PlanungMaterial) => stueck(m.inventar as number | null)

const offenNachher = (m: PlanungMaterial) => vorbei.value && !materialErledigt(m, true)
const kontaktName = (m: PlanungMaterial) => kontaktVon(m.quelle as number | null)?.name
</script>

<template>
  <div class="ml">
    <div v-if="!bereich" class="ml__filter">
      <label>
        <span class="vh-label">Bereich</span>
        <select v-model="filterBereich" class="ml__auswahl">
          <option value="">alle</option>
          <option v-for="b in BEREICHE_MAT" :key="b.schluessel" :value="b.schluessel">{{ b.name }}</option>
        </select>
      </label>
      <label>
        <span class="vh-label">Art</span>
        <select v-model="filterArt" class="ml__auswahl">
          <option value="">alle</option>
          <option v-for="a in MATERIAL_ARTEN" :key="a.schluessel" :value="a.schluessel">{{ a.schluessel === 'kaufen' ? 'kaufen (Einkaufsliste)' : a.schluessel === 'offen' ? 'noch offen, woher' : a.name }}</option>
        </select>
      </label>
    </div>

    <ul v-if="liste.length" class="ml__liste">
      <li v-for="m in liste" :key="m.id" class="ml__eintrag" :class="{ 'ml__eintrag--fertig': materialErledigt(m, vorbei), 'ml__eintrag--nachher': offenNachher(m) }">
        <template v-if="offen !== m.id">
          <div class="ml__haupt">
            <p class="ml__was">
              <strong>{{ m.was }}</strong><span v-if="m.menge" class="ml__menge"> · {{ m.menge }}</span>
              <span class="ml__art" :class="`ml__art--${m.art}`">{{ ARTEN[m.art] }}</span>
              <span v-if="!bereich" class="ml__bereich">{{ bereichName(m.bereich) }}</span>
            </p>
            <p class="ml__meta">
              <span v-if="lagerVon(m)">📦 {{ wo(lagerVon(m)) || 'aus dem Lager' }}</span>
              <span v-if="kontaktName(m)">von {{ kontaktName(m) }}</span>
              <span v-if="m.konditionen" class="ml__kond">
                <label v-if="vorbei"><input type="checkbox" :checked="m.gegenleistung_erledigt" @change="pl.materialAendern(m.id, { gegenleistung_erledigt: !m.gegenleistung_erledigt })"> Gegenleistung: {{ m.konditionen }}</label>
                <template v-else>Gegenleistung: {{ m.konditionen }}</template>
              </span>
              <span v-if="m.kosten !== null && m.kosten !== ''">{{ euro(Number(m.kosten)) }}</span>
              <span v-if="m.notiz" class="ml__notiz">{{ m.notiz }}</span>
            </p>
            <p v-if="offenNachher(m)" class="ml__warnung">
              {{ (m.art === 'leihen' || m.art === 'mieten') && m.status !== 'zurueck' ? 'Muss noch zurück!' : 'Gegenleistung noch offen' }}
            </p>
          </div>
          <div class="ml__seite">
            <button v-if="m.art === 'offen'" type="button" class="ml__woher" @click="offen = m.id">Woher? →</button>
            <label v-else class="ml__status">
              <span class="nur-screenreader">Stand von {{ m.was }}</span>
              <select :value="m.status" class="ml__auswahl" @change="pl.materialAendern(m.id, { status: ($event.target as HTMLSelectElement).value as MaterialStatus })">
                <option v-for="s in materialStatusFuer(m.art)" :key="s" :value="s">{{ materialStatusName(s, m.art) }}</option>
              </select>
            </label>
            <span class="ml__wer">
              <template v-if="zustaendigId(m)">
                <VereinsheimPlanungAvatare :ids="[zustaendigId(m)!]" :groesse="24" />
                <span>{{ name(zustaendigId(m)) }}</span>
              </template>
              <button v-if="!zustaendigId(m) || zustaendigId(m) === ich?.id" type="button" class="vh-aktion" @click="ichKuemmere(m)">
                {{ zustaendigId(m) === ich?.id ? 'doch nicht' : m.art === 'kaufen' ? 'Ich kauf’s ✋' : m.art === 'haben' ? 'Ich bring’s mit ✋' : m.art === 'offen' ? 'Ich besorg’s ✋' : 'Ich kümmere mich ✋' }}
              </button>
            </span>
            <span class="ml__aktionen">
              <NuxtLink v-if="m.art === 'kaufen' && m.status === 'da'" :to="auslageLink(m)" class="vh-aktion">Auslage einreichen</NuxtLink>
              <button type="button" class="vh-aktion" @click="offen = m.id">Bearbeiten</button>
            </span>
          </div>
        </template>

        <VereinsheimPlanungMaterialFormular v-else :start="m" :bereich="m.bereich" @speichern="speichern" @abbrechen="offen = null" @loeschen="loeschen(m)" />
      </li>
    </ul>
    <p v-else-if="offen !== 'neu' && !schnell" class="ml__leer">{{ bereich ? 'Noch kein Material.' : 'Noch nichts auf der Liste.' }}</p>

    <form v-if="schnell" class="ml__schnell" @submit.prevent="schnellAnlegen()">
      <label :for="`schnell-${bereich}`" class="nur-screenreader">Was brauchen wir noch?</label>
      <div class="ml__eingabe">
        <input :id="`schnell-${bereich}`" ref="schnellFeld" v-model="schnellText" maxlength="160" autocomplete="off" enterkeyhint="done" :aria-describedby="`schnell-${bereich}-hilfe`" :placeholder="liste.length ? 'Noch etwas?' : 'Was brauchen wir?'">
        <BasisKnopf type="submit" groesse="klein" variante="outline" :disabled="!schnellText.trim()">+ Hinzufügen</BasisKnopf>
      </div>
      <p :id="`schnell-${bereich}-hilfe`" class="ml__hilfe">Immer nur eine Sache: Jedes <kbd>Enter</kbd> fügt einen Materialpunkt hinzu.</p>
      <ul v-if="vorschlaege.length" class="ml__vorschlaege" aria-label="Haben wir im Lager">
        <li v-for="i in vorschlaege" :key="i.id">
          <button type="button" @click="schnellAnlegen(i)">
            📦 <strong>{{ i.name }}</strong><span v-if="i.menge"> · {{ i.menge }}</span>
            <small>haben wir{{ wo(i) ? ` – ${wo(i)}` : '' }}</small>
          </button>
        </li>
      </ul>
    </form>

    <VereinsheimPlanungMaterialFormular v-if="offen === 'neu'" :start="null" :bereich="bereich ?? (filterBereich || 'material')" class="ml__neu" @speichern="speichern" @abbrechen="offen = null" />

    <div class="ml__fuss">
      <button v-if="offen !== 'neu' && !schnell" type="button" class="vh-aktion" @click="offen = 'neu'">+ Material</button>
      <span v-else />
      <span v-if="summe > 0" class="ml__summe">Summe: <strong>{{ euro(summe) }}</strong></span>
    </div>
  </div>
</template>

<style scoped>
.ml__filter {
  display: flex;
  flex-wrap: wrap;
  gap: var(--abstand-s);
  margin-bottom: var(--abstand-s);
}

.ml__filter label {
  display: grid;
  gap: 0.25rem;
}

.ml__auswahl {
  min-height: 2.2rem;
  padding: 0.25rem 0.5rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.5rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-xs);
}

.ml__liste {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ml__eintrag {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  padding: 0.6rem 0.8rem;
  border: 1px solid var(--vh-rand);
  border-left: 4px solid var(--vh-rand-stark);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
}

.ml__eintrag--fertig {
  border-left-color: #1f7a3a;
}

.ml__eintrag--nachher {
  border-left-color: #c0261a;
}

.ml__eintrag:has(.mf) {
  padding: 0;
  border: 0;
}

.ml__eintrag:has(.mf) > .mf {
  flex: 1;
}

.ml__haupt {
  flex: 1 1 16rem;
  min-width: 0;
}

.ml__was,
.ml__meta,
.ml__warnung {
  margin: 0;
}

.ml__was {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.15rem 0.5rem;
}

.ml__eintrag--fertig .ml__was strong {
  text-decoration: line-through;
  text-decoration-color: rgb(31 122 58 / 0.6);
}

.ml__menge {
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.ml__art,
.ml__bereich {
  padding: 0.05rem 0.5rem;
  border-radius: 999px;
  background: var(--farbe-creme);
  border: 1px solid var(--vh-rand);
  font-size: 0.75rem;
}

.ml__art--offen {
  background: var(--farbe-gelb);
  border-color: #e7c55a;
}

.ml__woher {
  padding: 0.3rem 0.7rem;
  border: 1.5px dashed var(--farbe-orange);
  border-radius: 999px;
  background: #fff8ea;
  color: var(--farbe-orange-text);
  font: inherit;
  font-weight: var(--gewicht-text-mittel);
  cursor: pointer;
}

.ml__schnell {
  position: relative;
  margin-top: 0.5rem;
}

.ml__eingabe {
  display: flex;
  gap: 0.5rem;
}

.ml__hilfe {
  margin: 0.3rem 0 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.ml__hilfe kbd {
  padding: 0 0.35rem;
  border: 1px solid var(--vh-rand-stark);
  border-radius: 0.3rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: 0.9em;
}

.ml__schnell input {
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 2.5rem;
  padding: 0.4rem 0.7rem;
  border: 1.5px dashed var(--vh-rand-stark);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
  font: inherit;
}

.ml__schnell input:focus {
  border-style: solid;
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

.ml__vorschlaege {
  display: grid;
  gap: 0.25rem;
  margin: 0.35rem 0 0;
  padding: 0;
  list-style: none;
}

.ml__vorschlaege button {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.1rem 0.4rem;
  width: 100%;
  padding: 0.4rem 0.7rem;
  border: 1px solid #b8dcc3;
  border-radius: 0.5rem;
  background: #effaf2;
  font: inherit;
  font-size: var(--groesse-xs);
  text-align: left;
  cursor: pointer;
}

.ml__vorschlaege button:hover {
  border-color: #1f7a3a;
}

.ml__vorschlaege small {
  color: var(--vh-gedaempft);
}

.ml__art--kaufen {
  background: #fdf0dd;
  border-color: #f0c98f;
}

.ml__art--leihen,
.ml__art--mieten {
  background: #efe9fb;
  border-color: #cbbcf1;
}

.ml__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.1rem 0.9rem;
  margin-top: 0.2rem;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.ml__kond label {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  cursor: pointer;
}

.ml__warnung {
  margin-top: 0.25rem;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-fett);
  color: #a1260d;
}

.ml__seite {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.9rem;
  font-size: var(--groesse-xs);
}

.ml__wer {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.ml__aktionen {
  display: inline-flex;
  gap: 0.8rem;
}

.ml__leer {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.ml__neu {
  margin-top: 0.5rem;
}

.ml__fuss {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.6rem;
  font-size: var(--groesse-xs);
}

@media (max-width: 40rem) {
  .ml__filter {
    flex-wrap: nowrap;
  }

  .ml__filter label {
    flex: 1 1 0;
    min-width: 0;
  }

  .ml__filter .ml__auswahl {
    width: 100%;
  }

  .ml__auswahl,
  .ml__woher {
    min-height: 2.5rem;
  }

  .ml__haupt,
  .ml__seite {
    flex-basis: 100%;
  }

  .ml__aktionen {
    margin-left: auto;
  }
}
</style>
