<script setup lang="ts">
// Reiter „Logistik“ (Auf- und Abbau): Fuhrpark (welche Autos, wer fährt), Fahrten (von wo, wohin, wann,
// mit welchem Material; auch Einkauf und Zurückbringen) und was noch in keiner Fahrt steckt.
// Fahrt abgehakt → das Material daran steht auf „da“ bzw. „zurückgegeben“.
import type { PlanungFahrt, PlanungFahrzeug } from '#shared/types/planung'

const pl = usePlanungKontext()
const { fahrzeuge, fahrten } = usePlanungListenKontext()
const { personen } = usePlanungPersonen()
const { zeige, fehler } = useVereinsheimMeldung()

const id = useId()
const FAHRZEUG_NAME: Record<string, string> = Object.fromEntries(FAHRZEUG_ARTEN.map(a => [a.schluessel, a.name]))
const FAHRT_NAME: Record<string, string> = Object.fromEntries(FAHRT_ARTEN.map(a => [a.schluessel, a.name]))
const euro = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })

// ---------- Fuhrpark ----------
const auto = reactive({ id: 0 as number | 'neu', name: '', art: 'privat' as FahrzeugArt, geklaert: false, fahrer: '', kosten: '', notiz: '' })
function autoBearbeiten(x: PlanungFahrzeug | null) {
  Object.assign(auto, x
    ? { id: x.id, name: x.name, art: x.art, geklaert: x.geklaert, fahrer: x.fahrer ?? '', kosten: x.kosten === null ? '' : String(x.kosten).replace('.', ','), notiz: x.notiz ?? '' }
    : { id: 'neu', name: '', art: 'privat', geklaert: false, fahrer: '', kosten: '', notiz: '' })
}
async function autoSpeichern() {
  const kosten = auto.kosten.trim() ? Number(auto.kosten.replace(/\s|€/g, '').replace(',', '.')) : null
  if (kosten !== null && !(kosten >= 0)) return fehler({ statusMessage: 'Die Kosten bitte als Zahl, z.B. 89,50.' })
  const daten = { name: auto.name.trim(), art: auto.art, geklaert: auto.geklaert, fahrer: auto.fahrer.trim() || null, kosten: auto.art === 'privat' ? null : kosten, notiz: auto.notiz.trim() || null }
  if (!daten.name) return
  const ok = auto.id === 'neu' ? await fahrzeuge.anlegen(daten) : await fahrzeuge.aendern(auto.id, daten)
  if (ok) auto.id = 0
}
async function autoLoeschen(x: PlanungFahrzeug) {
  if (!window.confirm(`„${x.name}“ aus dem Fuhrpark nehmen? Die Fahrten damit bleiben, haben dann aber kein Fahrzeug mehr.`)) return
  auto.id = 0
  if (await fahrzeuge.loeschen(x.id)) await fahrten.laden()
}

// ---------- Fahrten ----------
const offen = ref<number | null>(null)
const neu = ref<Partial<PlanungFahrt> | null>(null)
const neuNr = ref(0)
const sortiert = computed(() => [...fahrten.liste.value].sort((a, b) => `${a.datum ?? '9999'}${a.zeit ?? '99'}`.localeCompare(`${b.datum ?? '9999'}${b.zeit ?? '99'}`) || a.id - b.id))
async function neueFahrt(vorgabe: Partial<PlanungFahrt> = {}) {
  offen.value = null
  neu.value = vorgabe
  neuNr.value++
  await nextTick()
  document.getElementById(`${id}-neu`)?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
async function speichern(daten: Partial<PlanungFahrt>) {
  if (offen.value) {
    if (await fahrten.aendern(offen.value, daten)) offen.value = null
  }
  else if (await fahrten.anlegen({ erledigt: false, ...daten })) neu.value = null
}
async function loeschen(f: PlanungFahrt) {
  if (!window.confirm('Fahrt löschen? Das Material bleibt auf der Liste.')) return
  offen.value = null
  await fahrten.loeschen(f.id)
}
const materialVon = (f: PlanungFahrt) => pl.material.value.filter(m => f.material?.includes(m.id))
async function abhaken(f: PlanungFahrt) {
  const erledigt = !f.erledigt
  if (!await fahrten.aendern(f.id, { erledigt }) || !erledigt) return
  const neuerStand = materialVon(f).flatMap((m) => {
    const status = statusNachFahrt(f.art, m)
    return status ? [{ id: m.id, status }] : []
  })
  const ok = (await Promise.all(neuerStand.map(x => pl.materialAendern(x.id, { status: x.status })))).filter(Boolean).length
  const wort = f.art === 'zurueck' ? 'zurückgegeben' : f.art === 'einkauf' ? 'gekauft' : 'da'
  zeige(ok ? `Fahrt erledigt. ${ok === 1 ? '1 Ding steht' : `${ok} Dinge stehen`} jetzt auf „${wort}“.` : 'Fahrt erledigt.')
}

const autoVon = (f: PlanungFahrt) => fahrzeuge.liste.value.find(x => x.id === f.fahrzeug) ?? null
const fahrer = (f: PlanungFahrt) => f.fahrer || autoVon(f)?.fahrer || null
const wann = (f: PlanungFahrt) => [f.datum ? datumKurz.format(new Date(`${f.datum}T12:00:00Z`)) : '', f.zeit ? `${f.zeit} Uhr` : ''].filter(Boolean).join(', ')
const datumKurz = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' })

// ---------- noch in keiner Fahrt ----------
const uebrig = computed(() => ohneFahrt(pl.material.value, fahrten.liste.value))
const uebrigGruppen = computed(() => [
  { art: 'einkauf' as FahrtArt, titel: 'Zu kaufen', knopf: 'Einkaufsfahrt planen', liste: uebrig.value.filter(m => m.art === 'kaufen') },
  { art: 'abholen' as FahrtArt, titel: 'Abzuholen', knopf: 'Fahrt damit planen', liste: uebrig.value.filter(m => m.art !== 'kaufen') },
].filter(g => g.liste.length))
const rueckweg = computed(() => {
  const dabei = new Set(fahrten.liste.value.filter(f => f.art === 'zurueck').flatMap(f => f.material ?? []))
  return pl.material.value.filter(m => (m.art === 'leihen' || m.art === 'mieten') && m.status !== 'zurueck' && !dabei.has(m.id))
})
</script>

<template>
  <div class="lo">
    <p v-if="fahrzeuge.gestoert.value || fahrten.gestoert.value" class="vh-karte vh-leer">Der Logistikplan konnte gerade nicht geladen werden. Bitte lade die Seite neu.</p>
    <template v-else>
      <datalist :id="`${id}-leute`"><option v-for="p in personen" :key="p.id" :value="[p.first_name, p.last_name].filter(Boolean).join(' ')" /></datalist>

      <section class="vh-karte lo__karte">
        <div class="lo__kopf">
          <h2 class="lo__titel">Fuhrpark</h2>
          <button v-if="auto.id !== 'neu'" type="button" class="vh-aktion" @click="autoBearbeiten(null)">+ Fahrzeug</button>
        </div>
        <p v-if="!fahrzeuge.liste.value.length && auto.id !== 'neu'" class="lo__klein">Wer hat ein Auto mit Platz oder Anhänger? Müssen wir einen Transporter leihen oder mieten?</p>
        <ul v-if="fahrzeuge.liste.value.length" class="lo__liste">
          <li v-for="x in fahrzeuge.liste.value" :key="x.id" class="lo__zeile">
            <template v-if="auto.id !== x.id">
              <div class="lo__haupt">
                <p class="lo__was"><strong>{{ x.name }}</strong> <span class="lo__marke">{{ FAHRZEUG_NAME[x.art] }}</span></p>
                <p class="lo__meta">
                  <span v-if="x.fahrer">🚗 {{ x.fahrer }}</span><span v-else class="lo__fehlt">Wer fährt?</span>
                  <span v-if="x.kosten !== null && x.kosten !== ''">{{ euro(Number(x.kosten)) }}</span>
                  <span v-if="x.notiz">{{ x.notiz }}</span>
                </p>
              </div>
              <label class="lo__haken"><input type="checkbox" :checked="x.geklaert" @change="fahrzeuge.aendern(x.id, { geklaert: !x.geklaert })"> {{ x.art === 'mieten' ? 'gebucht' : 'zugesagt' }}</label>
              <button type="button" class="vh-aktion" @click="autoBearbeiten(x)">Bearbeiten</button>
            </template>
            <form v-else :id="`${id}-auto`" class="lo__form" @submit.prevent="autoSpeichern">
              <label class="lo__feld"><span class="vh-label">Welches Fahrzeug?</span><input v-model="auto.name" required maxlength="120"></label>
              <label class="lo__feld"><span class="vh-label">Woher?</span><select v-model="auto.art"><option v-for="a in FAHRZEUG_ARTEN" :key="a.schluessel" :value="a.schluessel">{{ a.name }}</option></select></label>
              <label class="lo__feld"><span class="vh-label">Wer fährt?</span><input v-model="auto.fahrer" maxlength="120" :list="`${id}-leute`"></label>
              <label v-if="auto.art !== 'privat'" class="lo__feld"><span class="vh-label">Kosten (€)</span><input v-model="auto.kosten" inputmode="decimal" maxlength="12"></label>
              <label class="lo__feld lo__feld--ganz"><span class="vh-label">Notiz</span><input v-model="auto.notiz" maxlength="500"></label>
              <div class="lo__knoepfe">
                <BasisKnopf type="submit" groesse="klein">Speichern</BasisKnopf>
                <button type="button" class="vh-aktion" @click="auto.id = 0">Abbrechen</button>
                <button type="button" class="vh-aktion vh-aktion--gefahr lo__weg" @click="autoLoeschen(x)">Löschen</button>
              </div>
            </form>
          </li>
        </ul>
        <form v-if="auto.id === 'neu'" class="lo__form lo__form--neu" @submit.prevent="autoSpeichern">
          <label class="lo__feld"><span class="vh-label">Welches Fahrzeug?</span><input v-model="auto.name" required maxlength="120" placeholder="z.B. Kombi von Kim, Transporter"></label>
          <label class="lo__feld"><span class="vh-label">Woher?</span><select v-model="auto.art"><option v-for="a in FAHRZEUG_ARTEN" :key="a.schluessel" :value="a.schluessel">{{ a.name }}</option></select></label>
          <label class="lo__feld"><span class="vh-label">Wer fährt?</span><input v-model="auto.fahrer" maxlength="120" :list="`${id}-leute`" placeholder="noch offen"></label>
          <label v-if="auto.art !== 'privat'" class="lo__feld"><span class="vh-label">Kosten (€)</span><input v-model="auto.kosten" inputmode="decimal" maxlength="12" placeholder="geschätzt"></label>
          <label class="lo__feld lo__feld--ganz"><span class="vh-label">Notiz</span><input v-model="auto.notiz" maxlength="500" placeholder="z.B. Anhängerkupplung, bei wem gemietet, Abholzeit"></label>
          <div class="lo__knoepfe">
            <BasisKnopf type="submit" groesse="klein">+ In den Fuhrpark</BasisKnopf>
            <button type="button" class="vh-aktion" @click="auto.id = 0">Abbrechen</button>
          </div>
        </form>
      </section>

      <section class="vh-karte lo__karte">
        <div class="lo__kopf">
          <h2 class="lo__titel">Fahrten</h2>
          <button v-if="!neu" type="button" class="vh-aktion" @click="neueFahrt()">+ Fahrt</button>
        </div>
        <p v-if="!sortiert.length && !neu" class="lo__klein">Noch keine Fahrt geplant. Eine Fahrt hat Start, Ziel, Uhrzeit und das Material, das mitkommt.</p>
        <ul v-if="sortiert.length" class="lo__liste">
          <li v-for="f in sortiert" :key="f.id" class="lo__zeile" :class="{ 'lo__zeile--fertig': f.erledigt }">
            <template v-if="offen !== f.id">
              <input type="checkbox" class="lo__kasten" :checked="f.erledigt" :aria-label="`Fahrt ${f.von ?? ''} nach ${f.nach ?? ''} erledigt`" @change="abhaken(f)">
              <div class="lo__haupt">
                <p class="lo__was">
                  <strong>{{ f.von || 'von wo?' }} → {{ f.nach || 'wohin?' }}</strong>
                  <span class="lo__marke" :class="`lo__marke--${f.art}`">{{ FAHRT_NAME[f.art] }}</span>
                </p>
                <p class="lo__meta">
                  <span v-if="wann(f)">🕑 {{ wann(f) }}</span><span v-else class="lo__fehlt">Wann?</span>
                  <span v-if="autoVon(f)">🚚 {{ autoVon(f)!.name }}</span><span v-else class="lo__fehlt">Womit?</span>
                  <span v-if="fahrer(f)">{{ fahrer(f) }} fährt</span><span v-else class="lo__fehlt">Wer fährt?</span>
                  <span v-if="f.notiz">{{ f.notiz }}</span>
                </p>
                <ul v-if="materialVon(f).length" class="lo__chips" aria-label="Material">
                  <li v-for="m in materialVon(f)" :key="m.id">{{ m.was }}<template v-if="m.menge"> · {{ m.menge }}</template></li>
                </ul>
              </div>
              <button type="button" class="vh-aktion" @click="offen = f.id; neu = null">Bearbeiten</button>
            </template>
            <VereinsheimPlanungFahrtFormular v-else :start="f" class="lo__voll" @speichern="speichern" @abbrechen="offen = null" @loeschen="loeschen(f)" />
          </li>
        </ul>
        <div v-if="neu" :id="`${id}-neu`" class="lo__form--neu">
          <VereinsheimPlanungFahrtFormular :key="neuNr" :start="neu" @speichern="speichern" @abbrechen="neu = null" />
        </div>
      </section>

      <section v-if="uebrigGruppen.length || rueckweg.length" class="vh-karte lo__karte">
        <h2 class="lo__titel">Noch in keiner Fahrt</h2>
        <div v-for="g in uebrigGruppen" :key="g.art" class="lo__uebrig">
          <h3 class="vh-label">{{ g.titel }}</h3>
          <ul class="lo__chips"><li v-for="m in g.liste" :key="m.id">{{ m.was }}<template v-if="m.menge"> · {{ m.menge }}</template></li></ul>
          <button type="button" class="vh-aktion" @click="neueFahrt({ art: g.art, material: g.liste.map(m => m.id) })">{{ g.knopf }} →</button>
        </div>
        <div v-if="rueckweg.length" class="lo__uebrig">
          <h3 class="vh-label">Muss danach zurück</h3>
          <ul class="lo__chips"><li v-for="m in rueckweg" :key="m.id">{{ m.was }}</li></ul>
          <button type="button" class="vh-aktion" @click="neueFahrt({ art: 'zurueck', material: rueckweg.map(m => m.id) })">Rückfahrt planen →</button>
        </div>
        <p class="lo__klein">Was jemand einfach mitbringt, braucht keine Fahrt.</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.lo,
.lo__karte {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--abstand-s);
}

.lo__kopf {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
}

.lo__titel {
  margin: 0;
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.lo__klein {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.lo__liste,
.lo__chips {
  margin: 0;
  padding: 0;
  list-style: none;
}

.lo__liste {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.5rem;
}

.lo__zeile {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.4rem 1rem;
  padding: 0.7rem 0.85rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
}

.lo__zeile--fertig .lo__haupt {
  opacity: 0.6;
}

.lo__haupt {
  flex: 1 1 14rem;
  display: grid;
  gap: 0.3rem;
  min-width: 0;
}

.lo__voll {
  flex: 1 1 100%;
  min-width: 0;
}

.lo__was,
.lo__meta {
  margin: 0;
  overflow-wrap: anywhere;
}

.lo__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.15rem 1rem;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.lo__fehlt {
  color: var(--farbe-orange-text);
  font-weight: var(--gewicht-text-mittel);
}

.lo__marke {
  display: inline-block;
  margin-left: 0.35rem;
  padding: 0.05rem 0.55rem;
  border-radius: 999px;
  background: #efe8f9;
  font-size: 0.75rem;
  white-space: nowrap;
}

.lo__marke--einkauf {
  background: var(--farbe-gelb);
}

.lo__marke--zurueck {
  background: var(--farbe-pfirsich);
}

.lo__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.lo__chips li {
  padding: 0.1rem 0.6rem;
  border: 1px solid var(--vh-rand);
  border-radius: 999px;
  background: var(--farbe-creme);
  font-size: var(--groesse-xs);
  overflow-wrap: anywhere;
}

.lo__kasten,
.lo__haken input {
  flex: none;
  width: 1.3rem;
  height: 1.3rem;
  accent-color: #1f7a3a;
  cursor: pointer;
}

.lo__haken {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.lo__form {
  flex: 1 1 100%;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  align-items: start;
  gap: 0.75rem;
  min-width: 0;
}

.lo__form--neu {
  padding: var(--abstand-s);
  border: 1.5px solid var(--farbe-flieder);
  border-radius: var(--vh-radius);
}

.lo__feld {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
}

.lo__feld--ganz,
.lo__knoepfe {
  grid-column: 1 / -1;
}

.lo__feld input,
.lo__feld select {
  width: 100%;
  min-width: 0;
  min-height: 2.5rem;
  padding: 0.4rem 0.6rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-s);
}

.lo__feld input:focus,
.lo__feld select:focus {
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

.lo__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
}

.lo__weg {
  margin-left: auto;
}

.lo__uebrig {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: start;
  gap: 0.35rem;
}

.lo__uebrig h3 {
  margin: 0;
}
</style>
