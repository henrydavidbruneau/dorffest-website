<script setup lang="ts">
// Neue Überweisung (Kasse, nur mit eigenem pushTAN-Zugang): freie Überweisung ohne Auslage oder Rechnung.
// Kategorie gleich mit angeben – gebucht wird von selbst, sobald die Bank sie ausgeführt hat.
// Mit `vorlage` (fehlgeschlagener Auftrag) vorausgefüllt zum Korrigieren.
import type { AuftragPosten } from '#shared/types/kasse'

const props = defineProps<{ vorlage?: AuftragPosten | null, termine: Record<string, string>, projekte?: Record<string, string> }>()
const emit = defineEmits<{ fertig: [], abbrechen: [] }>()
const { zeige, fehler } = useVereinsheimMeldung()

const v = props.vorlage
const u = reactive({
  name: v?.name ?? '',
  iban: ibanLesbar(v?.iban),
  betrag: (v?.betrag ?? '') as string | number,
  zweck: v?.zweck ?? '',
  kategorie: v?.frei?.kategorie ?? 'sonstige_ausgabe',
  bereich: v?.frei && v.frei.bereich !== KATEGORIEN[v.frei.kategorie]?.bereich ? v.frei.bereich : '',
  projekt: v?.frei?.projekt ? String(v.frei.projekt) : '',
  termin: v?.frei?.termin ? String(v.frei.termin) : '',
})
const belege = ref<File[]>([])
const belegeVorher = v?.frei?.belege ?? []
const ausgaben = kategorienFuer('ausgabe')
const ibanFalsch = computed(() => ibanNormal(u.iban).length >= 15 && !ibanGueltig(u.iban))
const sendet = ref(false)

async function ueberweisen() {
  const betrag = Math.round(Number(String(u.betrag).replace(',', '.')) * 100) / 100
  if (!(betrag > 0)) return fehler({ statusMessage: 'Bitte einen Betrag angeben.' })
  if (!ibanGueltig(u.iban)) return fehler({ statusMessage: 'Diese IBAN stimmt nicht – bitte nochmal prüfen.' })
  const ohneBeleg = belege.value.length || belegeVorher.length ? '' : '\n\nEs ist kein Beleg dabei.'
  if (!window.confirm(`${euro(betrag)} an ${u.name.trim()} überweisen?\n${ibanLesbar(u.iban)}${ohneBeleg}\n\nDanach in deiner S-pushTAN-App freigeben.`)) return
  sendet.value = true
  try {
    const ids = await belegeHochladen(belege.value)
    await $fetch('/api/vereinsheim/kasse/ueberweisung', {
      method: 'POST',
      body: { name: u.name, iban: u.iban, betrag, zweck: u.zweck, kategorie: u.kategorie, bereich: u.bereich || undefined, projekt: u.projekt || null, termin: u.termin || null, belege: [...belegeVorher, ...ids] },
    })
    zeige('Überweisung beauftragt – gleich kommt die pushTAN aufs Handy.')
    emit('fertig')
  }
  catch (e) {
    fehler(e)
  }
  sendet.value = false
}
</script>

<template>
  <form class="vh-karte ueberweisung" @submit.prevent="ueberweisen">
    <h2>{{ vorlage ? 'Überweisung korrigieren' : 'Neue Überweisung' }}</h2>
    <p v-if="vorlage" class="ueberweisung__hinweis">Der letzte Versuch ist fehlgeschlagen. Schau zur Sicherheit unter „Kontoumsätze“ nach, dass das Geld nicht doch schon raus ist.</p>
    <p v-else class="ueberweisung__hinweis">Vom Vereinskonto direkt an jemanden. Für Auslagen und Rechnungen gibt es „+ Auslage oder Rechnung“.</p>
    <div class="ueberweisung__reihe">
      <BasisFeld v-model="u.name" label="An wen" name="name" required :maxlength="70" autocomplete="off" hinweis="genau wie beim Konto, sonst lehnt die Bank ab" />
      <BasisFeld v-model="u.iban" label="IBAN" name="iban" required :maxlength="42" autocomplete="off" :hinweis="ibanFalsch ? 'Diese IBAN stimmt noch nicht.' : undefined" />
      <BasisFeld v-model="u.betrag" label="Betrag (€)" name="betrag" type="number" step="0.01" :min="0.01" required />
    </div>
    <BasisFeld v-model="u.zweck" label="Verwendungszweck" name="zweck" required :maxlength="140" />
    <div class="ueberweisung__reihe">
      <BasisFeld v-model="u.kategorie" label="Kategorie" name="kategorie" required :optionen="ausgaben" />
      <BasisFeld v-model="u.bereich" label="Bereich" name="bereich" :optionen="{ '': `wie Kategorie (${BEREICHE[KATEGORIEN[u.kategorie]?.bereich ?? 'ideell']})`, ...BEREICHE }" />
      <BasisFeld v-if="projekte && Object.keys(projekte).length" v-model="u.projekt" label="Projekt" name="projekt" :optionen="{ '': 'Verein allgemein', ...projekte }" />
      <BasisFeld v-model="u.termin" label="Termin" name="termin" :optionen="{ '': '– keiner –', ...termine }" />
    </div>
    <p v-if="belegeVorher.length" class="ueberweisung__hinweis">{{ belegeVorher.length === 1 ? 'Der Beleg' : `Die ${belegeVorher.length} Belege` }} vom letzten Versuch {{ belegeVorher.length === 1 ? 'ist' : 'sind' }} noch dabei.</p>
    <VereinsheimBelegFeld v-model="belege" label="Belege" hinweis="Foto oder PDF, wenn es einen gibt" />
    <div class="ueberweisung__knoepfe">
      <BasisKnopf type="submit" :disabled="sendet">{{ sendet ? 'Wird beauftragt …' : 'Mit pushTAN überweisen' }}</BasisKnopf>
      <button type="button" class="ueberweisung__weg" @click="emit('abbrechen')">Abbrechen</button>
    </div>
    <p class="ueberweisung__hinweis">Das Geld geht erst raus, wenn du in deiner S-pushTAN-App freigibst. Ins Kassenbuch kommt die Überweisung danach von selbst.</p>
  </form>
</template>

<style scoped>
.ueberweisung {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
}

.ueberweisung h2 {
  margin: 0;
  font-size: var(--groesse-h4);
}

.ueberweisung__reihe {
  display: grid;
  align-items: start;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: var(--abstand-m);
}

.ueberweisung__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-m);
}

.ueberweisung__weg {
  border: 0;
  background: none;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.ueberweisung__hinweis {
  margin: 0;
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}
</style>
