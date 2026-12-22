<script setup lang="ts">
// Reiter „Treffen“ im Planungsbrett: nächstes Orga-Treffen per Terminumfrage finden (Link /treffen/…,
// abstimmen auch ohne Konto), Termin festlegen, Tagesordnung sammeln. Frühere Treffen mit ihrer TO darunter.
import type { TreffenVoll } from '~/composables/usePlanungTreffen'

const props = defineProps<{ tr: ReturnType<typeof usePlanungTreffen> }>()
const { naechstes, fruehere } = props.tr
const { zeige } = useVereinsheimMeldung()

// ---------- neues Treffen ----------
const neu = reactive({ offen: false, titel: 'Orga-Treffen', ort: '', steht: false, optionen: ['', '', ''] as string[], beginn: '' })
const zeigeNeu = computed(() => neu.offen || (!naechstes.value && props.tr.geladen.value && !fruehere.value.length))
const alsIso = (lokal: string) => new Date(lokal).toISOString()

async function anlegen() {
  const optionen = neu.optionen.filter(Boolean).map(alsIso)
  if (!neu.titel.trim()) return zeige('Wie soll das Treffen heißen?', 'fehler')
  if (neu.steht ? !neu.beginn : optionen.length < 1) return zeige(neu.steht ? 'Wann ist das Treffen?' : 'Trag mindestens einen Terminvorschlag ein.', 'fehler')
  const id = await props.tr.anlegen({ titel: neu.titel.trim(), ort: neu.ort.trim(), optionen: neu.steht ? [] : optionen, beginn: neu.steht ? alsIso(neu.beginn) : null })
  if (id) {
    const steht = neu.steht
    zeige(steht ? 'Treffen eingetragen.' : 'Umfrage steht – jetzt den Link in die Gruppe schicken!')
    Object.assign(neu, { offen: false, titel: 'Orga-Treffen', ort: '', steht: false, optionen: ['', '', ''], beginn: '' })
  }
}

// ---------- Umfrage ----------
const link = (s: string | null) => (s ? `/treffen/${s}` : '')
async function kopieren(s: string | null) {
  await navigator.clipboard.writeText(planungLink(link(s))).then(() => zeige('Link kopiert – ab damit in die Gruppe!'), () => zeige('Bitte von Hand kopieren.', 'fehler'))
}
const zaehle = (t: TreffenVoll, optionId: number, a: TreffenAntwort) => t.stimmen.filter(s => s.antworten?.[optionId] === a)
const punkte = (t: TreffenVoll, optionId: number) => zaehle(t, optionId, 'ja').length * 2 + zaehle(t, optionId, 'vielleicht').length
const beste = (t: TreffenVoll) => {
  const max = Math.max(0, ...t.optionen.map(o => punkte(t, o.id)))
  return max ? new Set(t.optionen.filter(o => punkte(t, o.id) === max).map(o => o.id)) : new Set<number>()
}
async function festlegen(t: TreffenVoll, beginn: string) {
  if (!window.confirm(`Treffen auf ${datumAusgeschrieben(beginn)}, ${uhrzeit(beginn)} Uhr festlegen? Die Umfrage wird dann geschlossen.`)) return
  await props.tr.aendern(t.id, { beginn, umfrage_offen: false })
  zeige('Termin steht! Sag den anderen Bescheid. 🎉')
}
async function wiederOeffnen(t: TreffenVoll) {
  await props.tr.aendern(t.id, { beginn: null, umfrage_offen: true })
}
const neueOption = ref('')
async function optionDazu(t: TreffenVoll) {
  if (!neueOption.value) return
  await props.tr.optionDazu(t.id, alsIso(neueOption.value))
  neueOption.value = ''
}
async function loeschen(t: TreffenVoll) {
  if (!window.confirm(`„${t.titel}“ mit Umfrage und Tagesordnung löschen?`)) return
  await props.tr.loeschen(t.id)
}

// ---------- Termin direkt ändern ----------
const aendern = reactive({ id: 0, beginn: '', ort: '' })
const lokal = (iso: string) => {
  const d = new Date(iso)
  const z = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`
}
function aendernStarten(t: TreffenVoll) {
  Object.assign(aendern, { id: t.id, beginn: t.beginn ? lokal(t.beginn) : '', ort: t.ort ?? '' })
}
async function aendernSpeichern() {
  await props.tr.aendern(aendern.id, { beginn: aendern.beginn ? alsIso(aendern.beginn) : null, ort: aendern.ort.trim() || null, umfrage_offen: !aendern.beginn })
  aendern.id = 0
}

// ---------- TO ----------
const neuerTo = reactive<Record<number, string>>({})
async function toDazu(t: TreffenVoll) {
  const text = (neuerTo[t.id] ?? '').trim()
  if (!text) return
  neuerTo[t.id] = ''
  await props.tr.toDazu(t.id, text)
}
// aufgeklappte TO-Punkte (Unterpunkte + Protokoll)
const toOffen = reactive<Record<number, boolean>>({})
const alleOffen = (t: TreffenVoll) => t.to.every(p => toOffen[p.id])
function alleUmschalten(t: TreffenVoll) {
  const auf = !alleOffen(t)
  for (const p of t.to) toOffen[p.id] = auf
}

const zeigeFruehere = ref(false)
</script>

<template>
  <div class="tf">
    <p v-if="!tr.geladen.value" class="vh-leer">Wird geladen …</p>

    <!-- Nächstes Treffen -->
    <section v-if="naechstes" class="vh-karte tf__karte" aria-labelledby="tf-naechstes">
      <div class="tf__kopf">
        <div>
          <p class="tf__label">Nächstes Treffen</p>
          <h2 id="tf-naechstes" class="tf__titel">{{ naechstes.titel }}</h2>
          <p v-if="naechstes.ort" class="tf__ort">📍 {{ naechstes.ort }}</p>
        </div>
        <div v-if="naechstes.beginn" class="tf__datum">
          <span class="tf__wtag">{{ wochentagKurz(naechstes.beginn) }}</span>
          <span class="tf__tag">{{ tagMonat(naechstes.beginn) }}</span>
          <span class="tf__zeit">{{ uhrzeit(naechstes.beginn) }} Uhr</span>
        </div>
      </div>

      <form v-if="aendern.id === naechstes.id" class="tf__zeile" @submit.prevent="aendernSpeichern">
        <label class="tf__feld">Wann <input v-model="aendern.beginn" type="datetime-local"></label>
        <label class="tf__feld">Wo <input v-model="aendern.ort" type="text" maxlength="160" placeholder="z.B. bei Anna"></label>
        <BasisKnopf type="submit" groesse="klein">Speichern</BasisKnopf>
        <button type="button" class="vh-aktion" @click="aendern.id = 0">Abbrechen</button>
      </form>

      <!-- Umfrage läuft -->
      <template v-if="!naechstes.beginn">
        <p class="tf__hinweis">
          Umfrage läuft · {{ naechstes.stimmen.length }} {{ naechstes.stimmen.length === 1 ? 'Antwort' : 'Antworten' }}.
          Abstimmen geht über den Link – auch ohne Vereinsheim-Zugang.
        </p>
        <div class="tf__knoepfe">
          <BasisKnopf groesse="klein" @click="kopieren(naechstes.schluessel)">Link kopieren</BasisKnopf>
          <BasisKnopf :to="link(naechstes.schluessel)" variante="outline" groesse="klein">Selbst abstimmen</BasisKnopf>
        </div>
        <ul class="tf__optionen">
          <li v-for="o in naechstes.optionen" :key="o.id" class="tf__option" :class="{ 'tf__option--beste': beste(naechstes).has(o.id) }">
            <span class="tf__odatum"><strong>{{ wochentagKurz(o.beginn) }} {{ tagMonat(o.beginn) }}.</strong> {{ uhrzeit(o.beginn) }}</span>
            <span class="tf__zahlen">
              <span class="tf__ja" :title="zaehle(naechstes, o.id, 'ja').map(s => s.name).join(', ')">✓ {{ zaehle(naechstes, o.id, 'ja').length }}</span>
              <span class="tf__vl" :title="zaehle(naechstes, o.id, 'vielleicht').map(s => s.name).join(', ')">(✓) {{ zaehle(naechstes, o.id, 'vielleicht').length }}</span>
              <span class="tf__nein" :title="zaehle(naechstes, o.id, 'nein').map(s => s.name).join(', ')">✗ {{ zaehle(naechstes, o.id, 'nein').length }}</span>
            </span>
            <span class="tf__namen">{{ zaehle(naechstes, o.id, 'ja').map(s => s.name).join(', ') }}</span>
            <span class="tf__oaktion">
              <button type="button" class="vh-aktion" @click="festlegen(naechstes, o.beginn)">Festlegen</button>
              <button type="button" class="vh-aktion vh-aktion--gefahr" :aria-label="`Vorschlag ${tagMonat(o.beginn)} entfernen`" @click="tr.optionWeg(o.id)">✕</button>
            </span>
          </li>
        </ul>
        <form class="tf__zeile" @submit.prevent="optionDazu(naechstes)">
          <label class="tf__feld">Weiterer Vorschlag <input v-model="neueOption" type="datetime-local"></label>
          <BasisKnopf type="submit" variante="outline" groesse="klein" :disabled="!neueOption">Dazu</BasisKnopf>
        </form>
      </template>

      <div v-else class="tf__knoepfe">
        <button type="button" class="vh-aktion" @click="aendernStarten(naechstes)">Termin oder Ort ändern</button>
        <button v-if="naechstes.optionen.length" type="button" class="vh-aktion" @click="wiederOeffnen(naechstes)">Umfrage wieder öffnen</button>
      </div>

      <!-- Tagesordnung -->
      <div class="tf__to">
        <div class="tf__tokopf">
          <h3 class="tf__untertitel">Tagesordnung</h3>
          <button v-if="naechstes.to.length" type="button" class="vh-aktion" @click="alleUmschalten(naechstes)">
            {{ alleOffen(naechstes) ? 'Alle zuklappen' : 'Alle aufklappen (Protokoll)' }}
          </button>
        </div>
        <p v-if="!naechstes.to.length" class="tf__leer">Noch nichts. Was muss besprochen werden?</p>
        <ol class="tf__toliste">
          <VereinsheimPlanungToPunkt v-for="p in naechstes.to" :key="p.id" :punkt="p" :tr="tr" :offen="!!toOffen[p.id]" @umschalten="toOffen[p.id] = !toOffen[p.id]" />
        </ol>
        <form class="tf__toneu" @submit.prevent="toDazu(naechstes)">
          <label class="nur-screenreader" :for="`to-neu-${naechstes.id}`">Punkt für die Tagesordnung</label>
          <input :id="`to-neu-${naechstes.id}`" v-model="neuerTo[naechstes.id]" type="text" maxlength="300" placeholder="+ Punkt für die TO (Enter)">
        </form>
      </div>

      <div class="tf__fuss">
        <button type="button" class="vh-aktion vh-aktion--gefahr" @click="loeschen(naechstes)">Treffen löschen</button>
      </div>
    </section>

    <!-- Neues Treffen -->
    <form v-if="zeigeNeu" class="vh-karte tf__neu" @submit.prevent="anlegen">
      <h2 class="tf__titel">Nächstes Treffen planen</h2>
      <div class="tf__zeile">
        <label class="tf__feld tf__feld--breit">Was <input v-model="neu.titel" type="text" maxlength="160" required></label>
        <label class="tf__feld tf__feld--breit">Wo <input v-model="neu.ort" type="text" maxlength="160" placeholder="z.B. bei Anna oder online"></label>
      </div>
      <fieldset class="tf__wahl">
        <legend class="nur-screenreader">Termin</legend>
        <label><input v-model="neu.steht" type="radio" :value="false"> Termin finden (Umfrage)</label>
        <label><input v-model="neu.steht" type="radio" :value="true"> Termin steht schon</label>
      </fieldset>
      <div v-if="!neu.steht" class="tf__vorschlaege">
        <label v-for="(_, i) in neu.optionen" :key="i" class="tf__feld">Vorschlag {{ i + 1 }} <input v-model="neu.optionen[i]" type="datetime-local"></label>
        <button type="button" class="vh-aktion" @click="neu.optionen.push('')">+ noch ein Vorschlag</button>
      </div>
      <label v-else class="tf__feld">Wann <input v-model="neu.beginn" type="datetime-local" required></label>
      <div class="tf__knoepfe">
        <BasisKnopf type="submit" groesse="klein">{{ neu.steht ? 'Eintragen' : 'Umfrage starten' }}</BasisKnopf>
        <button v-if="neu.offen" type="button" class="vh-aktion" @click="neu.offen = false">Abbrechen</button>
      </div>
    </form>
    <button v-else-if="tr.geladen.value" type="button" class="vh-aktion tf__weiteres" @click="neu.offen = true">+ {{ naechstes ? 'Weiteres' : 'Nächstes' }} Treffen planen</button>

    <!-- Frühere Treffen -->
    <section v-if="fruehere.length" class="tf__frueher">
      <button type="button" class="vh-aktion" :aria-expanded="zeigeFruehere" @click="zeigeFruehere = !zeigeFruehere">
        {{ zeigeFruehere ? '▾' : '▸' }} Frühere Treffen ({{ fruehere.length }})
      </button>
      <ul v-if="zeigeFruehere" class="tf__fliste">
        <li v-for="t in fruehere" :key="t.id" class="vh-karte">
          <p class="tf__ftitel"><strong>{{ t.titel }}</strong> · {{ datumLang(t.beginn!) }}<template v-if="t.ort"> · {{ t.ort }}</template></p>
          <ol v-if="t.to.length" class="tf__toliste">
            <VereinsheimPlanungToPunkt v-for="p in t.to" :key="p.id" :punkt="p" :tr="tr" :offen="!!toOffen[p.id]" @umschalten="toOffen[p.id] = !toOffen[p.id]" />
          </ol>
          <button type="button" class="vh-aktion vh-aktion--gefahr" @click="loeschen(t)">Löschen</button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.tf {
  display: grid;
  gap: var(--abstand-s);
}

.tf__karte,
.tf__neu {
  display: grid;
  gap: var(--abstand-s);
}

.tf__kopf {
  display: flex;
  justify-content: space-between;
  gap: var(--abstand-s);
  align-items: flex-start;
}

.tf__label {
  margin: 0;
  font-size: var(--groesse-xs);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--vh-gedaempft);
}

.tf__titel {
  margin: 0;
  font-family: var(--schrift-text);
  font-size: var(--groesse-l);
  font-weight: var(--gewicht-text-fett);
  text-transform: none;
}

.tf__ort {
  margin: 0.2rem 0 0;
  font-size: var(--groesse-s);
}

.tf__datum {
  display: grid;
  justify-items: center;
  min-width: 5.5rem;
  padding: 0.5rem 0.75rem;
  border-radius: 0.6rem;
  background: var(--farbe-lila);
  color: #fff;
  line-height: 1.15;
}

.tf__wtag,
.tf__zeit {
  font-size: var(--groesse-xs);
}

.tf__tag {
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  font-size: 1.8rem;
}

.tf__hinweis,
.tf__leer {
  margin: 0;
  font-size: var(--groesse-s);
  color: var(--vh-gedaempft);
}

.tf__knoepfe,
.tf__zeile {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem 1rem;
  align-items: flex-end;
}

.tf__feld {
  display: grid;
  gap: 0.2rem;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
}

.tf__feld--breit {
  flex: 1 1 14rem;
}

.tf__feld input,
.tf__toneu input {
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--vh-rand-stark);
  border-radius: 0.45rem;
  background: #fff;
  font: inherit;
  font-size: var(--groesse-s);
  font-weight: 400;
}

.tf__optionen {
  display: grid;
  gap: 0.3rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tf__option {
  display: grid;
  grid-template-columns: 9rem auto 1fr auto;
  gap: 0.75rem;
  align-items: center;
  padding: 0.5rem 0.7rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.5rem;
  font-size: var(--groesse-s);
}

.tf__option--beste {
  border-color: var(--farbe-gelb);
  background: color-mix(in srgb, var(--farbe-gelb) 30%, #fff);
}

.tf__zahlen {
  display: flex;
  gap: 0.6rem;
  white-space: nowrap;
}

.tf__ja { color: #1d6b34; font-weight: 700; }
.tf__vl { color: var(--farbe-orange-text); }
.tf__nein { color: #a12222; }

.tf__namen {
  overflow: hidden;
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tf__oaktion {
  display: flex;
  gap: 0.75rem;
}

@media (max-width: 40rem) {
  .tf__option {
    grid-template-columns: 1fr auto;
  }

  .tf__namen {
    grid-column: 1 / -1;
  }
}

.tf__to {
  display: grid;
  gap: 0.4rem;
  padding-top: var(--abstand-s);
  border-top: 1px solid var(--vh-rand);
}

.tf__untertitel {
  margin: 0;
  font-family: var(--schrift-text);
  font-size: var(--groesse-s);
  font-weight: var(--gewicht-text-fett);
  text-transform: none;
}

.tf__toliste {
  display: grid;
  gap: 0.3rem;
  margin: 0;
  padding-left: 1.25rem;
  font-size: var(--groesse-s);
}

.tf__tokopf {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.5rem;
  font-size: var(--groesse-xs);
}

.tf__topunkt {
  padding-left: 0.2rem;
}

.tf__topunkt input {
  margin-right: 0.4rem;
}

.tf__von {
  margin-left: 0.5rem;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.tf__topunkt .vh-aktion {
  margin-left: 0.5rem;
}

.tf__erledigt {
  text-decoration: line-through;
  color: var(--vh-gedaempft);
}

.tf__toneu input {
  width: 100%;
}

.tf__fuss {
  display: flex;
  justify-content: flex-end;
}

.tf__wahl {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.5rem;
  margin: 0;
  padding: 0;
  border: 0;
  font-size: var(--groesse-s);
}

.tf__vorschlaege {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem 1rem;
  align-items: flex-end;
}

.tf__weiteres {
  justify-self: start;
}

.tf__frueher {
  display: grid;
  gap: 0.5rem;
}

.tf__fliste {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tf__ftitel {
  margin: 0 0 0.4rem;
  font-size: var(--groesse-s);
}

@media (max-width: 40rem) {
  .tf__feld,
  .tf__feld input {
    width: 100%;
  }

  .tf__oaktion {
    grid-column: 1 / -1;
    justify-content: space-between;
  }

  .tf__oaktion .vh-aktion {
    min-height: 2.25rem;
  }

  .tf__toliste {
    padding-left: 1.1rem;
  }
}
</style>
