<script setup lang="ts">
// Auslage oder Rechnung einreichen (alle Mitglieder). Oben die Wahl: schon selbst bezahlt (Auslage, Erstattung)
// oder „der Verein soll eine Rechnung bezahlen“ (art = rechnung: Rechnungssteller*in + deren IBAN, Rechnungsnummer,
// Fälligkeit, Verwendungszweck; Rechnung als Beleg Pflicht; keine Spende, kein Eigenbeleg).
// Auslage: Wofür, Betrag, Datum, Beleg (Kamera oder Datei),
// Bankverbindung aus dem Profil vorausgefüllt (und dort gemerkt), optional ganz oder teilweise spenden (Stufen oder eigener Prozentwert).
// Kassenzettel verloren? Dann entsteht aus ein paar Angaben ein Eigenbeleg (PDF, app/utils/eigenbeleg.ts).
// Mit `link` auf der Seite /auslage/:schluessel: Termin und Projekt kommen vom Link. Angemeldet geht die
// Auslage wie gewohnt über das Vereinsheim (eigene Kasse, Push), sonst ohne Konto an /api/auslage/:schluessel
// (mit Name, Mail, Honeypot, Turnstile) – dann kommt ein Geräte-Code zurück, damit die Seite den Stand zeigt.
import type { AuslagenLinkOeffentlich } from '#shared/types/kasse'

const props = defineProps<{ termine: Record<string, string>, projekte?: Record<string, string>, link?: AuslagenLinkOeffentlich & { schluessel: string } }>()
const emit = defineEmits<{ fertig: [code?: string], abbrechen: [] }>()

const { ich, laden } = useVereinsheimIch()
const { zeige, fehler: meldeFehler } = useVereinsheimMeldung()
const route = useRoute()
// ohne Konto über einen Auslagen-Link
const ohneKonto = computed(() => !!props.link && !ich.value)
// Auf der Link-Seite gibt es keine Vereinsheim-Meldungen – Fehler stehen dort direkt am Knopf
const fehlerText = ref('')
function fehler(e: unknown) {
  fehlerText.value = props.link ? vhFehlertext(e) : ''
  meldeFehler(e)
}
const spendeId = useId()
const extern = reactive({ name: '', email: '', website: '', turnstile: '' })

// Vorausfüllen aus der Adresse (z.B. „Auslage einreichen“ an gekauftem Material in der Planung)
const ausAdresse = (k: string) => (typeof route.query[k] === 'string' ? route.query[k] as string : '')
const leer = (start = false) => ({
  art: (start && ausAdresse('art') === 'rechnung' ? 'rechnung' : 'auslage') as 'auslage' | 'rechnung',
  rechnungsnummer: '',
  faellig_am: '',
  verwendungszweck: '',
  titel: start ? ausAdresse('titel').slice(0, 160) : '',
  betrag: (start ? ausAdresse('betrag') : '') as string | number,
  datum: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }),
  termin: props.link?.termin ? String(props.link.termin) : start && ausAdresse('termin') in props.termine ? ausAdresse('termin') : '',
  projekt: props.link?.projekt ? String(props.link.projekt) : '',
  kontoinhaber_in: ich.value?.kontoinhaber_in || [ich.value?.first_name, ich.value?.last_name].filter(Boolean).join(' ') || extern.name,
  iban: ibanLesbar(ich.value?.iban),
  notiz: '',
  spende: 0,
})
const neu = reactive(leer(true))
const rechnung = computed(() => neu.art === 'rechnung')
// Beim Umschalten nicht die eigene Bankverbindung als Empfängerin der Rechnung stehen lassen (und umgekehrt)
const andereBank = { kontoinhaber_in: '', iban: '' }
watch(() => neu.art, () => {
  const jetzt = { kontoinhaber_in: neu.kontoinhaber_in, iban: neu.iban }
  Object.assign(neu, andereBank)
  Object.assign(andereBank, jetzt)
})
if (neu.art === 'rechnung') {
  Object.assign(andereBank, { kontoinhaber_in: neu.kontoinhaber_in, iban: neu.iban })
  Object.assign(neu, { kontoinhaber_in: '', iban: '' })
}
const artId = useId()
// Termine kommen evtl. erst nach dem Öffnen an
watch(() => props.termine, (t) => {
  if (!neu.termin && ausAdresse('termin') in t) neu.termin = ausAdresse('termin')
})
const belege = ref<File[]>([])
const merken = ref(true)
const verloren = ref(false)
const eigen = reactive({ empfaenger: '', gegenstand: '', grund: 'Kassenzettel verloren', versichert: false })
const sendet = ref(false)
const terminOptionen = computed(() => ({ '': '– keiner –', ...props.termine }))
const ibanFalsch = computed(() => !!neu.iban && !ibanGueltig(neu.iban))

// Spende: Anteil in Prozent (0 = alles zurück, 100 = alles gespendet)
const STUFEN = [0, 25, 50, 75, 100]
const anteil = computed(() => Math.min(100, Math.max(0, Math.round(Number(neu.spende) || 0))))
const betragZahl = computed(() => Number(String(neu.betrag).replace(',', '.')) || 0)
const spendeEuro = computed(() => Math.round(betragZahl.value * anteil.value) / 100)
const zurueckEuro = computed(() => Math.round((betragZahl.value - spendeEuro.value) * 100) / 100)
const alles = computed(() => !rechnung.value && anteil.value >= 100)

// Name aus dem Konto übernehmen, sobald es geladen ist (Link-Seite: Anmeldung kommt evtl. erst später)
watch(ich, (i) => {
  const ziel = rechnung.value ? andereBank : neu
  if (i && !ziel.kontoinhaber_in) ziel.kontoinhaber_in = i.kontoinhaber_in || [i.first_name, i.last_name].filter(Boolean).join(' ')
  if (i && !ziel.iban) ziel.iban = ibanLesbar(i.iban)
})
watch(() => extern.name, (n, alt) => {
  if (ohneKonto.value && !rechnung.value && (!neu.kontoinhaber_in || neu.kontoinhaber_in === alt)) neu.kontoinhaber_in = n
})

/** Ohne Konto: alles in einer Anfrage an den Server (Fotos vorher verkleinern) */
async function einreichenOhneKonto(betrag: number, dateien: File[]) {
  const form = new FormData()
  const felder: Record<string, string> = {
    titel: neu.titel.trim(), betrag: String(betrag), datum: neu.datum, name: extern.name.trim(), email: extern.email.trim(),
    kontoinhaber_in: neu.kontoinhaber_in.trim(), iban: ibanNormal(neu.iban), notiz: neu.notiz.trim(),
    als_spende: String(alles.value), spende_betrag: !alles.value && !rechnung.value && spendeEuro.value > 0 ? String(spendeEuro.value) : '',
    art: neu.art, rechnungsnummer: rechnung.value ? neu.rechnungsnummer.trim() : '', faellig_am: rechnung.value ? neu.faellig_am : '',
    verwendungszweck: rechnung.value ? neu.verwendungszweck.trim() : '',
    website: extern.website, turnstile: extern.turnstile,
  }
  for (const [k, v] of Object.entries(felder)) form.append(k, v)
  for (const d of dateien) {
    const foto = d.type.startsWith('image/')
    const datei = foto ? await fotoVerkleinern(d, 2000) : d
    form.append('beleg', datei, foto ? d.name.replace(/\.\w+$/, '') + '.jpg' : d.name)
  }
  try {
    const antwort = await $fetch<{ code: string }>(`/api/auslage/${encodeURIComponent(props.link!.schluessel)}`, { method: 'POST', body: form })
    return antwort.code
  }
  finally {
    turnstileZuruecksetzen()
  }
}

async function einreichen() {
  fehlerText.value = ''
  const betrag = Number(String(neu.betrag).replace(',', '.'))
  if (!neu.titel.trim() || !(betrag > 0) || !neu.datum) return fehler({ statusMessage: 'Bitte ausfüllen: Wofür, Betrag und Datum.' })
  if (ohneKonto.value && (!extern.name.trim() || !extern.email.trim())) return fehler({ statusMessage: 'Bitte gib deinen Namen und deine E-Mail-Adresse an.' })
  if (rechnung.value) {
    if (!neu.kontoinhaber_in.trim() || !ibanGueltig(neu.iban)) return fehler({ statusMessage: 'Wer hat die Rechnung gestellt? Bitte Name und eine gültige IBAN von der Rechnung eintragen.' })
    if (!belege.value.length) return fehler({ statusMessage: 'Bitte die Rechnung als Foto oder PDF anhängen.' })
  }
  else if (!alles.value && (!neu.kontoinhaber_in.trim() || !ibanGueltig(neu.iban))) return fehler({ statusMessage: 'Für die Erstattung brauchen wir Kontoinhaber*in und eine gültige IBAN.' })
  if (rechnung.value) { /* Rechnung liegt bei (oben geprüft) */ }
  else if (verloren.value) {
    if (!eigen.empfaenger.trim() || !eigen.gegenstand.trim() || !eigen.grund.trim()) return fehler({ statusMessage: 'Für den Eigenbeleg bitte ausfüllen: wo gekauft, was genau und warum es keinen Beleg gibt.' })
    if (!eigen.versichert) return fehler({ statusMessage: 'Bitte bestätigen, dass die Angaben stimmen.' })
  }
  else if (!belege.value.length && !window.confirm('Ohne Beleg einreichen? Die Kasse braucht eigentlich ein Foto vom Kassenbon. (Verloren? Dann unten „Kassenzettel verloren“ ankreuzen.)')) return
  sendet.value = true
  try {
    const dateien = [...belege.value]
    if (verloren.value && !rechnung.value) {
      const termin = neu.termin ? props.termine[neu.termin] : null
      dateien.unshift(await eigenbelegPdf({
        datum: neu.datum, betrag, empfaenger: eigen.empfaenger.trim(), gegenstand: eigen.gegenstand.trim(),
        zweck: termin ? `${neu.titel.trim()} (${termin})` : neu.titel.trim(), grund: eigen.grund.trim(),
        name: ohneKonto.value ? extern.name.trim() : [ich.value?.first_name, ich.value?.last_name].filter(Boolean).join(' ') || neu.kontoinhaber_in || 'unbekannt',
        kennung: ohneKonto.value ? extern.email.trim() : ich.value?.benutzername || echteMail(ich.value?.email) || ich.value?.id || '?',
      }))
    }
    let code: string | undefined
    if (ohneKonto.value) code = await einreichenOhneKonto(betrag, dateien)
    else await einreichenMitKonto(betrag, dateien)
    zeige(rechnung.value ? 'Rechnung eingereicht! Die Kasse bezahlt sie.' : anteil.value > 0 ? 'Eingereicht – danke für die Spende!' : 'Eingereicht! Die Kasse kümmert sich.')
    // ohne Konto: Bankverbindung für die nächste Auslage stehen lassen (bei Rechnungen nicht – die nächste hat eine andere)
    const bank = { kontoinhaber_in: neu.kontoinhaber_in, iban: neu.iban }
    const warRechnung = rechnung.value
    Object.assign(neu, leer(), ohneKonto.value && !warRechnung ? bank : {}, warRechnung ? { art: 'rechnung', kontoinhaber_in: '', iban: '' } : {})
    Object.assign(eigen, { empfaenger: '', gegenstand: '', grund: 'Kassenzettel verloren', versichert: false })
    verloren.value = false
    belege.value = []
    emit('fertig', code)
  }
  catch (e) {
    fehler(e)
  }
  sendet.value = false
}

async function einreichenMitKonto(betrag: number, dateien: File[]) {
  const ids = await belegeHochladen(dateien)
  await vh.anlegen('auslagen', {
    titel: neu.titel.trim(),
    betrag,
    datum: neu.datum,
    termin: neu.termin ? Number(neu.termin) : null,
    ...(neu.projekt ? { projekt: Number(neu.projekt) } : {}),
    ...(props.link ? { link: props.link.id } : {}),
    kontoinhaber_in: neu.kontoinhaber_in.trim() || null,
    iban: ibanNormal(neu.iban) || null,
    notiz: neu.notiz.trim() || null,
    als_spende: alles.value,
    spende_betrag: !alles.value && !rechnung.value && spendeEuro.value > 0 ? spendeEuro.value : null,
    belege: ids.map(id => ({ directus_files_id: id })),
    ...(rechnung.value
      ? { art: 'rechnung', rechnungsnummer: neu.rechnungsnummer.trim() || null, faellig_am: neu.faellig_am || null, verwendungszweck: neu.verwendungszweck.trim() || null }
      : {}),
  })
  // Bankverbindung fürs nächste Mal merken (nur die eigene, nicht die einer Rechnungsstellerin)
  const iban = ibanNormal(neu.iban)
  if (merken.value && !rechnung.value && iban && (iban !== ich.value?.iban || neu.kontoinhaber_in.trim() !== (ich.value?.kontoinhaber_in ?? ''))) {
    await $fetch('/api/vereinsheim/konto', { method: 'PATCH', body: { kontoinhaber_in: neu.kontoinhaber_in, iban } }).then(laden).catch(() => {})
  }
}
</script>

<template>
  <div class="vh-karte auslage-neu">
    <h2>{{ rechnung ? 'Rechnung einreichen' : 'Auslage einreichen' }}</h2>
    <p v-if="rechnung">Eine Rechnung an den Verein (z.B. GEMA, Gemeinde, Verleih)? Trag sie ein und häng sie an – die Kasse überweist direkt an die Rechnungssteller*in.</p>
    <p v-else>Du hast etwas für den Verein bezahlt? Trag es ein und mach ein Foto vom Kassenbon – wir überweisen es dir zurück.</p>
    <form @submit.prevent="einreichen">
      <div class="auslage-neu__art" role="radiogroup" :aria-labelledby="`${artId}-titel`">
        <p :id="`${artId}-titel`" class="auslage-neu__art-titel"><strong>Was möchtest du einreichen?</strong></p>
        <label class="auslage-neu__art-wahl">
          <input v-model="neu.art" type="radio" name="art" value="auslage">
          <span><strong>Auslage:</strong> Ich habe schon bezahlt und bekomme das Geld zurück.</span>
        </label>
        <label class="auslage-neu__art-wahl">
          <input v-model="neu.art" type="radio" name="art" value="rechnung">
          <span><strong>Rechnung:</strong> Der Verein soll eine Rechnung bezahlen.</span>
        </label>
      </div>
      <div v-if="ohneKonto" class="auslage-neu__reihe">
        <BasisFeld v-model="extern.name" label="Dein Name" name="name" autocomplete="name" required :maxlength="120" />
        <BasisFeld v-model="extern.email" label="Deine E-Mail" name="email" type="email" autocomplete="email" required :hinweis="rechnung ? 'Für Rückfragen und damit du erfährst, wann die Rechnung bezahlt ist.' : 'Für Rückfragen und damit du erfährst, wann das Geld kommt.'" />
      </div>
      <BasisFeld v-model="neu.titel" :label="rechnung ? 'Wofür ist die Rechnung?' : 'Wofür?'" name="titel" required :maxlength="160" :placeholder="rechnung ? 'z.B. GEMA-Gebühr Dorffest' : 'z.B. Getränke fürs Plenum'" />
      <div class="auslage-neu__reihe">
        <BasisFeld v-model="neu.betrag" label="Betrag (€)" name="betrag" type="number" step="0.01" :min="0.01" required />
        <BasisFeld v-model="neu.datum" :label="rechnung ? 'Rechnungsdatum' : 'Datum der Ausgabe'" name="datum" type="date" required />
        <BasisFeld v-if="rechnung" v-model="neu.faellig_am" label="Zahlbar bis (optional)" name="faellig_am" type="date" hinweis="Steht meist auf der Rechnung." />
      </div>
      <template v-if="rechnung">
        <div class="auslage-neu__reihe">
          <BasisFeld v-model="neu.kontoinhaber_in" label="Rechnungssteller*in" name="rechnungssteller" required :maxlength="120" placeholder="z.B. GEMA" />
          <BasisFeld v-model="neu.iban" label="IBAN laut Rechnung" name="iban" autocomplete="off" required :hinweis="ibanFalsch ? 'Diese IBAN stimmt nicht – bitte prüfen.' : undefined" />
        </div>
        <div class="auslage-neu__reihe">
          <BasisFeld v-model="neu.rechnungsnummer" label="Rechnungsnummer (optional)" name="rechnungsnummer" :maxlength="60" />
          <BasisFeld v-model="neu.verwendungszweck" label="Verwendungszweck (optional)" name="verwendungszweck" :maxlength="140" hinweis="Nur wenn die Rechnung einen vorgibt (z.B. Kundennummer). Sonst nehmen wir die Rechnungsnummer." />
        </div>
      </template>
      <BasisFeld v-if="!link" v-model="neu.termin" label="Für welchen Termin? (optional)" name="termin" :optionen="terminOptionen" />
      <BasisFeld v-if="!link && projekte && Object.keys(projekte).length" v-model="neu.projekt" label="Für welches Projekt?" name="projekt" :optionen="{ '': 'Verein allgemein', ...projekte }" />
      <VereinsheimBelegFeld v-if="rechnung" v-model="belege" label="Rechnung" hinweis="PDF oder Foto der Rechnung" />
      <VereinsheimBelegFeld v-else v-model="belege" :label="verloren ? 'Zahlungsnachweis (optional)' : 'Beleg'" :hinweis="verloren ? 'z.B. Screenshot der Kartenzahlung' : 'Foto vom Kassenbon oder PDF'" />

      <label v-if="!rechnung" class="auslage-neu__haken">
        <input v-model="verloren" type="checkbox">
        <span><strong>Kassenzettel verloren?</strong> Dann füllen wir zusammen einen Eigenbeleg aus.</span>
      </label>
      <div v-if="verloren && !rechnung" class="auslage-neu__eigen">
        <p class="auslage-neu__klein">
          Tipp vorher: Mit Karte bezahlt? Dann lege oben einen Screenshot der Zahlung aus dem Online-Banking dazu. Viele Läden drucken den Bon auch nochmal aus.
        </p>
        <BasisFeld v-model="eigen.empfaenger" label="Wo gekauft / an wen bezahlt?" name="empfaenger" required :maxlength="120" placeholder="z.B. REWE Königsdorf" />
        <BasisFeld v-model="eigen.gegenstand" label="Was genau?" name="gegenstand" mehrzeilig :zeilen="3" required placeholder="z.B. 3 Kisten Wasser, 2 Packungen Pappbecher" />
        <BasisFeld v-model="eigen.grund" label="Warum gibt es keinen Beleg?" name="grund" required :maxlength="200" />
        <label class="auslage-neu__haken">
          <input v-model="eigen.versichert" type="checkbox">
          <span>Ich versichere, dass ich das für den Verein bezahlt habe, die Angaben stimmen und ich es nirgendwo sonst abrechne.</span>
        </label>
        <p class="auslage-neu__klein">Daraus entsteht beim Einreichen ein Eigenbeleg (PDF) mit deinem Namen und deiner Anmeldung als Bestätigung – unterschreiben musst du nichts.</p>
      </div>

      <!-- Gruppe statt fieldset/legend: Safari setzt die Legende in einem Flex-Fieldset über den Kasten -->
      <div v-if="!rechnung" class="auslage-neu__spende" role="group" :aria-labelledby="`${spendeId}-titel`">
        <p :id="`${spendeId}-titel`" class="auslage-neu__spende-titel"><strong>Spenden?</strong> Du kannst ganz oder teilweise auf die Erstattung verzichten – dafür gibt es eine Spendenquittung (Aufwandsspende).</p>
        <div class="auslage-neu__stufen">
          <button v-for="s in STUFEN" :key="s" type="button" class="auslage-neu__stufe" :aria-pressed="anteil === s" @click="neu.spende = s">
            {{ s === 0 ? 'Nichts' : s === 100 ? 'Alles' : `${s} %` }}
          </button>
          <label class="auslage-neu__eigen-pz">
            eigener Wert
            <input v-model.number="neu.spende" type="number" min="0" max="100" step="1" inputmode="numeric" aria-label="Spendenanteil in Prozent"> %
          </label>
        </div>
        <p v-if="anteil > 0 && betragZahl > 0" class="auslage-neu__klein" aria-live="polite">
          <template v-if="alles">Du spendest alles: {{ euro(spendeEuro) }}.</template>
          <template v-else>Du bekommst {{ euro(zurueckEuro) }} zurück und spendest {{ euro(spendeEuro) }}.</template>
        </p>
      </div>

      <template v-if="!alles && !rechnung">
        <div class="auslage-neu__reihe">
          <BasisFeld v-model="neu.kontoinhaber_in" label="Kontoinhaber*in" name="kontoinhaber_in" autocomplete="name" required />
          <BasisFeld v-model="neu.iban" label="IBAN" name="iban" autocomplete="off" required :hinweis="ibanFalsch ? 'Diese IBAN stimmt nicht – bitte prüfen.' : undefined" />
        </div>
        <label v-if="!ohneKonto" class="auslage-neu__merken">
          <input v-model="merken" type="checkbox"> Bankverbindung in meinem Profil merken
        </label>
      </template>
      <BasisFeld v-model="neu.notiz" label="Notiz" name="notiz" mehrzeilig :zeilen="2" />
      <template v-if="ohneKonto">
        <div class="nur-screenreader" aria-hidden="true">
          <label>Website <input v-model="extern.website" type="text" name="website" tabindex="-1" autocomplete="off"></label>
        </div>
        <BasisTurnstile v-model="extern.turnstile" />
      </template>
      <p v-if="fehlerText" class="auslage-neu__fehler" role="alert">{{ fehlerText }}</p>
      <div class="auslage-neu__knoepfe">
        <BasisKnopf type="submit" :disabled="sendet">{{ sendet ? 'Wird eingereicht …' : 'Einreichen' }}</BasisKnopf>
        <button v-if="!link" type="button" class="auslage-neu__weg" @click="emit('abbrechen')">Doch nicht</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.auslage-neu h2 {
  margin: 0 0 var(--abstand-2xs);
  font-size: var(--groesse-h4);
}

.auslage-neu form {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
}

.auslage-neu__reihe {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  align-items: start;
  gap: var(--abstand-m);
}

.auslage-neu__art {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: var(--abstand-s);
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: var(--radius-m);
}

.auslage-neu__art-titel {
  margin: 0;
}

.auslage-neu__art-wahl {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  cursor: pointer;
}

.auslage-neu__art-wahl input {
  width: 1.2rem;
  height: 1.2rem;
  margin-top: 0.15rem;
  accent-color: var(--farbe-lila);
}

.auslage-neu__spende,
.auslage-neu__merken,
.auslage-neu__haken {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  cursor: pointer;
}

.auslage-neu__spende {
  flex-direction: column;
  margin: 0;
  padding: var(--abstand-s);
  border: 0;
  border-radius: var(--radius-m);
  background: var(--farbe-pfirsich);
  cursor: auto;
}

.auslage-neu__spende-titel {
  margin: 0;
}

.auslage-neu__stufen {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.auslage-neu__stufe {
  padding: 0.35rem 0.8rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 999px;
  background: var(--farbe-weiss);
  font: inherit;
  cursor: pointer;
}

.auslage-neu__stufe[aria-pressed='true'] {
  border-color: var(--farbe-lila);
  background: var(--farbe-lila);
  color: #fff;
}

.auslage-neu__stufe:focus-visible,
.auslage-neu__eigen-pz input:focus-visible {
  outline: 2px solid var(--farbe-lila);
  outline-offset: 2px;
}

.auslage-neu__eigen-pz {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: var(--groesse-xs);
}

.auslage-neu__eigen-pz input {
  width: 4rem;
  padding: 0.3rem 0.4rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: var(--radius-s, 6px);
  font: inherit;
}

.auslage-neu__merken input,
.auslage-neu__haken input {
  width: 1.2rem;
  height: 1.2rem;
  margin-top: 0.15rem;
  accent-color: var(--farbe-lila);
}

.auslage-neu__merken {
  margin-top: calc(-1 * var(--abstand-s));
  font-size: var(--groesse-xs);
}

.auslage-neu__eigen {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
  padding: var(--abstand-m);
  border: 1.5px dashed var(--vh-rand-stark);
  border-radius: var(--radius-m);
}

.auslage-neu__klein {
  margin: 0;
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}

.auslage-neu__fehler {
  margin: 0;
  color: #b3261e;
  font-weight: 500;
}

.auslage-neu__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-m);
}

.auslage-neu__weg {
  border: 0;
  background: none;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
</style>
