<script setup lang="ts">
// Reiter „Programmplan“: wer ist wann wie lange dran. Jeder Punkt beginnt nach dem davor, die Uhrzeiten
// rechnen sich aus den Dauern; eine selbst gesetzte Uhrzeit bleibt fest (📌) und zeigt Luft oder
// Überschneidungen. Acts kommen aus der Tabelle der Mitwirkenden (Zugesagte mit einem Klick).
import type { PlanungMitwirkende, PlanungProgramm } from '#shared/types/planung'

const pl = usePlanungKontext()
const { programm, mitwirkende } = usePlanungListenKontext()

const liste = computed(() => [...programm.liste.value].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id))
const zeilen = computed(() => programmZeiten(liste.value))
const ende = computed(() => zeilen.value.at(-1)?.bis ?? null)
const gesamt = computed(() => {
  const erste = zeilen.value[0]?.start ?? null
  const letzte = zeilen.value.at(-1)?.ende ?? null
  return erste !== null && letzte !== null ? letzte - erste : liste.value.reduce((s, p) => s + (p.dauer ?? 0), 0)
})

const nochNichtDrin = computed(() => mitwirkende.liste.value.filter(m => m.status === 'zusage' && !liste.value.some(p => p.mitwirkende === m.id)))
const auswahl = computed(() => [...mitwirkende.liste.value].sort((a, b) => Number(b.status === 'zusage') - Number(a.status === 'zusage')))
const act = (p: PlanungProgramm) => mitwirkende.liste.value.find(m => m.id === p.mitwirkende) ?? null
const actText = (m: PlanungMitwirkende) => (m.status === 'zusage' ? m.name : `${m.name} (${m.status === 'absage' ? 'abgesagt' : m.status === 'angefragt' ? 'angefragt' : 'noch offen'})`)
const VORSCHLAEGE = ['Begrüßung', 'Verabschiedung']
const vorschlaege = computed(() => VORSCHLAEGE.filter(v => !liste.value.some(p => p.titel.toLowerCase() === v.toLowerCase())))

/** Beginn des Termins als Vorschlag für den ersten Punkt */
const terminBeginn = computed(() => {
  const t = pl.planung.value?.termin
  const beginn = t && typeof t === 'object' ? t.beginn : null
  return beginn ? new Date(beginn).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }) : null
})

const legtAn = ref(false)
async function dazu(daten: Partial<PlanungProgramm>) {
  if (legtAn.value) return
  legtAn.value = true
  await programm.anlegen({ art: 'punkt', zeit: liste.value.length ? null : terminBeginn.value, mitwirkende: null, notiz: null, ...daten })
  legtAn.value = false
}
const actDazu = (m: PlanungMitwirkende) => dazu({ titel: m.name, mitwirkende: m.id, dauer: PROGRAMM_DAUER[m.art] })
const eigener = ref('')
async function eigenerDazu() {
  const titel = eigener.value.trim()
  if (!titel) return
  eigener.value = ''
  await dazu({ titel, dauer: PROGRAMM_DAUER.punkt })
}

function titelSetzen(p: PlanungProgramm, e: Event) {
  const input = e.target as HTMLInputElement
  const titel = input.value.trim()
  if (!titel) input.value = p.titel
  else if (titel !== p.titel) programm.aendern(p.id, { titel })
}
function dauerSetzen(p: PlanungProgramm, e: Event) {
  const input = e.target as HTMLInputElement
  const min = Math.min(720, Math.max(0, Math.round(Number(input.value) || 0)))
  input.value = min ? String(min) : ''
  programm.aendern(p.id, { dauer: min || null })
}
const zeitSetzen = (p: PlanungProgramm, e: Event) => programm.aendern(p.id, { zeit: (e.target as HTMLInputElement).value || null })
const actSetzen = (p: PlanungProgramm, e: Event) => programm.aendern(p.id, { mitwirkende: Number((e.target as HTMLSelectElement).value) || null })
const notizSetzen = (p: PlanungProgramm, e: Event) => programm.aendern(p.id, { notiz: (e.target as HTMLInputElement).value.trim() || null })

/** Der Beginn gehört zum ersten Punkt: rückt ein anderer nach vorn, übernimmt der die Uhrzeit */
function beginnMitnehmen(alt: PlanungProgramm | undefined, neu: PlanungProgramm | undefined) {
  if (!alt?.zeit || !neu || neu.id === alt.id || neu.zeit) return []
  return [{ id: neu.id, zeit: alt.zeit }]
}
async function verschieben(i: number, um: 1 | -1) {
  const vorher = liste.value
  const neu = [...vorher]
  const [x] = neu.splice(i, 1)
  neu.splice(i + um, 0, x!)
  const beginn = beginnMitnehmen(vorher[0], neu[0])
  const daten = new Map<number, Partial<PlanungProgramm>>()
  neu.forEach((p, j) => p.sort !== j + 1 && daten.set(p.id, { sort: j + 1 }))
  for (const b of beginn) {
    daten.set(b.id, { ...daten.get(b.id), zeit: b.zeit })
    daten.set(vorher[0]!.id, { ...daten.get(vorher[0]!.id), zeit: null })
  }
  await Promise.all([...daten].map(([id, d]) => programm.aendern(id, d)))
}
async function loeschen(p: PlanungProgramm) {
  if (!window.confirm(`„${p.titel}“ aus dem Programmplan nehmen?`)) return
  const beginn = beginnMitnehmen(liste.value[0]?.id === p.id ? p : undefined, liste.value[1])
  if (await programm.loeschen(p.id)) for (const b of beginn) await programm.aendern(b.id, { zeit: b.zeit })
}
</script>

<template>
  <div class="pp">
    <p v-if="programm.gestoert.value" class="vh-karte vh-leer">Der Programmplan konnte gerade nicht geladen werden. Bitte lade die Seite neu.</p>
    <section v-else class="vh-karte pp__karte">
      <div class="pp__kopf">
        <h2 class="pp__titel">Programmplan</h2>
        <NuxtLink v-if="liste.length" :to="`/vereinsheim/planung/${pl.planung.value?.id}/programm`" target="_blank" class="vh-aktion">Ansicht für Druck und iPad ↗</NuxtLink>
      </div>
      <p v-if="liste.length" class="pp__klein">
        <template v-if="zeilen[0]?.von">{{ zeilen[0].von }}–{{ ende }} Uhr · </template>{{ dauerText(gesamt) }}
        <template v-if="!zeilen[0]?.von"> · Trag beim ersten Punkt eine Uhrzeit ein, der Rest rechnet sich von selbst.</template>
      </p>
      <p v-else class="pp__klein">Füge Programmpunkte und Pausen hinzu. Die Uhrzeiten rechnen sich aus den Dauern, feste Zeiten kannst du selbst setzen.</p>

      <ol v-if="liste.length" class="pp__liste">
        <li v-for="(z, i) in zeilen" :key="z.zeile.id" class="pp__zeile" :class="{ 'pp__zeile--pause': z.zeile.art === 'pause' }">
          <p v-if="z.luft < 0" class="pp__hinweis pp__hinweis--rot">Überschneidet sich um {{ dauerText(-z.luft) }}</p>
          <p v-else-if="z.luft > 0" class="pp__hinweis">{{ dauerText(z.luft) }} Luft</p>
          <div class="pp__zeit">
            <input type="time" :value="z.von ?? ''" :class="{ 'pp__fest': z.zeile.zeit }" :aria-label="`${z.zeile.titel}: Beginn`" @change="zeitSetzen(z.zeile, $event)">
            <button v-if="z.zeile.zeit && i > 0" type="button" class="pp__pin" title="Feste Uhrzeit. Antippen: wieder direkt nach dem Punkt davor" :aria-label="`${z.zeile.titel}: feste Uhrzeit lösen`" @click="programm.aendern(z.zeile.id, { zeit: null })">📌</button>
          </div>
          <div class="pp__was">
            <input :value="z.zeile.titel" class="pp__name" maxlength="160" aria-label="Was" @change="titelSetzen(z.zeile, $event)">
            <div class="pp__mehr">
              <select v-if="z.zeile.art !== 'pause' && auswahl.length" :value="String(z.zeile.mitwirkende ?? '')" :aria-label="`${z.zeile.titel}: Wer`" @change="actSetzen(z.zeile, $event)">
                <option value="">Wer?</option>
                <option v-for="m in auswahl" :key="m.id" :value="String(m.id)">{{ actText(m) }}</option>
              </select>
              <input :value="z.zeile.notiz ?? ''" maxlength="500" placeholder="Notiz, z.B. 2 Mikros" :aria-label="`${z.zeile.titel}: Notiz`" @change="notizSetzen(z.zeile, $event)">
            </div>
            <p v-if="act(z.zeile)?.status === 'absage'" class="pp__hinweis pp__hinweis--rot">{{ act(z.zeile)!.name }} hat abgesagt</p>
          </div>
          <label class="pp__dauer"><input type="number" inputmode="numeric" min="0" max="720" step="5" :value="z.zeile.dauer ?? ''" :aria-label="`${z.zeile.titel}: Dauer in Minuten`" @change="dauerSetzen(z.zeile, $event)"> Min.</label>
          <span class="pp__knoepfe">
            <button type="button" :disabled="i === 0" :aria-label="`${z.zeile.titel} nach oben`" @click="verschieben(i, -1)">↑</button>
            <button type="button" :disabled="i === zeilen.length - 1" :aria-label="`${z.zeile.titel} nach unten`" @click="verschieben(i, 1)">↓</button>
            <button type="button" :aria-label="`${z.zeile.titel} löschen`" @click="loeschen(z.zeile)">✕</button>
          </span>
        </li>
      </ol>

      <div class="pp__dazu">
        <h3 class="vh-label">Hinzufügen</h3>
        <div class="pp__chips">
          <button v-for="m in nochNichtDrin" :key="m.id" type="button" class="pp__chip pp__chip--act" :disabled="legtAn" @click="actDazu(m)">+ {{ m.name }}</button>
          <button type="button" class="pp__chip" :disabled="legtAn" @click="dazu({ art: 'pause', titel: 'Pause', dauer: PROGRAMM_DAUER.pause })">+ Pause</button>
          <button v-for="v in vorschlaege" :key="v" type="button" class="pp__chip" :disabled="legtAn" @click="dazu({ titel: v, dauer: PROGRAMM_DAUER.punkt })">+ {{ v }}</button>
        </div>
        <form class="pp__eigener" @submit.prevent="eigenerDazu">
          <input v-model="eigener" maxlength="160" aria-label="Eigener Programmpunkt" placeholder="Eigener Programmpunkt">
          <BasisKnopf type="submit" groesse="klein" variante="outline" :disabled="!eigener.trim() || legtAn">+ Hinzufügen</BasisKnopf>
        </form>
        <p v-if="!mitwirkende.liste.value.some(m => m.status === 'zusage')" class="pp__klein">Sobald bei „Mitwirkende anfragen“ jemand auf „Zusage“ steht, kannst du den Act hier mit einem Klick hinzufügen.</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.pp,
.pp__karte,
.pp__dazu {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
}

.pp__kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.25rem 1rem;
}

.pp__titel {
  margin: 0;
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.pp__klein {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.pp__liste {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pp__zeile {
  display: grid;
  grid-template-columns: 8.6rem minmax(0, 1fr) auto auto;
  align-items: start;
  gap: 0.4rem 0.75rem;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
}

.pp__zeile--pause {
  background: #fdf3e8;
}

.pp__hinweis {
  grid-column: 1 / -1;
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.pp__hinweis--rot {
  color: #a1260d;
  font-weight: var(--gewicht-text-mittel);
}

.pp input,
.pp select {
  width: 100%;
  min-width: 0;
  min-height: 2.4rem;
  padding: 0.3rem 0.5rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.5rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-s);
}

.pp input:focus,
.pp select:focus {
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

.pp__zeit {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.pp .pp__zeit input {
  width: 6.8rem;
  color: var(--vh-gedaempft);
}

.pp .pp__zeit .pp__fest {
  color: var(--farbe-lila);
  font-weight: var(--gewicht-text-fett);
}

.pp__pin {
  padding: 0.2rem;
  border: 0;
  background: none;
  cursor: pointer;
}

.pp__was {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.35rem;
}

.pp .pp__name {
  font-weight: var(--gewicht-text-fett);
}

.pp__mehr {
  display: flex;
  gap: 0.35rem;
}

.pp .pp__mehr > * {
  flex: 1;
  font-size: var(--groesse-xs);
}

.pp__dauer {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: var(--groesse-xs);
}

.pp .pp__dauer input {
  width: 4.2rem;
  text-align: right;
}

.pp__knoepfe {
  display: inline-flex;
}

.pp__knoepfe button {
  width: 2.1rem;
  height: 2.4rem;
  padding: 0;
  border: 0;
  border-radius: 0.5rem;
  background: none;
  color: var(--vh-gedaempft);
  font: inherit;
  cursor: pointer;
}

.pp__knoepfe button:hover:not(:disabled) {
  background: var(--vh-rand);
}

.pp__knoepfe button:disabled {
  opacity: 0.3;
  cursor: default;
}

.pp__dazu {
  gap: 0.5rem;
  margin-top: 0.25rem;
}

.pp__dazu h3 {
  margin: 0;
}

.pp__chips,
.pp__eigener {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.pp__chip {
  min-height: 2.25rem;
  padding: 0.3rem 0.9rem;
  border: 1.5px dashed var(--vh-rand-stark);
  border-radius: 999px;
  background: var(--farbe-weiss);
  color: inherit;
  font: inherit;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.pp__chip--act {
  border: 1.5px solid var(--farbe-lila);
  color: var(--farbe-lila);
  font-weight: var(--gewicht-text-mittel);
}

.pp__chip:hover {
  border-color: var(--farbe-lila);
}

.pp .pp__eigener input {
  flex: 1 1 12rem;
  width: auto;
}

@media (max-width: 40rem) {
  .pp__zeile {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .pp__was {
    grid-column: 1 / -1;
    order: 3;
  }

  .pp__knoepfe {
    grid-column: 1 / -1;
    order: 4;
    justify-self: end;
  }

  .pp__knoepfe button {
    width: 2.75rem;
  }
}
</style>
