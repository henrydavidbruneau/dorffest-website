<script setup lang="ts">
// Felder einer Aufgabe im Helfer*innen-Plan (Anlegen und Bearbeiten teilen sie sich)
// v-model="form": dasselbe reaktive Objekt der Elternkomponente, Felder werden direkt gesetzt
const form = defineModel<{ titel: string, von: string, bis: string, plaetze: string | number, verantwortlich: string, beschreibung: string }>('form', { required: true })
const { personen } = usePlanungPersonen()
</script>

<template>
  <div class="sf">
    <label class="sf__feld sf__feld--breit">Aufgabe <input v-model="form.titel" type="text" maxlength="120" required placeholder="z.B. Ausschank"></label>
    <label class="sf__feld">von <input v-model="form.von" type="time"></label>
    <label class="sf__feld">bis <input v-model="form.bis" type="time"></label>
    <label class="sf__feld">Wie viele Leute? <input v-model="form.plaetze" type="number" min="1" max="99" placeholder="egal"></label>
    <label class="sf__feld">Hat den Hut auf 🎩
      <select v-model="form.verantwortlich">
        <option value="">– noch offen –</option>
        <option v-for="p in personen" :key="p.id" :value="p.id">{{ [p.first_name, p.last_name].filter(Boolean).join(' ') }}</option>
      </select>
    </label>
    <label class="sf__feld sf__feld--ganz">Was ist zu tun? <input v-model="form.beschreibung" type="text" maxlength="300" placeholder="optional, z.B. Bierbänke aus dem Keller holen"></label>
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
.sf__feld select {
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
</style>
