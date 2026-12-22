<script setup lang="ts">
// Kassen-Übersicht (Kasse): Kontostand laut Bank und laut Kassenbuch, Barkasse, was zu tun ist,
// Bankanbindung (Abruf, laufende Aufträge mit pushTAN-Hinweis) und die Freigabe-Grenze.
import type { AuftragPosten, KasseUeberblick } from '#shared/types/kasse'

const props = defineProps<{ stand: KasseUeberblick | null, darfUeberweisen?: boolean }>()
const emit = defineEmits<{ geaendert: [], reiter: [reiter: 'auslagen' | 'umsaetze'], korrigieren: [posten: AuftragPosten] }>()
const { zeige, fehler } = useVereinsheimMeldung()

const k = computed(() => props.stand?.kasse)
const bankDa = computed(() => !!k.value?.bank_status && k.value.bank_status !== 'nicht_eingerichtet')
const abweichung = computed(() => {
  if (!props.stand || k.value?.kontostand === null || k.value?.kontostand === undefined) return null
  const d = Math.round((Number(k.value.kontostand) - props.stand.bank) * 100) / 100
  return Math.abs(d) >= 0.01 ? d : 0
})
const { ich } = useVereinsheimIch()
const zugangName = (schluessel: string | null | undefined) => props.stand?.kasse.bank_zugaenge.find(z => z.schluessel === schluessel)?.name ?? null
const laeuft = computed(() => props.stand?.auftraege.some(a => ['offen', 'laeuft', 'tan'].includes(a.status)) ?? false)
// Wem gehört das Geld? Nur interessant, sobald es Projekt-Töpfe gibt (z.B. DPAT)
const toepfe = computed(() => props.stand?.toepfe ?? [])
const mitProjekten = computed(() => toepfe.value.length > 1)
const gesamt = computed(() => toepfe.value.reduce((s, t) => s + t.guthaben, 0))
const anteil = (w: number) => (gesamt.value > 0 && w > 0 ? Math.max(1, Math.round((w / gesamt.value) * 100)) : 0)
const TOPF_FARBEN = ['var(--farbe-lila)', 'var(--farbe-orange)', 'var(--farbe-flieder)', 'var(--farbe-gelb)', 'var(--farbe-pfirsich)']
watch(() => props.stand?.einsortiert, (n) => {
  if (n) zeige(`${n} Einzahlung${n === 1 ? '' : 'en'} automatisch einem Projekt zugebucht.`)
})

const BANK_STATUS = { nicht_eingerichtet: 'Nicht eingerichtet', ok: 'Verbunden', tan_noetig: 'Freigabe nötig', fehler: 'Fehler' }
const AUFTRAG_STATUS = { offen: 'wartet auf den Bank-Dienst', laeuft: 'läuft', tan: 'bitte in der S-pushTAN-App freigeben', erledigt: 'erledigt', fehler: 'fehlgeschlagen' }

async function abrufen() {
  try {
    await $fetch('/api/vereinsheim/kasse/abrufen', { method: 'POST' })
    zeige('Abruf beauftragt.')
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
}

// Solange ein Auftrag läuft, alle 4 Sekunden nachsehen
let uhr: ReturnType<typeof setInterval> | undefined
watch(laeuft, (ja) => {
  clearInterval(uhr)
  if (ja) uhr = setInterval(() => emit('geaendert'), 4000)
}, { immediate: true })
onBeforeUnmount(() => clearInterval(uhr))

const grenze = ref('')
watch(() => k.value?.freigabe_ab, (w) => {
  grenze.value = w === null || w === undefined ? '100' : String(Number(w))
}, { immediate: true })
async function grenzeSpeichern() {
  try {
    await vh.einzelAendern('kasse', { freigabe_ab: Number(grenze.value.replace(',', '.')) || 0 })
    zeige('Gespeichert.')
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
}
</script>

<template>
  <div v-if="stand" class="ueber">
    <div class="ueber__kacheln">
      <div class="vh-karte ueber__kachel">
        <p class="ueber__titel">Bankkonto laut Bank</p>
        <p class="ueber__zahl">{{ k?.kontostand !== null && k?.kontostand !== undefined ? euro(k.kontostand) : '–' }}</p>
        <p class="ueber__klein">{{ k?.kontostand_am ? `Stand ${datumLang(k.kontostand_am)}, ${uhrzeit(k.kontostand_am)} Uhr` : bankDa ? 'noch nicht abgerufen' : 'Bankanbindung noch nicht eingerichtet' }}</p>
      </div>
      <div class="vh-karte ueber__kachel">
        <p class="ueber__titel">Bankkonto laut Kassenbuch</p>
        <p class="ueber__zahl">{{ euro(stand.bank) }}</p>
        <p v-if="abweichung" class="ueber__klein ueber__warn">{{ euro(abweichung) }} Unterschied – vermutlich noch nicht gebuchte Kontoumsätze.</p>
        <p v-else-if="abweichung === 0" class="ueber__klein ueber__gut">Stimmt mit der Bank überein ✓</p>
      </div>
      <div class="vh-karte ueber__kachel">
        <p class="ueber__titel">Barkasse</p>
        <p class="ueber__zahl">{{ euro(stand.bar) }}</p>
        <p class="ueber__klein">laut Kassenbuch – beim Zählen vergleichen</p>
      </div>
    </div>

    <div v-if="mitProjekten" class="vh-karte ueber__toepfe">
      <h2>Wem gehört das Geld?</h2>
      <p class="ueber__klein">Bank + Barkasse laut Kassenbuch ({{ euro(gesamt) }}), aufgeteilt nach Töpfen. Einzahlungen fürs Projekt unter „Kontoumsätze“ zubuchen, Startguthaben unter „Projekte“ → „Geld umbuchen“.</p>
      <div v-if="gesamt > 0" class="ueber__balken" aria-hidden="true">
        <span v-for="(t, i) in toepfe" :key="t.projekt ?? 'verein'" :style="{ width: `${anteil(t.guthaben)}%`, background: TOPF_FARBEN[i % TOPF_FARBEN.length] }" />
      </div>
      <ul class="ueber__topfliste">
        <li v-for="(t, i) in toepfe" :key="t.projekt ?? 'verein'">
          <span class="ueber__punkt" :style="{ background: TOPF_FARBEN[i % TOPF_FARBEN.length] }" />
          <span>{{ t.name }}</span>
          <strong :class="{ ueber__warn: t.guthaben < 0 }">{{ euro(t.guthaben) }}</strong>
        </li>
      </ul>
      <p v-if="toepfe.some(t => t.guthaben < 0)" class="ueber__klein ueber__warn">Ein Topf ist im Minus – dort wurde mehr ausgegeben als eingenommen oder umgebucht.</p>
    </div>

    <div class="vh-karte ueber__todo">
      <h2>Zu tun</h2>
      <ul>
        <li v-if="stand.offeneAuslagen.ueberfaellig" class="ueber__warn"><button type="button" @click="emit('reiter', 'auslagen')">{{ stand.offeneAuslagen.ueberfaellig }} Rechnung(en) überfällig – bitte bezahlen</button></li>
        <li v-if="stand.offeneAuslagen.faellig"><button type="button" @click="emit('reiter', 'auslagen')">{{ stand.offeneAuslagen.faellig }} Rechnung(en) in den nächsten Tagen fällig</button></li>
        <li v-if="stand.offeneAuslagen.zuGenehmigen"><button type="button" @click="emit('reiter', 'auslagen')">{{ stand.offeneAuslagen.zuGenehmigen }} Auslage(n)/Rechnung(en) genehmigen</button></li>
        <li v-if="stand.offeneAuslagen.anzahl - stand.offeneAuslagen.zuGenehmigen > 0"><button type="button" @click="emit('reiter', 'auslagen')">{{ stand.offeneAuslagen.anzahl - stand.offeneAuslagen.zuGenehmigen }} genehmigte Auslage(n)/Rechnung(en) auszahlen</button></li>
        <li v-if="stand.umsaetzeOffen"><button type="button" @click="emit('reiter', 'umsaetze')">{{ stand.umsaetzeOffen }} Kontoumsatz/-umsätze buchen</button></li>
        <li v-if="!stand.offeneAuslagen.anzahl && !stand.umsaetzeOffen">Alles erledigt. 🎉</li>
      </ul>
    </div>

    <div class="vh-karte ueber__bank">
      <div class="ueber__bank-kopf">
        <h2>Bankanbindung</h2>
        <VereinsheimStempel :status="k?.bank_status === 'ok' ? 'aktiv' : k?.bank_status === 'nicht_eingerichtet' ? 'draft' : 'eingereicht'" />
        <span class="ueber__klein">{{ BANK_STATUS[k?.bank_status ?? 'nicht_eingerichtet'] }}</span>
      </div>
      <p v-if="k?.bank_meldung" class="ueber__meldung">{{ k.bank_meldung }}</p>
      <template v-if="bankDa">
        <div class="ueber__zeile">
          <BasisKnopf groesse="klein" variante="outline" :disabled="laeuft" @click="abrufen">{{ laeuft ? 'Läuft …' : 'Kontostand + Umsätze jetzt abrufen' }}</BasisKnopf>
        </div>
        <p class="ueber__klein">
          <template v-if="ich?.bank_zugang?.eingerichtet">Freigaben gehen an deine S-pushTAN-App (Bank-Zugang „{{ ich.bank_zugang.name }}“).</template>
          <template v-else-if="ich?.bank_zugang">Dein Bank-Zugang „{{ ich.bank_zugang.name }}“ ist noch nicht eingerichtet oder angehalten.</template>
          <template v-else-if="k?.bank_zugaenge.length">Für dich ist kein eigener Bank-Zugang hinterlegt: Abrufen geht über „{{ k.bank_zugaenge[0]?.name }}“, Überweisen per GiroCode.</template>
        </p>
        <ul v-if="stand.auftraege.length" class="ueber__auftraege">
          <li v-for="a in stand.auftraege" :key="a.id" :class="{ 'ist-tan': a.status === 'tan', 'ist-fehler': a.status === 'fehler' }">
            <strong>{{ a.art === 'abruf' ? 'Abruf' : `Überweisung ${euro(a.summe)}${a.posten?.[0] ? ` an ${a.posten[0].name}` : ''}` }}</strong><template v-if="zugangName(a.zugang)"> ({{ zugangName(a.zugang) }})</template>: {{ AUFTRAG_STATUS[a.status] }}
            <span v-if="a.meldung" class="ueber__klein"> – {{ a.meldung }}</span>
            <button v-if="a.status === 'fehler' && a.posten?.[0]?.frei && darfUeberweisen" type="button" class="ueber__korrigieren" @click="emit('korrigieren', a.posten[0])">Korrigieren und nochmal</button>
          </li>
        </ul>
        <p class="ueber__klein">Der Bank-Dienst ruft außerdem regelmäßig selbst ab. Verlangt die Sparkasse eine neue Freigabe (alle paar Monate), steht das hier – dann einmal „jetzt abrufen“ und in der S-pushTAN-App bestätigen.</p>
      </template>
      <p v-else class="ueber__klein">
        Bis die Bankanbindung läuft: Kontoauszug als CSV unter „Kontoumsätze“ hochladen und Auslagen per GiroCode überweisen. Einrichtung: <code>hetzner/bank/README.md</code>.
      </p>
    </div>

    <form class="vh-karte ueber__einstellung" @submit.prevent="grenzeSpeichern">
      <h2>Vier-Augen-Prinzip</h2>
      <p class="ueber__klein">Ab diesem Betrag darf niemand die eigene Auslage selbst genehmigen.</p>
      <div class="ueber__zeile">
        <BasisFeld v-model="grenze" label="Freigabe ab (€)" name="freigabe_ab" type="number" step="1" :min="0" />
        <BasisKnopf type="submit" groesse="klein" variante="outline">Speichern</BasisKnopf>
      </div>
    </form>
  </div>
  <p v-else>Lädt …</p>
</template>

<style scoped>
.ueber {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--abstand-m);
}

.ueber__kacheln {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--abstand-m);
}

.ueber h2 {
  margin: 0 0 var(--abstand-2xs);
  font-size: var(--groesse-h5, var(--groesse-l));
}

.ueber__titel {
  margin: 0;
  font-size: var(--groesse-xs);
  font-weight: 700;
  text-transform: uppercase;
}

.ueber__zahl {
  margin: 0.2rem 0;
  font-family: var(--schrift-display);
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  font-variant-numeric: tabular-nums;
}

.ueber__klein {
  margin: 0;
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}

.ueber__warn {
  color: #a1260d;
}

.ueber__gut {
  color: #1f7a3a;
}

.ueber__todo ul {
  margin: 0;
  padding-left: 1.2rem;
}

.ueber__todo button,
.ueber__korrigieren {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.ueber__bank {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--abstand-s);
}

.ueber__bank-kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-s);
}

.ueber__bank-kopf h2 {
  margin: 0;
}

.ueber__meldung {
  margin: 0;
  padding: var(--abstand-s);
  border-radius: var(--radius-m);
  background: var(--farbe-pfirsich);
}

.ueber__auftraege {
  margin: 0;
  padding-left: 1.2rem;
}

.ist-tan {
  font-weight: 700;
}

.ist-fehler {
  color: #a1260d;
}

.ueber__einstellung {
  grid-column: 1 / -1;
}

.ueber__toepfe {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-s);
  grid-column: 1 / -1;
}

.ueber__toepfe h2 {
  margin: 0;
}

.ueber__balken {
  display: flex;
  gap: 2px;
  height: 0.9rem;
  overflow: hidden;
  border-radius: var(--radius-m);
  background: var(--vh-rand);
}

.ueber__balken span {
  min-width: 0;
}

.ueber__topfliste {
  display: flex;
  flex-wrap: wrap;
  gap: var(--abstand-2xs) var(--abstand-l, 2rem);
  margin: 0;
  padding: 0;
  list-style: none;
}

.ueber__topfliste li {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.ueber__topfliste strong {
  font-variant-numeric: tabular-nums;
}

.ueber__punkt {
  width: 0.8rem;
  height: 0.8rem;
  border: 1px solid var(--farbe-schwarz);
  border-radius: 50%;
}

.ueber__zeile {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: var(--abstand-s);
  margin-top: var(--abstand-s);
}

@media (max-width: 760px) {
  .ueber {
    grid-template-columns: 1fr;
  }
}
</style>
