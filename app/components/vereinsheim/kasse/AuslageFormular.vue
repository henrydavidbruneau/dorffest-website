<script setup lang="ts">
// Auslage einreichen (alle Mitglieder): Wofür, Betrag, Datum, Beleg (Kamera oder Datei),
// Bankverbindung aus dem Profil vorausgefüllt (und dort gemerkt), optional „Ich spende den Betrag“.
const props = defineProps<{ termine: Record<string, string> }>()
const emit = defineEmits<{ fertig: [], abbrechen: [] }>()

const { ich, laden } = useVereinsheimIch()
const { zeige, fehler } = useVereinsheimMeldung()

const leer = () => ({
  titel: '',
  betrag: '' as string | number,
  datum: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }),
  termin: '',
  kontoinhaber_in: ich.value?.kontoinhaber_in || [ich.value?.first_name, ich.value?.last_name].filter(Boolean).join(' '),
  iban: ibanLesbar(ich.value?.iban),
  notiz: '',
  als_spende: false,
})
const neu = reactive(leer())
const belege = ref<File[]>([])
const merken = ref(true)
const sendet = ref(false)
const terminOptionen = computed(() => ({ '': '– keiner –', ...props.termine }))
const ibanFalsch = computed(() => !!neu.iban && !ibanGueltig(neu.iban))

async function einreichen() {
  const betrag = Number(String(neu.betrag).replace(',', '.'))
  if (!neu.titel.trim() || !(betrag > 0) || !neu.datum) return fehler({ statusMessage: 'Bitte ausfüllen: Wofür, Betrag und Datum.' })
  if (!neu.als_spende && (!neu.kontoinhaber_in.trim() || !ibanGueltig(neu.iban))) return fehler({ statusMessage: 'Für die Erstattung brauchen wir Kontoinhaber*in und eine gültige IBAN.' })
  if (!belege.value.length && !window.confirm('Ohne Beleg einreichen? Der Vorstand braucht eigentlich ein Foto vom Kassenbon.')) return
  sendet.value = true
  try {
    const ids = await belegeHochladen(belege.value)
    await vh.anlegen('auslagen', {
      titel: neu.titel.trim(),
      betrag,
      datum: neu.datum,
      termin: neu.termin ? Number(neu.termin) : null,
      kontoinhaber_in: neu.kontoinhaber_in.trim() || null,
      iban: ibanNormal(neu.iban) || null,
      notiz: neu.notiz.trim() || null,
      als_spende: neu.als_spende,
      belege: ids.map(id => ({ directus_files_id: id })),
    })
    // Bankverbindung fürs nächste Mal merken
    const iban = ibanNormal(neu.iban)
    if (merken.value && iban && (iban !== ich.value?.iban || neu.kontoinhaber_in.trim() !== (ich.value?.kontoinhaber_in ?? ''))) {
      await $fetch('/api/vereinsheim/konto', { method: 'PATCH', body: { kontoinhaber_in: neu.kontoinhaber_in, iban } }).then(laden).catch(() => {})
    }
    zeige(neu.als_spende ? 'Eingereicht – danke für die Spende!' : 'Eingereicht! Der Vorstand kümmert sich.')
    Object.assign(neu, leer())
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
      <VereinsheimBelegFeld v-model="belege" label="Beleg" hinweis="Foto vom Kassenbon oder PDF" />

      <label class="auslage-neu__spende">
        <input v-model="neu.als_spende" type="checkbox">
        <span><strong>Ich spende den Betrag</strong> statt ihn mir erstatten zu lassen – dafür gibt es eine Spendenquittung (Aufwandsspende).</span>
      </label>

      <template v-if="!neu.als_spende">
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
.auslage-neu__merken {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  cursor: pointer;
}

.auslage-neu__spende {
  padding: var(--abstand-s);
  border-radius: var(--radius-m);
  background: var(--farbe-pfirsich);
}

.auslage-neu__spende input,
.auslage-neu__merken input {
  width: 1.2rem;
  height: 1.2rem;
  margin-top: 0.15rem;
  accent-color: var(--farbe-lila);
}

.auslage-neu__merken {
  margin-top: calc(-1 * var(--abstand-s));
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
