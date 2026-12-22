<script setup lang="ts">
// Eine Zeile „Zu organisieren“ (bzw. offene Frage in „Meine Tasks“): Häkchen, Titel (öffnet die
// Karte), Fälligkeit, Zuständige, Kommentare, Kontakt. Ohne Zuständige leuchtet „Wer macht's?“ bzw. „Wer hat den Hut auf?“.
import type { PlanungPunkt } from '#shared/types/planung'

const props = defineProps<{ punkt: PlanungPunkt, mitBereich?: boolean }>()
const emit = defineEmits<{ oeffnen: [] }>()

const pl = usePlanungKontext()
const { ich } = useVereinsheimIch()
const { zeige } = useVereinsheimMeldung()

const ids = computed(() => zustaendigeIds(props.punkt))
const faellig = computed(() => faelligAm(props.punkt, pl.datum.value))
const erledigt = computed(() => punktErledigt(props.punkt, pl.material.value))
const ueber = computed(() => !erledigt.value && !!faellig.value && faellig.value < heuteIso())
const kommentare = computed(() => pl.kommentarAnzahl.value[props.punkt.id] ?? 0)
const unter = computed(() => props.punkt.unterpunkte ?? [])

// Aufgaben mit eigener Funktion im Brett (z.B. Helfer*innen-Plan) springen direkt dorthin
const zuReiter = inject(PLANUNG_REITER_KEY, null)
const { mitwirkende } = inject(PLANUNG_LISTEN_KEY, null) ?? {}
const sprung = computed(() => (props.punkt.vorlage ? AUFGABE_ZU_REITER[props.punkt.vorlage] ?? null : null))

function abhaken() {
  const jetzt = !erledigt.value
  if (istAnfrage(props.punkt)) pl.anfrageSetzen(props.punkt.id, jetzt ? 'zusage' : null)
  else pl.punktAendern(props.punkt.id, { erledigt: jetzt })
  if (jetzt) zeige('Erledigt! 🎉')
}
function uebernehmen() {
  if (!ich.value) return
  pl.zustaendigeSetzen(props.punkt, [...ids.value, ich.value.id])
  zeige(mitHut(props.punkt) ? 'Super, du hast den Hut auf! 🎩' : 'Super, danke dir! ✋')
}
</script>

<template>
  <div class="af" :class="{ 'af--fertig': erledigt, 'af--rot': ueber }">
    <input
      v-if="punkt.art === 'aufgabe'"
      type="checkbox"
      class="af__haken"
      :checked="erledigt"
      :aria-label="`${punkt.titel} erledigt`"
      @change="abhaken"
    >
    <span v-else class="af__frage" aria-hidden="true">?</span>
    <button type="button" class="af__titel" @click="emit('oeffnen')">
      <span v-if="mitBereich" class="af__bereich">{{ bereichName(punkt.bereich) }}</span>
      {{ punkt.titel }}
    </button>
    <button v-if="sprung && zuReiter" type="button" class="af__sprung" @click="zuReiter(sprung.reiter)">{{ sprung.text }} →</button>
    <button v-else-if="punkt.vorlage === MITWIRKENDE_VORLAGE" type="button" class="af__sprung" @click="emit('oeffnen')">
      Zu den Anfragen<template v-if="mitwirkende?.liste.value.length"> ({{ mitwirkende.liste.value.filter(m => m.status === 'zusage').length }}/{{ mitwirkende.liste.value.length }} zugesagt)</template> →
    </button>
    <VereinsheimPlanungAnfrage v-else-if="istAnfrage(punkt)" :punkt="punkt" class="af__anfrage" />
    <span class="af__meta">
      <VereinsheimPlanungFaellig v-if="punkt.art === 'aufgabe' || faellig" :punkt="punkt" />
      <span v-if="punkt.kontakt" class="af__symbol" title="mit Kontakt">☎</span>
      <span v-if="unter.length" class="af__symbol" :title="`Unteraufgaben: ${unter.filter(u => u.erledigt).length} von ${unter.length} erledigt`">☑ {{ unter.filter(u => u.erledigt).length }}/{{ unter.length }}</span>
      <span v-if="punkt.links?.length || punkt.dateien?.length" class="af__symbol" title="Links/Dateien">📎</span>
      <span v-if="kommentare" class="af__symbol" :title="`${kommentare} Einträge im Verlauf`">💬 {{ kommentare }}</span>
      <VereinsheimPlanungAvatare v-if="ids.length" :ids="ids" :groesse="26" />
      <button v-else-if="!erledigt" type="button" class="af__wer" @click="uebernehmen"><template v-if="mitHut(punkt)">Wer hat den Hut auf? <span aria-hidden="true">🎩</span></template><template v-else>Wer macht’s? <span aria-hidden="true">✋</span></template></button>
      <VereinsheimPlanungMuell :punkt="punkt" />
    </span>
  </div>
</template>

<style scoped>
.af {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
}

.af__sprung {
  padding: 0.2rem 0.65rem;
  border: 1px solid var(--farbe-lila);
  border-radius: 999px;
  background: none;
  color: var(--farbe-lila);
  font: inherit;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
  cursor: pointer;
}

.af__sprung:hover {
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.af--rot {
  border-color: #e9b1a8;
  background: #fff7f5;
}

.af__haken {
  flex: none;
  width: 1.3rem;
  height: 1.3rem;
  accent-color: #1f7a3a;
  cursor: pointer;
}

.af__frage {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 1.3rem;
  height: 1.3rem;
  border-radius: 50%;
  background: var(--farbe-gelb);
  font-size: 0.8rem;
  font-weight: var(--gewicht-text-fett);
}

.af__titel {
  flex: 1 1 12rem;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-size: var(--groesse-s);
  text-align: left;
  cursor: pointer;
}

.af__titel:hover {
  color: var(--farbe-lila);
  text-decoration: underline;
}

.af--fertig .af__titel {
  color: var(--vh-gedaempft);
  text-decoration: line-through;
}

.af__bereich {
  display: inline-block;
  margin-right: 0.35rem;
  padding: 0 0.45rem;
  border-radius: 999px;
  background: var(--farbe-creme);
  border: 1px solid var(--vh-rand);
  font-size: 0.72rem;
  color: var(--vh-gedaempft);
  text-decoration: none;
  vertical-align: 0.1em;
}

.af__meta {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin-left: auto;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.af__wer {
  padding: 0.15rem 0.6rem;
  border: 1.5px dashed var(--farbe-orange);
  border-radius: 999px;
  background: #fff6ea;
  color: var(--farbe-orange-text);
  font: inherit;
  font-size: 0.8rem;
  font-weight: var(--gewicht-text-mittel);
  cursor: pointer;
}

.af__wer:hover {
  border-style: solid;
}

/* Handy: Kästchen | Titel, darunter die Angaben bündig zum Titel, Personen rechts */
@media (max-width: 40rem) {
  .af {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: 0.35rem 0.75rem;
    padding: 0.65rem 0.75rem;
  }

  .af__haken,
  .af__frage {
    width: 1.5rem;
    height: 1.5rem;
    margin: 0;
  }

  .af__titel {
    min-height: 1.5rem;
    overflow-wrap: anywhere;
  }

  .af__bereich {
    display: table;
    margin-bottom: 0.15rem;
  }

  .af__anfrage {
    grid-column: 2;
    justify-self: start;
  }

  .af__sprung {
    grid-column: 2;
    justify-self: start;
    padding-block: 0.35rem;
  }

  .af__meta {
    grid-column: 2;
    display: flex;
    gap: 0.4rem 0.6rem;
    min-height: 2rem;
    margin-left: 0;
  }

  .af__meta > :deep(.av),
  .af__wer {
    margin-left: auto;
  }

  .af__wer {
    min-height: 2rem;
  }

  .af__meta :deep(.fl__neu),
  .af__meta :deep(.fl__datum) {
    min-height: 2rem;
  }

  .af__meta :deep(.fl__datum) {
    padding-left: 0;
  }

  /* gelöscht wird am Handy in der Karte (zu leicht aus Versehen getroffen) */
  .af__meta > :deep(.mu) {
    display: none;
  }
}
</style>
