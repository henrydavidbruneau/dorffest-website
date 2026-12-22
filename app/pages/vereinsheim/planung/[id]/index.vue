<script setup lang="ts">
// Planungsbrett einer Veranstaltung: Wimpelkette (Fortschritt je Bereich) + Countdown + nächstes Treffen,
// darunter Reiter „Bereiche“ (Schema F: zu klären / zu organisieren / Material), „Meine Tasks“ (was mir
// zugewiesen und offen ist, nach Fälligkeit), „Treffen“ (Terminumfrage + TO), „Aufgaben vor Ort“ (mit Link),
// „Programmplan“ (wer wann wie lange), „Ablaufplan“ (Skript für den Tag), „Logistik“ (Fuhrpark, Fahrten), „Material“ (ganze Liste, Einkaufsliste), „Notizen“ und – nach dem Termin – „Nachbesprechung“.
// ?punkt=ID öffnet eine Karte direkt (Push-Benachrichtigungen verlinken so).
import type { PlanungPunkt } from '#shared/types/planung'

definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })

const route = useRoute()
const router = useRouter()
const id = Number(route.params.id)
const pl = usePlanung(id)
provide(PLANUNG_KEY, pl)
const { planung, punkte, stand, laedt, nichtGefunden } = pl
const { ich } = useVereinsheimIch()
const { laden: personenLaden } = usePlanungPersonen()
const { laden: kontakteLaden } = useKontakte()
const { laden: inventarLaden } = useInventar()
const { zeige, fehler } = useVereinsheimMeldung()
const tr = usePlanungTreffen(id)
const hf = usePlanungHelfende(id)
provide(PLANUNG_HELFENDE_KEY, hf)
const listen = usePlanungListen(id)
provide(PLANUNG_LISTEN_KEY, listen)

useSeoMeta({ title: () => `${planung.value?.titel ?? 'Planung'} · Vereinsheim`, robots: 'noindex, nofollow' })

onMounted(async () => {
  await Promise.all([pl.laden(), tr.laden(), hf.laden(), listen.laden(), personenLaden().catch(() => []), kontakteLaden().catch(() => []), inventarLaden().catch(() => [])])
  // Bereiche mit Offenem aufklappen, fertige zu. Am Handy alle zu – sonst scrollt man ewig
  const handy = window.matchMedia('(max-width: 40rem)').matches
  for (const b of stand.value.bereiche) offen[b.bereich] = !handy && (!b.fertig || b.gesamt === 0)
})

// ---------- Automatische Helfer-Aufgaben ----------
// Sobald es in der Gestaltung etwas gibt (Deko-Material, Gestaltungskonzept oder Raumplan),
// gibt es bei den Aufgaben vor Ort „Aufbau“ – mit dem Gestaltungskonzept zum Aufklappen.
// Wer dekoriert, wird vor Ort eingeteilt. (Gibt es „Aufbau“ schon, passiert nichts.)
let aufbauAngelegt = false
const gestaltung = computed(() => pl.material.value.filter(m => m.bereich === 'deko').length
  + (planung.value?.dekokonzept?.trim() ? 1 : 0)
  + (planung.value?.raumplan?.elemente?.length ? 1 : 0))
watch(
  () => [hf.geladen.value, gestaltung.value] as const,
  async ([geladen, zahl], vorher) => {
    if (!geladen || !zahl || aufbauAngelegt || planung.value?.status !== 'aktiv') return
    if (hf.schichten.value.some(istAufbau)) return
    // nur wenn etwas dazukommt oder beim ersten Laden
    if (vorher && vorher[0] && vorher[1] >= zahl) return
    aufbauAngelegt = true
    await hf.schichtAnlegen({ titel: 'Aufbau', vorlage: AUFBAU_VORLAGE, beschreibung: null })
  },
)

// ---------- Freie ToDos: schnell notieren, landen im Eingangskorb (Reiter Bereiche) ----------
const schnell = ref('')
async function schnellNotieren() {
  const titel = schnell.value.trim()
  if (!titel) return
  schnell.value = ''
  if (await pl.punktAnlegen({ bereich: EINGANG, art: 'aufgabe', titel })) {
    zeige(reiter.value === 'bereiche' ? 'Notiert – liegt oben im Eingangskorb.' : 'Notiert – liegt unter Bereiche im Eingangskorb.')
  }
}
function zumKorb() {
  reiter.value = 'bereiche'
  nextTick(() => document.getElementById('eingangskorb')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

// ---------- Reiter ----------
const reiter = ref('bereiche')
/** zum Anfang des Reiters (die Leiste selbst läuft am Handy mit, deshalb zählt das Element davor) */
function zumReiterAnfang(nurHoch: boolean) {
  const unten = document.querySelector('.pb__reiter')?.previousElementSibling?.getBoundingClientRect().bottom ?? 0
  if (nurHoch && unten >= 0) return
  const ruhig = nurHoch || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollBy({ top: unten + 8, behavior: ruhig ? 'instant' : 'smooth' })
}
provide(PLANUNG_REITER_KEY, async (r: string) => {
  // aus einer Karte heraus: erst die Karte zu (Zurück im Verlauf), dann umschalten
  if (offenerPunkt.value) {
    offenerPunkt.value = null
    await new Promise<void>((fertig) => {
      const halt = watch(() => route.query.punkt, p => !p && ende())
      const notfalls = setTimeout(() => ende(), 1000)
      function ende() {
        halt()
        clearTimeout(notfalls)
        fertig()
      }
    })
  }
  reiter.value = r
  await nextTick()
  zumReiterAnfang(false)
})
// weiter unten umgeschaltet: neuer Reiter fängt oben an
watch(reiter, () => zumReiterAnfang(true), { flush: 'post' })
const offenePunkte = computed(() => punkte.value.filter(p => punktSichtbar(p, punkte.value) && !punktErledigt(p, pl.material.value)))
// Nachbesprechung: ab dem Tag der Veranstaltung (oder wenn sie schon angelegt ist)
const nachPunkte = computed(() => punkte.value.filter(p => p.bereich === 'nachbesprechung'))
const istVorbei = computed(() => !!pl.datum.value && pl.datum.value <= heuteIso())
const reiterListe = computed(() => [
  { key: 'bereiche', text: 'Bereiche' },
  { key: 'dran', text: 'Meine Tasks', anzahl: meineOffen.value.length || undefined },
  { key: 'treffen', text: 'Treffen', anzahl: tr.naechstes.value?.to.length || undefined },
  { key: 'programm', text: 'Programmplan' },
  { key: 'ablauf', text: 'Ablaufplan' },
  { key: 'helfende', text: 'Aufgaben vor Ort', anzahl: hf.anzahl.value || undefined },
  { key: 'material', text: 'Material', anzahl: pl.material.value.length || undefined },
  { key: 'logistik', text: 'Logistik', anzahl: listen.fahrten.liste.value.length || undefined },
  { key: 'raumplan', text: 'Raumplan' },
  { key: 'notizen', text: 'Notizen' },
  ...(istVorbei.value || nachPunkte.value.length ? [{ key: 'nachbesprechung', text: 'Nachbesprechung' }] : []),
])
async function nachbesprechungStarten() {
  await pl.nachbesprechungStarten()
  zeige('Schema F für die Nachbesprechung steht. Danke fürs Machen! 💜')
}

// ---------- Bereiche auf/zu, Sprung aus der Wimpelkette ----------
const offen = reactive<Record<string, boolean>>({})
async function zuBereich(b: PlanungBereich) {
  reiter.value = 'bereiche'
  offen[b] = true
  await nextTick()
  document.getElementById(`bereich-${b}`)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
}

// ---------- Karte öffnen ----------
// Öffnen ist ein eigener Schritt im Verlauf: Zurück (am iPhone vom Rand wischen, Android-Taste) schließt
// die Karte, statt die Planung zu verlassen.
let schliesst = false
const offenerPunkt = computed<number | null>({
  get: () => (route.query.punkt ? Number(route.query.punkt) : null),
  set: (wert) => {
    const { punkt: vorher, ...rest } = route.query
    if (wert) {
      const ziel = { query: { ...rest, punkt: String(wert) }, state: { karte: true } }
      if (vorher) router.replace(ziel)
      else router.push(ziel)
    }
    else if (vorher && !schliesst) {
      if (window.history.state?.karte) {
        schliesst = true
        router.back()
      }
      else router.replace({ query: rest })
    }
  },
})
watch(() => route.query.punkt, () => (schliesst = false))

// ---------- Meine Tasks: nur was mir zugewiesen und noch offen ist ----------
const meineOffen = computed(() => offenePunkte.value.filter(p => !!ich.value && zustaendigeIds(p).includes(ich.value.id)))
const dranGruppen = computed(() => {
  const heute = heuteIso()
  const liste = meineOffen.value
    .map(p => ({ p, f: faelligAm(p, pl.datum.value) }))
    .sort((a, b) => (a.f ?? '9999').localeCompare(b.f ?? '9999'))
  const gruppen: { titel: string, punkte: PlanungPunkt[], rot?: boolean }[] = [
    { titel: 'Überfällig', punkte: liste.filter(x => x.f && x.f < heute).map(x => x.p), rot: true },
    { titel: 'Diese Woche', punkte: liste.filter(x => x.f && x.f >= heute && tageBis(x.f) <= 7).map(x => x.p) },
    { titel: 'Die nächsten Wochen', punkte: liste.filter(x => x.f && tageBis(x.f) > 7 && tageBis(x.f) <= 35).map(x => x.p) },
    { titel: 'Später', punkte: liste.filter(x => x.f && tageBis(x.f) > 35).map(x => x.p) },
    { titel: 'Ohne Datum', punkte: liste.filter(x => !x.f).map(x => x.p) },
  ]
  return gruppen.filter(g => g.punkte.length)
})
const ohneZustaendige = computed(() => offenePunkte.value.filter(p => p.art === 'aufgabe' && !zustaendigeIds(p).length).length)

// ---------- Planung bearbeiten ----------
const bearbeiten = reactive({ offen: false, titel: '', datum: '' })
function bearbeitenStarten() {
  Object.assign(bearbeiten, { offen: true, titel: planung.value?.titel ?? '', datum: planung.value?.datum ?? '' })
}
async function bearbeitenSpeichern() {
  if (!bearbeiten.titel.trim()) return fehler({ statusMessage: 'Wie heißt die Veranstaltung?' })
  await pl.planungAendern({ titel: bearbeiten.titel.trim(), datum: bearbeiten.datum || null })
  bearbeiten.offen = false
}
async function abschliessen() {
  const fertig = planung.value?.status === 'abgeschlossen'
  if (!fertig && !window.confirm('Planung abschließen? Sie wandert in „Abgeschlossen“ und bleibt als Vorlage erhalten. Die Namen aus Terminumfragen und Helfer*innen-Plan werden in der Nacht gelöscht.')) return
  await pl.planungAendern({ status: fertig ? 'aktiv' : 'abgeschlossen' })
  zeige(fertig ? 'Wieder aktiv.' : 'Abgeschlossen. Danke an alle! 💜')
}

// Notizen
const notiz = ref<string | null>(null)
watch(planung, (p) => {
  if (p && notiz.value === null) notiz.value = p.notiz ?? ''
})
const notizGeaendert = computed(() => (notiz.value ?? '') !== (planung.value?.notiz ?? ''))
async function notizSpeichern() {
  await pl.planungAendern({ notiz: notiz.value?.trim() || null })
  zeige('Notizen gespeichert.')
}

const terminInfo = computed(() => (typeof planung.value?.termin === 'object' ? planung.value?.termin : null))
const datumText = computed(() => (planung.value?.datum ? datumAusgeschrieben(`${planung.value.datum}T12:00:00Z`) : 'Datum steht noch nicht fest'))
</script>

<template>
  <div class="pb">
    <p v-if="laedt" class="vh-leer">Wird geladen …</p>
    <div v-else-if="nichtGefunden || !planung" class="vh-karte vh-leer">
      Diese Planung gibt es nicht (mehr). <NuxtLink to="/vereinsheim/termine">Zu den Terminen</NuxtLink>
    </div>
    <template v-else>
      <VereinsheimKopf :titel="planung.titel" :zurueck="{ to: '/vereinsheim/termine', text: 'Termine' }">
        <template #meta>
          <span>Planung · {{ datumText }}</span>
        </template>
        <BasisKnopf v-if="terminInfo" :to="`/vereinsheim/termine/${terminInfo.id}`" variante="hell" groesse="klein">Termin bearbeiten</BasisKnopf>
        <BasisKnopf v-else variante="hell" groesse="klein" @click="bearbeitenStarten">Bearbeiten</BasisKnopf>
        <BasisKnopf variante="hell" groesse="klein" @click="abschliessen">{{ planung.status === 'abgeschlossen' ? 'Wieder öffnen' : 'Abschließen' }}</BasisKnopf>
      </VereinsheimKopf>

      <form v-if="bearbeiten.offen" class="vh-karte pb__bearbeiten" @submit.prevent="bearbeitenSpeichern">
        <BasisFeld v-model="bearbeiten.titel" label="Veranstaltung" name="titel" required :maxlength="160" />
        <BasisFeld v-model="bearbeiten.datum" label="Datum" name="datum" type="date" hinweis="Fristen „x Wochen vorher“ wandern mit" />
        <div class="pb__knoepfe">
          <BasisKnopf type="submit" groesse="klein">Speichern</BasisKnopf>
          <button type="button" class="vh-aktion" @click="bearbeiten.offen = false">Abbrechen</button>
        </div>
      </form>

      <section class="vh-karte pb__fortschritt" aria-label="Fortschritt">
        <div class="pb__zaehler">
          <p class="pb__countdown handschrift">{{ countdownText(planung.datum) }}</p>
          <p class="pb__summe">
            <strong>{{ stand.erledigt }}</strong> von {{ stand.gesamt }} erledigt
            <span v-if="stand.ueberfaellig" class="pb__rot"> · {{ stand.ueberfaellig }} überfällig</span>
            <span v-if="ohneZustaendige"> · {{ ohneZustaendige }} ohne Zuständige</span>
            <template v-if="stand.unsortiert"> · <button type="button" class="pb__unsortiert" @click="zumKorb">{{ stand.unsortiert }} unsortiert</button></template>
          </p>
        </div>
        <VereinsheimPlanungWimpelkette :stand="stand" @bereich="zuBereich" />
        <button v-if="tr.naechstes.value" type="button" class="pb__treffen" @click="reiter = 'treffen'">
          <span aria-hidden="true">🗓</span>
          <template v-if="tr.naechstes.value.beginn">
            Nächstes Treffen: <strong>{{ wochentagKurz(tr.naechstes.value.beginn) }} {{ tagMonat(tr.naechstes.value.beginn) }}., {{ uhrzeit(tr.naechstes.value.beginn) }} Uhr</strong><template v-if="tr.naechstes.value.ort"> · {{ tr.naechstes.value.ort }}</template>
          </template>
          <template v-else>
            Terminumfrage fürs nächste Treffen läuft · {{ tr.naechstes.value.stimmen.length }} {{ tr.naechstes.value.stimmen.length === 1 ? 'Antwort' : 'Antworten' }}
          </template>
          <span v-if="tr.naechstes.value.to.length" class="pb__treffen-to"> · {{ tr.naechstes.value.to.length }} TO-{{ tr.naechstes.value.to.length === 1 ? 'Punkt' : 'Punkte' }}</span>
        </button>
        <button v-else-if="tr.geladen.value && !istVorbei" type="button" class="pb__treffen pb__treffen--leer" @click="reiter = 'treffen'">
          🗓 Noch kein Orga-Treffen geplant – Termin finden ›
        </button>
        <button v-if="istVorbei && !nachPunkte.length" type="button" class="pb__treffen pb__treffen--nach" @click="reiter = 'nachbesprechung'">
          🎉 Geschafft! Zeit für die Nachbesprechung ›
        </button>
      </section>

      <form v-if="planung.status === 'aktiv'" class="pb__notiz" @submit.prevent="schnellNotieren">
        <label class="nur-screenreader" for="pb-notiz">Freies ToDo notieren</label>
        <input id="pb-notiz" v-model="schnell" type="text" maxlength="200" placeholder="+ Schnell notieren …" enterkeyhint="done" autocomplete="off">
        <BasisKnopf type="submit" groesse="klein" :disabled="!schnell.trim()">Notieren</BasisKnopf>
      </form>

      <!-- deckende Unterlage: die Leiste blendet am Rand aus, dahinter soll nichts durchscheinen -->
      <div class="pb__reiter">
        <VereinsheimReiter v-model="reiter" :reiter="reiterListe" class="pb__reiterleiste" />
      </div>

      <div v-if="reiter === 'bereiche'" class="pb__bereiche">
        <VereinsheimPlanungEingang @oeffnen="offenerPunkt = $event" />
        <VereinsheimPlanungBereich
          v-for="b in PLANUNG_BEREICHE"
          :key="b.schluessel"
          :bereich="b.schluessel"
          :offen="!!offen[b.schluessel]"
          @umschalten="offen[b.schluessel] = !offen[b.schluessel]"
          @oeffnen="offenerPunkt = $event"
        />
      </div>

      <div v-else-if="reiter === 'dran'" class="pb__dran">
        <p v-if="!dranGruppen.length" class="vh-karte vh-leer">Bei dir ist gerade nichts offen. 🎉 Übernimm eine Aufgabe in den Bereichen mit „Ich übernehm das ✋“, dann steht sie hier.</p>
        <section v-for="g in dranGruppen" :key="g.titel" class="pb__gruppe">
          <h2 class="pb__gruppentitel" :class="{ 'pb__rot': g.rot }">{{ g.titel }} <span>{{ g.punkte.length }}</span></h2>
          <ul class="pb__liste">
            <li v-for="p in g.punkte" :key="p.id">
              <VereinsheimPlanungAufgabe :punkt="p" mit-bereich @oeffnen="offenerPunkt = p.id" />
            </li>
          </ul>
        </section>
      </div>

      <VereinsheimPlanungTreffen v-else-if="reiter === 'treffen'" :tr="tr" />

      <VereinsheimPlanungHelfende v-else-if="reiter === 'helfende'" :hf="hf" />
      <VereinsheimPlanungProgramm v-else-if="reiter === 'programm'" />
      <VereinsheimPlanungAblauf v-else-if="reiter === 'ablauf'" />
      <VereinsheimPlanungLogistik v-else-if="reiter === 'logistik'" />
      <VereinsheimPlanungRaumplan v-else-if="reiter === 'raumplan'" />

      <div v-else-if="reiter === 'nachbesprechung'" class="pb__bereiche">
        <div v-if="!nachPunkte.length" class="vh-karte pb__nach">
          <h2 class="pb__nach-titel">Wie war’s?</h2>
          <p>
            Schema F für die Nachbesprechung: Was lief gut, was machen wir anders, Zahlen und Geld,
            Danke sagen, abrechnen – zum Ausfüllen gemeinsam im nächsten Plenum.
          </p>
          <BasisKnopf groesse="klein" @click="nachbesprechungStarten">Nachbesprechung starten</BasisKnopf>
        </div>
        <VereinsheimPlanungBereich
          v-else
          bereich="nachbesprechung"
          :offen="true"
          @umschalten="() => {}"
          @oeffnen="offenerPunkt = $event"
        />
      </div>

      <div v-else-if="reiter === 'material'" class="vh-karte">
        <VereinsheimPlanungMaterialListe />
      </div>

      <div v-else class="vh-karte pb__notizen">
        <VereinsheimMarkdownFeld v-model="notiz" label="Notizen zur Veranstaltung" hinweis="Absprachen, Ideen, Links – alles, was keine Aufgabe ist." />
        <BasisKnopf groesse="klein" :disabled="!notizGeaendert" @click="notizSpeichern">Speichern</BasisKnopf>
      </div>

      <VereinsheimPlanungPunktDialog v-if="offenerPunkt" :punkt-id="offenerPunkt" @zu="offenerPunkt = null" />
    </template>
  </div>
</template>

<style scoped>
/* minmax(0, …): sonst drückt die Reiterleiste die Seite in Safari auf ihre volle Länge auf */
.pb {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--abstand-m);
}

.pb__notiz {
  display: flex;
  gap: var(--abstand-xs);
}

.pb__notiz input {
  flex: 1;
  min-width: 0;
  padding: 0.6rem 0.85rem;
  border: 1px dashed var(--vh-rand-stark);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-s);
}

.pb__notiz input:focus {
  border-style: solid;
  border-color: var(--farbe-lila);
}

.pb__unsortiert {
  padding: 0;
  border: 0;
  background: none;
  color: var(--farbe-orange-text);
  font: inherit;
  font-weight: var(--gewicht-text-fett);
  text-decoration: underline;
  cursor: pointer;
}

.pb__reiter {
  justify-self: start;
  max-width: 100%;
  border-radius: 999px;
}

.pb__reiterleiste {
  max-width: 100%;
  margin-bottom: 0;
}

@media (max-width: 40rem) {
  .pb :deep(.vh-kopf__aktionen) {
    margin-left: 0;
  }

  .pb :deep(.vh-kopf__aktionen .knopf) {
    padding-inline: 0.9rem;
  }

  /* kompakter Kopf: die Aufgaben sollen schnell zu sehen sein */
  .pb > :deep(.vh-kopf) {
    padding-block: var(--abstand-s) var(--abstand-m);
  }

  .pb__notiz input {
    min-height: 2.75rem;
  }

  /* Reiter laufen beim Scrollen mit */
  .pb__reiter {
    position: sticky;
    top: 0.5rem;
    z-index: 15;
    background: var(--farbe-weiss);
    box-shadow: var(--vh-schatten);
  }
}

.pb > :deep(.vh-kopf) {
  margin-bottom: 0;
}


.pb__bearbeiten {
  display: grid;
  grid-template-columns: 2fr 1fr;
  align-items: end;
  gap: var(--abstand-s);
}

@media (max-width: 40rem) {
  .pb__bearbeiten {
    grid-template-columns: 1fr;
  }
}

.pb__knoepfe {
  display: flex;
  gap: 1rem;
  align-items: center;
}

.pb__fortschritt {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--abstand-s);
  overflow: hidden;
}

.pb__zaehler {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.25rem 1rem;
}

.pb__countdown {
  margin: 0;
  font-size: var(--groesse-hand-xl);
  line-height: 1;
  color: var(--farbe-lila);
}

.pb__summe {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.pb__rot {
  color: #a1260d;
  font-weight: var(--gewicht-text-mittel);
}

.pb__treffen {
  justify-self: start;
  padding: 0.45rem 0.8rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.5rem;
  background: color-mix(in srgb, var(--farbe-flieder) 10%, #fff);
  color: inherit;
  font: inherit;
  font-size: var(--groesse-s);
  text-align: left;
  cursor: pointer;
}

.pb__treffen--leer {
  color: var(--vh-gedaempft);
}

.pb__treffen--nach {
  background: color-mix(in srgb, var(--farbe-gelb) 45%, #fff);
}

.pb__treffen-to {
  color: var(--vh-gedaempft);
}

.pb__nach {
  display: grid;
  justify-items: start;
  gap: var(--abstand-s);
}

.pb__nach p {
  margin: 0;
  max-width: 40rem;
  line-height: 1.6;
}

.pb__nach-titel {
  margin: 0;
  font-family: var(--schrift-text);
  font-size: var(--groesse-l);
  font-weight: var(--gewicht-text-fett);
  text-transform: none;
}

.pb__bereiche,
.pb__dran {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--abstand-s);
}

.pb__gruppentitel {
  margin: 0 0 0.5rem;
  font-family: var(--schrift-text);
  font-size: var(--groesse-s);
  font-weight: var(--gewicht-text-fett);
  color: var(--farbe-lila);
}

.pb__gruppentitel span {
  font-weight: var(--gewicht-text-normal);
  color: var(--vh-gedaempft);
}

.pb__liste {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pb__notizen {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--abstand-s);
  justify-items: start;
}

.pb__notizen > :first-child {
  width: 100%;
}

/* Ablaufplan und Raumplan drucken: nur den Reiter selbst */
@media print {
  .pb__fortschritt,
  .pb__notiz,
  .pb__reiter {
    display: none;
  }
}
</style>
