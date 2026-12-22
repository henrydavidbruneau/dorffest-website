<script setup lang="ts">
// Eine Fahrt im Logistikplan anlegen oder bearbeiten: womit, wer fährt, von wo nach wo, wann und
// welches Material (aus der Materialliste zum Ankreuzen, Passendes zuerst).
import type { PlanungFahrt, PlanungMaterial } from '#shared/types/planung'

const props = defineProps<{ start: Partial<PlanungFahrt> }>()
const emit = defineEmits<{ speichern: [daten: Partial<PlanungFahrt>], abbrechen: [], loeschen: [] }>()

const pl = usePlanungKontext()
const { fahrzeuge, fahrten } = usePlanungListenKontext()
const { personen } = usePlanungPersonen()
const { kontakte, kontakt } = useKontakte()
const { inventar, stueck } = useInventar()

const f = props.start
const veranstaltungsort = (pl.punkte.value.find(p => p.vorlage === 'ort_wo')?.antwort ?? '').split('\n')[0]!.trim().slice(0, 160)
const zurueck = f.art === 'zurueck'
const form = reactive({
  art: (f.art ?? 'abholen') as FahrtArt,
  von: f.von ?? (!f.id && zurueck ? veranstaltungsort : ''),
  nach: f.nach ?? (!f.id && !zurueck ? veranstaltungsort : ''),
  datum: f.datum ?? '',
  zeit: f.zeit ?? '',
  fahrzeug: String(f.fahrzeug ?? ''),
  fahrer: f.fahrer ?? '',
  notiz: f.notiz ?? '',
  material: [...(f.material ?? [])],
})
// Richtung gewechselt: der Veranstaltungsort wandert mit
watch(() => form.art, (neu, alt) => {
  if (!veranstaltungsort || (neu === 'zurueck') === (alt === 'zurueck')) return
  if (neu === 'zurueck' ? form.nach === veranstaltungsort : form.von === veranstaltungsort) [form.von, form.nach] = [form.nach, form.von]
})

const id = useId()
const fahrerDesAutos = computed(() => fahrzeuge.liste.value.find(x => String(x.id) === form.fahrzeug)?.fahrer ?? null)
const orte = computed(() => [...new Set([veranstaltungsort, ...inventar.value.map(i => i.lagerort ?? ''), ...kontakte.value.map(k => k.name)].filter(Boolean))])

const ARTEN: Record<string, string> = Object.fromEntries(MATERIAL_ARTEN.map(a => [a.schluessel, a.name]))
const passt = (m: PlanungMaterial) => (form.art === 'einkauf' ? m.art === 'kaufen' : form.art === 'zurueck' ? m.art === 'leihen' || m.art === 'mieten' : m.art !== 'kaufen')
/** steckt schon in einer anderen Fahrt in dieselbe Richtung */
const woanders = (m: PlanungMaterial) => fahrten.liste.value.some(x => x.id !== f.id && (x.art === 'zurueck') === (form.art === 'zurueck') && x.material?.includes(m.id))
const auswahl = computed(() => [...pl.material.value].sort((a, b) => Number(passt(b)) - Number(passt(a)) || Number(woanders(a)) - Number(woanders(b))))
const passende = computed(() => auswahl.value.filter(m => passt(m) && !woanders(m)))
const alleDrin = computed(() => passende.value.every(m => form.material.includes(m.id)))
function allePassenden() {
  form.material = [...new Set([...form.material, ...passende.value.map(m => m.id)])]
}
const herkunft = (m: PlanungMaterial) => kontakt(m.quelle as number | null)?.name ?? stueck(m.inventar as number | null)?.lagerort ?? ''

function absenden() {
  const da = new Set(pl.material.value.map(m => m.id))
  emit('speichern', {
    art: form.art,
    von: form.von.trim() || null,
    nach: form.nach.trim() || null,
    datum: form.datum || null,
    zeit: form.zeit || null,
    fahrzeug: form.fahrzeug ? Number(form.fahrzeug) : null,
    fahrer: form.fahrer.trim() || null,
    notiz: form.notiz.trim() || null,
    material: form.material.filter(m => da.has(m)),
  })
}
</script>

<template>
  <form class="ff" @submit.prevent="absenden">
    <fieldset class="ff__arten">
      <legend class="vh-label">Was für eine Fahrt?</legend>
      <label v-for="a in FAHRT_ARTEN" :key="a.schluessel" class="ff__art">
        <input v-model="form.art" type="radio" :name="`${id}-art`" :value="a.schluessel">
        <span>{{ a.name }}</span>
      </label>
    </fieldset>
    <div class="ff__reihe">
      <label class="ff__feld"><span class="vh-label">{{ form.art === 'einkauf' ? 'Wo einkaufen?' : 'Von wo?' }}</span>
        <input v-model="form.von" maxlength="160" :list="`${id}-orte`" :placeholder="form.art === 'einkauf' ? 'z.B. Getränkemarkt' : 'z.B. Keller Gemeindehaus'">
      </label>
      <label class="ff__feld"><span class="vh-label">Wohin?</span>
        <input v-model="form.nach" maxlength="160" :list="`${id}-orte`">
      </label>
      <datalist :id="`${id}-orte`"><option v-for="o in orte" :key="o" :value="o" /></datalist>
    </div>
    <div class="ff__reihe">
      <label class="ff__feld"><span class="vh-label">Tag</span><input v-model="form.datum" type="date"></label>
      <label class="ff__feld"><span class="vh-label">Uhrzeit</span><input v-model="form.zeit" type="time"></label>
      <label class="ff__feld"><span class="vh-label">Womit?</span>
        <select v-model="form.fahrzeug">
          <option value="">noch offen</option>
          <option v-for="x in fahrzeuge.liste.value" :key="x.id" :value="String(x.id)">{{ x.name }}</option>
        </select>
      </label>
      <label class="ff__feld"><span class="vh-label">Wer fährt?</span>
        <input v-model="form.fahrer" maxlength="120" :list="`${id}-leute`" :placeholder="fahrerDesAutos ?? 'noch offen'">
      </label>
      <datalist :id="`${id}-leute`"><option v-for="p in personen" :key="p.id" :value="[p.first_name, p.last_name].filter(Boolean).join(' ')" /></datalist>
    </div>
    <fieldset class="ff__material">
      <legend class="vh-label">{{ form.art === 'einkauf' ? 'Was wird eingekauft?' : 'Welches Material kommt mit?' }}</legend>
      <p v-if="!auswahl.length" class="ff__klein">Noch nichts auf der Materialliste. Du kannst die Fahrt trotzdem anlegen und später ergänzen.</p>
      <template v-else>
        <ul class="ff__liste">
          <li v-for="m in auswahl" :key="m.id">
            <label :class="{ 'ff__blass': !passt(m) || woanders(m) }">
              <input v-model="form.material" type="checkbox" :value="m.id">
              <span>{{ m.was }}<template v-if="m.menge"> · {{ m.menge }}</template>
                <small>{{ [m.art === 'offen' ? 'noch offen, woher' : ARTEN[m.art], herkunft(m), woanders(m) ? 'schon in einer anderen Fahrt' : ''].filter(Boolean).join(' · ') }}</small>
              </span>
            </label>
          </li>
        </ul>
        <button v-if="passende.length > 1 && !alleDrin" type="button" class="vh-aktion" @click="allePassenden">
          {{ form.art === 'einkauf' ? 'Alles zum Kaufen ankreuzen' : form.art === 'zurueck' ? 'Alles Geliehene ankreuzen' : 'Alles Übrige ankreuzen' }} ({{ passende.length }})
        </button>
      </template>
    </fieldset>
    <label class="ff__feld"><span class="vh-label">Notiz</span><input v-model="form.notiz" maxlength="500" placeholder="z.B. zu zweit tragen, vorher anrufen"></label>
    <div class="ff__knoepfe">
      <BasisKnopf type="submit" groesse="klein">{{ start.id ? 'Speichern' : 'Fahrt anlegen' }}</BasisKnopf>
      <button type="button" class="vh-aktion" @click="emit('abbrechen')">Abbrechen</button>
      <button v-if="start.id" type="button" class="vh-aktion vh-aktion--gefahr ff__weg" @click="emit('loeschen')">Löschen</button>
    </div>
  </form>
</template>

<style scoped>
.ff {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.85rem;
}

.ff__reihe {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  align-items: start;
  gap: 0.75rem;
}

.ff__feld {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
}

.ff__feld input,
.ff__feld select {
  width: 100%;
  min-width: 0;
  min-height: 2.5rem;
  padding: 0.4rem 0.6rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-s);
}

.ff__feld input:focus,
.ff__feld select:focus {
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

.ff__arten,
.ff__material {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.ff__arten {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.ff__arten legend,
.ff__material legend {
  margin-bottom: 0.3rem;
}

.ff__art {
  position: relative;
}

.ff__art input {
  position: absolute;
  opacity: 0;
}

.ff__art span {
  display: inline-block;
  padding: 0.35rem 0.85rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 999px;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.ff__art input:checked + span {
  border-color: var(--farbe-lila);
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.ff__art input:focus-visible + span {
  outline: 2px solid var(--farbe-fokus);
  outline-offset: 2px;
}

.ff__liste {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
  gap: 0.15rem 1rem;
  max-height: 20rem;
  margin: 0 0 0.5rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
  list-style: none;
  overflow-y: auto;
}

.ff__liste label {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  padding: 0.3rem 0;
  font-size: var(--groesse-s);
  cursor: pointer;
}

.ff__liste input {
  flex: none;
  width: 1.2rem;
  height: 1.2rem;
  margin-top: 0.15rem;
  accent-color: var(--farbe-lila);
}

.ff__liste span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.ff__liste small {
  display: block;
  font-size: 0.75rem;
  color: var(--vh-gedaempft);
}

.ff__blass:not(:has(input:checked)) {
  color: var(--vh-gedaempft);
}

.ff__klein {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.ff__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
}

.ff__weg {
  margin-left: auto;
}
</style>
