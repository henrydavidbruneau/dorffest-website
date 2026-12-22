<script setup lang="ts">
// Reiter „Ablaufplan“: Skript für den Tag. Schema F gibt Abschnitte mit Leitfragen vor (ABLAUF_VORLAGE),
// geschrieben wird als Fließtext; wer lieber alles am Stück schreibt, fängt mit einem leeren Text an.
// „Am Stück lesen“ zeigt den Tag als einen Text, zum Drucken oder Kopieren.
import type { PlanungAblauf } from '#shared/types/planung'

const pl = usePlanungKontext()
const { ablauf, mitwirkende } = usePlanungListenKontext()
const { zeige } = useVereinsheimMeldung()

const lesen = ref(false)
const legtAn = ref(false)
const liste = computed(() => [...ablauf.liste.value].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id))
const geschrieben = computed(() => liste.value.filter(a => a.text || (a.zeit && a.titel)))
const zusagen = computed(() => mitwirkende.liste.value.filter(m => m.status === 'zusage').map(m => m.name))

async function starten(mitVorlage: boolean) {
  legtAn.value = true
  await ablauf.anlegenViele(mitVorlage
    ? ABLAUF_VORLAGE.map(a => ({ titel: a.titel, vorlage: a.schluessel }))
    : [{ titel: 'So läuft der Tag', vorlage: 'gefuehl' }])
  legtAn.value = false
}

const gespeichert = ref(false)
let weg: ReturnType<typeof setTimeout> | undefined
async function speichern(a: PlanungAblauf, daten: Partial<PlanungAblauf>) {
  if (!await ablauf.aendern(a.id, daten)) return
  gespeichert.value = true
  clearTimeout(weg)
  weg = setTimeout(() => (gespeichert.value = false), 2000)
}
async function verschieben(i: number, um: 1 | -1) {
  const neu = [...liste.value]
  const [x] = neu.splice(i, 1)
  neu.splice(i + um, 0, x!)
  await Promise.all(neu.flatMap((a, j) => (a.sort === j + 1 ? [] : [ablauf.aendern(a.id, { sort: j + 1 })])))
}
async function loeschen(a: PlanungAblauf) {
  if (a.text && !window.confirm(`„${a.titel || 'Abschnitt'}“ mit dem Text darin löschen?`)) return
  await ablauf.loeschen(a.id)
}

async function kopieren() {
  const text = geschrieben.value.map(a => [[a.zeit && `${a.zeit} Uhr`, a.titel].filter(Boolean).join(' · '), a.text].filter(Boolean).join('\n')).join('\n\n')
  await navigator.clipboard.writeText(text).then(() => zeige('Ablaufplan kopiert.'), () => zeige('Bitte von Hand kopieren.', 'fehler'))
}
const drucken = () => window.print()
</script>

<template>
  <div class="ab">
    <p v-if="ablauf.gestoert.value" class="vh-karte vh-leer">Der Ablaufplan konnte gerade nicht geladen werden. Bitte lade die Seite neu.</p>
    <p v-else-if="!ablauf.geladen.value" class="vh-leer">Wird geladen …</p>

    <section v-else-if="!liste.length" class="vh-karte ab__start">
      <h2 class="ab__titel">Wie läuft der Tag?</h2>
      <p>Schreib auf, wie du dir den Tag vorstellst, vom Aufbau bis zum Abschließen, einfach als Fließtext. Schema F gibt dir Abschnitte mit Leitfragen vor. Du kannst sie umbenennen, verschieben und weglassen.</p>
      <div class="ab__knoepfe">
        <BasisKnopf groesse="klein" :disabled="legtAn" @click="starten(true)">Mit Schema F anfangen</BasisKnopf>
        <button type="button" class="vh-aktion" :disabled="legtAn" @click="starten(false)">Lieber alles in einen Text</button>
      </div>
    </section>

    <template v-else>
      <div class="ab__leiste">
        <button type="button" class="vh-aktion" @click="lesen = !lesen">{{ lesen ? '← Weiterschreiben' : 'Am Stück lesen →' }}</button>
        <template v-if="lesen && geschrieben.length">
          <button type="button" class="vh-aktion" @click="drucken">Drucken</button>
          <button type="button" class="vh-aktion" @click="kopieren">Text kopieren</button>
        </template>
        <span v-if="gespeichert" class="ab__klein" role="status">gespeichert ✓</span>
      </div>

      <article v-if="lesen" class="vh-karte ab__lesen">
        <h2 class="ab__titel">Ablaufplan: {{ pl.planung.value?.titel }}</h2>
        <p v-if="!geschrieben.length" class="ab__klein">Noch nichts geschrieben.</p>
        <section v-for="a in geschrieben" :key="a.id">
          <h3 v-if="a.zeit || a.titel"><span v-if="a.zeit">{{ a.zeit }} Uhr</span> {{ a.titel }}</h3>
          <p v-if="a.text">{{ a.text }}</p>
        </section>
      </article>
      <template v-else>
        <p v-if="zusagen.length" class="ab__klein">Zugesagt haben: {{ zusagen.join(', ') }}</p>
        <VereinsheimPlanungAblaufAbschnitt
          v-for="(a, i) in liste"
          :key="a.id"
          :abschnitt="a"
          :erster="i === 0"
          :letzter="i === liste.length - 1"
          @speichern="speichern(a, $event)"
          @hoch="verschieben(i, -1)"
          @runter="verschieben(i, 1)"
          @loeschen="loeschen(a)"
        />
        <button type="button" class="vh-aktion ab__neu" @click="ablauf.anlegen({ titel: null, text: null, zeit: null, vorlage: null })">+ Abschnitt</button>
      </template>
    </template>
  </div>
</template>

<style scoped>
.ab {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--abstand-s);
}

.ab__start {
  display: grid;
  gap: 0.75rem;
}

.ab__start p {
  max-width: 42rem;
  margin: 0;
}

.ab__titel {
  margin: 0;
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.ab__knoepfe,
.ab__leiste {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1.25rem;
}

.ab__klein {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.ab__neu {
  justify-self: start;
}

.ab__lesen {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.25rem;
}

.ab__lesen section {
  max-width: 42rem;
}

.ab__lesen h3 {
  margin: 0 0 0.25rem;
  font-family: var(--schrift-text);
  font-size: var(--groesse-m);
  font-weight: var(--gewicht-text-fett);
  text-transform: none;
}

.ab__lesen h3 span {
  margin-right: 0.4rem;
  color: var(--farbe-lila);
}

.ab__lesen section p {
  margin: 0;
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media print {
  .ab__leiste {
    display: none;
  }

  .ab__lesen {
    padding: 0;
    border: 0;
    box-shadow: none;
  }
}
</style>
