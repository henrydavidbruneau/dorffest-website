<script setup lang="ts">
// Anmeldezettel. Fälle:
// - Anmeldung (begrenzt / unbegrenzt), "Was bringst du mit?" je nach mitbringen_position
//   gar nicht, auf derselben Seite oder als zweite Seite vor dem Absenden
// - keine Anmeldung, aber Mitbringen: nur das Mitbring-Formular
// - weder noch: kein Zettel
const props = defineProps<{ termin: TerminDetail }>()

const anmeldung = useFormular(() => `/api/termine/${props.termin.slug}/anmeldung`)
const beitrag = useFormular(() => `/api/termine/${props.termin.slug}/beitrag`)

const form = reactive({ name: '', email: '', personen: 1, mitbringen: '', einwilligung: false, rundbrief: false, website: '', turnstile: '' })
const seite = ref<1 | 2>(1)
const pruefFehler = ref('')
const zettel = ref<HTMLElement>()

// "knapp" = nur noch wenige Plätze frei: erst dann nennt der Zettel die Zahl
const knapp = computed(() => plaetzeKnapp(props.termin.plaetze_frei))
const begrenzt = computed(() => props.termin.plaetze_frei !== null)
const ausgebucht = computed(() => props.termin.plaetze_frei === 0)
const offen = computed(() => !props.termin.vergangen)
const mitAnmeldung = computed(() => offen.value && props.termin.anmeldung_aktiv && !ausgebucht.value)
const mitbringen = computed(() => props.termin.mitbringen_position !== 'aus')
const nurMitbringen = computed(() => offen.value && !props.termin.anmeldung_aktiv && mitbringen.value)
const zweiSeiten = computed(() => mitAnmeldung.value && props.termin.mitbringen_position === 'seite_2')
const mitbringenAufSeite1 = computed(() => mitAnmeldung.value && props.termin.mitbringen_position === 'seite_1')
// ohne Anmeldung und ohne Mitbringen gibt es keinen Zettel (auch keinen Hinweis)
const sichtbar = computed(() => props.termin.vergangen || props.termin.anmeldung_aktiv || mitbringen.value)
const maxPersonen = computed(() => Math.min(10, props.termin.plaetze_frei ?? 10))

const aktiv = computed(() => (nurMitbringen.value ? beitrag : anmeldung))
const fertig = computed(() => aktiv.value.status.value === 'fertig')
const sendet = computed(() => aktiv.value.status.value === 'sendet')
const fehler = computed(() => pruefFehler.value || (aktiv.value.status.value === 'fehler' ? aktiv.value.fehler.value : ''))

const titel = computed(() => {
  const t = props.termin
  if (t.vergangen) return 'Schon vorbei'
  if (!t.anmeldung_aktiv) return t.mitbringen_frage || 'Bringst du was mit?'
  if (ausgebucht.value) return 'Leider ausgebucht'
  if (seite.value === 2) return t.mitbringen_frage || 'Was bringst du mit?'
  if (knapp.value) return props.termin.plaetze_frei === 1 ? 'Nur noch 1 Platz frei!' : `Nur noch ${props.termin.plaetze_frei} Plätze frei!`
  return 'Sag uns, dass du kommst!'
})

const hinweis = computed(() => {
  const t = props.termin
  if (t.vergangen) return 'Dieser Termin liegt schon zurück. Schau bei den anderen Terminen vorbei!'
  if (!t.anmeldung_aktiv) return 'Wenn du etwas beitragen magst, trag es hier ein – dann sehen wir, was schon da ist.'
  if (ausgebucht.value) return 'Alle Plätze sind vergeben. Schau kurz vorher nochmal hier rein: Manchmal kann jemand doch nicht oder wird krank – dann werden Plätze wieder frei.'
  if (seite.value === 2) return 'Ganz freiwillig – wenn nicht, komm einfach so!'
  if (begrenzt.value) return 'Für diese Veranstaltung gibt es nur begrenzt Plätze. Melde dich jetzt an, um dir einen zu sichern!'
  return 'Mit deiner Anmeldung halten wir dich zu diesem Termin auf dem Laufenden – und sie hilft uns, besser zu planen.'
})

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function pruefeSeite1() {
  if (!form.name.trim()) return 'Bitte gib deinen Namen an.'
  if (!EMAIL_RE.test(form.email.trim())) return 'Das sieht nicht nach einer E-Mail-Adresse aus.'
  const p = Number(form.personen)
  if (!Number.isInteger(p) || p < 1 || p > maxPersonen.value) return `Bitte gib an, mit wie vielen Personen du kommst (1–${maxPersonen.value}).`
  return ''
}

async function zuSeite(n: 1 | 2) {
  pruefFehler.value = n === 2 ? pruefeSeite1() : ''
  if (pruefFehler.value) return
  seite.value = n
  await nextTick()
  zettel.value?.scrollIntoView({ block: 'start' })
  zettel.value?.querySelector<HTMLElement>(n === 2 ? '.mitbring__chip, input[name=mitbringen]' : 'input[name=name]')?.focus()
}

async function absenden() {
  pruefFehler.value = ''
  if (nurMitbringen.value) {
    if (!form.mitbringen.trim()) return (pruefFehler.value = 'Was bringst du mit?')
    if (!form.name.trim()) return (pruefFehler.value = 'Bitte gib deinen Namen an.')
    return beitrag.senden({ name: form.name, was: form.mitbringen, email: form.email, website: form.website, turnstile: form.turnstile })
  }
  if (zweiSeiten.value && seite.value === 1) return zuSeite(2)
  pruefFehler.value = pruefeSeite1()
  if (pruefFehler.value) return
  if (!form.einwilligung) return (pruefFehler.value = 'Bitte stimm der Verarbeitung deiner Angaben zu.')
  await anmeldung.senden({ ...form, personen: Number(form.personen) })
}

// schon angemeldet → Link zum Anpassen an die Adresse schicken
const schonAngemeldet = computed(() => !nurMitbringen.value && anmeldung.status.value === 'fehler' && anmeldung.code.value === 'schon_angemeldet')
const anpassenLink = ref<'bereit' | 'sendet' | 'fertig' | 'fehler'>('bereit')
watch(schonAngemeldet, () => (anpassenLink.value = 'bereit'))
async function anpassenLinkSchicken() {
  anpassenLink.value = 'sendet'
  try {
    await $fetch(`/api/termine/${props.termin.slug}/anpassen-link`, { method: 'POST', body: { email: form.email, website: form.website } })
    anpassenLink.value = 'fertig'
  }
  catch {
    anpassenLink.value = 'fehler'
  }
}
</script>

<template>
  <section v-if="sichtbar" id="anmeldung" ref="zettel" class="stoerer" :class="{ 'stoerer--knapp': knapp }" aria-labelledby="stoerer-titel">
    <BasisKlebeband position="links" farbe="gelb" :drehung="-4" :breite="6" />
    <BasisKlebeband position="rechts" farbe="flieder" :drehung="3" :breite="6" />

    <div class="stoerer__kopf">
      <p class="stoerer__zusatz handschrift">{{ mitAnmeldung ? 'Anmeldezettel' : nurMitbringen ? 'Mitbring-Liste' : 'gut zu wissen' }}</p>
      <p v-if="zweiSeiten && !fertig" class="stoerer__seite handschrift">Seite {{ seite }} von 2</p>
    </div>
    <h2 id="stoerer-titel" class="stoerer__titel">{{ fertig ? 'Danke!' : titel }}</h2>

    <p v-if="fertig" class="stoerer__danke" role="status">
      <template v-if="nurMitbringen">
        <span class="handschrift">Super, {{ form.name }}!</span><br>Wir haben notiert: {{ form.mitbringen }}.
      </template>
      <template v-else>
        <span class="handschrift">Schön, dass du dabei bist, {{ form.name }}!</span><br>
        Du bist angemeldet<template v-if="form.mitbringen.trim()"><template v-if="termin.mitbringen_frage">, deine Antwort: {{ form.mitbringen }}</template><template v-else> und bringst {{ form.mitbringen }} mit</template></template>.
        Wir melden uns per Mail, wenn es Neuigkeiten gibt.
      </template>
    </p>

    <template v-else>
      <p class="stoerer__hinweis">{{ hinweis }}</p>
      <p v-if="offen && termin.anmeldung_aktiv && ausgebucht" class="stoerer__hinweis stoerer__abendkasse">
        <span class="handschrift">Und sonst?</span> Bleibt noch die „Abendkasse“: Ist vor Ort genug Platz, lassen wir gern noch Leute rein. Versprechen können wir’s leider nicht.
      </p>

      <form v-if="mitAnmeldung || nurMitbringen" class="stoerer__formular" novalidate @submit.prevent="absenden">
        <!-- Seite 1: Angaben (bzw. Mitbringen ohne Anmeldung) -->
        <template v-if="nurMitbringen">
          <TerminMitbringFelder v-model="form.mitbringen" :termin="termin" pflicht />
          <div class="stoerer__felder stoerer__felder--zwei">
            <BasisFeld v-model="form.name" label="Name" name="name" autocomplete="name" required :maxlength="80" />
            <BasisFeld v-model="form.email" label="E-Mail" type="email" name="email" autocomplete="email" />
          </div>
        </template>

        <template v-else-if="seite === 1">
          <div class="stoerer__felder">
            <BasisFeld v-model="form.name" label="Name" name="name" autocomplete="name" required :maxlength="80" />
            <BasisFeld v-model="form.email" label="E-Mail" type="email" name="email" autocomplete="email" required />
            <BasisFeld v-model="form.personen" label="Personen" type="number" name="personen" required :min="1" :max="maxPersonen" />
          </div>
          <div v-if="mitbringenAufSeite1" class="stoerer__mitbringen">
            <TerminMitbringFelder v-model="form.mitbringen" :termin="termin" />
          </div>
        </template>

        <!-- Seite 2: Was bringst du mit? -->
        <TerminMitbringFelder v-else v-model="form.mitbringen" :termin="termin" />

        <!-- Honeypot: für Menschen unsichtbar -->
        <div class="nur-screenreader" aria-hidden="true">
          <label>Website <input v-model="form.website" type="text" name="website" tabindex="-1" autocomplete="off"></label>
        </div>
        <BasisTurnstile v-model="form.turnstile" />

        <label v-if="mitAnmeldung && (!zweiSeiten || seite === 2)" class="stoerer__einwilligung">
          <input v-model="form.einwilligung" type="checkbox" required>
          <span>Ich bin einverstanden, dass ihr meine Angaben für diesen Termin speichert und mich dazu per Mail kontaktiert. Mehr in der <NuxtLink to="/datenschutz">Datenschutzerklärung</NuxtLink>.</span>
        </label>
        <label v-if="mitAnmeldung && (!zweiSeiten || seite === 2)" class="stoerer__einwilligung">
          <input v-model="form.rundbrief" type="checkbox">
          <span>Haltet mich auch über weitere Aktionen auf dem Laufenden – mit eurem Rundbrief (Newsletter).</span>
        </label>

        <div v-if="schonAngemeldet" class="stoerer__fehler stoerer__schon" role="alert">
          <p>{{ fehler }}</p>
          <p v-if="anpassenLink === 'fertig'">Wir haben dir einen Link an {{ form.email }} geschickt – schau in dein Postfach.</p>
          <template v-else>
            <button type="button" class="stoerer__schon-knopf" :disabled="anpassenLink === 'sendet'" @click="anpassenLinkSchicken">
              {{ anpassenLink === 'sendet' ? 'Wird geschickt …' : 'Ja, Link zum Anpassen schicken' }}
            </button>
            <p v-if="anpassenLink === 'fehler'">Das hat nicht geklappt. Probier es gleich noch einmal.</p>
          </template>
        </div>
        <p v-else-if="fehler" class="stoerer__fehler" role="alert">{{ fehler }}</p>

        <div class="stoerer__knoepfe">
          <button v-if="zweiSeiten && seite === 2" type="button" class="stoerer__zurueck" @click="zuSeite(1)">← zurück</button>
          <BasisKnopf type="submit" groesse="gross" :disabled="sendet">
            <template v-if="sendet">Wird gesendet …</template>
            <template v-else-if="nurMitbringen">Eintragen</template>
            <template v-else-if="zweiSeiten && seite === 1">Weiter <span aria-hidden="true">→</span></template>
            <template v-else>Anmelden</template>
          </BasisKnopf>
        </div>
      </form>
    </template>
  </section>
</template>

<style scoped>
.stoerer {
  position: relative;
  padding: clamp(2rem, 3.5vw, 3rem) clamp(1.5rem, 3.5vw, 3rem) clamp(1.75rem, 3vw, 2.5rem);
  border-radius: var(--radius-s);
  background: var(--farbe-weiss);
  box-shadow: var(--schatten-karte);
  transform: rotate(-0.8deg);
  scroll-margin-top: 7rem;
  /* Felder richten sich nach der Breite des Zettels (schmal in der Seitenspalte, breit darunter) */
  container-type: inline-size;
}

/* nur noch wenige Plätze: Rand oben in Orange als Hinweis */
.stoerer--knapp {
  border-top: 6px solid var(--farbe-orange);
}

.stoerer__mitbringen {
  margin-top: var(--abstand-xs);
  padding-top: var(--abstand-m);
  border-top: 2px dashed var(--farbe-lila);
}

.stoerer__kopf {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
}

.stoerer__seite {
  margin: 0;
  font-size: var(--groesse-hand-s);
  color: var(--farbe-lila);
}

.stoerer__knoepfe {
  display: flex;
  flex-wrap: wrap;
  gap: var(--abstand-s);
  align-items: center;
}

.stoerer__zurueck {
  padding: 0;
  border: 0;
  background: none;
  font-family: var(--schrift-hand);
  font-size: var(--groesse-hand-s);
  color: var(--farbe-lila);
  cursor: pointer;
}

.stoerer__zurueck:hover {
  text-decoration: underline;
}

.stoerer__zusatz {
  margin: 0;
  font-size: var(--groesse-hand-m);
  color: var(--farbe-orange-text);
}

.stoerer__titel {
  margin-top: 0.2rem;
  font-size: clamp(1.75rem, 3vw, 2.5rem);
}

.stoerer__hinweis {
  max-width: 36rem;
  margin: 0.6rem 0 0;
  font-weight: var(--gewicht-text-normal);
}

.stoerer__abendkasse .handschrift {
  font-size: 1.5em;
  line-height: 1;
  color: var(--farbe-lila);
}

.stoerer__formular {
  display: grid;
  gap: var(--abstand-s);
  margin-top: var(--abstand-m);
  padding-top: var(--abstand-m);
  border-top: 2px dashed var(--farbe-lila);
}

.stoerer__felder {
  display: grid;
  gap: var(--abstand-s);
}

.stoerer__einwilligung {
  display: flex;
  gap: 0.6rem;
  align-items: flex-start;
  font-size: var(--groesse-xs);
  line-height: 1.5;
}

.stoerer__einwilligung input {
  flex: none;
  width: 1.2rem;
  height: 1.2rem;
  margin-top: 0.1rem;
  accent-color: var(--farbe-lila);
}

.stoerer__fehler {
  margin: 0;
  padding: 0.6rem 0.9rem;
  border-radius: var(--radius-m);
  background: var(--farbe-pfirsich);
  font-weight: var(--gewicht-text-mittel);
  color: #a3001b;
}

/* schon angemeldet: kein Fehler im engeren Sinn – lila statt rot, mit Knopf */
.stoerer__schon {
  display: grid;
  gap: var(--abstand-2xs);
  color: var(--farbe-lila);
}

.stoerer__schon p {
  margin: 0;
}

.stoerer__schon-knopf {
  justify-self: start;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: var(--gewicht-text-fett);
  text-decoration: underline;
  cursor: pointer;
}

.stoerer__danke {
  margin: var(--abstand-m) 0 0;
  padding-top: var(--abstand-m);
  border-top: 2px dashed var(--farbe-lila);
  font-weight: var(--gewicht-text-normal);
}

.stoerer__danke .handschrift {
  color: var(--farbe-lila);
}

/* mittel (Seitenspalte): Name über die ganze Breite, darunter E-Mail + Personen */
@container (min-width: 16rem) {
  .stoerer__felder {
    grid-template-columns: 1fr 6.5rem;
  }

  .stoerer__felder > :first-child {
    grid-column: 1 / -1;
  }

  .stoerer__felder--zwei {
    grid-template-columns: 1fr 1fr;
  }

  .stoerer__felder--zwei > :first-child {
    grid-column: auto;
  }
}

/* breit: alles in einer Reihe */
@container (min-width: 36rem) {
  .stoerer__felder {
    grid-template-columns: 1fr 1fr 6.5rem;
  }

  .stoerer__felder > :first-child {
    grid-column: auto;
  }
}
</style>
