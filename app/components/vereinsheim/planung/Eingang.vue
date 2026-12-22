<script setup lang="ts">
// Eingangskorb für freie ToDos: oben im Brett schnell notieren (ohne Bereich), hier später mit
// einem Klick einem Bereich zuordnen. Schon vorher übernehmen, mit Fälligkeit versehen, abhaken.
// Stichwörter im Text schlagen einen Bereich vor (bereichVorschlag in shared/utils/planung.ts).
const emit = defineEmits<{ oeffnen: [id: number] }>()
const pl = usePlanungKontext()
const { zeige } = useVereinsheimMeldung()

const korb = computed(() => pl.punkte.value
  .filter(p => p.bereich === EINGANG && !punktErledigt(p, pl.material.value))
  .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)))

async function zuordnen(id: number, bereich: PlanungBereich) {
  if (await pl.punktAendern(id, { bereich })) zeige(`Liegt jetzt bei ${bereichName(bereich)}.`)
}
</script>

<template>
  <section v-if="korb.length" id="eingangskorb" class="ek" aria-labelledby="ek-titel">
    <h2 id="ek-titel" class="ek__titel">
      Noch nicht zugeordnet <span class="ek__zahl">{{ korb.length }}</span>
    </h2>
    <p class="ek__hinweis">Freie ToDos – übernehmen geht schon, zuordnen, sobald klar ist, wohin sie gehören.</p>
    <ul class="ek__liste">
      <li v-for="p in korb" :key="p.id" class="ek__eintrag">
        <VereinsheimPlanungAufgabe :punkt="p" @oeffnen="emit('oeffnen', p.id)" />
        <div class="ek__ziele" role="group" :aria-label="`„${p.titel}“ zuordnen`">
          <span class="ek__nach">Zuordnen:</span>
          <button
            v-for="b in PLANUNG_BEREICHE"
            :key="b.schluessel"
            type="button"
            class="ek__ziel"
            :class="{ 'ek__ziel--vorschlag': bereichVorschlag(p.titel) === b.schluessel }"
            :title="bereichVorschlag(p.titel) === b.schluessel ? `Vorschlag: ${b.name}` : b.name"
            @click="zuordnen(p.id, b.schluessel)"
          >
            {{ b.kurz }}<span v-if="bereichVorschlag(p.titel) === b.schluessel" aria-hidden="true">?</span>
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.ek {
  display: grid;
  gap: 0.6rem;
  padding: var(--abstand-s) var(--abstand-m);
  border: 1px dashed var(--farbe-orange);
  border-radius: 0.8rem;
  background: color-mix(in srgb, var(--farbe-gelb) 30%, #fff);
}

.ek__titel {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  font-family: var(--schrift-text);
  font-size: var(--groesse-m);
  font-weight: var(--gewicht-text-fett);
}

.ek__zahl {
  display: inline-grid;
  place-items: center;
  min-width: 1.5rem;
  height: 1.5rem;
  padding: 0 0.35rem;
  border-radius: 999px;
  background: var(--farbe-orange);
  font-size: var(--groesse-xs);
}

.ek__hinweis {
  margin: -0.3rem 0 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.ek__liste {
  display: grid;
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ek__eintrag {
  display: grid;
  gap: 0.35rem;
}

.ek__ziele {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
  padding-left: 0.25rem;
}

.ek__nach {
  margin-right: 0.15rem;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.ek__ziel {
  padding: 0.2rem 0.6rem;
  border: 1px solid var(--vh-rand-stark);
  border-radius: 999px;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.ek__ziel:hover {
  border-color: var(--farbe-lila);
  background: var(--farbe-pfirsich);
}

.ek__ziel--vorschlag {
  border-color: var(--farbe-lila);
  background: var(--farbe-lila);
  color: var(--farbe-creme);
  font-weight: var(--gewicht-text-mittel);
}

.ek__ziel--vorschlag:hover {
  background: var(--farbe-lila);
  color: var(--farbe-creme);
}

@media (max-width: 40rem) {
  .ek {
    padding-inline: 0.75rem;
    scroll-margin-top: 4.5rem;
  }

  .ek__ziel {
    min-height: 2.25rem;
  }
}
</style>
