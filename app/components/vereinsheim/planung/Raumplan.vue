<script setup lang="ts">
// Raumplan-Editor (Reiter „Raumplan“): Raumgröße, Elemente aus der Werkzeugleiste oder der
// Materialliste einfügen, mit Maus/Finger verschieben, am Griff in der Größe ziehen, drehen.
// Tastatur: Element anwählen (Tab), Pfeile verschieben (Umschalt = 1 m), R drehen, Entf löschen.
// Speichert von selbst (kurz nach der letzten Änderung) in `planungen.raumplan`.
import type { RaumElement, Raumplan, RaumTyp } from '#shared/utils/raumplan'

const pl = usePlanungKontext()
const { zeige } = useVereinsheimMeldung()

const plan = ref<Raumplan | null>(null)
const auswahl = ref<string | null>(null)
const neuRaum = reactive({ breite: 12, tiefe: 8 })

// einmal vom Server übernehmen; danach ist die Ansicht hier maßgeblich (sonst springt es beim Speichern)
let uebernommen = false
watch(() => pl.planung.value, (p) => {
  if (!p || uebernommen) return
  uebernommen = true
  plan.value = p.raumplan ? structuredClone(toRaw(p.raumplan)) : null
}, { immediate: true })

// ---------- Speichern ----------
const status = ref<'' | 'speichert' | 'gespeichert'>('')
let timer: ReturnType<typeof setTimeout> | undefined
async function speichern() {
  status.value = 'speichert'
  const ok = await pl.planungAendern({ raumplan: plan.value ? structuredClone(toRaw(plan.value)) : null })
  status.value = ok ? 'gespeichert' : ''
}
function spaeterSpeichern() {
  clearTimeout(timer)
  status.value = 'speichert'
  timer = setTimeout(speichern, 700)
}
watch(plan, () => uebernommen && spaeterSpeichern(), { deep: true })
onBeforeUnmount(() => {
  if (status.value === 'speichert') {
    clearTimeout(timer)
    speichern()
  }
})

function anlegen() {
  const breite = Math.min(100, Math.max(2, Number(neuRaum.breite) || 12))
  const tiefe = Math.min(100, Math.max(2, Number(neuRaum.tiefe) || 8))
  plan.value = { breite, tiefe, elemente: [] }
}
function loeschen() {
  if (!confirm('Den ganzen Raumplan löschen?')) return
  plan.value = null
  auswahl.value = null
}
function raumAendern(feld: 'breite' | 'tiefe', wert: string) {
  if (!plan.value) return
  const n = Math.min(100, Math.max(2, aufRaster(Number(wert.replace(',', '.')) || plan.value[feld])))
  plan.value[feld] = n
}

// ---------- Elemente ----------
const gewaehlt = computed(() => plan.value?.elemente.find(e => e.id === auswahl.value) ?? null)
const neueId = () => Math.random().toString(36).slice(2, 10)

function hinzufuegen(typ: RaumTyp, text = '') {
  if (!plan.value) return
  const t = RAUM_TYPEN[typ]
  const versatz = (plan.value.elemente.length % 6) * 0.5
  const b = Math.min(t.b, plan.value.breite)
  const h = Math.min(t.h, plan.value.tiefe)
  const el: RaumElement = {
    id: neueId(),
    typ,
    text,
    x: aufRaster(Math.max(0, Math.min(plan.value.breite - b, plan.value.breite / 2 - b / 2 + versatz))),
    y: aufRaster(Math.max(0, Math.min(plan.value.tiefe - h, plan.value.tiefe / 2 - h / 2 + versatz))),
    b,
    h,
    drehung: 0,
  }
  plan.value.elemente.push(el)
  auswahl.value = el.id
}
function duplizieren() {
  const el = gewaehlt.value
  if (!el || !plan.value) return
  const kopie = { ...el, id: neueId(), x: el.x + 0.5, y: el.y + 0.5 }
  plan.value.elemente.push(kopie)
  auswahl.value = kopie.id
}
function entfernen(id = auswahl.value) {
  if (!plan.value || !id) return
  plan.value.elemente = plan.value.elemente.filter(e => e.id !== id)
  if (auswahl.value === id) auswahl.value = null
}
function drehen(grad: number) {
  const el = gewaehlt.value
  if (el) el.drehung = ((el.drehung + grad) % 360 + 360) % 360
}
function nachVorne() {
  const el = gewaehlt.value
  if (!el || !plan.value) return
  plan.value.elemente = [...plan.value.elemente.filter(e => e.id !== el.id), el]
}
function massAendern(feld: 'b' | 'h', wert: string) {
  const el = gewaehlt.value
  if (!el) return
  const n = Number(wert.replace(',', '.'))
  if (n > 0) el[feld] = Math.min(50, Math.max(0.1, Math.round(n * 100) / 100))
}

// Material als Element: alles aus der Materialliste, Gestaltung zuerst
const materialChips = computed(() => [...pl.material.value]
  .sort((a, b) => Number(b.bereich === 'deko') - Number(a.bereich === 'deko'))
  .map(m => ({ id: m.id, text: m.was, drin: !!plan.value?.elemente.some(e => e.text.trim() === m.was.trim()) })))

// ---------- Zeiger: verschieben und Größe ziehen ----------
interface Zug { art: 'schieben' | 'groesse', id: string, start: DOMPoint, x: number, y: number, b: number, h: number, ziel: Element, pointer: number }
let zug: Zug | null = null

function svgPunkt(e: PointerEvent, svg: SVGSVGElement) {
  const p = new DOMPoint(e.clientX, e.clientY)
  return p.matrixTransform(svg.getScreenCTM()!.inverse())
}
function starten(e: PointerEvent, id: string, art: Zug['art']) {
  const el = plan.value?.elemente.find(x => x.id === id)
  const svg = (e.target as Element).closest('svg')
  if (!el || !svg) return
  auswahl.value = id
  if (e.button !== undefined && e.button > 0) return
  const ziel = e.target as Element
  ziel.setPointerCapture(e.pointerId)
  zug = { art, id, start: svgPunkt(e, svg), x: el.x, y: el.y, b: el.b, h: el.h, ziel, pointer: e.pointerId }
  ziel.addEventListener('pointermove', bewegen)
  ziel.addEventListener('pointerup', beenden)
  ziel.addEventListener('pointercancel', beenden)
}
function bewegen(e: Event) {
  const ev = e as PointerEvent
  if (!zug || !plan.value) return
  const el = plan.value.elemente.find(x => x.id === zug!.id)
  const svg = zug.ziel.closest('svg')
  if (!el || !svg) return
  const p = svgPunkt(ev, svg)
  let dx = p.x - zug.start.x
  let dy = p.y - zug.start.y
  if (zug.art === 'schieben') {
    // Mitte bleibt im Raum
    el.x = Math.min(plan.value.breite - el.b / 2, Math.max(-el.b / 2, aufRaster(zug.x + dx)))
    el.y = Math.min(plan.value.tiefe - el.h / 2, Math.max(-el.h / 2, aufRaster(zug.y + dy)))
  }
  else {
    // Zug in die gedrehte Lage des Elements umrechnen
    const w = -el.drehung * Math.PI / 180
    ;[dx, dy] = [dx * Math.cos(w) - dy * Math.sin(w), dx * Math.sin(w) + dy * Math.cos(w)]
    el.b = Math.max(0.1, aufRaster(zug.b + dx, 0.05))
    el.h = Math.max(0.1, aufRaster(zug.h + dy, 0.05))
  }
}
function beenden() {
  if (!zug) return
  zug.ziel.removeEventListener('pointermove', bewegen)
  zug.ziel.removeEventListener('pointerup', beenden)
  zug.ziel.removeEventListener('pointercancel', beenden)
  if (zug.ziel.hasPointerCapture(zug.pointer)) zug.ziel.releasePointerCapture(zug.pointer)
  zug = null
}

function taste(e: KeyboardEvent, id: string) {
  auswahl.value = id
  const el = gewaehlt.value
  if (!el) return
  const schritt = e.shiftKey ? 1 : RAUM_RASTER
  const tasten: Record<string, () => void> = {
    ArrowLeft: () => (el.x = aufRaster(el.x - schritt)),
    ArrowRight: () => (el.x = aufRaster(el.x + schritt)),
    ArrowUp: () => (el.y = aufRaster(el.y - schritt)),
    ArrowDown: () => (el.y = aufRaster(el.y + schritt)),
    r: () => drehen(e.shiftKey ? -15 : 15),
    R: () => drehen(-15),
    Delete: () => entfernen(id),
    Backspace: () => entfernen(id),
  }
  const f = tasten[e.key]
  if (f) {
    e.preventDefault()
    f()
  }
}

function drucken() {
  zeige('Tipp: Im Druckdialog „Querformat“ wählen.')
  setTimeout(() => window.print(), 300)
}
</script>

<template>
  <div class="rp">
    <!-- Noch kein Plan -->
    <section v-if="!plan" class="vh-karte rp__start">
      <h2 class="rp__titel">Raumplan</h2>
      <p class="rp__klein">Zeichne den Raum und leg Tische, Bühne, Theke, Deko & Co. so hin, wie es am Tag aussehen soll. Den Plan sehen alle, die dekorieren oder aufbauen.</p>
      <form class="rp__groesse" @submit.prevent="anlegen">
        <label>Breite <input v-model="neuRaum.breite" type="number" min="2" max="100" step="0.5" inputmode="decimal"> m</label>
        <span aria-hidden="true">×</span>
        <label>Tiefe <input v-model="neuRaum.tiefe" type="number" min="2" max="100" step="0.5" inputmode="decimal"> m</label>
        <BasisKnopf type="submit" groesse="klein">Raumplan anlegen</BasisKnopf>
      </form>
    </section>

    <template v-else>
      <!-- Kopf: Raumgröße, Speichern-Status -->
      <div class="vh-karte rp__kopf">
        <div class="rp__groesse">
          <span class="rp__label">Raum</span>
          <label><span class="nur-screenreader">Breite in Metern</span><input :value="plan.breite" type="number" min="2" max="100" step="0.5" inputmode="decimal" @change="raumAendern('breite', ($event.target as HTMLInputElement).value)"> m</label>
          <span aria-hidden="true">×</span>
          <label><span class="nur-screenreader">Tiefe in Metern</span><input :value="plan.tiefe" type="number" min="2" max="100" step="0.5" inputmode="decimal" @change="raumAendern('tiefe', ($event.target as HTMLInputElement).value)"> m</label>
        </div>
        <p class="rp__status" role="status">{{ status === 'speichert' ? 'speichert …' : status === 'gespeichert' ? 'gespeichert ✓' : '' }}</p>
        <div class="rp__kopf-aktionen">
          <button type="button" class="vh-aktion" @click="drucken">Drucken</button>
          <button type="button" class="vh-aktion vh-aktion--gefahr" @click="loeschen">Plan löschen</button>
        </div>
      </div>

      <!-- Werkzeugleiste -->
      <div class="rp__werkzeug" role="group" aria-label="Element einfügen">
        <button v-for="t in RAUM_PALETTE" :key="t" type="button" class="rp__typ" @click="hinzufuegen(t)">
          <span aria-hidden="true">{{ RAUM_TYPEN[t].symbol }}</span> {{ RAUM_TYPEN[t].name }}
        </button>
      </div>
      <div v-if="materialChips.length" class="rp__werkzeug rp__werkzeug--material" role="group" aria-label="Aus der Materialliste einfügen">
        <span class="rp__label">Aus der Materialliste</span>
        <button v-for="m in materialChips" :key="m.id" type="button" class="rp__typ rp__typ--material" :class="{ 'rp__typ--drin': m.drin }" @click="hinzufuegen('material', m.text)">
          <span aria-hidden="true">{{ m.drin ? '✓' : '📦' }}</span> {{ m.text }}
        </button>
      </div>

      <!-- Auswahl bearbeiten -->
      <div class="rp__auswahl" :class="{ 'rp__auswahl--leer': !gewaehlt }">
        <template v-if="gewaehlt">
          <label class="rp__feld rp__feld--text">Beschriftung
            <input v-model="gewaehlt.text" type="text" maxlength="60" :placeholder="RAUM_TYPEN[gewaehlt.typ].name">
          </label>
          <label class="rp__feld">Breite <span><input :value="gewaehlt.b" type="number" min="0.1" step="0.1" inputmode="decimal" @change="massAendern('b', ($event.target as HTMLInputElement).value)"> m</span></label>
          <label class="rp__feld">Tiefe <span><input :value="gewaehlt.h" type="number" min="0.1" step="0.1" inputmode="decimal" @change="massAendern('h', ($event.target as HTMLInputElement).value)"> m</span></label>
          <div class="rp__knoepfe">
            <button type="button" class="rp__klein-knopf" title="15° gegen den Uhrzeigersinn" @click="drehen(-15)">⟲ 15°</button>
            <button type="button" class="rp__klein-knopf" title="15° im Uhrzeigersinn" @click="drehen(15)">⟳ 15°</button>
            <button type="button" class="rp__klein-knopf" @click="drehen(90)">↻ 90°</button>
            <button type="button" class="rp__klein-knopf" @click="nachVorne">Nach vorne</button>
            <button type="button" class="rp__klein-knopf" @click="duplizieren">Duplizieren</button>
            <button type="button" class="rp__klein-knopf rp__klein-knopf--weg" @click="entfernen()">Löschen</button>
          </div>
        </template>
        <p v-else class="rp__klein">Element antippen zum Bearbeiten · ziehen zum Verschieben · am runden Griff unten rechts die Größe ändern · Tastatur: Pfeile, R drehen, Entf löschen</p>
      </div>

      <!-- Zeichenfläche -->
      <div class="vh-karte rp__flaeche">
        <VereinsheimPlanungRaumplanZeichnung
          :plan="plan"
          :auswahl="auswahl"
          bearbeiten
          @greifen="(e, id) => starten(e, id, 'schieben')"
          @ziehen="(e, id) => starten(e, id, 'groesse')"
          @waehlen="id => (auswahl = id)"
          @leer="auswahl = null"
          @taste="taste"
        />
      </div>
      <p class="rp__klein">Raster: 1 m · Elemente rasten auf 25 cm ein. Wenn zwei Leute gleichzeitig am Plan arbeiten, gilt, wer zuletzt speichert.</p>
    </template>
  </div>
</template>

<style scoped>
.rp {
  display: grid;
  gap: 0.75rem;
}

.rp__start {
  display: grid;
  gap: 0.75rem;
  padding: 1.25rem;
}

.rp__titel {
  margin: 0;
  font-size: var(--groesse-l);
}

.rp__klein {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.rp__label {
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-fett);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.rp__groesse {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  font-size: var(--groesse-s);
}

.rp__groesse input,
.rp__feld input {
  width: 4.5rem;
  padding: 0.3rem 0.4rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.4rem;
  font: inherit;
}

.rp__kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  padding: 0.6rem 1rem;
}

.rp__status {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.rp__kopf-aktionen {
  display: flex;
  gap: 1rem;
  margin-left: auto;
}

.rp__werkzeug {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.rp__typ {
  padding: 0.3rem 0.7rem;
  border: 1px solid var(--vh-rand);
  border-radius: 999px;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.rp__typ:hover {
  border-color: var(--farbe-lila);
  color: var(--farbe-lila);
}

.rp__typ--material {
  border-style: dashed;
}

.rp__typ--drin {
  color: var(--vh-gedaempft);
}

.rp__auswahl {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.5rem 1rem;
  min-height: 3.4rem;
  padding: 0.6rem 1rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
}

.rp__auswahl--leer {
  align-items: center;
  background: none;
  border-style: dashed;
}

.rp__feld {
  display: grid;
  gap: 0.15rem;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.rp__feld span {
  color: var(--farbe-schwarz, #000);
}

.rp__feld--text input {
  width: 14rem;
  max-width: 100%;
}

.rp__knoepfe {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.rp__klein-knopf {
  padding: 0.3rem 0.6rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.4rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.rp__klein-knopf:hover {
  border-color: var(--farbe-lila);
}

.rp__klein-knopf--weg {
  color: #a1260d;
}

.rp__flaeche {
  padding: 0.5rem;
}

/* ganzer Raum passt ins Fenster */
.rp__flaeche :deep(svg) {
  max-height: 72vh;
}

/* Handy: Leisten wischen statt umbrechen, damit der Plan gleich zu sehen ist */
@media (max-width: 40rem) {
  .rp__werkzeug {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 0.25rem;
    scrollbar-width: thin;
  }

  .rp__typ,
  .rp__label {
    flex: none;
    white-space: nowrap;
  }
}

@media print {
  .rp__kopf,
  .rp__werkzeug,
  .rp__auswahl,
  .rp > .rp__klein {
    display: none !important;
  }
}

/* Handy: erst der Plan, darunter das Bearbeiten – sonst rutscht der Plan beim Antippen weg */
@media (max-width: 40rem) {
  .rp__auswahl,
  .rp > .rp__klein {
    order: 1;
  }

  .rp__typ,
  .rp__klein-knopf {
    min-height: 2.5rem;
  }

  .rp__feld--text,
  .rp__feld--text input {
    width: 100%;
  }
}
</style>
