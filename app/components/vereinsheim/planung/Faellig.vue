<script setup lang="ts">
// Fälligkeit einer Aufgabe: ohne Datum ein kleiner Knopf „+ Fällig“, sonst das Datum (rot, wenn drüber).
// Klick öffnet eine Schnellauswahl: Vorschlag aus Schema F (relativ zur Veranstaltung, wandert mit),
// „in 1 Woche“, eigenes Datum, entfernen.
import type { PlanungPunkt } from '#shared/types/planung'

const props = defineProps<{ punkt: PlanungPunkt, gross?: boolean }>()

const pl = usePlanungKontext()
const wurzel = ref<HTMLElement | null>(null)
const offen = ref(false)

const faellig = computed(() => faelligAm(props.punkt, pl.datum.value))
const erledigt = computed(() => punktErledigt(props.punkt, pl.material.value))
const ueber = computed(() => !erledigt.value && !!faellig.value && faellig.value < heuteIso())
const bald = computed(() => !erledigt.value && !!faellig.value && !ueber.value && tageBis(faellig.value) <= 7)

/** ISO-Datum in n Tagen */
function inTagen(n: number) {
  const d = new Date(`${heuteIso()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// Vorschläge: Schema F (nur, wenn noch nicht vorbei) + „1 Woche vorher“ + „in 1 Woche“
const vorschlaege = computed(() => {
  const liste: { text: string, datum: string, daten: Partial<PlanungPunkt> }[] = []
  const datum = pl.datum.value
  const tage = new Set<number>()
  const v = vorschlagTage(props.punkt.vorlage)
  if (v !== null) tage.add(v)
  tage.add(7)
  tage.add(0)
  if (datum) {
    for (const t of tage) {
      const am = faelligAm({ faellig: null, tage_vorher: t }, datum)
      if (am && am >= heuteIso()) liste.push({ text: relativTageText(t), datum: am, daten: { tage_vorher: t, faellig: null } })
    }
  }
  for (const [text, n] of [['morgen', 1], ['in 1 Woche', 7]] as const) {
    const am = inTagen(n)
    if (!liste.some(l => l.datum === am)) liste.push({ text, datum: am, daten: { faellig: am } })
  }
  return liste.sort((a, b) => a.datum.localeCompare(b.datum))
})

const kurz = (iso: string) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)).replace(',', '')

const hinweis = computed(() => {
  if (props.punkt.faellig || props.punkt.tage_vorher === null || props.punkt.tage_vorher === undefined) return ''
  return `${relativTageText(props.punkt.tage_vorher)} – wandert mit, wenn sich das Datum ändert`
})

async function setzen(daten: Partial<PlanungPunkt>) {
  offen.value = false
  await pl.punktAendern(props.punkt.id, daten)
}
function datumGewaehlt(e: Event) {
  const wert = (e.target as HTMLInputElement).value
  if (wert) setzen({ faellig: wert })
}

function draussen(e: PointerEvent) {
  if (offen.value && wurzel.value && !wurzel.value.contains(e.target as Node)) offen.value = false
}
function taste(e: KeyboardEvent) {
  if (e.key === 'Escape' && offen.value) {
    e.stopPropagation()
    offen.value = false
  }
}
onMounted(() => document.addEventListener('pointerdown', draussen))
onBeforeUnmount(() => document.removeEventListener('pointerdown', draussen))
</script>

<template>
  <span ref="wurzel" class="fl" :class="{ 'fl--gross': gross }" @keydown="taste">
    <button
      v-if="faellig"
      type="button"
      class="fl__datum"
      :class="{ 'fl__datum--rot': ueber, 'fl__datum--bald': bald }"
      :aria-expanded="offen"
      :title="hinweis || 'Fälligkeit ändern'"
      @click="offen = !offen"
    >
      {{ faelligText(faellig) }}
    </button>
    <button
      v-else-if="!erledigt"
      type="button"
      class="fl__neu"
      :aria-expanded="offen"
      @click="offen = !offen"
    >
      + Fällig
    </button>
    <span v-if="gross && hinweis" class="fl__hinweis">{{ hinweis }}</span>

    <span v-if="offen" class="fl__schleier" aria-hidden="true" @click="offen = false" />
    <span v-if="offen" class="fl__menue" role="group" aria-label="Fälligkeit wählen">
      <button v-for="v in vorschlaege" :key="v.datum + v.text" type="button" class="fl__option" @click="setzen(v.daten)">
        <span>{{ v.text }}</span><span class="fl__klein">{{ kurz(v.datum) }}</span>
      </button>
      <label class="fl__option fl__option--datum">
        <span>Datum wählen</span>
        <input type="date" :value="faellig ?? ''" :min="heuteIso()" @change="datumGewaehlt">
      </label>
      <button v-if="faellig" type="button" class="fl__option fl__option--weg" @click="setzen({ faellig: null, tage_vorher: null })">
        Keine Fälligkeit
      </button>
    </span>
  </span>
</template>

<style scoped>
.fl {
  position: relative;
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
}

.fl__datum,
.fl__neu {
  padding: 0.15rem 0.55rem;
  border: 1px solid transparent;
  border-radius: 999px;
  background: none;
  font: inherit;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.fl__datum {
  color: var(--vh-gedaempft);
}

.fl__datum:hover {
  border-color: var(--vh-rand);
}

.fl__datum--bald {
  color: var(--farbe-orange-text);
  font-weight: var(--gewicht-text-mittel);
}

.fl__datum--rot {
  color: #a1260d;
  font-weight: var(--gewicht-text-fett);
}

.fl__neu {
  border: 1px dashed var(--vh-rand-stark);
  color: var(--vh-gedaempft);
}

.fl__neu:hover {
  border-color: var(--farbe-lila);
  color: var(--farbe-lila);
}

.fl--gross .fl__datum,
.fl--gross .fl__neu {
  padding: 0.35rem 0.8rem;
  font-size: var(--groesse-s);
}

.fl--gross .fl__datum {
  border-color: var(--vh-rand);
}

.fl__hinweis {
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.fl__menue {
  position: absolute;
  z-index: 20;
  top: calc(100% + 0.3rem);
  right: 0;
  display: flex;
  flex-direction: column;
  min-width: 14rem;
  padding: 0.35rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
  box-shadow: var(--schatten-karte);
}

.fl--gross .fl__menue {
  right: auto;
  left: 0;
}

.fl__option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.45rem 0.6rem;
  border: none;
  border-radius: 0.4rem;
  background: none;
  color: inherit;
  font: inherit;
  font-size: var(--groesse-s);
  text-align: left;
  cursor: pointer;
}

.fl__option:hover,
.fl__option:focus-within {
  background: var(--farbe-creme);
}

.fl__option span {
  white-space: nowrap;
}

.fl__option--datum input {
  padding: 0.15rem 0.3rem;
  background-color: var(--farbe-weiss);
  color: inherit;
  border: 1px solid var(--vh-rand);
  border-radius: 0.3rem;
  font: inherit;
  font-size: var(--groesse-xs);
}

.fl__option--weg {
  color: #a1260d;
}

.fl__klein {
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.fl__schleier {
  display: none;
}

/* Handy: Auswahl als Blatt am unteren Rand (neben dem Knopf ragte sie aus dem Bild) */
@media (max-width: 40rem) {
  .fl__schleier {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: block;
    background: rgb(40 20 50 / 0.45);
  }

  .fl__menue,
  .fl--gross .fl__menue {
    position: fixed;
    inset: auto 0 0;
    z-index: 41;
    max-height: 80dvh;
    padding: 0.75rem 0.75rem calc(0.75rem + env(safe-area-inset-bottom));
    border-width: 1px 0 0;
    border-radius: 1rem 1rem 0 0;
    overflow-y: auto;
  }

  .fl__option {
    min-height: 3rem;
  }

  .fl__option--datum input {
    min-width: 9.5rem;
    min-height: 2.5rem;
    font-size: var(--groesse-s);
  }
}
</style>
