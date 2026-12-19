<script setup lang="ts">
// Ein Bereich des Planungsbretts (Ort, Programm, …):
// „Zu klären“ = echte Fragen/Entscheidungen (direkt beantworten); beantwortete klappen zur Zeile
// „Geklärt“ zusammen (beim Beantworten bleiben sie offen, bis der Bereich zugeklappt wird).
// „Zu organisieren“ = Aufgaben UND Material in einer Liste: bei Material & Technik, Gestaltung und
// Verpflegung steht dort die Materialliste mit „+ Was brauchen wir? (Enter)“ (Vorschläge aus dem
// Lager). Die Schema-F-Frage „Was brauchen wir?“ bleibt im Hintergrund (für „Brauchen wir nicht“).
// Aufgaben mit Bedingung erscheinen erst, wenn die Ja/Nein-Frage mit „ja“ beantwortet ist.
import type { PlanungPunkt } from '#shared/types/planung'

const props = defineProps<{ bereich: PunktBereich, offen: boolean }>()
const emit = defineEmits<{ oeffnen: [id: number], umschalten: [] }>()

const pl = usePlanungKontext()

const info = computed(() => PLANUNG_BEREICHE.find(b => b.schluessel === props.bereich) ?? { schluessel: props.bereich, name: 'Nachbesprechung', kurz: 'Nachher' })
// Nachbesprechung zählt nicht in der Wimpelkette – Stand hier selbst ausrechnen
const stand = computed(() => pl.stand.value.bereiche.find(b => b.bereich === props.bereich) ?? (() => {
  const s = sichtbar.value
  const erledigtZahl = s.filter(p => punktErledigt(p)).length
  return { bereich: props.bereich, gesamt: s.length, erledigt: erledigtZahl, ueberfaellig: 0, anteil: s.length ? erledigtZahl / s.length : 1, fertig: erledigtZahl >= s.length }
})())
const eigene = computed(() => pl.punkte.value.filter(p => p.bereich === props.bereich))
const sichtbar = computed(() => eigene.value.filter(p => punktSichtbar(p, pl.punkte.value)))
const fragen = computed(() => sichtbar.value.filter(p => p.art === 'frage' && !istMaterialFrage(p)))
const materialFrage = computed(() => sichtbar.value.find(p => p.art === 'frage' && istMaterialFrage(p)) ?? null)
// beantwortete Fragen: kompakt unter „Geklärt“ – außer gerade in Arbeit (bleiben, bis der Bereich zuklappt)
const inArbeit = reactive(new Set<number>())
watch(() => props.offen, (o) => { if (!o) inArbeit.clear() })
const offeneFragen = computed(() => fragen.value.filter(f => !erledigt(f) || inArbeit.has(f.id)))
const geklaert = computed(() => fragen.value.filter(f => erledigt(f) && !inArbeit.has(f.id)))
const antwortText = (f: PlanungPunkt) => (f.janein ? (f.antwort === 'ja' ? 'Ja' : 'Nein') : f.antwort ?? '')
const aufgaben = computed(() => sichtbar.value.filter(p => p.art === 'aufgabe'))
const ausgeblendet = computed(() => eigene.value.filter(p => p.ausgeblendet))
const zeigeAusgeblendete = ref(false)
const erledigt = (p: PlanungPunkt) => punktErledigt(p, pl.material.value)
const materialDa = computed(() => pl.material.value.some(m => m.bereich === props.bereich))
function brauchenNicht(f: PlanungPunkt) {
  pl.punktAendern(f.id, { antwort: f.antwort === MATERIAL_NICHTS ? null : MATERIAL_NICHTS })
}
// sobald etwas eingetragen ist, gilt „Brauchen wir nicht“ nicht mehr
function materialAngelegt(f: PlanungPunkt) {
  if (f.antwort === MATERIAL_NICHTS) pl.punktAendern(f.id, { antwort: null })
}

// Freitext-Antworten: lokal tippen, beim Verlassen speichern
const zuReiter = inject(PLANUNG_REITER_KEY, null)

// Gestaltung: Gestaltungskonzept (Feld `dekokonzept` an der Planung, speichert beim Verlassen)
const konzept = ref('')
const konzeptGespeichert = ref(false)
watch(() => pl.planung.value?.dekokonzept, (k) => { konzept.value = k ?? '' }, { immediate: true })
async function konzeptSpeichern() {
  const neu = konzept.value.trim()
  if (neu === (pl.planung.value?.dekokonzept ?? '').trim()) return
  if (await pl.planungAendern({ dekokonzept: neu || null })) {
    konzeptGespeichert.value = true
    setTimeout(() => (konzeptGespeichert.value = false), 2000)
  }
}

const antworten = reactive<Record<number, string>>({})
watchEffect(() => {
  for (const f of fragen.value) if (!(f.id in antworten)) antworten[f.id] = f.antwort ?? ''
})
function antwortSpeichern(f: PlanungPunkt) {
  const neu = (antworten[f.id] ?? '').trim()
  if (neu !== (f.antwort ?? '')) pl.punktAendern(f.id, { antwort: neu || null })
}
function janein(f: PlanungPunkt, wert: 'ja' | 'nein') {
  inArbeit.add(f.id)
  pl.punktAendern(f.id, { antwort: f.antwort === wert ? null : wert })
}

const faellig = (p: PlanungPunkt) => faelligAm(p, pl.datum.value)
const ueberfaellig = (p: PlanungPunkt) => {
  const f = faellig(p)
  return !erledigt(p) && !!f && f < heuteIso()
}

// schnell anlegen
const neu = reactive({ art: null as null | 'frage' | 'aufgabe', titel: '' })
const neuFeld = ref<HTMLInputElement | null>(null)
async function neuStarten(art: 'frage' | 'aufgabe') {
  neu.art = art
  neu.titel = ''
  await nextTick()
  neuFeld.value?.focus()
}
async function neuSpeichern() {
  const titel = neu.titel.trim()
  if (!titel || !neu.art) {
    neu.art = null
    return
  }
  await pl.punktAnlegen({ bereich: props.bereich, art: neu.art, titel })
  neu.titel = ''
  neuFeld.value?.focus()
}
</script>

<template>
  <section :id="`bereich-${bereich}`" class="vh-karte br" :class="{ 'br--fertig': stand.fertig && stand.gesamt > 0 }" :aria-labelledby="`br-titel-${bereich}`">
    <button type="button" class="br__kopf" :aria-expanded="offen" :aria-controls="`br-inhalt-${bereich}`" @click="emit('umschalten')">
      <h2 :id="`br-titel-${bereich}`" class="br__titel">{{ info.name }}</h2>
      <span class="br__stand">
        <span v-if="stand.ueberfaellig" class="br__rot">{{ stand.ueberfaellig }} überfällig</span>
        <span v-if="stand.gesamt">{{ stand.erledigt }}/{{ stand.gesamt }}</span>
        <span v-if="stand.fertig && stand.gesamt" class="br__haken" aria-label="fertig">✓</span>
      </span>
      <span class="br__balken" aria-hidden="true"><span :style="{ width: `${Math.round(stand.anteil * 100)}%` }" /></span>
      <span class="br__pfeil" aria-hidden="true">{{ offen ? '▴' : '▾' }}</span>
    </button>

    <div v-show="offen" :id="`br-inhalt-${bereich}`" class="br__inhalt">
      <div v-if="bereich === 'deko'" class="br__gruppe">
        <h3 class="br__unter"><label for="br-konzept">Gestaltungskonzept</label></h3>
        <textarea
          id="br-konzept"
          v-model="konzept"
          class="br__konzept"
          rows="3"
          placeholder="Stimmung, Farben, Motto, wo kommt was hin … (sehen die Leute beim Aufbau unter „Gestaltungskonzept ansehen“)"
          @blur="konzeptSpeichern"
        />
        <p v-if="konzeptGespeichert" class="br__gespeichert" role="status">gespeichert ✓</p>
        <div class="br__raum">
          <VereinsheimPlanungRaumplanZeichnung v-if="pl.planung.value?.raumplan" :plan="pl.planung.value.raumplan" class="br__raum-bild" />
          <button v-if="zuReiter" type="button" class="vh-aktion" @click="zuReiter('raumplan')">
            {{ pl.planung.value?.raumplan ? 'Raumplan bearbeiten →' : '+ Raumplan zeichnen' }}
          </button>
        </div>
      </div>
      <div v-if="offeneFragen.length" class="br__gruppe">
        <h3 class="br__unter">Zu klären</h3>
        <ul class="br__liste">
          <li v-for="f in offeneFragen" :key="f.id" class="br__frage" :class="{ 'br__frage--klar': erledigt(f), 'br__frage--rot': ueberfaellig(f) }">
            <div class="br__frage-kopf">
              <span class="br__marke" aria-hidden="true">{{ erledigt(f) ? '✓' : '?' }}</span>
              <span class="br__titeltext">{{ f.titel }}</span>
              <span v-if="pl.kommentarAnzahl.value[f.id]" class="br__zahl" :title="`${pl.kommentarAnzahl.value[f.id]} Kommentare`">💬 {{ pl.kommentarAnzahl.value[f.id] }}</span>
              <VereinsheimPlanungAvatare v-if="zustaendigeIds(f).length" :ids="zustaendigeIds(f)" :groesse="22" />
              <button type="button" class="br__details" :aria-label="`Details zu „${f.titel}“: Zuständige, Kommentare, Links`" title="Zuständige, Kommentare, Links …" @click="emit('oeffnen', f.id)">Details ›</button>
              <VereinsheimPlanungMuell :punkt="f" />
            </div>
            <div v-if="f.janein" class="br__janein" role="group" :aria-label="f.titel">
              <button v-for="w in (['ja', 'nein'] as const)" :key="w" type="button" :aria-pressed="f.antwort === w" @click="janein(f, w)">{{ w === 'ja' ? 'Ja' : 'Nein' }}</button>
            </div>
            <template v-else>
              <label :for="`antwort-${f.id}`" class="nur-screenreader">Antwort: {{ f.titel }}</label>
              <textarea :id="`antwort-${f.id}`" v-model="antworten[f.id]" class="br__antwort" rows="1" placeholder="Antwort …" @focus="inArbeit.add(f.id)" @blur="antwortSpeichern(f)" />
            </template>
          </li>
        </ul>
      </div>

      <div v-if="geklaert.length" class="br__gruppe">
        <h3 class="br__unter">Geklärt</h3>
        <ul class="br__geklaert">
          <li v-for="f in geklaert" :key="f.id">
            <span class="br__geklaert-haken" aria-hidden="true">✓</span>
            <span class="br__geklaert-text"><span class="br__geklaert-frage">{{ f.titel }}</span> <strong>{{ antwortText(f) }}</strong></span>
            <button type="button" class="br__aendern" :aria-label="`„${f.titel}“ ändern`" @click="inArbeit.add(f.id)">ändern</button>
          </li>
        </ul>
      </div>

      <div class="br__gruppe">
        <h3 class="br__unter">Zu organisieren</h3>
        <ul v-if="aufgaben.length" class="br__liste">
          <li v-for="a in aufgaben" :key="a.id">
            <VereinsheimPlanungAufgabe :punkt="a" @oeffnen="emit('oeffnen', a.id)" />
            <VereinsheimPlanungRueckgabeListe v-if="a.vorlage === RUECKGABE_VORLAGE" kompakt />
          </li>
        </ul>
        <div v-if="materialFrage" class="br__material">
          <p v-if="materialFrage.antwort === MATERIAL_NICHTS && !materialDa" class="br__nichts">
            Material: brauchen wir nicht. <button type="button" class="vh-aktion" @click="brauchenNicht(materialFrage)">Doch</button>
          </p>
          <template v-else>
            <VereinsheimPlanungMaterialListe :bereich="(bereich as PlanungBereich)" schnell @angelegt="materialAngelegt(materialFrage)" />
            <p v-if="!materialDa" class="br__hinweis">
              <template v-if="materialFrage.hinweis">{{ materialFrage.hinweis }} · </template>
              <button type="button" class="vh-aktion br__nichts-knopf" @click="brauchenNicht(materialFrage)">Brauchen wir nicht</button>
            </p>
          </template>
        </div>
        <p v-else-if="!aufgaben.length" class="br__leer">Nichts zu organisieren.</p>
      </div>

      <form v-if="neu.art" class="br__neu" @submit.prevent="neuSpeichern">
        <label :for="`neu-${bereich}`" class="nur-screenreader">{{ neu.art === 'frage' ? 'Neue Frage' : 'Neue Aufgabe' }}</label>
        <input :id="`neu-${bereich}`" ref="neuFeld" v-model="neu.titel" maxlength="200" :placeholder="neu.art === 'frage' ? 'Was müssen wir klären?' : 'Was ist zu tun?'" @keydown.esc="neu.art = null">
        <BasisKnopf type="submit" groesse="klein">Hinzufügen</BasisKnopf>
        <button type="button" class="vh-aktion" @click="neu.art = null">Fertig</button>
      </form>
      <div class="br__fuss">
        <span v-if="!neu.art" class="br__knoepfe">
          <button type="button" class="vh-aktion" @click="neuStarten('aufgabe')">+ Aufgabe</button>
          <button type="button" class="vh-aktion" @click="neuStarten('frage')">+ Frage</button>
        </span>
        <button v-if="ausgeblendet.length" type="button" class="vh-aktion br__aus" @click="zeigeAusgeblendete = !zeigeAusgeblendete">
          {{ zeigeAusgeblendete ? 'Ausgeblendete verbergen' : `${ausgeblendet.length} ausgeblendet` }}
        </button>
      </div>
      <ul v-if="zeigeAusgeblendete" class="br__liste br__liste--aus">
        <li v-for="p in ausgeblendet" :key="p.id">
          <span>{{ p.titel }}</span>
          <button type="button" class="vh-aktion" @click="pl.punktAendern(p.id, { ausgeblendet: false })">Wieder einblenden</button>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.br {
  padding: 0;
  scroll-margin-top: 1rem;
}

.br--fertig {
  border-color: #b8dcc3;
}

.br__kopf {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 0.3rem 1rem;
  width: 100%;
  padding: clamp(0.9rem, 2vw, 1.2rem) clamp(1rem, 2.5vw, 1.5rem);
  border: 0;
  border-radius: var(--vh-radius);
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.br__titel {
  margin: 0;
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.br__stand {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.br__rot {
  padding: 0.05rem 0.5rem;
  border-radius: 999px;
  background: #fbe3df;
  color: #a1260d;
  font-weight: var(--gewicht-text-mittel);
}

.br__haken {
  display: inline-grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 50%;
  background: #1f7a3a;
  color: var(--farbe-weiss);
  font-weight: var(--gewicht-text-fett);
}

.br__balken {
  grid-column: 1 / -1;
  height: 4px;
  border-radius: 2px;
  background: var(--vh-rand);
  overflow: hidden;
}

.br__balken span {
  display: block;
  height: 100%;
  background: var(--farbe-lila);
  transition: width 0.4s ease;
}

.br--fertig .br__balken span {
  background: #1f7a3a;
}

.br__pfeil {
  grid-row: 1;
  grid-column: 3;
  color: var(--farbe-lila);
}

.br__inhalt {
  display: grid;
  gap: var(--abstand-m);
  padding: 0 clamp(1rem, 2.5vw, 1.5rem) clamp(1rem, 2.5vw, 1.5rem);
}

.br__unter {
  margin: 0 0 0.5rem;
  font-family: var(--schrift-text);
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-fett);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--vh-gedaempft);
}

.br__liste {
  display: grid;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.br__frage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  align-items: center;
  gap: 0.4rem 1rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
  background: var(--farbe-creme);
}

@media (max-width: 40rem) {
  .br__frage {
    grid-template-columns: 1fr;
  }
}

.br__material {
  display: grid;
  gap: 0.4rem;
}

.br__hinweis,
.br__nichts {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.br__nichts-knopf {
  justify-self: start;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.br__details {
  flex: none;
  margin-left: auto;
  padding: 0.2rem 0.65rem;
  border: 1px solid var(--vh-rand-stark);
  border-radius: 999px;
  background: var(--farbe-weiss);
  color: var(--farbe-lila);
  font: inherit;
  font-size: 0.75rem;
  font-weight: var(--gewicht-text-mittel);
  white-space: nowrap;
  cursor: pointer;
}

.br__details:hover {
  border-color: var(--farbe-lila);
  background: #f6eef7;
}

.br__frage--klar {
  background: var(--farbe-weiss);
}

.br__frage--rot {
  border-color: #e9b1a8;
}

.br__frage-kopf {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.br__marke {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 1.4rem;
  height: 1.4rem;
  border-radius: 50%;
  background: var(--farbe-gelb);
  font-size: 0.8rem;
  font-weight: var(--gewicht-text-fett);
}

.br__frage--klar .br__marke {
  background: #1f7a3a;
  color: var(--farbe-weiss);
}

.br__titeltext {
  min-width: 0;
  font-size: var(--groesse-s);
}

.br__zahl {
  flex: none;
  font-size: 0.75rem;
  color: var(--vh-gedaempft);
}

.br__antwort {
  width: 100%;
  min-height: 2.4rem;
  padding: 0.4rem 0.6rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.5rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-xs);
  resize: vertical;
  field-sizing: content;
}

.br__antwort:focus {
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

.br__janein {
  display: inline-flex;
  justify-self: start;
  border: 1.5px solid var(--farbe-lila);
  border-radius: 999px;
  overflow: hidden;
}

.br__janein button {
  min-width: 4rem;
  padding: 0.3rem 0.9rem;
  border: 0;
  background: var(--farbe-weiss);
  color: var(--farbe-lila);
  font: inherit;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
  cursor: pointer;
}

.br__janein button + button {
  border-left: 1.5px solid var(--farbe-lila);
}

.br__janein button[aria-pressed='true'] {
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.br__geklaert {
  display: grid;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.br__geklaert li {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  font-size: var(--groesse-xs);
}

.br__geklaert-haken {
  flex: none;
  color: #1f7a3a;
  font-weight: var(--gewicht-text-fett);
}

.br__geklaert-text {
  min-width: 0;
}

.br__geklaert-frage {
  color: var(--vh-gedaempft);
}

.br__aendern {
  flex: none;
  margin-left: auto;
  padding: 0;
  border: 0;
  background: none;
  color: var(--vh-gedaempft);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.br__aendern:hover {
  color: var(--farbe-lila);
}

.br__leer {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.br__neu {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.8rem;
}

.br__neu input {
  flex: 1 1 16rem;
  min-height: 2.5rem;
  padding: 0.4rem 0.7rem;
  border: 1.5px solid var(--farbe-lila);
  border-radius: 0.6rem;
  font: inherit;
}

.br__fuss {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: var(--groesse-xs);
}

.br__knoepfe {
  display: inline-flex;
  gap: 1rem;
}

.br__aus {
  color: var(--vh-gedaempft);
}

.br__liste--aus li {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.35rem 0.75rem;
  border: 1px dashed var(--vh-rand-stark);
  border-radius: 0.5rem;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}
.br__konzept {
  width: 100%;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
  font: inherit;
  font-size: var(--groesse-s);
  resize: vertical;
}

.br__raum {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.75rem;
  margin-top: 0.6rem;
}

.br__raum-bild {
  width: min(22rem, 100%);
  border: 1px solid var(--vh-rand);
  border-radius: 0.5rem;
}

.br__gespeichert {
  margin: 0.25rem 0 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}
</style>
