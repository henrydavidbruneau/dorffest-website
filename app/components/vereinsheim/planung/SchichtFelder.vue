<script setup lang="ts">
// Felder einer Aufgabe im Helfer*innen-Plan (Anlegen und Bearbeiten teilen sie sich)
// v-model="form": dasselbe reaktive Objekt der Elternkomponente, Felder werden direkt gesetzt.
// Optional in Schichten aufteilen (z.B. Ausschank 16–22 → 16–18, 18–20, 20–22); Plätze gelten dann je Schicht.
import type { HelferZeit } from '#shared/utils/planung'

const form = defineModel<{ titel: string, von: string, bis: string, plaetze: string | number, verantwortlich: string, beschreibung: string, zeiten: HelferZeit[], intern: boolean }>('form', { required: true })
const { personen } = usePlanungPersonen()

const DAUERN = [{ min: 60, text: '1 Std.' }, { min: 90, text: '1,5 Std.' }, { min: 120, text: '2 Std.' }, { min: 180, text: '3 Std.' }]
const dauer = ref(120)
const mitSchichten = computed(() => form.value.zeiten.length > 0)

function aufteilen() {
  const neu = zeitenAufteilen(form.value.von, form.value.bis, dauer.value)
  form.value.zeiten = neu.length ? neu : [{ id: neueZeitId(), von: form.value.von || '', bis: form.value.bis || '' }]
}
function schichtDazu() {
  const letzte = form.value.zeiten.at(-1)
  form.value.zeiten = [...form.value.zeiten, { id: neueZeitId(), von: letzte?.bis ?? form.value.von ?? '', bis: '' }]
}
function schichtWeg(id: string) {
  form.value.zeiten = form.value.zeiten.filter(z => z.id !== id)
}
</script>

<template>
  <div class="sf">
    <label class="sf__feld sf__feld--breit">Aufgabe <input v-model="form.titel" type="text" maxlength="120" required placeholder="z.B. Ausschank"></label>
    <label class="sf__feld">von <input v-model="form.von" type="time"></label>
    <label class="sf__feld">bis <input v-model="form.bis" type="time"></label>
    <label class="sf__feld">{{ mitSchichten ? 'Leute pro Schicht' : 'Wie viele Leute?' }} <input v-model="form.plaetze" type="number" min="1" max="99" placeholder="egal"></label>
    <label class="sf__feld">Hat den Hut auf 🎩
      <select v-model="form.verantwortlich">
        <option value="">– noch offen –</option>
        <option v-for="p in personen" :key="p.id" :value="p.id">{{ [p.first_name, p.last_name].filter(Boolean).join(' ') }}</option>
      </select>
    </label>
    <label class="sf__intern">
      <input v-model="form.intern" type="checkbox">
      <span><strong>Nur intern</strong> – verteilen wir im Vereinsheim, steht nicht auf der Seite zum Eintragen</span>
    </label>
    <label class="sf__feld sf__feld--ganz">Was ist zu tun? <input v-model="form.beschreibung" type="text" maxlength="300" placeholder="optional, z.B. Bierbänke aus dem Keller holen"></label>

    <!-- Schichten -->
    <fieldset class="sf__schichten">
      <legend class="sf__legende">Schichten</legend>
      <div class="sf__aufteilen">
        <span>{{ mitSchichten ? 'Neu aufteilen:' : 'In Schichten aufteilen:' }}</span>
        <label class="nur-screenreader" for="sf-dauer">Schichtlänge</label>
        <select id="sf-dauer" v-model.number="dauer" class="sf__auswahl">
          <option v-for="d in DAUERN" :key="d.min" :value="d.min">je {{ d.text }}</option>
        </select>
        <button type="button" class="vh-aktion" :disabled="!form.von || !form.bis" :title="!form.von || !form.bis ? 'Erst von und bis eintragen' : undefined" @click="aufteilen">
          {{ form.von && form.bis ? `${form.von}–${form.bis} aufteilen` : 'erst von/bis eintragen' }}
        </button>
        <button v-if="!mitSchichten" type="button" class="vh-aktion" @click="schichtDazu">oder von Hand</button>
      </div>
      <ul v-if="mitSchichten" class="sf__liste">
        <li v-for="(z, i) in form.zeiten" :key="z.id" class="sf__zeit">
          <span class="sf__nr">{{ i + 1 }}.</span>
          <label><span class="nur-screenreader">Schicht {{ i + 1 }} von</span><input v-model="z.von" type="time" required></label>
          <span aria-hidden="true">–</span>
          <label><span class="nur-screenreader">Schicht {{ i + 1 }} bis</span><input v-model="z.bis" type="time" required></label>
          <button type="button" class="sf__weg" :aria-label="`Schicht ${i + 1} entfernen`" @click="schichtWeg(z.id)">✕</button>
        </li>
        <li class="sf__zeit-aktionen">
          <button type="button" class="vh-aktion" @click="schichtDazu">+ Schicht</button>
          <button type="button" class="vh-aktion vh-aktion--gefahr" @click="form.zeiten = []">Ohne Schichten</button>
        </li>
      </ul>
      <p v-else class="sf__hinweis">Dann trägt man sich für eine Schicht ein statt für die ganze Zeit.</p>
    </fieldset>
  </div>
</template>

<style scoped>
.sf {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem 1rem;
}

.sf__feld {
  display: grid;
  gap: 0.2rem;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
}

.sf__feld--breit {
  flex: 1 1 12rem;
}

.sf__feld--ganz {
  flex: 1 1 100%;
}

.sf__feld input,
.sf__feld select,
.sf__zeit input,
.sf__auswahl {
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--vh-rand-stark);
  border-radius: 0.45rem;
  background: #fff;
  font: inherit;
  font-size: var(--groesse-s);
  font-weight: 400;
}

.sf__feld input[type='number'] {
  width: 7rem;
}

.sf__intern {
  flex: 1 1 100%;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: var(--groesse-s);
  cursor: pointer;
}

.sf__schichten {
  flex: 1 1 100%;
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.8rem;
  border: 1px dashed var(--vh-rand-stark);
  border-radius: 0.6rem;
}

.sf__legende {
  padding: 0 0.3rem;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
}

.sf__aufteilen {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.75rem;
  font-size: var(--groesse-s);
}

.sf__liste {
  display: grid;
  gap: 0.35rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sf__zeit,
.sf__zeit-aktionen {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.sf__zeit-aktionen {
  gap: 1rem;
  margin-top: 0.2rem;
}

.sf__nr {
  min-width: 1.4rem;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.sf__weg {
  padding: 0.2rem 0.45rem;
  border: 0;
  background: none;
  color: var(--vh-gedaempft);
  font: inherit;
  cursor: pointer;
}

.sf__weg:hover {
  color: #a1260d;
}

.sf__hinweis {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}
</style>
