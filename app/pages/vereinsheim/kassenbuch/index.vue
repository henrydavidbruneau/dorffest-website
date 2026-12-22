<script setup lang="ts">
// Kasse. Mitglieder: Auslage oder Rechnung (bezahlt der Verein direkt) einreichen (Beleg per Kamera oder Datei) und die eigenen sehen.
// Vorstand: zusätzlich der Kontostand. Kasse (Policy `Kasse`, beim User zusätzlich zur Rolle): Übersicht (Kontostand, Bankanbindung), alle Auslagen (genehmigen, auszahlen),
// Kassenbuch (Buchungen, Storno), Kontoumsätze (CSV/Bank → buchen) und Jahresabschluss.
// Rechte setzt Directus: Mitglieder können Buchungen, Umsätze und Kontostand gar nicht lesen.
import type { AuftragPosten, KasseAuslage, KasseProjekt, KasseUeberblick } from '#shared/types/kasse'

definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })
useSeoMeta({ title: 'Kasse · Vereinsheim', robots: 'noindex, nofollow' })

const { ich } = useVereinsheimIch()
const route = useRoute()
const router = useRouter()

type Reiter = 'uebersicht' | 'auslagen' | 'buchungen' | 'umsaetze' | 'projekte' | 'abschluss'
const REITER: Record<Reiter, string> = { uebersicht: 'Übersicht', auslagen: 'Auslagen & Rechnungen', buchungen: 'Kassenbuch', umsaetze: 'Kontoumsätze', projekte: 'Projekte', abschluss: 'Jahresabschluss' }
const reiter = computed<Reiter>({
  get: () => (ich.value?.kasse && String(route.query.reiter) in REITER ? route.query.reiter as Reiter : ich.value?.kasse ? 'uebersicht' : 'auslagen'),
  set: wert => router.replace({ query: { ...route.query, reiter: wert } }),
})

const offenesFormular = ref(route.query.neu === '1')

const { data, refresh } = useAsyncData('vh-kassenbuch', async () => {
  const kasse = !!ich.value?.kasse
  const [auslagen, termine, mitglieder, projekte] = await Promise.all([
    vh.liste<KasseAuslage>('auslagen', {
      // Buchung und Bankauftrag darf nur die Kasse lesen
      fields: `id,status,art,rechnungsnummer,faellig_am,verwendungszweck,titel,betrag,datum,notiz,kontoinhaber_in,iban,als_spende,spende_betrag,kategorie,bereich,grund,ausgezahlt_am,${kasse ? 'bank_auftrag.id,bank_auftrag.status,buchung.belegnummer,' : ''}termin.titel,genehmigt_von.first_name,projekt,einreicher_name,einreicher_email,projekt_freigabe,link.name,user_created.id,user_created.first_name,user_created.last_name,belege.directus_files_id.id,belege.directus_files_id.filename_download`,
      sort: '-datum,-id',
    }).then(l => kasse ? l : l.map(a => ({ ...a, bank_auftrag: null, buchung: null }))).catch(() => vh.liste<KasseAuslage>('auslagen', {
      // ältere Directus-Stände ohne die neuen Felder (directus-setup.mjs noch nicht gelaufen)
      fields: 'id,status,titel,betrag,datum,notiz,kontoinhaber_in,iban,termin.titel,user_created.id,user_created.first_name,user_created.last_name,belege.directus_files_id.id,belege.directus_files_id.filename_download',
      sort: '-datum,-id',
    }).then(l => l.map(a => ({ ...a, als_spende: null, spende_betrag: null, kategorie: null, bereich: null, grund: null, ausgezahlt_am: null, bank_auftrag: null, buchung: null, genehmigt_von: null, projekt: null, einreicher_name: null, einreicher_email: null, projekt_freigabe: null })))),
    vh.liste<{ id: number, titel: string, beginn: string | null }>('termine', { fields: 'id,titel,beginn', sort: '-beginn', limit: 60 }),
    kasse ? vh.liste<{ id: number, vorname: string, nachname: string }>('mitglieder', { fields: 'id,vorname,nachname', filter: { status: { _eq: 'aktiv' } }, sort: 'nachname' }) : Promise.resolve([]),
    // Projekte (z.B. DPAT) – vor dem Directus-Setup gibt es die Collection noch nicht
    vh.liste<KasseProjekt>('projekte', { fields: kasse ? '*' : 'id,name,slug,status', sort: 'name' }).catch(() => [] as KasseProjekt[]),
  ])
  return {
    auslagen,
    projekte,
    projektNamen: Object.fromEntries(projekte.map(p => [String(p.id), p.name])),
    aktiveProjekte: Object.fromEntries(projekte.filter(p => p.status === 'aktiv').map(p => [String(p.id), p.name])),
    termine: Object.fromEntries(termine.map(t => [String(t.id), `${t.titel}${t.beginn ? ` (${datumLang(t.beginn)})` : ''}`])),
    mitglieder: Object.fromEntries(mitglieder.map(m => [String(m.id), `${m.vorname} ${m.nachname}`])),
  }
}, { server: false, default: () => ({ auslagen: [], projekte: [], projektNamen: {}, aktiveProjekte: {}, termine: {}, mitglieder: {} }) })

// Übersicht nur für die Kasse; der übrige Vorstand sieht nur den Kontostand
const { data: stand, refresh: standNeu } = useAsyncData('vh-kasse-stand', () => ich.value?.kasse ? $fetch<KasseUeberblick>('/api/vereinsheim/kasse/stand') : Promise.resolve(null), { server: false, default: () => null, watch: [() => ich.value?.kasse] })
const { data: kontostand } = useAsyncData('vh-kasse-kontostand', () => (ich.value?.vorstand && !ich.value?.kasse)
  ? vh.einzel<{ kontostand: string | null, kontostand_am: string | null }>('kasse', { fields: 'kontostand,kontostand_am' }).catch(() => null)
  : Promise.resolve(null), { server: false, default: () => null })
const bankBereit = computed(() => !!stand.value?.kasse.bank_status && stand.value.kasse.bank_status !== 'nicht_eingerichtet')


// Neue Überweisung: nur mit eigenem eingerichteten pushTAN-Zugang (wie beim Auszahlen, Server: zugangFuer())
const darfUeberweisen = computed(() => {
  if (!ich.value?.kasse || !bankBereit.value) return false
  const zugeordnet = (stand.value?.kasse.bank_zugaenge ?? []).some(z => (z.vereinsheim ?? []).length)
  return !!ich.value.bank_zugang?.eingerichtet || !zugeordnet
})
const ueberweisung = ref<{ vorlage: AuftragPosten | null, nr: number } | null>(null)
function ueberweisungOeffnen(vorlage: AuftragPosten | null = null) {
  offenesFormular.value = false
  ueberweisung.value = { vorlage, nr: Date.now() } // nr: anderer Auftrag → Formular neu ausfüllen
  if (vorlage) window.scrollTo({ top: 0, behavior: 'instant' })
}
function auslageUmschalten() {
  ueberweisung.value = null
  offenesFormular.value = !offenesFormular.value
}
async function ueberweisungFertig() {
  ueberweisung.value = null
  reiter.value = 'uebersicht' // dort steht, wie weit die Überweisung ist
  await standNeu()
}

async function alles() {
  await Promise.all([refresh(), standNeu()])
}
</script>

<template>
  <div class="kasse">
    <VereinsheimKopf titel="Die" hervorhebung="Kasse" :zusatz="ich?.kasse ? 'Auslagen, Rechnungen, Kassenbuch und Konto' : 'Deine Auslagen und Rechnungen'">
      <BasisKnopf v-if="darfUeberweisen" variante="outline" @click="ueberweisung ? ueberweisung = null : ueberweisungOeffnen()">{{ ueberweisung ? 'Doch nicht' : '+ Überweisung' }}</BasisKnopf>
      <BasisKnopf @click="auslageUmschalten">{{ offenesFormular ? 'Doch nicht' : '+ Auslage oder Rechnung' }}</BasisKnopf>
    </VereinsheimKopf>

    <VereinsheimKasseAuslageFormular v-if="offenesFormular" class="kasse__formular" :termine="data.termine" :projekte="data.aktiveProjekte" @fertig="offenesFormular = false; alles()" @abbrechen="offenesFormular = false" />
    <VereinsheimKasseUeberweisungFormular v-if="ueberweisung" :key="ueberweisung.nr" class="kasse__formular" :vorlage="ueberweisung.vorlage" :termine="data.termine" :projekte="data.aktiveProjekte" @fertig="ueberweisungFertig" @abbrechen="ueberweisung = null" />

    <div v-if="kontostand" class="vh-karte kasse__stand">
      <p class="kasse__stand-titel">Kontostand Vereinskonto</p>
      <p class="kasse__stand-zahl">{{ kontostand.kontostand !== null ? euro(kontostand.kontostand) : '–' }}</p>
      <p class="kasse__stand-klein">{{ kontostand.kontostand_am ? `Stand ${datumLang(kontostand.kontostand_am)}, ${uhrzeit(kontostand.kontostand_am)} Uhr` : 'noch nicht von der Bank abgerufen' }}</p>
    </div>

    <nav v-if="ich?.kasse" class="kasse__reiter" aria-label="Bereiche der Kasse">
      <button v-for="(text, key) in REITER" :key="key" type="button" :aria-current="reiter === key ? 'page' : undefined" @click="reiter = key">
        {{ text }}
        <span v-if="key === 'auslagen' && stand?.offeneAuslagen.anzahl" class="kasse__zahl">{{ stand.offeneAuslagen.anzahl }}</span>
        <span v-if="key === 'umsaetze' && stand?.umsaetzeOffen" class="kasse__zahl">{{ stand.umsaetzeOffen }}</span>
      </button>
    </nav>

    <VereinsheimKasseUebersicht v-if="ich?.kasse && reiter === 'uebersicht'" :stand="stand" :darf-ueberweisen="darfUeberweisen" @geaendert="standNeu" @reiter="reiter = $event" @korrigieren="ueberweisungOeffnen" />
    <VereinsheimKasseAuslagen v-else-if="reiter === 'auslagen'" :auslagen="data.auslagen" :kasse="!!ich?.kasse" :bank-bereit="bankBereit" :projekte="data.projektNamen" :bank-zugaenge="stand?.kasse.bank_zugaenge ?? []" @geaendert="alles" />
    <VereinsheimKasseBuchungen v-else-if="reiter === 'buchungen'" :termine="data.termine" :mitglieder="data.mitglieder" :projekte="data.projektNamen" :aktive-projekte="data.aktiveProjekte" @geaendert="standNeu" />
    <VereinsheimKasseUmsaetze v-else-if="reiter === 'umsaetze'" :termine="data.termine" :mitglieder="data.mitglieder" :projekte="data.aktiveProjekte" :regeln="data.projekte" @geaendert="standNeu" />
    <VereinsheimKasseProjekte v-else-if="reiter === 'projekte'" :projekte="data.projekte" @geaendert="alles" />
    <VereinsheimKasseAbschluss v-else-if="reiter === 'abschluss'" :gesperrt-bis="stand?.kasse.gesperrt_bis ?? null" :projekte="data.projekte" @geaendert="standNeu" />
  </div>
</template>

<style scoped>
.kasse {
  max-width: 68rem;
  margin-inline: auto;
}

.kasse__formular {
  margin-bottom: var(--abstand-xl);
}

.kasse__stand {
  margin-bottom: var(--abstand-m);
}

.kasse__stand p {
  margin: 0;
}

.kasse__stand-titel {
  font-size: var(--groesse-xs);
  font-weight: 700;
  text-transform: uppercase;
}

.kasse__stand-zahl {
  font-family: var(--schrift-display);
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  font-variant-numeric: tabular-nums;
}

.kasse__stand-klein {
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}

.kasse__reiter {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-bottom: var(--abstand-m);
  border-bottom: 2px solid var(--farbe-schwarz);
}

.kasse__reiter button {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: -2px;
  padding: 0.5rem 1rem;
  border: 2px solid transparent;
  border-radius: var(--radius-m) var(--radius-m) 0 0;
  background: none;
  font: inherit;
  cursor: pointer;
}

.kasse__reiter button[aria-current='page'] {
  border-color: var(--farbe-schwarz);
  border-bottom-color: var(--farbe-creme);
  background: var(--farbe-creme);
  font-weight: 700;
}

.kasse__zahl {
  min-width: 1.4rem;
  padding: 0 0.35rem;
  border-radius: 999px;
  background: var(--farbe-orange);
  color: var(--farbe-weiss);
  font-size: var(--groesse-xs);
  font-weight: 700;
  text-align: center;
}

@media (max-width: 760px) {
  .kasse__reiter {
    overflow-x: auto;
    flex-wrap: nowrap;
  }

  .kasse__reiter button {
    flex-shrink: 0;
  }
}
</style>
