<script setup lang="ts">
// Ein Punkt der Tagesordnung eines Orga-Treffens: abhaken, aufklappen für Unterpunkte (Checkliste)
// und Ausführung bzw. Protokoll (wird beim Verlassen des Felds gespeichert – auch während des Treffens).
import type { TreffenTo } from '#shared/types/planung'

const props = defineProps<{ punkt: TreffenTo, tr: ReturnType<typeof usePlanungTreffen>, offen: boolean }>()
const emit = defineEmits<{ umschalten: [] }>()
const { name } = usePlanungPersonen()
const pl = usePlanungKontext()
const { zeige } = useVereinsheimMeldung()

// „→ als ToDo“: aus der TO (oder einem Unterpunkt) ein freies ToDo im Eingangskorb machen.
// Gibt es schon einen Punkt mit diesem Titel, steht dort „✓ ToDo“ statt des Knopfs.
const istToDo = (text: string) => pl.punkte.value.some(p => p.titel.trim().toLowerCase() === text.trim().toLowerCase())
async function alsToDo(text: string) {
  if (istToDo(text)) return
  if (await pl.punktAnlegen({ bereich: EINGANG, art: 'aufgabe', titel: text.trim().slice(0, 200) })) {
    zeige('ToDo angelegt – liegt unter Bereiche im Eingangskorb.')
  }
}

const vonWem = computed(() => {
  const u = props.punkt.user_created
  return typeof u === 'object' ? u?.first_name : name(u)
})
const unter = computed(() => props.punkt.unterpunkte ?? [])
const unterFertig = computed(() => unter.value.filter(u => u.erledigt).length)
const panelId = computed(() => `to-panel-${props.punkt.id}`)

// Titel
const titel = ref(props.punkt.text)
watch(() => props.punkt.text, (t) => { titel.value = t })
function titelSpeichern() {
  const t = titel.value.trim()
  if (!t) titel.value = props.punkt.text
  else if (t !== props.punkt.text) props.tr.toAendern(props.punkt.id, { text: t })
}

// Unterpunkte
const neuerUnterpunkt = ref('')
const unterFeld = ref<HTMLInputElement | null>(null)
function unterSetzen(liste: { text: string, erledigt: boolean }[]) {
  props.tr.toAendern(props.punkt.id, { unterpunkte: liste.length ? liste : null })
}
function unterDazu() {
  const text = neuerUnterpunkt.value.trim()
  if (!text) return
  unterSetzen([...unter.value, { text, erledigt: false }])
  neuerUnterpunkt.value = ''
  unterFeld.value?.focus()
}
const unterHaken = (i: number) => unterSetzen(unter.value.map((u, j) => (j === i ? { ...u, erledigt: !u.erledigt } : u)))
const unterWeg = (i: number) => unterSetzen(unter.value.filter((_, j) => j !== i))

// Protokoll
const notiz = ref(props.punkt.notiz ?? '')
watch(() => props.punkt.notiz, (n) => { notiz.value = n ?? '' })
const gespeichert = ref(false)
async function notizSpeichern() {
  const n = notiz.value.trim()
  if (n === (props.punkt.notiz ?? '')) return
  await props.tr.toAendern(props.punkt.id, { notiz: n || null })
  gespeichert.value = true
  setTimeout(() => { gespeichert.value = false }, 2000)
}

function entfernen() {
  if ((props.punkt.notiz || unter.value.length) && !window.confirm(`„${props.punkt.text}“ mit Protokoll und Unterpunkten entfernen?`)) return
  props.tr.toWeg(props.punkt.id)
}
</script>

<template>
  <li class="tp" :class="{ 'tp--offen': offen }">
    <div class="tp__zeile">
      <input :id="`to-${punkt.id}`" type="checkbox" :checked="punkt.erledigt" :aria-label="`${punkt.text} besprochen`" @change="tr.toAendern(punkt.id, { erledigt: !punkt.erledigt })">
      <button type="button" class="tp__titel" :class="{ 'tp__erledigt': punkt.erledigt }" :aria-expanded="offen" :aria-controls="panelId" @click="emit('umschalten')">
        <span class="tp__pfeil" aria-hidden="true">{{ offen ? '▾' : '▸' }}</span>
        {{ punkt.text }}
      </button>
      <span v-if="unter.length" class="tp__marke" :title="`${unterFertig} von ${unter.length} Unterpunkten erledigt`">☑ {{ unterFertig }}/{{ unter.length }}</span>
      <span v-if="punkt.notiz" class="tp__marke" title="hat Protokoll">📝</span>
      <span v-if="vonWem" class="tp__von">{{ vonWem }}</span>
      <button type="button" class="vh-aktion vh-aktion--gefahr" :aria-label="`${punkt.text} entfernen`" @click="entfernen">✕</button>
    </div>

    <div v-if="offen" :id="panelId" class="tp__panel">
      <label class="tp__label" :for="`to-titel-${punkt.id}`">Punkt</label>
      <div class="tp__titelzeile">
        <input :id="`to-titel-${punkt.id}`" v-model="titel" class="tp__eingabe" type="text" maxlength="300" @blur="titelSpeichern" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()">
        <span v-if="istToDo(punkt.text)" class="tp__todo-ok">✓ ToDo</span>
        <button v-else type="button" class="vh-aktion tp__todo" title="Diesen Punkt als freies ToDo in den Eingangskorb" @click="alsToDo(punkt.text)">→ als ToDo</button>
      </div>

      <p class="tp__label">Unterpunkte</p>
      <ul v-if="unter.length" class="tp__unter">
        <li v-for="(u, i) in unter" :key="i">
          <input :id="`to-${punkt.id}-u${i}`" type="checkbox" :checked="u.erledigt" @change="unterHaken(i)">
          <label :for="`to-${punkt.id}-u${i}`" :class="{ 'tp__erledigt': u.erledigt }">{{ u.text }}</label>
          <span v-if="istToDo(u.text)" class="tp__todo-ok">✓ ToDo</span>
          <button v-else type="button" class="vh-aktion tp__todo" :title="`„${u.text}“ als freies ToDo in den Eingangskorb`" @click="alsToDo(u.text)">→ als ToDo</button>
          <button type="button" class="vh-aktion vh-aktion--gefahr" :aria-label="`${u.text} entfernen`" @click="unterWeg(i)">✕</button>
        </li>
      </ul>
      <input
        ref="unterFeld"
        v-model="neuerUnterpunkt"
        class="tp__eingabe"
        type="text"
        maxlength="300"
        placeholder="+ Unterpunkt (Enter)"
        aria-label="Neuer Unterpunkt"
        @keydown.enter.prevent="unterDazu"
      >

      <label class="tp__label" :for="`to-notiz-${punkt.id}`">
        Ausführung / Protokoll
        <span v-if="gespeichert" class="tp__ok" role="status">gespeichert ✓</span>
      </label>
      <textarea
        :id="`to-notiz-${punkt.id}`"
        v-model="notiz"
        class="tp__eingabe tp__notiz"
        rows="4"
        placeholder="Worum geht’s? Was wurde besprochen, was beschlossen, wer macht was?"
        @blur="notizSpeichern"
      />
    </div>
  </li>
</template>

<style scoped>
.tp {
  padding: 0.15rem 0;
}

.tp__titelzeile {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.tp__titelzeile .tp__eingabe {
  flex: 1;
  min-width: 0;
}

.tp__todo {
  white-space: nowrap;
}

.tp__todo-ok {
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
  white-space: nowrap;
}

.tp__zeile {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.5rem;
}

/* schmal: Kästchen | Titel | ✕ in einer Zeile, Marken darunter am Titel */
@media (max-width: 40rem) {
  .tp__zeile {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
  }

  .tp__zeile > input {
    margin-top: 0.3rem;
  }

  .tp__titel {
    text-align: left;
  }

  .tp__marke,
  .tp__von {
    grid-column: 2;
  }

  .tp__zeile > .vh-aktion:last-child {
    grid-column: 3;
    grid-row: 1;
  }
}

.tp__titel {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.tp__titel:hover {
  color: var(--farbe-lila);
}

.tp__pfeil {
  display: inline-block;
  width: 0.9rem;
  color: var(--vh-gedaempft);
}

.tp__erledigt {
  text-decoration: line-through;
  color: var(--vh-gedaempft);
}

.tp__marke,
.tp__von {
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.tp__panel {
  display: grid;
  gap: 0.35rem;
  margin: 0.4rem 0 0.6rem 1.6rem;
  padding: 0.7rem 0.8rem;
  border-left: 3px solid color-mix(in srgb, var(--farbe-flieder) 45%, transparent);
  border-radius: 0 0.5rem 0.5rem 0;
  background: color-mix(in srgb, var(--farbe-flieder) 7%, #fff);
}

.tp__label {
  margin: 0.3rem 0 0;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
}

.tp__ok {
  margin-left: 0.5rem;
  font-weight: 400;
  color: #1d6b34;
}

.tp__eingabe {
  width: 100%;
  padding: 0.4rem 0.6rem;
  border: 1px solid var(--vh-rand-stark);
  border-radius: 0.45rem;
  background: #fff;
  font: inherit;
  font-size: var(--groesse-s);
}

.tp__notiz {
  min-height: 6rem;
  resize: vertical;
  line-height: 1.5;
}

.tp__unter {
  display: grid;
  gap: 0.2rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tp__unter li {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.tp__unter label {
  flex: 1;
  min-width: 0;
}

@media (max-width: 40rem) {
  .tp__panel {
    margin-left: -1.1rem;
  }

  .tp__titelzeile {
    flex-wrap: wrap;
  }

  .tp__titelzeile .tp__eingabe {
    flex-basis: 100%;
  }

  .tp__unter input[type='checkbox'],
  .tp__zeile > input {
    flex: none;
    width: 1.3rem;
    height: 1.3rem;
  }

  .tp__unter li,
  .tp__zeile {
    min-height: 2.25rem;
  }

  .tp__zeile > .vh-aktion:last-child {
    min-width: 2rem;
    min-height: 2rem;
  }
}
</style>
