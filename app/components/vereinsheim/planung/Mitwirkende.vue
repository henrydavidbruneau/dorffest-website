<script setup lang="ts">
// Karte „Mitwirkende anfragen“: Redner*innen, Musik, Kulturacts, sortiert nach dem nächsten Schritt
// (noch anfragen → warten auf Antwort → zugesagt → abgesagt). „✉ Anfragen“ öffnet eine vorgeschriebene
// Mail (über kontakt@…, Vermerk im Verlauf der Aufgabe) und setzt den Status selbst auf „Angefragt“.
// Name, Art und Kontaktdaten ändert man über „Bearbeiten“.
import type { PlanungMitwirkende } from '#shared/types/planung'

const props = defineProps<{ punktId: number }>()
const emit = defineEmits<{ mail: [] }>()

const pl = usePlanungKontext()
const { mitwirkende: mw } = usePlanungListenKontext()
const { ich } = useVereinsheimIch()
const { personen } = usePlanungPersonen()
const { kontakte } = useKontakte()
const { zeige, fehler } = useVereinsheimMeldung()
const id = useId()

const GRUPPEN = [
  { status: null, titel: 'Noch anfragen' },
  { status: 'angefragt', titel: 'Warten auf Antwort' },
  { status: 'zusage', titel: 'Zugesagt' },
  { status: 'absage', titel: 'Abgesagt' },
] as const
const gruppen = computed(() => GRUPPEN
  .map(g => ({ ...g, leute: mw.liste.value.filter(m => (m.status ?? null) === g.status) }))
  .filter(g => g.leute.length))

const artName = (a: string) => MITWIRKENDE_ARTEN.find(x => x.schluessel === a)?.name ?? ''
const imAdressbuch = (name: string) => kontakte.value.find(x => x.name.toLowerCase() === name.trim().toLowerCase()) ?? null
/** steht der Name im Adressbuch, kommen Telefon und Mail von dort */
function ausAdressbuch(name: string) {
  const k = imAdressbuch(name)
  return k ? [k.telefon, k.email].filter(Boolean).join(', ') : ''
}
const mailAus = (k: string | null) => k?.match(/[^\s,;<>]+@[^\s,;<>]+\.[^\s,;<>]+/)?.[0] ?? null
const telAus = (k: string | null) => k?.replace(/[^\s,;]+@[^\s,;]+/g, '').match(/\+?\d[\d\s/()-]{5,}/)?.[0].trim() ?? null

// ---------- Status ----------
/** wer eine Anfrage einträgt, kümmert sich auch darum – außer es steht schon jemand da */
const mitMir = (m: PlanungMitwirkende) => (m.kontaktiert || !ich.value ? {} : { kontaktiert: ich.value.id })
async function statusSetzen(m: PlanungMitwirkende, s: AnfrageStatus) {
  const neu = m.status === s ? null : s
  if (!await mw.aendern(m.id, { status: neu, ...(neu ? mitMir(m) : {}) })) return
  if (neu === 'zusage') zeige(`${m.name} ist dabei! 🎉`)
}
const kontaktiertSetzen = (m: PlanungMitwirkende, e: Event) => mw.aendern(m.id, { kontaktiert: (e.target as HTMLSelectElement).value || null })

// ---------- Mail ----------
const mail = reactive({ fuer: null as number | null, an: '', betreff: '', text: '', sendet: false })
const DU = 'Sag uns gerne kurz Bescheid, ob das passt und was du dafür brauchst.'
const IHR = 'Sagt uns gerne kurz Bescheid, ob das passt und was ihr dafür braucht.'
const BITTE: Record<MitwirkendeArt, string> = {
  rede: `Hättest du Lust, dort eine kurze Rede zu halten?\n\n${DU}`,
  musik: `Hättet ihr Lust, dort Musik zu machen?\n\n${IHR}`,
  kultur: `Hättet ihr Lust, dort aufzutreten?\n\n${IHR}`,
  sonstiges: `Hättest du Lust, dabei zu sein und mitzumachen?\n\n${DU}`,
}
function mailOeffnen(m: PlanungMitwirkende) {
  const fest = pl.planung.value?.titel ?? 'unsere Veranstaltung'
  const datum = pl.datum.value ? ` am ${datumAusgeschrieben(`${pl.datum.value.slice(0, 10)}T12:00:00Z`)}` : ''
  const inhalt = m.status === null
    ? `wir vom Verein „Königsdorf rückt zusammen“ planen${datum} „${fest}“. ${BITTE[m.art] ?? BITTE.sonstiges}`
    : m.status === 'angefragt'
      ? `wir wollten kurz nachfragen: Klappt es${datum} bei „${fest}“?`
      : ''
  Object.assign(mail, {
    fuer: m.id,
    an: mailAus(m.kontaktdaten) ?? '',
    betreff: `${m.status === null ? 'Anfrage: ' : ''}${fest}`,
    text: `Hallo ${imAdressbuch(m.name)?.ansprechperson?.trim() || m.name},\n\n${inhalt}\n\nViele Grüße\n${ich.value?.first_name ?? ''}\nKönigsdorf rückt zusammen e.V.`,
  })
}
async function mailSenden(m: PlanungMitwirkende) {
  if (mail.sendet) return
  mail.sendet = true
  try {
    await $fetch('/api/vereinsheim/planung/mail', { method: 'POST', body: { punkt: props.punktId, an: mail.an, betreff: mail.betreff, text: mail.text } })
    mail.fuer = null
    zeige('Mail ist raus. Antworten kommen ins Kontakt-Postfach.')
    emit('mail')
    if (!m.status) await mw.aendern(m.id, { status: 'angefragt', ...mitMir(m) })
  }
  catch (e) {
    fehler(e)
  }
  mail.sendet = false
}

// ---------- Hinzufügen, bearbeiten ----------
const neu = reactive({ name: '', art: 'rede' as MitwirkendeArt, kontaktdaten: '' })
const feld = ref<HTMLInputElement | null>(null)
function nameGewaehlt() {
  if (!neu.kontaktdaten) neu.kontaktdaten = ausAdressbuch(neu.name)
}
async function hinzufuegen() {
  const name = neu.name.trim()
  if (!name) return
  if (await mw.anlegen({ name, art: neu.art, kontaktdaten: neu.kontaktdaten.trim() || ausAdressbuch(name) || null, kontaktiert: null, status: null })) Object.assign(neu, { name: '', kontaktdaten: '' })
  feld.value?.focus()
}

const bearbeitet = ref<number | null>(null)
const entwurf = reactive({ name: '', art: 'rede' as MitwirkendeArt, kontaktdaten: '' })
function bearbeiten(m: PlanungMitwirkende) {
  mail.fuer = null
  bearbeitet.value = m.id
  Object.assign(entwurf, { name: m.name, art: m.art, kontaktdaten: m.kontaktdaten ?? '' })
}
async function speichern(m: PlanungMitwirkende) {
  if (!entwurf.name.trim()) return
  if (await mw.aendern(m.id, { name: entwurf.name.trim(), art: entwurf.art, kontaktdaten: entwurf.kontaktdaten.trim() || null })) bearbeitet.value = null
}
async function loeschen(m: PlanungMitwirkende) {
  if (window.confirm(`${m.name} aus der Liste nehmen?`)) await mw.loeschen(m.id)
}
</script>

<template>
  <div class="mw">
    <p v-if="mw.gestoert.value" class="mw__klein">Die Liste konnte gerade nicht geladen werden. Bitte lade die Seite neu.</p>
    <template v-else>
      <section v-for="g in gruppen" :key="g.titel" class="mw__gruppe">
        <h3 class="vh-label">{{ g.titel }} · {{ g.leute.length }}</h3>
        <ul class="mw__liste">
          <li v-for="m in g.leute" :key="m.id" class="mw__person" :class="`mw__person--${m.status ?? 'offen'}`">
            <form v-if="bearbeitet === m.id" class="mw__form" @submit.prevent="speichern(m)">
              <input v-model="entwurf.name" maxlength="160" required aria-label="Name">
              <select v-model="entwurf.art" aria-label="Was">
                <option v-for="a in MITWIRKENDE_ARTEN" :key="a.schluessel" :value="a.schluessel">{{ a.name }}</option>
              </select>
              <input v-model="entwurf.kontaktdaten" class="mw__weit" maxlength="300" placeholder="Telefon, Mail" aria-label="Kontaktdaten">
              <span class="mw__knoepfe">
                <BasisKnopf type="submit" groesse="klein">Speichern</BasisKnopf>
                <button type="button" class="vh-aktion" @click="bearbeitet = null">Abbrechen</button>
                <button type="button" class="vh-aktion vh-aktion--gefahr" @click="loeschen(m)">Löschen</button>
              </span>
            </form>
            <template v-else>
              <div class="mw__wer">
                <p class="mw__name"><strong>{{ m.name }}</strong> <span class="mw__art">{{ artName(m.art) }}</span></p>
                <p class="mw__daten">
                  <a v-if="telAus(m.kontaktdaten)" :href="`tel:${telAus(m.kontaktdaten)!.replace(/[^\d+]/g, '')}`">{{ telAus(m.kontaktdaten) }}</a>
                  <span v-if="mailAus(m.kontaktdaten)">{{ mailAus(m.kontaktdaten) }}</span>
                  <span v-else-if="m.kontaktdaten && !telAus(m.kontaktdaten)">{{ m.kontaktdaten }}</span>
                  <button type="button" class="vh-aktion" :aria-label="`${m.name} bearbeiten`" @click="bearbeiten(m)">{{ m.kontaktdaten ? 'Bearbeiten' : '+ Telefon oder Mail' }}</button>
                </p>
                <label v-if="m.status !== 'absage'" class="mw__fragt">
                  {{ m.status ? 'Kontakt hält' : 'Wer fragt an?' }}
                  <select :value="m.kontaktiert ?? ''" @change="kontaktiertSetzen(m, $event)">
                    <option value="">noch offen</option>
                    <option v-for="p in personen" :key="p.id" :value="p.id">{{ p.id === ich?.id ? 'ich' : [p.first_name, p.last_name].filter(Boolean).join(' ') }}</option>
                  </select>
                </label>
              </div>
              <div class="mw__tun">
                <button v-if="mailAus(m.kontaktdaten) && m.status !== 'absage' && mail.fuer !== m.id" type="button" class="mw__mail" :class="{ 'mw__mail--voll': !m.status }" @click="mailOeffnen(m)">✉ {{ !m.status ? 'Anfragen' : m.status === 'angefragt' ? 'Nachhaken' : 'Mail schreiben' }}</button>
                <span class="mw__status" role="group" :aria-label="`${m.name}: Status`">
                  <button v-for="s in ANFRAGE_STATUS" :key="s.schluessel" type="button" :class="`mw__status--${s.schluessel}`" :aria-pressed="m.status === s.schluessel" @click="statusSetzen(m, s.schluessel)">{{ s.name }}</button>
                </span>
              </div>
              <form v-if="mail.fuer === m.id" class="mw__form mw__form--mail" @submit.prevent="mailSenden(m)">
                <input v-model="mail.an" type="email" required aria-label="An">
                <input v-model="mail.betreff" class="mw__weit" required maxlength="200" aria-label="Betreff">
                <textarea v-model="mail.text" v-mitwachsen class="mw__weit" rows="13" required aria-label="Text" />
                <p class="mw__klein mw__weit">Geht über kontakt@… raus, Antworten landen im gemeinsamen Postfach.</p>
                <span class="mw__knoepfe">
                  <BasisKnopf type="submit" groesse="klein" :disabled="mail.sendet">{{ mail.sendet ? 'Sendet …' : 'Abschicken' }}</BasisKnopf>
                  <button type="button" class="vh-aktion" @click="mail.fuer = null">Abbrechen</button>
                </span>
              </form>
            </template>
          </li>
        </ul>
      </section>

      <form class="mw__neu" @submit.prevent="hinzufuegen">
        <h3 class="vh-label">Wen möchten wir dabeihaben?</h3>
        <input ref="feld" v-model="neu.name" maxlength="160" :list="`${id}-kontakte`" autocomplete="off" aria-label="Name" placeholder="Name, z.B. Chor Königsdorf" @change="nameGewaehlt">
        <datalist :id="`${id}-kontakte`"><option v-for="k in kontakte" :key="k.id" :value="k.name" /></datalist>
        <select v-model="neu.art" aria-label="Was">
          <option v-for="a in MITWIRKENDE_ARTEN" :key="a.schluessel" :value="a.schluessel">{{ a.name }}</option>
        </select>
        <input v-model="neu.kontaktdaten" maxlength="300" autocomplete="off" aria-label="Kontaktdaten" placeholder="Telefon, Mail">
        <BasisKnopf type="submit" groesse="klein" variante="outline">+ Hinzufügen</BasisKnopf>
      </form>
    </template>
  </div>
</template>

<style scoped>
.mw,
.mw__liste {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}

.mw {
  gap: var(--abstand-s);
}

.mw .vh-label {
  margin: 0 0 0.5rem;
}

.mw__liste {
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mw__person {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.5rem 1rem;
  padding: 0.65rem 0.85rem;
  border: 1px solid var(--vh-rand);
  border-left: 4px solid var(--vh-rand-stark);
  border-radius: 0.6rem;
}

.mw__person--angefragt {
  border-left-color: var(--farbe-orange);
}

.mw__person--zusage {
  border-left-color: #1f7a3a;
}

.mw__person--absage {
  background: var(--farbe-creme);
}

.mw__person--absage .mw__name strong {
  font-weight: var(--gewicht-text);
  text-decoration: line-through;
}

.mw__wer {
  min-width: 0;
}

.mw__name,
.mw__daten,
.mw__klein {
  margin: 0;
}

.mw__name {
  overflow-wrap: anywhere;
}

.mw__art {
  display: inline-block;
  margin-left: 0.25rem;
  padding: 0 0.55rem;
  border-radius: 999px;
  background: #ece6fb;
  font-size: var(--groesse-xs);
}

.mw__daten {
  display: flex;
  flex-wrap: wrap;
  gap: 0.1rem 0.9rem;
  font-size: var(--groesse-xs);
  overflow-wrap: anywhere;
}

.mw__daten .vh-aktion {
  font-size: inherit;
}

.mw__klein {
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.mw__tun {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem 0.6rem;
}

.mw__mail {
  min-height: 2.1rem;
  padding: 0.25rem 0.9rem;
  border: 1.5px solid var(--farbe-lila);
  border-radius: 999px;
  background: var(--farbe-weiss);
  color: var(--farbe-lila);
  font: inherit;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
  cursor: pointer;
}

.mw__mail--voll,
.mw__mail:hover {
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.mw__status {
  display: inline-flex;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 999px;
  overflow: hidden;
}

.mw__status button {
  min-height: 2.1rem;
  padding: 0.25rem 0.75rem;
  border: 0;
  background: var(--farbe-weiss);
  color: inherit;
  font: inherit;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.mw__status button + button {
  border-left: 1.5px solid var(--vh-rand-stark);
}

.mw__status button:focus-visible {
  outline: 2px solid var(--farbe-fokus);
  outline-offset: -3px;
}

.mw__status button[aria-pressed='true'] {
  background: var(--farbe-orange-text);
  color: var(--farbe-weiss);
}

.mw__status button.mw__status--absage[aria-pressed='true'] {
  background: #a1260d;
}

.mw__status button.mw__status--zusage[aria-pressed='true'] {
  background: #1f7a3a;
}

.mw__fragt {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.25rem;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.mw input,
.mw textarea,
.mw select {
  width: 100%;
  min-width: 0;
  min-height: 2.4rem;
  padding: 0.3rem 0.6rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.5rem;
  background: var(--farbe-weiss);
  color: inherit;
  font: inherit;
  font-size: var(--groesse-s);
}

.mw .mw__fragt select {
  width: auto;
  max-width: 11rem;
  min-height: 1.9rem;
  padding: 0.1rem 0.4rem;
  border-color: var(--vh-rand);
  font-size: var(--groesse-xs);
}

.mw input:focus,
.mw textarea:focus,
.mw select:focus {
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

.mw__form {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: minmax(0, 1fr) 9rem;
  gap: 0.5rem;
}

.mw__form--mail {
  grid-template-columns: minmax(0, 1fr);
  padding-top: 0.5rem;
  border-top: 1px solid var(--vh-rand);
}

.mw__weit,
.mw__knoepfe {
  grid-column: 1 / -1;
}

.mw__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
}

.mw__neu {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) 8.5rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0 0.5rem;
}

.mw__neu h3 {
  grid-column: 1 / -1;
}

@media (max-width: 48rem) {
  .mw__person {
    grid-template-columns: minmax(0, 1fr);
  }

  .mw__tun {
    justify-content: flex-start;
  }

  .mw__mail,
  .mw__status button {
    min-height: 2.5rem;
  }

  .mw__neu {
    grid-template-columns: minmax(0, 1fr) 8.5rem;
    gap: 0.5rem;
  }

  .mw__neu > input {
    grid-column: 1 / -1;
  }

  .mw__neu > select {
    grid-column: 1;
  }
}
</style>
