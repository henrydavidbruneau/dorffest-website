<script setup lang="ts">
// Tabelle in der Karte „Mitwirkende anfragen“: Redner*innen, Musik, Kulturacts mit Kontaktdaten,
// wer kontaktiert und Status. Jede Zelle speichert beim Verlassen; am Handy eine Karte je Person.
import type { PlanungMitwirkende } from '#shared/types/planung'

const { mitwirkende: mw } = usePlanungListenKontext()
const { personen } = usePlanungPersonen()
const { kontakte } = useKontakte()
const id = useId()

const zugesagt = computed(() => mw.liste.value.filter(m => m.status === 'zusage').length)

type Textfeld = 'name' | 'kontaktdaten'
function text(m: PlanungMitwirkende, feld: Textfeld, e: Event) {
  const input = e.target as HTMLInputElement
  const wert = input.value.trim()
  if (feld === 'name' && !wert) {
    input.value = m.name
    return
  }
  if (wert !== (m[feld] ?? '')) mw.aendern(m.id, { [feld]: wert || null })
}
const wahl = (m: PlanungMitwirkende, feld: 'art' | 'kontaktiert' | 'status', e: Event) =>
  mw.aendern(m.id, { [feld]: (e.target as HTMLSelectElement).value || null })

/** steht der Name im Adressbuch, kommen Telefon und Mail von dort */
function ausAdressbuch(name: string) {
  const k = kontakte.value.find(x => x.name.toLowerCase() === name.trim().toLowerCase())
  return k ? [k.telefon, k.email].filter(Boolean).join(', ') : ''
}
const mailAus = (k: string | null) => k?.match(/[^\s,;<>]+@[^\s,;<>]+\.[^\s,;<>]+/)?.[0] ?? null
const telAus = (k: string | null) => k?.replace(/[^\s,;]+@[^\s,;]+/g, '').match(/\+?\d[\d\s/()-]{5,}/)?.[0].replace(/[^\d+]/g, '') ?? null

const neu = reactive({ name: '', art: 'rede' as MitwirkendeArt })
const feld = ref<HTMLInputElement | null>(null)
async function hinzufuegen() {
  const name = neu.name.trim()
  if (!name) return
  if (await mw.anlegen({ name, art: neu.art, kontaktdaten: ausAdressbuch(name) || null, kontaktiert: null, status: null })) neu.name = ''
  feld.value?.focus()
}
async function loeschen(m: PlanungMitwirkende) {
  if (window.confirm(`${m.name} aus der Tabelle nehmen?`)) await mw.loeschen(m.id)
}
</script>

<template>
  <div class="mw">
    <p v-if="mw.gestoert.value" class="mw__klein">Die Tabelle konnte gerade nicht geladen werden. Bitte lade die Seite neu.</p>
    <template v-else>
      <table v-if="mw.liste.value.length" class="mw__tabelle">
        <caption class="nur-screenreader">Mitwirkende</caption>
        <thead>
          <tr><th scope="col">Name</th><th scope="col">Was</th><th scope="col">Kontaktdaten</th><th scope="col">Wer kontaktiert?</th><th scope="col">Status</th><th scope="col"><span class="nur-screenreader">Löschen</span></th></tr>
        </thead>
        <tbody>
          <tr v-for="m in mw.liste.value" :key="m.id">
            <td class="mw__name"><input :value="m.name" maxlength="160" aria-label="Name" @change="text(m, 'name', $event)"></td>
            <td data-label="Was">
              <select :value="m.art" :aria-label="`${m.name}: Was`" @change="wahl(m, 'art', $event)">
                <option v-for="a in MITWIRKENDE_ARTEN" :key="a.schluessel" :value="a.schluessel">{{ a.name }}</option>
              </select>
            </td>
            <td data-label="Kontaktdaten">
              <span class="mw__kontakt">
                <input :value="m.kontaktdaten ?? ''" maxlength="300" placeholder="Telefon, Mail" :aria-label="`${m.name}: Kontaktdaten`" @change="text(m, 'kontaktdaten', $event)">
                <a v-if="telAus(m.kontaktdaten)" :href="`tel:${telAus(m.kontaktdaten)}`" :aria-label="`${m.name} anrufen`">☎</a>
                <a v-if="mailAus(m.kontaktdaten)" :href="`mailto:${mailAus(m.kontaktdaten)}`" :aria-label="`${m.name} eine Mail schreiben`">✉</a>
              </span>
            </td>
            <td data-label="Wer kontaktiert?">
              <select :value="m.kontaktiert ?? ''" :aria-label="`${m.name}: Wer kontaktiert?`" @change="wahl(m, 'kontaktiert', $event)">
                <option value="">noch offen</option>
                <option v-for="p in personen" :key="p.id" :value="p.id">{{ [p.first_name, p.last_name].filter(Boolean).join(' ') }}</option>
              </select>
            </td>
            <td data-label="Status">
              <select :value="m.status ?? ''" class="mw__status" :class="m.status ? `mw__status--${m.status}` : ''" :aria-label="`${m.name}: Status`" @change="wahl(m, 'status', $event)">
                <option value="">Noch offen</option>
                <option v-for="s in ANFRAGE_STATUS" :key="s.schluessel" :value="s.schluessel">{{ s.name }}</option>
              </select>
            </td>
            <td class="mw__ende"><button type="button" class="mw__weg" :aria-label="`${m.name} löschen`" @click="loeschen(m)">✕</button></td>
          </tr>
        </tbody>
      </table>
      <form class="mw__neu" @submit.prevent="hinzufuegen">
        <label class="nur-screenreader" :for="`${id}-name`">Name</label>
        <input :id="`${id}-name`" ref="feld" v-model="neu.name" maxlength="160" :list="`${id}-kontakte`" autocomplete="off" placeholder="Name, z.B. Chor Königsdorf">
        <datalist :id="`${id}-kontakte`"><option v-for="k in kontakte" :key="k.id" :value="k.name" /></datalist>
        <label class="nur-screenreader" :for="`${id}-art`">Was</label>
        <select :id="`${id}-art`" v-model="neu.art">
          <option v-for="a in MITWIRKENDE_ARTEN" :key="a.schluessel" :value="a.schluessel">{{ a.name }}</option>
        </select>
        <BasisKnopf type="submit" groesse="klein" variante="outline">+ Hinzufügen</BasisKnopf>
      </form>
      <p v-if="mw.liste.value.length" class="mw__klein">{{ zugesagt }} von {{ mw.liste.value.length }} zugesagt</p>
    </template>
  </div>
</template>

<style scoped>
.mw {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
}

.mw__tabelle {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--groesse-xs);
}

.mw__tabelle th {
  padding: 0 0.3rem 0.35rem;
  font-weight: var(--gewicht-text-mittel);
  text-align: left;
  color: var(--vh-gedaempft);
}

.mw__tabelle td {
  padding: 0.2rem;
}

.mw__name {
  width: 24%;
}

.mw__tabelle td[data-label='Was'] {
  min-width: 7.5rem;
}

.mw__ende {
  width: 2rem;
}

.mw input,
.mw select {
  width: 100%;
  min-width: 0;
  min-height: 2.4rem;
  padding: 0.3rem 0.5rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.5rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-xs);
}

.mw input:focus,
.mw select:focus {
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

.mw__name input {
  font-weight: var(--gewicht-text-mittel);
}

.mw__kontakt {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.mw__kontakt a {
  flex: none;
  font-size: 1.1rem;
  text-decoration: none;
}

.mw .mw__status--angefragt {
  background: #fff6ea;
}

.mw .mw__status--zusage {
  background: #e3f4e8;
}

.mw .mw__status--absage {
  background: #fbe3df;
}

.mw__weg {
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--vh-gedaempft);
  cursor: pointer;
}

.mw__weg:hover {
  background: var(--vh-rand);
}

.mw__neu {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.mw__neu input {
  flex: 1 1 12rem;
  width: auto;
}

.mw__neu select {
  flex: 0 1 9rem;
  width: auto;
}

.mw__klein {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

/* Handy: eine Karte je Person */
@media (max-width: 48rem) {
  .mw__tabelle,
  .mw__tabelle tbody {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
  }

  .mw__tabelle thead {
    display: none;
  }

  .mw__tabelle tr {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.35rem;
    padding: 0.75rem;
    border: 1px solid var(--vh-rand);
    border-radius: 0.6rem;
    background: var(--farbe-creme);
  }

  .mw__tabelle td {
    display: grid;
    grid-template-columns: 7.5rem minmax(0, 1fr);
    align-items: center;
    width: auto;
    padding: 0;
  }

  .mw__tabelle td[data-label]::before {
    content: attr(data-label);
    color: var(--vh-gedaempft);
  }

  .mw__tabelle .mw__name {
    grid-template-columns: minmax(0, 1fr);
    padding-right: 2.5rem;
  }

  .mw__tabelle .mw__ende {
    position: absolute;
    top: 0.85rem;
    right: 0.6rem;
    display: block;
  }
}
</style>
