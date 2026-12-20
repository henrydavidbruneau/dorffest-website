<script setup lang="ts">
// Reiter „Aufgaben vor Ort“ im Planungsbrett: Aufgaben am Tag (Aufbau, Ausschank …) mit Uhrzeit und Plätzen.
// Aus dem Vereinsheim mit „Ich bin dabei ✋“ oder jemanden eintragen; ohne Konto über den Link /helfen/….
import type { PlanungSchicht } from '#shared/types/planung'
import type { HelferZeit } from '#shared/utils/planung'
import type { SchichtVoll } from '~/composables/usePlanungTreffen'

const props = defineProps<{ hf: ReturnType<typeof usePlanungHelfende> }>()
const pl = usePlanungKontext()
const { ich } = useVereinsheimIch()
const { zeige } = useVereinsheimMeldung()

// ---------- Link ----------
const schluessel = computed(() => pl.planung.value?.helfer_schluessel ?? null)
const link = computed(() => (schluessel.value ? `/helfen/${schluessel.value}` : ''))
async function linkErstellen() {
  await pl.planungAendern({ helfer_schluessel: neuerLinkSchluessel() })
  zeige('Link erstellt.')
}
async function linkAbschalten() {
  if (!window.confirm('Link abschalten? Wer ihn hat, kommt dann nicht mehr auf die Seite. Eingetragene bleiben.')) return
  await pl.planungAendern({ helfer_schluessel: null })
}
async function kopieren() {
  await navigator.clipboard.writeText(planungLink(link.value)).then(() => zeige('Link kopiert – ab damit in die Gruppen!'), () => zeige('Bitte von Hand kopieren.', 'fehler'))
}

// ---------- Aufgaben ----------
const leer = () => ({ titel: '', von: '', bis: '', plaetze: '' as string | number, verantwortlich: '', beschreibung: '', zeiten: [] as HelferZeit[], intern: false })
const form = reactive({ id: 0 as number | 'neu', ...leer() })
const vorschlaege = computed(() => SCHICHT_VORSCHLAEGE.filter(v => !props.hf.schichten.value.some(s => s.titel.toLowerCase() === v.toLowerCase())))

function neuStarten(titel = '') {
  Object.assign(form, { id: 'neu', ...leer(), titel })
}
function bearbeiten(s: SchichtVoll) {
  Object.assign(form, { id: s.id, titel: s.titel, von: s.von ?? '', bis: s.bis ?? '', plaetze: s.plaetze ?? '', verantwortlich: s.verantwortlich ?? '', beschreibung: s.beschreibung ?? '', zeiten: zeitenSortiert(s.zeiten).map(z => ({ ...z })), intern: !!s.intern })
}
async function speichern() {
  if (!form.titel.trim()) return zeige('Wobei soll geholfen werden?', 'fehler')
  const daten: Partial<PlanungSchicht> = {
    titel: form.titel.trim(),
    von: form.von || null,
    bis: form.bis || null,
    plaetze: form.plaetze === '' ? null : Number(form.plaetze),
    verantwortlich: form.verantwortlich || null,
    beschreibung: form.beschreibung.trim() || null,
    zeiten: form.zeiten.filter(z => z.von).length ? zeitenSortiert(form.zeiten) : null,
    intern: form.intern,
  }
  // Schichten weggenommen, in denen schon Leute stehen? Die fallen dann raus.
  if (form.id !== 'neu') {
    const alt = props.hf.schichten.value.find(s => s.id === form.id)
    const bleiben = new Set((daten.zeiten ?? []).map(z => z.id))
    const betroffen = (alt?.helfende ?? []).filter(h => (h.zeit ? !bleiben.has(h.zeit) : bleiben.size > 0))
    if (betroffen.length) {
      if (!window.confirm(`${betroffen.map(h => h.name).join(', ')} ${betroffen.length === 1 ? 'steht' : 'stehen'} in einer Schicht, die es so nicht mehr gibt, und ${betroffen.length === 1 ? 'wird' : 'werden'} ausgetragen. Weiter?`)) return
      for (const h of betroffen) await props.hf.austragen(h.id)
    }
  }
  const ok = form.id === 'neu' ? await props.hf.schichtAnlegen(daten) : await props.hf.schichtAendern(form.id, daten)
  if (ok) form.id = 0
}
async function loeschen(s: SchichtVoll) {
  if (!window.confirm(`„${s.titel}“ löschen?${s.helfende.length ? ` ${s.helfende.length} Eingetragene fallen mit raus.` : ''}`)) return
  await props.hf.schichtLoeschen(s.id)
}

// ---------- Eintragen ----------
// Ohne Schichten ist `zeit` leer; mit Schichten gehört jede*r zu genau einer
interface Fenster { id: string | null, von: string | null, bis: string | null }
const fenster = (s: SchichtVoll): Fenster[] => {
  const z = zeitenSortiert(s.zeiten)
  return z.length ? z : [{ id: null, von: null, bis: null }]
}
const leuteIn = (s: SchichtVoll, f: Fenster) => s.helfende.filter(h => (h.zeit ?? null) === f.id)
const ichDabei = (s: SchichtVoll, f: Fenster) => !!ich.value && leuteIn(s, f).some(h => h.person === ich.value!.id)
const voll = (s: SchichtVoll, f?: Fenster) => helferVoll(s, s.helfende, f?.id ?? undefined)
async function ichHelfe(s: SchichtVoll, f: Fenster) {
  if (!ich.value) return
  const name = [ich.value.first_name, ich.value.last_name].filter(Boolean).join(' ') || 'Ich'
  if (await props.hf.eintragen(s.id, { name, person: ich.value.id, zeit: f.id })) zeige(`Danke! Du bist bei „${s.titel}“${f.von ? ` (${zeitText(f)})` : ''} dabei ✋`)
}
const jemand = reactive({ schicht: 0, zeit: null as string | null, name: '', kontakt: '' })
async function jemandEintragen() {
  if (!jemand.name.trim()) return
  if (await props.hf.eintragen(jemand.schicht, { name: jemand.name.trim(), kontakt: jemand.kontakt.trim() || null, zeit: jemand.zeit })) {
    Object.assign(jemand, { schicht: 0, zeit: null, name: '', kontakt: '' })
  }
}
async function austragen(id: number, name: string) {
  if (!window.confirm(`${name} austragen?`)) return
  await props.hf.austragen(id)
}
const { name: personName } = usePlanungPersonen()
async function hutAuf(s: SchichtVoll) {
  if (!ich.value) return
  if (await props.hf.schichtAendern(s.id, { verantwortlich: ich.value.id })) zeige(`Du hast bei „${s.titel}“ den Hut auf 🎩`)
}
// „Aufbau“: zeigt unten das Gestaltungskonzept (Text, Deko-Material, Raumplan); wer was macht, wird vor Ort eingeteilt
const dekoMaterial = computed(() => pl.material.value.filter(m => m.bereich === 'deko'))
async function konzeptUmschalten(s: SchichtVoll, sichtbar: boolean) {
  if (await props.hf.schichtAendern(s.id, { konzept_intern: !sichtbar })) {
    zeige(sichtbar ? 'Das Gestaltungskonzept steht jetzt auf der Seite zum Eintragen.' : 'Das Gestaltungskonzept ist jetzt nur hier im Vereinsheim zu sehen.')
  }
}
const zeit = (s: PlanungSchicht) => zeitText(s)
</script>

<template>
  <div class="hf">
    <!-- Link -->
    <section class="vh-karte hf__link">
      <div>
        <h2 class="hf__titel">Link für Helfer*innen</h2>
        <p class="hf__klein">Zum Weiterschicken in Gruppen: Dort tragen sich alle mit Namen ein, auch ohne Vereinsheim-Zugang.</p>
      </div>
      <div v-if="schluessel" class="hf__knoepfe">
        <BasisKnopf groesse="klein" @click="kopieren">Link kopieren</BasisKnopf>
        <BasisKnopf :to="link" variante="outline" groesse="klein">Ansehen</BasisKnopf>
        <button type="button" class="vh-aktion vh-aktion--gefahr" @click="linkAbschalten">Abschalten</button>
      </div>
      <BasisKnopf v-else groesse="klein" @click="linkErstellen">Link erstellen</BasisKnopf>
    </section>

    <p v-if="hf.schichten.value.length" class="hf__summe">
      <strong>{{ hf.anzahl.value }}</strong> {{ hf.anzahl.value === 1 ? 'Person' : 'Leute' }} dabei
      <template v-if="hf.offenePlaetze.value"> · noch <strong>{{ hf.offenePlaetze.value }}</strong> {{ hf.offenePlaetze.value === 1 ? 'Platz' : 'Plätze' }} frei</template>
    </p>
    <p v-else-if="hf.geladen.value" class="vh-karte vh-leer">Noch keine Aufgaben für den Tag. Fang mit einem Vorschlag an:</p>

    <!-- Aufgaben -->
    <ul class="hf__liste">
      <li v-for="s in hf.schichten.value" :key="s.id" class="vh-karte hf__schicht" :class="{ 'hf__schicht--voll': voll(s) }">
        <form v-if="form.id === s.id" class="hf__form" @submit.prevent="speichern">
          <VereinsheimPlanungSchichtFelder v-model:form="form" />
          <div class="hf__knoepfe">
            <BasisKnopf type="submit" groesse="klein">Speichern</BasisKnopf>
            <button type="button" class="vh-aktion" @click="form.id = 0">Abbrechen</button>
          </div>
        </form>
        <template v-else>
          <div class="hf__kopf">
            <h3 class="hf__name">{{ s.titel }}</h3>
            <span v-if="zeit(s)" class="hf__zeit">{{ zeit(s) }}</span>
            <span v-if="s.intern" class="hf__intern" title="Steht nicht auf der Seite zum Eintragen">nur intern</span>
            <span v-if="!s.zeiten?.length" class="hf__plaetze" :class="{ 'hf__plaetze--offen': s.plaetze && !voll(s) }">{{ s.helfende.length }}{{ s.plaetze ? `/${s.plaetze}` : '' }}</span>
            <span v-else class="hf__klein">{{ s.zeiten.length }} Schichten{{ s.plaetze ? ` à ${s.plaetze}` : '' }}</span>
            <span class="hf__aktionen">
              <button type="button" class="vh-aktion" @click="bearbeiten(s)">Bearbeiten</button>
              <button type="button" class="vh-aktion vh-aktion--gefahr" @click="loeschen(s)">Löschen</button>
            </span>
          </div>
          <p class="hf__hut">
            <template v-if="s.verantwortlich">
              🎩 Hut auf: <VereinsheimPlanungAvatare :ids="[s.verantwortlich]" :groesse="20" /> <strong>{{ personName(s.verantwortlich) }}</strong>
            </template>
            <template v-else>
              <span class="hf__rot">🎩 Noch niemand hat den Hut auf.</span>
              <button type="button" class="vh-aktion" @click="hutAuf(s)">Ich übernehme das</button>
            </template>
          </p>
          <p v-if="s.beschreibung" class="hf__klein">{{ s.beschreibung }}</p>
          <div v-for="f in fenster(s)" :key="f.id ?? 'ganz'" class="hf__fenster" :class="{ 'hf__fenster--mit': f.id }">
            <p v-if="f.id" class="hf__fenster-kopf">
              <strong>{{ zeitText(f) }}</strong>
              <span class="hf__plaetze" :class="{ 'hf__plaetze--offen': s.plaetze && !voll(s, f) }">{{ leuteIn(s, f).length }}{{ s.plaetze ? `/${s.plaetze}` : '' }}</span>
            </p>
            <ul class="hf__leute">
              <li v-for="h in leuteIn(s, f)" :key="h.id" :title="h.kontakt ?? undefined">
                <VereinsheimPlanungAvatare v-if="h.person" :ids="[h.person]" :groesse="20" />
                {{ h.name }}<span v-if="h.kontakt" class="hf__kontakt"> · {{ h.kontakt }}</span>
                <button type="button" class="hf__weg" :aria-label="`${h.name} austragen`" @click="austragen(h.id, h.name)">✕</button>
              </li>
              <li v-if="!leuteIn(s, f).length" class="hf__niemand">noch niemand</li>
            </ul>
            <form v-if="jemand.schicht === s.id && jemand.zeit === f.id" class="hf__zeile" @submit.prevent="jemandEintragen">
              <input v-model="jemand.name" type="text" maxlength="80" placeholder="Name" aria-label="Name" required>
              <input v-model="jemand.kontakt" type="text" maxlength="120" placeholder="Telefon oder Mail (optional)" aria-label="Telefon oder Mail">
              <BasisKnopf type="submit" groesse="klein">Eintragen</BasisKnopf>
              <button type="button" class="vh-aktion" @click="jemand.schicht = 0">Abbrechen</button>
            </form>
            <div v-else class="hf__knoepfe">
              <BasisKnopf v-if="!ichDabei(s, f) && !voll(s, f)" groesse="klein" @click="ichHelfe(s, f)">Ich bin dabei ✋</BasisKnopf>
              <span v-else-if="ichDabei(s, f)" class="hf__ich">Du bist dabei ✋</span>
              <button type="button" class="vh-aktion" @click="Object.assign(jemand, { schicht: s.id, zeit: f.id, name: '', kontakt: '' })">+ jemanden eintragen</button>
            </div>
          </div>
          <details v-if="istAufbau(s)" class="hf__deko">
            <summary class="hf__deko-auf">Gestaltungskonzept ansehen<span v-if="s.konzept_intern" class="hf__intern">nur intern</span></summary>
            <label class="hf__schalter">
              <input type="checkbox" :checked="!s.konzept_intern" @change="konzeptUmschalten(s, ($event.target as HTMLInputElement).checked)">
              Auch auf der Seite zum Eintragen zeigen (Text und Raumplan, ohne Deko-Material)
            </label>
            <p class="hf__deko-titel">Deko &amp; Stimmung</p>
            <p v-if="pl.planung.value?.dekokonzept" class="hf__konzept">{{ pl.planung.value.dekokonzept }}</p>
            <p v-else class="hf__klein">Noch kein Konzept – steht dann hier (Bereich Gestaltung).</p>
            <p class="hf__deko-titel">Deko-Material</p>
            <ul v-if="dekoMaterial.length" class="hf__deko-liste">
              <li v-for="m in dekoMaterial" :key="m.id">
                <span>{{ m.menge ? `${m.menge} × ` : '' }}{{ m.was }}</span>
                <span class="hf__klein">{{ materialStatusName(m.status, m.art) }}</span>
              </li>
            </ul>
            <p v-else class="hf__klein">Noch nichts eingetragen.</p>
            <template v-if="pl.planung.value?.raumplan">
              <p class="hf__deko-titel">Raumplan</p>
              <VereinsheimPlanungRaumplanZeichnung :plan="pl.planung.value.raumplan" class="hf__raum" />
            </template>
          </details>
        </template>
      </li>
    </ul>

    <!-- Neue Aufgabe -->
    <form v-if="form.id === 'neu'" class="vh-karte hf__form" @submit.prevent="speichern">
      <h3 class="hf__name">Neue Aufgabe am Tag</h3>
      <VereinsheimPlanungSchichtFelder v-model:form="form" />
      <div class="hf__knoepfe">
        <BasisKnopf type="submit" groesse="klein">Anlegen</BasisKnopf>
        <button type="button" class="vh-aktion" @click="form.id = 0">Abbrechen</button>
      </div>
    </form>
    <div v-else class="hf__neu">
      <button v-for="v in vorschlaege" :key="v" type="button" class="hf__chip" @click="neuStarten(v)">+ {{ v }}</button>
      <button type="button" class="hf__chip hf__chip--frei" @click="neuStarten()">+ Eigene Aufgabe</button>
    </div>
  </div>
</template>

<style scoped>
.hf {
  display: grid;
  gap: var(--abstand-s);
}

.hf__link {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--abstand-s);
}

.hf__titel,
.hf__name {
  margin: 0;
  font-family: var(--schrift-text);
  font-size: var(--groesse-m, 1.05rem);
  font-weight: var(--gewicht-text-fett);
  text-transform: none;
}

.hf__deko {
  display: grid;
  gap: 0.3rem;
  padding: 0.6rem 0.75rem;
  border-radius: 0.6rem;
  background: var(--farbe-creme);
}

.hf__deko-auf {
  font-size: var(--groesse-s);
  font-weight: var(--gewicht-text-mittel);
  color: var(--farbe-lila);
  cursor: pointer;
}

.hf__deko-auf .hf__intern {
  margin-left: 0.5rem;
  color: var(--farbe-schwarz, #000);
  font-weight: var(--gewicht-text, 300);
}

.hf__schalter {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin: 0.2rem 0;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.hf__schalter input {
  margin-top: 0.15rem;
  accent-color: var(--farbe-lila);
}

.hf__fenster {
  display: grid;
  gap: 0.4rem;
}

.hf__fenster--mit {
  padding: 0.5rem 0.75rem;
  border-left: 3px solid var(--farbe-flieder);
  border-radius: 0 0.5rem 0.5rem 0;
  background: color-mix(in srgb, var(--farbe-flieder) 7%, transparent);
}

.hf__fenster-kopf {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  margin: 0;
  font-size: var(--groesse-s);
}

.hf__intern {
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  background: var(--farbe-pfirsich);
  font-size: var(--groesse-xs);
}

.hf__deko-titel {
  margin: 0.2rem 0 0;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-fett);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.hf__raum {
  width: min(28rem, 100%);
  border: 1px solid var(--vh-rand);
  border-radius: 0.5rem;
  background: var(--farbe-weiss);
}

.hf__konzept {
  margin: 0;
  font-size: var(--groesse-s);
  white-space: pre-line;
}

.hf__deko-liste {
  display: grid;
  gap: 0.2rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--groesse-s);
}

.hf__deko-liste li {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
}

.hf__klein {
  margin: 0.2rem 0 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.hf__knoepfe,
.hf__zeile {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem 1rem;
  align-items: center;
}

.hf__zeile input {
  flex: 1 1 10rem;
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--vh-rand-stark);
  border-radius: 0.45rem;
  font: inherit;
  font-size: var(--groesse-s);
}

.hf__hut {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  font-size: var(--groesse-s);
}

.hf__rot {
  color: #a1260d;
}

.hf__summe {
  margin: 0;
  font-size: var(--groesse-s);
}

.hf__liste {
  display: grid;
  gap: var(--abstand-s);
  margin: 0;
  padding: 0;
  list-style: none;
}

.hf__schicht {
  display: grid;
  gap: 0.6rem;
}

.hf__schicht--voll {
  border-color: #8bbf98;
}

.hf__kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.3rem 0.9rem;
}

.hf__zeit {
  font-size: var(--groesse-s);
}

.hf__plaetze {
  padding: 0.05rem 0.55rem;
  border-radius: 999px;
  background: #dcf1e1;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
}

.hf__plaetze--offen {
  background: #fdeeda;
}

.hf__aktionen {
  display: flex;
  gap: 0.9rem;
  margin-left: auto;
  font-size: var(--groesse-xs);
}

.hf__leute {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hf__leute li {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.2rem 0.4rem 0.2rem 0.6rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--farbe-flieder) 18%, #fff);
  font-size: var(--groesse-s);
}

.hf__leute .hf__niemand {
  padding-inline: 0;
  background: none;
  color: var(--vh-gedaempft);
  font-style: italic;
}

.hf__kontakt {
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.hf__weg {
  padding: 0 0.25rem;
  border: 0;
  background: none;
  color: var(--vh-gedaempft);
  font: inherit;
  cursor: pointer;
}

.hf__ich {
  font-weight: var(--gewicht-text-mittel);
  color: var(--farbe-lila);
}

.hf__form {
  display: grid;
  gap: var(--abstand-s);
}

.hf__neu {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.hf__chip {
  padding: 0.4rem 0.9rem;
  border: 1.5px dashed var(--farbe-lila);
  border-radius: 999px;
  background: #fff;
  color: var(--farbe-lila);
  font: inherit;
  font-size: var(--groesse-s);
  cursor: pointer;
}

.hf__chip--frei {
  border-style: solid;
}
</style>
