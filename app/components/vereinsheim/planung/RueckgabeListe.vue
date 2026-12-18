<script setup lang="ts">
// Checkliste zur Aufgabe „Alles zurückgeben, Gegenleistungen erledigen“: geliehene/gemietete Dinge
// (Haken = Status „zurückgegeben“) und vereinbarte Gegenleistungen (Haken = gegenleistung_erledigt).
// Sind alle Haken gesetzt, gilt die Aufgabe als erledigt (punktErledigt).
import type { PlanungMaterial } from '#shared/types/planung'

withDefaults(defineProps<{ kompakt?: boolean }>(), { kompakt: false })
const pl = usePlanungKontext()
const { kontakt } = useKontakte()
const { zeige } = useVereinsheimMeldung()

const liste = computed(() => rueckgabeListe(pl.material.value))
const von = (m: PlanungMaterial) => kontakt(m.quelle)?.name ?? null
const fertig = computed(() => liste.value.zurueck.filter(m => m.status === 'zurueck').length + liste.value.gegen.filter(m => m.gegenleistung_erledigt).length)
const gesamt = computed(() => liste.value.zurueck.length + liste.value.gegen.length)

async function zurueck(m: PlanungMaterial) {
  const ok = await pl.materialAendern(m.id, { status: m.status === 'zurueck' ? 'da' : 'zurueck' })
  if (ok && fertig.value === gesamt.value) zeige('Alles zurück und erledigt – danke! 💜')
}
async function gegen(m: PlanungMaterial) {
  const ok = await pl.materialAendern(m.id, { gegenleistung_erledigt: !m.gegenleistung_erledigt })
  if (ok && fertig.value === gesamt.value) zeige('Alles zurück und erledigt – danke! 💜')
}
</script>

<template>
  <div v-if="gesamt" class="rg" :class="{ 'rg--kompakt': kompakt }">
    <div v-if="liste.zurueck.length" class="rg__gruppe">
      <p class="rg__titel">Zurückgeben <span>{{ liste.zurueck.filter(m => m.status === 'zurueck').length }}/{{ liste.zurueck.length }}</span></p>
      <ul class="rg__liste">
        <li v-for="m in liste.zurueck" :key="m.id">
          <input :id="`rg-z-${m.id}`" type="checkbox" :checked="m.status === 'zurueck'" @change="zurueck(m)">
          <label :for="`rg-z-${m.id}`" :class="{ 'rg__fertig': m.status === 'zurueck' }">
            {{ m.menge ? `${m.menge} × ` : '' }}{{ m.was }}<span v-if="von(m)" class="rg__an"> → {{ von(m) }}</span>
          </label>
        </li>
      </ul>
    </div>
    <div v-if="liste.gegen.length" class="rg__gruppe">
      <p class="rg__titel">Gegenleistungen <span>{{ liste.gegen.filter(m => m.gegenleistung_erledigt).length }}/{{ liste.gegen.length }}</span></p>
      <ul class="rg__liste">
        <li v-for="m in liste.gegen" :key="m.id">
          <input :id="`rg-g-${m.id}`" type="checkbox" :checked="!!m.gegenleistung_erledigt" @change="gegen(m)">
          <label :for="`rg-g-${m.id}`" :class="{ 'rg__fertig': m.gegenleistung_erledigt }">
            {{ m.konditionen }}<span class="rg__an"> – für {{ m.was }}{{ von(m) ? ` (${von(m)})` : '' }}</span>
          </label>
        </li>
      </ul>
    </div>
  </div>
  <p v-else-if="!kompakt" class="rg__leer">Nichts Geliehenes oder Gemietetes und keine Gegenleistungen in der Materialliste.</p>
</template>

<style scoped>
.rg {
  display: grid;
  gap: 0.6rem;
}

.rg--kompakt {
  margin: 0.3rem 0 0.4rem 2.1rem;
  padding: 0.55rem 0.75rem;
  border-left: 3px solid var(--vh-rand);
  font-size: var(--groesse-s);
}

.rg__titel {
  margin: 0 0 0.25rem;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
}

.rg__titel span {
  font-weight: 400;
  color: var(--vh-gedaempft);
}

.rg__liste {
  display: grid;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rg__liste li {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
}

.rg__fertig {
  text-decoration: line-through;
  color: var(--vh-gedaempft);
}

.rg__an {
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}

.rg__leer {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}
</style>
