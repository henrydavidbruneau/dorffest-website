<script setup lang="ts">
// Einlass am Abend (fürs iPad): Namen suchen, antippen, wie viele gekommen sind.
// Freie Plätze (nie vergeben + nicht Erschienene) landen auf dem Stapel und lassen sich
// beim Nacheinlass vergeben. Mehrere Geräte gleichzeitig: Stand liegt in Directus
// (`anmeldungen.erschienen`, `nacheinlass`) und wird alle paar Sekunden abgeglichen.
definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })
useSeoMeta({ title: 'Einlass · Vereinsheim', robots: 'noindex, nofollow' })

interface Anmeldung { id: number, status: string, name: string, personen: number, erschienen: number | null, date_created: string }
interface Nacheinlass { id: number, runde: string | null, personen: number, date_created: string }
interface Termin { id: number, slug: string, titel: string, beginn: string | null, ende: string | null, plaetze: number | null, wiederholung?: string | null, wiederholung_bis?: string | null }

const ABGLEICH_MS = 5000

const route = useRoute()
const id = Number(route.params.id)
const { zeige, fehler } = useVereinsheimMeldung()

// Fehlen `anmeldungen.erschienen` oder `nacheinlass` noch in Directus (Setup-Skript nicht gelaufen),
// zeigt die Seite trotzdem alle Namen und sagt, was fehlt – abhaken geht erst danach.
const schemaFehlt = ref(false)
const { data, refresh, error } = useAsyncData(`vh-einlass-${id}`, async () => {
  const filter = { termin: { _eq: id }, status: { _eq: 'angemeldet' } }
  const [termin, einlass] = await Promise.all([
    vh.eins<Termin>('termine', id, { fields: 'id,slug,titel,beginn,ende,plaetze,wiederholung,wiederholung_bis' }),
    Promise.all([
      vh.liste<Anmeldung>('anmeldungen', { fields: 'id,status,name,personen,erschienen,date_created', filter }),
      vh.liste<Nacheinlass>('nacheinlass', { fields: 'id,runde,personen,date_created', filter: { termin: { _eq: id } }, sort: 'date_created' }),
    ]).catch(() => null),
  ])
  schemaFehlt.value = !einlass
  if (einlass) return { termin, anmeldungen: einlass[0], nacheinlass: einlass[1] }
  const anmeldungen = await vh.liste<Omit<Anmeldung, 'erschienen'>>('anmeldungen', { fields: 'id,status,name,personen,date_created', filter })
  return { termin, anmeldungen: anmeldungen.map(a => ({ ...a, erschienen: null })), nacheinlass: [] as Nacheinlass[] }
}, { server: false })

// Regelmäßige Termine: nur die Anmeldungen fürs nächste Treffen (wie unter „Anmeldungen“)
const regelmaessig = computed(() => !!data.value?.termin.wiederholung && data.value.termin.wiederholung !== 'aus')
const runde = computed(() => (data.value ? (regelmaessig.value ? naechstesVorkommen(data.value.termin)?.beginn : data.value.termin.beginn) ?? null : null))
const inRunde = (zeit: string) => !regelmaessig.value || (data.value ? vorkommenFuer(data.value.termin, Date.parse(zeit))?.beginn : '') === runde.value
const gleicheRunde = (r: string | null) => !regelmaessig.value || (!!r && !!runde.value && Date.parse(r) === Date.parse(runde.value))

// Antippen sofort zeigen, auch wenn der Abgleich dazwischenfunkt
const ausstehend = reactive(new Map<number, number | null>())
const erschienen = (a: Anmeldung) => (ausstehend.has(a.id) ? ausstehend.get(a.id) as number | null : a.erschienen)

const anmeldungen = computed(() => (data.value?.anmeldungen ?? [])
  .filter(a => inRunde(a.date_created))
  .sort((a, b) => a.name.localeCompare(b.name, 'de')))
const nacheinlass = computed(() => (data.value?.nacheinlass ?? []).filter(n => gleicheRunde(n.runde)))

const angemeldetPersonen = computed(() => anmeldungen.value.reduce((s, a) => s + a.personen, 0))
const abgehakt = computed(() => anmeldungen.value.filter(a => erschienen(a) !== null))
const offen = computed(() => anmeldungen.value.filter(a => erschienen(a) === null))
const daPersonen = computed(() => anmeldungen.value.reduce((s, a) => s + (erschienen(a) ?? 0), 0))
const plaetze = computed(() => data.value?.termin.plaetze ?? null)

// Stapel: nie vergebene Plätze + Plätze von nicht Erschienenen − schon nachgelassen
const nieVergeben = computed(() => (plaetze.value ? Math.max(0, plaetze.value - angemeldetPersonen.value) : 0))
const nichtGekommen = computed(() => abgehakt.value.reduce((s, a) => s + Math.max(0, a.personen - (erschienen(a) ?? 0)), 0))
const vergeben = computed(() => nacheinlass.value.reduce((s, n) => s + n.personen, 0))
const frei = computed(() => nieVergeben.value + nichtGekommen.value - vergeben.value)

// Suche + Filter
const suche = ref('')
const filter = ref<'alle' | 'offen' | 'da'>('offen')
const normal = (s: string) => s.toLocaleLowerCase('de').normalize('NFD').replace(/\p{Diacritic}/gu, '')
const liste = computed(() => {
  const q = normal(suche.value.trim())
  return anmeldungen.value.filter((a) => {
    if (q && !normal(a.name).includes(q)) return false
    // Beim Suchen immer alle zeigen, sonst nach Filter
    if (q || filter.value === 'alle') return true
    return filter.value === 'offen' ? erschienen(a) === null : erschienen(a) !== null
  })
})

async function setzen(a: Anmeldung, wert: number | null) {
  ausstehend.set(a.id, wert)
  try {
    await vh.aendern('anmeldungen', a.id, { erschienen: wert })
    a.erschienen = wert
    if (wert !== null && suche.value) suche.value = ''
  }
  catch (e) {
    fehler(e)
  }
  ausstehend.delete(a.id)
}

const arbeitet = ref(false)
async function platzVergeben() {
  arbeitet.value = true
  try {
    await vh.anlegen('nacheinlass', { termin: id, runde: runde.value, personen: 1 })
    await refresh()
    zeige('Platz vergeben – viel Spaß!')
  }
  catch (e) {
    fehler(e)
  }
  arbeitet.value = false
}

async function vergabeZuruecknehmen() {
  const letzte = nacheinlass.value.at(-1)
  if (!letzte) return
  arbeitet.value = true
  try {
    await vh.loeschen('nacheinlass', letzte.id)
    await refresh()
    zeige('Zurückgenommen – der Platz liegt wieder auf dem Stapel.')
  }
  catch (e) {
    fehler(e)
  }
  arbeitet.value = false
}

async function einlassSchliessen() {
  const rest = offen.value
  if (!rest.length) return
  const personen = rest.reduce((s, a) => s + a.personen, 0)
  if (!window.confirm(`${rest.length} Anmeldungen (${personen} Personen) sind noch nicht da. Als „nicht gekommen“ markieren? Ihre Plätze kommen auf den Stapel.`)) return
  arbeitet.value = true
  try {
    rest.forEach(a => ausstehend.set(a.id, 0))
    await Promise.all(rest.map(a => vh.aendern('anmeldungen', a.id, { erschienen: 0 })))
    await refresh()
    zeige(`${personen} Plätze sind auf dem Stapel.`)
  }
  catch (e) {
    fehler(e)
    await refresh()
  }
  rest.forEach(a => ausstehend.delete(a.id))
  arbeitet.value = false
}

// Abgleich mit den anderen Geräten
let takt: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  takt = setInterval(() => {
    if (document.visibilityState === 'visible' && !ausstehend.size && !arbeitet.value) refresh()
  }, ABGLEICH_MS)
})
onBeforeUnmount(() => clearInterval(takt))

const zustand = (a: Anmeldung) => {
  const e = erschienen(a)
  if (e === null) return 'offen'
  if (e === 0) return 'weg'
  return e < a.personen ? 'teils' : 'da'
}
</script>

<template>
  <div class="ein">
    <VereinsheimKopf :titel="data?.termin.titel ?? 'Einlass'" :zusatz="`Einlass${runde ? ` · ${datumAusgeschrieben(runde)}` : ''}`" :zurueck="{ to: `/vereinsheim/termine/${id}/anmeldungen`, text: 'Zu den Anmeldungen' }" />

    <div class="ein__leiste">
      <section class="ein__stapel" aria-labelledby="stapel-titel">
        <div class="ein__stapel-zahl">
          <h2 id="stapel-titel">Frei für den Nacheinlass</h2>
          <p class="ein__frei" aria-live="polite"><strong>{{ frei }}</strong> {{ frei === 1 ? 'Platz' : 'Plätze' }}</p>
          <p class="ein__herkunft">
            <template v-if="plaetze">{{ nieVergeben }} nie vergeben · </template>{{ nichtGekommen }} nicht gekommen<template v-if="vergeben"> · {{ vergeben }} schon vergeben</template>
          </p>
        </div>
        <div class="ein__stapel-knoepfe">
          <button type="button" class="ein__vergeben" :disabled="arbeitet || schemaFehlt || frei <= 0" @click="platzVergeben">Platz vergeben −1</button>
          <button v-if="vergeben" type="button" class="ein__zurueck" :disabled="arbeitet" @click="vergabeZuruecknehmen">letzte Vergabe zurücknehmen</button>
        </div>
      </section>

      <div class="ein__suche">
        <label class="nur-screenreader" for="ein-suche">Name suchen</label>
        <input id="ein-suche" v-model="suche" type="search" placeholder="Name suchen …" autocomplete="off" autocorrect="off" spellcheck="false">
        <div class="ein__filter" role="group" aria-label="Anzeigen">
          <button type="button" :aria-pressed="filter === 'offen'" @click="filter = 'offen'">Noch nicht da · {{ offen.length }}</button>
          <button type="button" :aria-pressed="filter === 'da'" @click="filter = 'da'">Abgehakt · {{ abgehakt.length }}</button>
          <button type="button" :aria-pressed="filter === 'alle'" @click="filter = 'alle'">Alle · {{ anmeldungen.length }}</button>
        </div>
      </div>
    </div>

    <p v-if="error" class="ein__warnung" role="alert">Die Anmeldungen ließen sich nicht laden: {{ error.message }}</p>
    <p v-else-if="schemaFehlt" class="ein__warnung" role="alert">
      Directus kennt das Abhaken noch nicht (Feld <code>anmeldungen.erschienen</code> bzw. Sammlung <code>nacheinlass</code> fehlt).
      Bitte einmal <code>node scripts/directus-setup.mjs</code> ausführen – bis dahin sind die Namen zu sehen, aber nicht abzuhaken.
    </p>

    <p class="ein__stand">
      <strong>{{ daPersonen }} da</strong> von {{ angemeldetPersonen }} Angemeldeten<template v-if="vergeben"> · + {{ vergeben }} Nacheinlass</template><template v-if="plaetze"> · {{ plaetze }} Plätze</template>
    </p>

    <ul v-if="liste.length" class="ein__liste">
      <li v-for="a in liste" :key="a.id" class="ein__person" :class="`ein__person--${zustand(a)}`">
        <div class="ein__name">
          <strong>{{ a.name }}</strong>
          <span>{{ a.personen === 1 ? 'allein' : `${a.personen} Personen (+${a.personen - 1})` }}</span>
        </div>
        <div class="ein__auswahl" role="group" :aria-label="`Wie viele von ${a.name} sind gekommen?`">
          <button v-for="n in a.personen + 1" :key="n" type="button" :aria-pressed="erschienen(a) === n - 1" :class="{ 'ein__alle': n - 1 === a.personen }" :disabled="schemaFehlt" @click="setzen(a, n - 1)">
            {{ n - 1 === a.personen ? `✓ ${n - 1}` : n - 1 }}
          </button>
          <button v-if="erschienen(a) !== null" type="button" class="ein__reset" :aria-label="`${a.name} wieder auf „noch nicht da“`" @click="setzen(a, null)">↺</button>
        </div>
      </li>
    </ul>
    <p v-else-if="suche" class="ein__leer">Niemand mit „{{ suche }}“ angemeldet. Spontan da? Dann über den Stapel oben einlassen.</p>
    <p v-else-if="filter === 'offen' && anmeldungen.length" class="ein__leer">Alle abgehakt! 🎉</p>
    <p v-else-if="data" class="ein__leer">Hier ist gerade niemand.</p>

    <div v-if="offen.length" class="ein__schluss">
      <button type="button" :disabled="arbeitet || schemaFehlt" @click="einlassSchliessen">Einlass schließen: {{ offen.length }} noch nicht da → nicht gekommen</button>
      <p>Ihre Plätze kommen auf den Stapel. Wer doch noch kommt, lässt sich jederzeit wieder abhaken.</p>
    </div>
  </div>
</template>

<style scoped>
.ein {
  max-width: 62rem;
  margin-inline: auto;
}

/* Stapel + Suche bleiben beim Scrollen oben */
.ein__leiste {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: var(--abstand-s);
  padding: var(--abstand-s) 0;
  background: var(--farbe-creme);
}

.ein__stapel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--abstand-s) var(--abstand-m);
  padding: var(--abstand-s) var(--abstand-m);
  border-radius: var(--vh-radius);
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
  box-shadow: var(--vh-schatten);
}

.ein__stapel h2 {
  margin: 0;
  font-family: var(--schrift-text);
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--farbe-pfirsich);
}

.ein__frei {
  margin: 0;
  font-size: var(--groesse-m);
}

.ein__frei strong {
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  font-size: 3rem;
  line-height: 1;
}

.ein__herkunft {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--farbe-pfirsich);
}

.ein__stapel-knoepfe {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.4rem;
}

.ein__vergeben {
  min-height: 3.25rem;
  padding: 0 1.5rem;
  border: 0;
  border-radius: 999px;
  background: var(--farbe-gelb);
  color: var(--farbe-schwarz);
  font: inherit;
  font-size: var(--groesse-m);
  font-weight: 700;
  cursor: pointer;
}

.ein__vergeben:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ein__zurueck {
  padding: 0.3rem 0;
  border: 0;
  background: none;
  color: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-xs);
  text-decoration: underline;
  cursor: pointer;
}

.ein__suche {
  display: flex;
  flex-wrap: wrap;
  gap: var(--abstand-xs);
}

.ein__suche input {
  flex: 1 1 16rem;
  min-width: 0;
  box-sizing: border-box;
  max-width: 100%;
  appearance: none;
  min-height: 3.25rem;
  padding: 0 1rem;
  border: 2px solid var(--vh-rand-stark);
  border-radius: var(--vh-radius);
  background: var(--farbe-weiss);
  font: inherit;
  font-size: 1.25rem;
}

.ein__filter {
  display: flex;
  gap: 0.35rem;
}

.ein__filter button {
  min-height: 3.25rem;
  padding: 0 0.9rem;
  border: 1px solid var(--vh-rand-stark);
  border-radius: var(--vh-radius);
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-s);
  cursor: pointer;
}

.ein__filter button[aria-pressed='true'] {
  border-color: var(--farbe-lila);
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.ein__warnung {
  margin: var(--abstand-s) 0 0;
  padding: var(--abstand-s) var(--abstand-m);
  border: 2px solid #a1260d;
  border-radius: var(--vh-radius);
  background: #fff3f0;
  color: #a1260d;
}

.ein__stand {
  margin: var(--abstand-xs) 0 var(--abstand-s);
  font-size: var(--groesse-s);
  color: var(--vh-gedaempft);
}

.ein__stand strong {
  color: var(--farbe-schwarz);
}

.ein__liste {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.ein__person {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--abstand-xs) var(--abstand-m);
  padding: 0.75rem var(--abstand-m);
  border: 1px solid var(--vh-rand);
  border-left: 6px solid var(--vh-rand-stark);
  border-radius: var(--vh-radius);
  background: var(--farbe-weiss);
}

.ein__person--da {
  border-left-color: #2e7d32;
  background: #f1f8f1;
}

.ein__person--teils {
  border-left-color: var(--farbe-orange);
  background: #fff6ec;
}

.ein__person--weg {
  border-left-color: #999;
  background: #f4f2ef;
}

.ein__person--weg .ein__name strong {
  color: #777;
  text-decoration: line-through;
}

.ein__name {
  display: flex;
  flex-direction: column;
}

.ein__name strong {
  font-size: 1.25rem;
}

.ein__name span {
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.ein__auswahl {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.ein__auswahl button {
  min-width: 3.25rem;
  min-height: 3.25rem;
  padding: 0 0.75rem;
  border: 1px solid var(--vh-rand-stark);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: 1.2rem;
  cursor: pointer;
}

.ein__auswahl .ein__alle {
  font-weight: 700;
}

.ein__auswahl button[aria-pressed='true'] {
  border-color: var(--farbe-lila);
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.ein__auswahl .ein__reset {
  border-style: dashed;
  color: var(--vh-gedaempft);
}

.ein__leer {
  padding: var(--abstand-l) 0;
  font-size: var(--groesse-m);
  text-align: center;
}

.ein__schluss {
  margin-top: var(--abstand-xl);
  text-align: center;
}

.ein__schluss button {
  min-height: 3.25rem;
  padding: 0 1.5rem;
  border: 2px solid #a1260d;
  border-radius: 999px;
  background: var(--farbe-weiss);
  color: #a1260d;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.ein__schluss p {
  margin: var(--abstand-xs) 0 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}
</style>
