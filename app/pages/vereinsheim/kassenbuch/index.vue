<script setup lang="ts">
// Kasse. Mitglieder: Auslage einreichen (Beleg per Kamera oder Datei) und die eigenen sehen.
// Vorstand: zusätzlich Übersicht (Kontostand, Bankanbindung), alle Auslagen (genehmigen, auszahlen),
// Kassenbuch (Buchungen, Storno), Kontoumsätze (CSV/Bank → buchen) und Jahresabschluss.
// Rechte setzt Directus: Mitglieder können Buchungen, Umsätze und Kontostand gar nicht lesen.
import type { KasseAuslage, KasseProjekt, KasseUeberblick } from '#shared/types/kasse'

definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })
useSeoMeta({ title: 'Kasse · Vereinsheim', robots: 'noindex, nofollow' })

const { ich } = useVereinsheimIch()
const route = useRoute()
const router = useRouter()

type Reiter = 'uebersicht' | 'auslagen' | 'buchungen' | 'umsaetze' | 'projekte' | 'abschluss'
const REITER: Record<Reiter, string> = { uebersicht: 'Übersicht', auslagen: 'Auslagen', buchungen: 'Kassenbuch', umsaetze: 'Kontoumsätze', projekte: 'Projekte', abschluss: 'Jahresabschluss' }
const reiter = computed<Reiter>({
  get: () => (ich.value?.vorstand && String(route.query.reiter) in REITER ? route.query.reiter as Reiter : ich.value?.vorstand ? 'uebersicht' : 'auslagen'),
  set: wert => router.replace({ query: { ...route.query, reiter: wert } }),
})

const offenesFormular = ref(route.query.neu === '1')

const { data, refresh } = useAsyncData('vh-kassenbuch', async () => {
  const vorstand = !!ich.value?.vorstand
  const [auslagen, termine, mitglieder, projekte] = await Promise.all([
    vh.liste<KasseAuslage>('auslagen', {
      // Buchung und Bankauftrag darf nur der Vorstand lesen
      fields: `id,status,titel,betrag,datum,notiz,kontoinhaber_in,iban,als_spende,kategorie,bereich,grund,ausgezahlt_am,${vorstand ? 'bank_auftrag.id,bank_auftrag.status,buchung.belegnummer,' : ''}termin.titel,genehmigt_von.first_name,projekt,einreicher_name,einreicher_email,projekt_freigabe,user_created.id,user_created.first_name,user_created.last_name,belege.directus_files_id.id,belege.directus_files_id.filename_download`,
      sort: '-datum,-id',
    }).then(l => vorstand ? l : l.map(a => ({ ...a, bank_auftrag: null, buchung: null }))).catch(() => vh.liste<KasseAuslage>('auslagen', {
      // ältere Directus-Stände ohne die neuen Felder (directus-setup.mjs noch nicht gelaufen)
      fields: 'id,status,titel,betrag,datum,notiz,kontoinhaber_in,iban,termin.titel,user_created.id,user_created.first_name,user_created.last_name,belege.directus_files_id.id,belege.directus_files_id.filename_download',
      sort: '-datum,-id',
    }).then(l => l.map(a => ({ ...a, als_spende: null, kategorie: null, bereich: null, grund: null, ausgezahlt_am: null, bank_auftrag: null, buchung: null, genehmigt_von: null, projekt: null, einreicher_name: null, einreicher_email: null, projekt_freigabe: null })))),
    vh.liste<{ id: number, titel: string, beginn: string | null }>('termine', { fields: 'id,titel,beginn', sort: '-beginn', limit: 60 }),
    vorstand ? vh.liste<{ id: number, vorname: string, nachname: string }>('mitglieder', { fields: 'id,vorname,nachname', filter: { status: { _eq: 'aktiv' } }, sort: 'nachname' }) : Promise.resolve([]),
    // Projekte (z.B. DPAT) – vor dem Directus-Setup gibt es die Collection noch nicht
    vh.liste<KasseProjekt>('projekte', { fields: vorstand ? '*' : 'id,name,slug,status', sort: 'name' }).catch(() => [] as KasseProjekt[]),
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

// Übersicht/Kontostand nur für den Vorstand
const { data: stand, refresh: standNeu } = useAsyncData('vh-kasse-stand', () => ich.value?.vorstand ? $fetch<KasseUeberblick>('/api/vereinsheim/kasse/stand') : Promise.resolve(null), { server: false, default: () => null, watch: [() => ich.value?.vorstand] })
const bankBereit = computed(() => !!stand.value?.kasse.bank_status && stand.value.kasse.bank_status !== 'nicht_eingerichtet')

async function alles() {
  await Promise.all([refresh(), standNeu()])
}
</script>

<template>
  <div class="kasse">
    <VereinsheimKopf titel="Die" hervorhebung="Kasse" :zusatz="ich?.vorstand ? 'Auslagen, Kassenbuch und Konto' : 'Deine Auslagen'">
      <BasisKnopf @click="offenesFormular = !offenesFormular">{{ offenesFormular ? 'Doch nicht' : '+ Auslage einreichen' }}</BasisKnopf>
    </VereinsheimKopf>

    <VereinsheimKasseAuslageFormular v-if="offenesFormular" class="kasse__formular" :termine="data.termine" :projekte="data.aktiveProjekte" @fertig="offenesFormular = false; alles()" @abbrechen="offenesFormular = false" />

    <nav v-if="ich?.vorstand" class="kasse__reiter" aria-label="Bereiche der Kasse">
      <button v-for="(text, key) in REITER" :key="key" type="button" :aria-current="reiter === key ? 'page' : undefined" @click="reiter = key">
        {{ text }}
        <span v-if="key === 'auslagen' && stand?.offeneAuslagen.anzahl" class="kasse__zahl">{{ stand.offeneAuslagen.anzahl }}</span>
        <span v-if="key === 'umsaetze' && stand?.umsaetzeOffen" class="kasse__zahl">{{ stand.umsaetzeOffen }}</span>
      </button>
    </nav>

    <VereinsheimKasseUebersicht v-if="ich?.vorstand && reiter === 'uebersicht'" :stand="stand" @geaendert="standNeu" @reiter="reiter = $event" />
    <VereinsheimKasseAuslagen v-else-if="reiter === 'auslagen'" :auslagen="data.auslagen" :vorstand="!!ich?.vorstand" :bank-bereit="bankBereit" :projekte="data.projektNamen" :bank-zugaenge="stand?.kasse.bank_zugaenge ?? []" @geaendert="alles" />
    <VereinsheimKasseBuchungen v-else-if="reiter === 'buchungen'" :termine="data.termine" :mitglieder="data.mitglieder" :projekte="data.projektNamen" :aktive-projekte="data.aktiveProjekte" @geaendert="standNeu" />
    <VereinsheimKasseUmsaetze v-else-if="reiter === 'umsaetze'" :termine="data.termine" :mitglieder="data.mitglieder" :projekte="data.aktiveProjekte" @geaendert="standNeu" />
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
