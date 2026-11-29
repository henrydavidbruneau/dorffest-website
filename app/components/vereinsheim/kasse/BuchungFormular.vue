<script setup lang="ts">
// Neue Buchung (Vorstand): Einnahme oder Ausgabe, Konto, Kategorie (setzt den Bereich), Text,
// Belege (Kamera oder Datei). Mit `vorlage` vorausgefüllt, z.B. aus einem Kontoumsatz.
import type { BuchungVorlage } from '#shared/types/kasse'

const props = defineProps<{ vorlage?: BuchungVorlage, termine: Record<string, string>, mitglieder: Record<string, string>, projekte?: Record<string, string> }>()
const emit = defineEmits<{ fertig: [belegnummer: string], abbrechen: [] }>()
const { zeige, fehler } = useVereinsheimMeldung()

const heute = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
const v = props.vorlage ?? {}
const art = ref<'einnahme' | 'ausgabe' | 'neutral'>(v.kategorie ? KATEGORIEN[v.kategorie]?.art ?? 'ausgabe' : (v.betrag ?? -1) > 0 ? 'einnahme' : 'ausgabe')
const b = reactive({
  datum: v.datum ?? heute(),
  betrag: v.betrag !== undefined ? String(Math.abs(v.betrag)) : '',
  konto: v.konto ?? 'bank',
  kategorie: v.kategorie ?? (art.value === 'einnahme' ? 'spende' : 'sonstige_ausgabe'),
  bereich: '',
  text: v.text ?? '',
  gegenpartei: v.gegenpartei ?? '',
  termin: '',
  mitglied: v.mitglied ? String(v.mitglied) : '',
  projekt: v.projekt ? String(v.projekt) : '',
  notiz: '',
  neutralMinus: (v.betrag ?? 0) < 0,
})
const belege = ref<File[]>([])
const sendet = ref(false)
const ausBank = computed(() => !!v.bank_umsatz)

const kategorien = computed(() => kategorienFuer(art.value))
watch(art, (neu) => {
  if (KATEGORIEN[b.kategorie]?.art !== neu) b.kategorie = Object.keys(kategorienFuer(neu))[0] ?? ''
})
const bereichStandard = computed(() => KATEGORIEN[b.kategorie]?.bereich ?? 'ideell')

async function buchen() {
  const betrag = Math.abs(Number(String(b.betrag).replace(',', '.')))
  if (!(betrag > 0)) return fehler({ statusMessage: 'Bitte einen Betrag angeben.' })
  if (!b.text.trim()) return fehler({ statusMessage: 'Bitte einen Buchungstext angeben.' })
  if (!belege.value.length && b.kategorie !== 'anfangsbestand' && b.kategorie !== 'umbuchung' && !window.confirm('Ohne Beleg buchen? Eigentlich gehört zu jeder Buchung ein Beleg (Kontoauszug zählt bei Überweisungen).')) return
  const vorzeichen = art.value === 'einnahme' ? 1 : art.value === 'ausgabe' ? -1 : (b.neutralMinus ? -1 : 1)
  sendet.value = true
  try {
    const ids = await belegeHochladen(belege.value)
    const r = await $fetch<{ belegnummer: string }>('/api/vereinsheim/kasse/buchungen', {
      method: 'POST',
      body: {
        datum: b.datum, betrag: vorzeichen * betrag, konto: b.konto, kategorie: b.kategorie, bereich: b.bereich || undefined,
        text: b.text, gegenpartei: b.gegenpartei || null, termin: b.termin || null, mitglied: b.mitglied || null, projekt: b.projekt || null,
        notiz: b.notiz || null, belege: ids, bank_umsatz: v.bank_umsatz ?? null,
      },
    })
    zeige(`Gebucht: ${r.belegnummer}`)
    emit('fertig', r.belegnummer)
  }
  catch (e) {
    fehler(e)
  }
  sendet.value = false
}
</script>

<template>
  <form class="vh-karte buchung-neu" @submit.prevent="buchen">
    <h2>{{ ausBank ? 'Kontoumsatz buchen' : 'Neue Buchung' }}</h2>
    <div class="buchung-neu__art" role="group" aria-label="Art der Buchung">
      <button v-for="(t, k) in { einnahme: 'Einnahme', ausgabe: 'Ausgabe', neutral: 'Bestand / Umbuchung' }" :key="k" type="button" :aria-pressed="art === k" :disabled="ausBank && k !== 'neutral' && k !== (Number(v.betrag) > 0 ? 'einnahme' : 'ausgabe')" @click="art = k">{{ t }}</button>
    </div>
    <div class="buchung-neu__reihe">
      <BasisFeld v-model="b.betrag" label="Betrag (€)" name="betrag" type="number" step="0.01" :min="0.01" required :hinweis="ausBank ? 'vom Kontoumsatz' : undefined" />
      <BasisFeld v-model="b.datum" label="Datum" name="datum" type="date" required />
      <BasisFeld v-model="b.konto" label="Konto" name="konto" :optionen="KONTEN" />
    </div>
    <label v-if="art === 'neutral'" class="buchung-neu__haken">
      <input v-model="b.neutralMinus" type="checkbox"> Geld geht vom Konto weg (z.B. Bargeld abgehoben → hier „Bank“ minus, dann „Bar“ plus buchen)
    </label>
    <div class="buchung-neu__reihe">
      <BasisFeld v-model="b.kategorie" label="Kategorie" name="kategorie" :optionen="kategorien" />
      <BasisFeld v-model="b.bereich" label="Bereich" name="bereich" :optionen="{ '': `wie Kategorie (${BEREICHE[bereichStandard]})`, ...BEREICHE }" />
    </div>
    <BasisFeld v-model="b.text" label="Buchungstext" name="text" required :maxlength="200" placeholder="z.B. Getränke Dorffest, Spende Familie Müller" />
    <div class="buchung-neu__reihe">
      <BasisFeld v-model="b.gegenpartei" label="Von / an (optional)" name="gegenpartei" :maxlength="120" />
      <BasisFeld v-model="b.termin" label="Termin (optional)" name="termin" :optionen="{ '': '– keiner –', ...termine }" />
      <BasisFeld v-if="projekte && Object.keys(projekte).length" v-model="b.projekt" label="Projekt" name="projekt" :optionen="{ '': 'Verein allgemein', ...projekte }" />
      <BasisFeld v-if="b.kategorie === 'mitgliedsbeitrag'" v-model="b.mitglied" label="Mitglied" name="mitglied" :optionen="{ '': '– wählen –', ...mitglieder }" hinweis="„bezahlt bis“ wird nachgetragen" />
    </div>
    <VereinsheimBelegFeld v-model="belege" label="Belege" hinweis="Rechnung, Bon oder Quittung" />
    <BasisFeld v-model="b.notiz" label="Notiz (optional)" name="notiz" mehrzeilig :zeilen="2" />
    <div class="buchung-neu__knoepfe">
      <BasisKnopf type="submit" :disabled="sendet">{{ sendet ? 'Wird gebucht …' : 'Buchen' }}</BasisKnopf>
      <button type="button" class="buchung-neu__weg" @click="emit('abbrechen')">Abbrechen</button>
    </div>
    <p class="buchung-neu__hinweis">Gebucht ist gebucht: Fehler später per „Stornieren“ korrigieren (Gegenbuchung), nicht löschen.</p>
  </form>
</template>

<style scoped>
.buchung-neu {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
}

.buchung-neu h2 {
  margin: 0;
  font-size: var(--groesse-h4);
}

.buchung-neu__art {
  display: flex;
  flex-wrap: wrap;
}

.buchung-neu__art button {
  padding: 0.35rem 1rem;
  border: 1.5px solid var(--farbe-schwarz);
  background: var(--farbe-weiss);
  font: inherit;
  cursor: pointer;
}

.buchung-neu__art button + button {
  border-left: 0;
}

.buchung-neu__art button:first-child {
  border-radius: var(--radius-m) 0 0 var(--radius-m);
}

.buchung-neu__art button:last-child {
  border-radius: 0 var(--radius-m) var(--radius-m) 0;
}

.buchung-neu__art button[aria-pressed='true'] {
  background: var(--farbe-lila);
  color: var(--farbe-creme);
}

.buchung-neu__art button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.buchung-neu__reihe {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: var(--abstand-m);
}

.buchung-neu__haken {
  display: flex;
  gap: 0.5rem;
  font-size: var(--groesse-xs);
}

.buchung-neu__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-m);
}

.buchung-neu__weg {
  border: 0;
  background: none;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.buchung-neu__hinweis {
  margin: 0;
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}
</style>
