<script setup lang="ts">
// Auslage einreichen (alle Mitglieder): Wofür, Betrag, Datum, Beleg (Kamera oder Datei),
// Bankverbindung aus dem Profil vorausgefüllt (und dort gemerkt), optional ganz oder teilweise spenden (Stufen oder eigener Prozentwert).
// Kassenzettel verloren? Dann entsteht aus ein paar Angaben ein Eigenbeleg (PDF, app/utils/eigenbeleg.ts).
const props = defineProps<{ termine: Record<string, string>, projekte?: Record<string, string> }>()
const emit = defineEmits<{ fertig: [], abbrechen: [] }>()

const { ich, laden } = useVereinsheimIch()
const { zeige, fehler } = useVereinsheimMeldung()
const route = useRoute()

// Vorausfüllen aus der Adresse (z.B. „Auslage einreichen“ an gekauftem Material in der Planung)
const ausAdresse = (k: string) => (typeof route.query[k] === 'string' ? route.query[k] as string : '')
const leer = (start = false) => ({
  titel: start ? ausAdresse('titel').slice(0, 160) : '',
  betrag: (start ? ausAdresse('betrag') : '') as string | number,
  datum: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }),
  termin: start && ausAdresse('termin') in props.termine ? ausAdresse('termin') : '',
  projekt: '',
  kontoinhaber_in: ich.value?.kontoinhaber_in || [ich.value?.first_name, ich.value?.last_name].filter(Boolean).join(' '),
  iban: ibanLesbar(ich.value?.iban),
  notiz: '',
  spende: 0,
})
const neu = reactive(leer(true))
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
const alles = computed(() => anteil.value >= 100)

async function einreichen() {
  const betrag = Number(String(neu.betrag).replace(',', '.'))
  if (!neu.titel.trim() || !(betrag > 0) || !neu.datum) return fehler({ statusMessage: 'Bitte ausfüllen: Wofür, Betrag und Datum.' })
  if (!alles.value && (!neu.kontoinhaber_in.trim() || !ibanGueltig(neu.iban))) return fehler({ statusMessage: 'Für die Erstattung brauchen wir Kontoinhaber*in und eine gültige IBAN.' })
  if (verloren.value) {
    if (!eigen.empfaenger.trim() || !eigen.gegenstand.trim() || !eigen.grund.trim()) return fehler({ statusMessage: 'Für den Eigenbeleg bitte ausfüllen: wo gekauft, was genau und warum es keinen Beleg gibt.' })
    if (!eigen.versichert) return fehler({ statusMessage: 'Bitte bestätigen, dass die Angaben stimmen.' })
  }
  else if (!belege.value.length && !window.confirm('Ohne Beleg einreichen? Die Kasse braucht eigentlich ein Foto vom Kassenbon. (Verloren? Dann unten „Kassenzettel verloren“ ankreuzen.)')) return
  sendet.value = true
  try {
    const dateien = [...belege.value]
    if (verloren.value) {
      const termin = neu.termin ? props.termine[neu.termin] : null
      dateien.unshift(await eigenbelegPdf({
        datum: neu.datum, betrag, empfaenger: eigen.empfaenger.trim(), gegenstand: eigen.gegenstand.trim(),
        zweck: termin ? `${neu.titel.trim()} (${termin})` : neu.titel.trim(), grund: eigen.grund.trim(),
        name: [ich.value?.first_name, ich.value?.last_name].filter(Boolean).join(' ') || neu.kontoinhaber_in || 'unbekannt',
        kennung: ich.value?.benutzername || echteMail(ich.value?.email) || ich.value?.id || '?',
      }))
    }
    const ids = await belegeHochladen(dateien)
    await vh.anlegen('auslagen', {
      titel: neu.titel.trim(),
      betrag,
      datum: neu.datum,
      termin: neu.termin ? Number(neu.termin) : null,
      ...(neu.projekt ? { projekt: Number(neu.projekt) } : {}),
      kontoinhaber_in: neu.kontoinhaber_in.trim() || null,
      iban: ibanNormal(neu.iban) || null,
      notiz: neu.notiz.trim() || null,
      als_spende: alles.value,
      spende_betrag: !alles.value && spendeEuro.value > 0 ? spendeEuro.value : null,
      belege: ids.map(id => ({ directus_files_id: id })),
    })
    // Bankverbindung fürs nächste Mal merken
    const iban = ibanNormal(neu.iban)
    if (merken.value && iban && (iban !== ich.value?.iban || neu.kontoinhaber_in.trim() !== (ich.value?.kontoinhaber_in ?? ''))) {
      await $fetch('/api/vereinsheim/konto', { method: 'PATCH', body: { kontoinhaber_in: neu.kontoinhaber_in, iban } }).then(laden).catch(() => {})
    }
    zeige(anteil.value > 0 ? 'Eingereicht – danke für die Spende!' : 'Eingereicht! Die Kasse kümmert sich.')
    Object.assign(neu, leer())
    Object.assign(eigen, { empfaenger: '', gegenstand: '', grund: 'Kassenzettel verloren', versichert: false })
    verloren.value = false
    belege.value = []
    emit('fertig')
  }
  catch (e) {
    fehler(e)
  }
  sendet.value = false
}
</script>

<template>
  <div class="vh-karte auslage-neu">
    <h2>Auslage einreichen</h2>
    <p>Du hast etwas für den Verein bezahlt? Trag es ein und mach ein Foto vom Kassenbon – wir überweisen es dir zurück.</p>
    <form @submit.prevent="einreichen">
      <BasisFeld v-model="neu.titel" label="Wofür?" name="titel" required :maxlength="160" placeholder="z.B. Getränke fürs Plenum" />
      <div class="auslage-neu__reihe">
        <BasisFeld v-model="neu.betrag" label="Betrag (€)" name="betrag" type="number" step="0.01" :min="0.01" required />
        <BasisFeld v-model="neu.datum" label="Datum der Ausgabe" name="datum" type="date" required />
      </div>
      <BasisFeld v-model="neu.termin" label="Für welchen Termin? (optional)" name="termin" :optionen="terminOptionen" />
      <BasisFeld v-if="projekte && Object.keys(projekte).length" v-model="neu.projekt" label="Für welches Projekt?" name="projekt" :optionen="{ '': 'Verein allgemein', ...projekte }" />
      <VereinsheimBelegFeld v-model="belege" :label="verloren ? 'Zahlungsnachweis (optional)' : 'Beleg'" :hinweis="verloren ? 'z.B. Screenshot der Kartenzahlung' : 'Foto vom Kassenbon oder PDF'" />

      <label class="auslage-neu__haken">
        <input v-model="verloren" type="checkbox">
        <span><strong>Kassenzettel verloren?</strong> Dann füllen wir zusammen einen Eigenbeleg aus.</span>
      </label>
      <div v-if="verloren" class="auslage-neu__eigen">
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

      <fieldset class="auslage-neu__spende">
        <legend><strong>Spenden?</strong> Du kannst ganz oder teilweise auf die Erstattung verzichten – dafür gibt es eine Spendenquittung (Aufwandsspende).</legend>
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
      </fieldset>

      <template v-if="!alles">
        <div class="auslage-neu__reihe">
          <BasisFeld v-model="neu.kontoinhaber_in" label="Kontoinhaber*in" name="kontoinhaber_in" autocomplete="name" required />
          <BasisFeld v-model="neu.iban" label="IBAN" name="iban" autocomplete="off" required :hinweis="ibanFalsch ? 'Diese IBAN stimmt nicht – bitte prüfen.' : undefined" />
        </div>
        <label class="auslage-neu__merken">
          <input v-model="merken" type="checkbox"> Bankverbindung in meinem Profil merken
        </label>
      </template>
      <BasisFeld v-model="neu.notiz" label="Notiz (optional)" name="notiz" mehrzeilig :zeilen="2" />
      <div class="auslage-neu__knoepfe">
        <BasisKnopf type="submit" :disabled="sendet">{{ sendet ? 'Wird eingereicht …' : 'Einreichen' }}</BasisKnopf>
        <button type="button" class="auslage-neu__weg" @click="emit('abbrechen')">Doch nicht</button>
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
  gap: var(--abstand-m);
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

.auslage-neu__spende legend {
  float: left;
  width: 100%;
  padding: 0;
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
