<script setup lang="ts">
// Kontoumsätze (Kasse): kommen vom Bank-Dienst oder per CSV-Upload. Jeder Umsatz bekommt eine
// Buchung – neu buchen, einer vorhandenen Buchung zuordnen (z.B. ausgezahlte Auslage) oder ignorieren.
// Einzahlungen für ein Projekt (z.B. PayPal/Zeffy für DPAT) erkennt die Kasse an den Stichwörtern des
// Projekts und bucht sie auf Knopfdruck (einzeln oder alle) in dessen Topf.
import type { BuchungVorlage, KasseBuchung, KasseProjekt, KasseUmsatz } from '#shared/types/kasse'

const props = defineProps<{ termine: Record<string, string>, mitglieder: Record<string, string>, projekte?: Record<string, string>, regeln?: KasseProjekt[] }>()
const emit = defineEmits<{ geaendert: [] }>()
const { zeige, fehler } = useVereinsheimMeldung()

const ansicht = ref<'offen' | 'alle'>('offen')
const { data, refresh } = useAsyncData('vh-kasse-umsaetze', async () => {
  const [umsaetze, kandidaten] = await Promise.all([
    vh.liste<KasseUmsatz>('bank_umsaetze', {
      fields: 'id,datum,betrag,gegenpartei,gegen_iban,verwendungszweck,buchungstext,ignoriert,buchung',
      ...(ansicht.value === 'offen' ? { filter: { _and: [{ buchung: { _null: true } }, { ignoriert: { _neq: true } }] } } : { limit: 300 }),
      sort: '-datum,-id',
    }),
    // Bank-Buchungen ohne Kontoumsatz (z.B. per GiroCode ausgezahlte Auslagen) – zum Zuordnen
    vh.liste<Pick<KasseBuchung, 'id' | 'belegnummer' | 'datum' | 'betrag' | 'text'>>('buchungen', {
      fields: 'id,belegnummer,datum,betrag,text',
      filter: { _and: [{ konto: { _eq: 'bank' } }, { bank_umsatz: { _null: true } }, { storniert: { _neq: true } }, { storno_von: { _null: true } }] },
      sort: '-datum',
      limit: 200,
    }),
  ])
  return { umsaetze, kandidaten }
}, { server: false, default: () => ({ umsaetze: [], kandidaten: [] }), watch: [ansicht] })

const tageZwischen = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000
const passende = (u: KasseUmsatz) => data.value.kandidaten.filter(b => Math.abs(Number(b.betrag) - Number(u.betrag)) < 0.005 && tageZwischen(b.datum, u.datum) <= 21)

// Mitglied am Namen erkennen (für Beiträge)
const normal = (t: string) => t.toLowerCase().replace(/[^a-zäöüß]+/g, ' ').trim()
function mitgliedZu(name: string | null): number | undefined {
  if (!name) return undefined
  const n = normal(name)
  const treffer = Object.entries(props.mitglieder).find(([, m]) => normal(m).split(' ').every(teil => n.includes(teil)))
  return treffer ? Number(treffer[0]) : undefined
}

// ---------- Projekt-Einzahlungen ----------
const aktive = computed(() => (props.regeln ?? []).filter(p => p.status === 'aktiv'))
const offen = (u: KasseUmsatz) => !u.buchung && !u.ignoriert
const vorschlag = (u: KasseUmsatz) => (offen(u) ? projektFuerUmsatz(u, aktive.value) : null)
const erkannt = computed(() => data.value.umsaetze.filter(u => Number(u.betrag) > 0 && vorschlag(u)))
const sortiert = ref(false)

async function einsortieren(posten: { umsatz: number, projekt: number }[]) {
  if (!posten.length) return
  sortiert.value = true
  try {
    const r = await $fetch<{ gebucht: string[], fehler: string[] }>('/api/vereinsheim/kasse/einsortieren', { method: 'POST', body: { posten } })
    if (r.gebucht.length) zeige(r.gebucht.length === 1 ? `Gebucht: ${r.gebucht[0]}` : `${r.gebucht.length} Einzahlungen gebucht (${r.gebucht[0]} – ${r.gebucht.at(-1)}).`)
    if (r.fehler.length) fehler({ statusMessage: r.fehler.join(' · ') })
    await refresh()
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
  sortiert.value = false
}
function alleEinsortieren() {
  const summe = erkannt.value.reduce((s, u) => s + Number(u.betrag), 0)
  if (!window.confirm(`${erkannt.value.length} erkannte Einzahlung(en) über ${euro(summe)} den Projekten zubuchen?`)) return
  einsortieren(erkannt.value.map(u => ({ umsatz: u.id, projekt: vorschlag(u)!.projekt.id })))
}

const buchen = ref<BuchungVorlage | null>(null)
function buchenStarten(u: KasseUmsatz) {
  const betrag = Number(u.betrag)
  const mitglied = betrag > 0 ? mitgliedZu(u.gegenpartei) : undefined
  const zweck = u.verwendungszweck ?? ''
  const v = vorschlag(u)
  if (v) {
    buchen.value = { datum: u.datum, betrag, konto: 'bank', gegenpartei: u.gegenpartei, bank_umsatz: u.id, text: (zweck || u.buchungstext || u.gegenpartei || '').slice(0, 200), projekt: v.projekt.id, kategorie: betrag > 0 ? projektKategorie(v.projekt) : undefined }
    if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  buchen.value = {
    datum: u.datum, betrag, konto: 'bank', gegenpartei: u.gegenpartei, bank_umsatz: u.id,
    text: (zweck || u.buchungstext || u.gegenpartei || '').slice(0, 200),
    kategorie: mitglied && /beitrag|mitglied/i.test(zweck) ? 'mitgliedsbeitrag' : /spende/i.test(zweck) && betrag > 0 ? 'spende' : /entgelt|kontof|geb(ü|ue)hr/i.test(`${zweck} ${u.buchungstext ?? ''}`) && betrag < 0 ? 'verwaltung' : undefined,
    mitglied,
  }
  if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function aktion(u: KasseUmsatz, was: 'zuordnen' | 'ignorieren' | 'zurueckholen', body: Record<string, unknown> = {}) {
  try {
    await $fetch(`/api/vereinsheim/kasse/umsaetze/${u.id}/${was}`, { method: 'POST', body })
    zeige({ zuordnen: 'Zugeordnet.', ignorieren: 'Ignoriert.', zurueckholen: 'Wieder offen.' }[was])
    await refresh()
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
}

async function gebucht() {
  buchen.value = null
  await refresh()
  emit('geaendert')
}

// ---------- CSV-Import ----------
const importiert = ref(false)
async function csvGewaehlt(e: Event) {
  const feld = e.target as HTMLInputElement
  const datei = feld.files?.[0]
  feld.value = ''
  if (!datei) return
  importiert.value = true
  try {
    const roh = await datei.arrayBuffer()
    // Sparkasse exportiert in Windows-1252 – erst UTF-8 versuchen, sonst so lesen
    let csv: string
    try {
      csv = new TextDecoder('utf-8', { fatal: true }).decode(roh)
    }
    catch {
      csv = new TextDecoder('windows-1252').decode(roh)
    }
    const r = await $fetch<{ neu: number, schonDa: number, vorgemerkt: number, uebersprungen: number }>('/api/vereinsheim/kasse/import', { method: 'POST', body: { csv } })
    zeige(`${r.neu} neue Umsätze${r.schonDa ? `, ${r.schonDa} schon da` : ''}${r.vorgemerkt ? `, ${r.vorgemerkt} vorgemerkte übersprungen` : ''}.`)
    await refresh()
    emit('geaendert')
  }
  catch (err) {
    fehler(err)
  }
  importiert.value = false
}

defineExpose({ refresh })
</script>

<template>
  <div class="umsaetze">
    <VereinsheimKasseBuchungFormular v-if="buchen" :key="buchen.bank_umsatz" :vorlage="buchen" :termine="props.termine" :mitglieder="props.mitglieder" :projekte="props.projekte" @fertig="gebucht" @abbrechen="buchen = null" />

    <div class="vh-karte">
      <div class="umsaetze__kopf">
        <div class="umsaetze__filter" role="group" aria-label="Welche Umsätze?">
          <button type="button" :aria-pressed="ansicht === 'offen'" @click="ansicht = 'offen'">Ohne Buchung</button>
          <button type="button" :aria-pressed="ansicht === 'alle'" @click="ansicht = 'alle'">Alle</button>
        </div>
        <BasisKnopf v-if="erkannt.length > 1" groesse="klein" :disabled="sortiert" @click="alleEinsortieren">{{ sortiert ? 'Bucht …' : `${erkannt.length} erkannte Projekt-Einzahlungen zubuchen` }}</BasisKnopf>
        <label class="umsaetze__import">
          <input type="file" accept=".csv,text/csv" class="umsaetze__datei" @change="csvGewaehlt">
          {{ importiert ? 'Liest ein …' : '⬆ Kontoauszug (CSV) hochladen' }}
        </label>
      </div>
      <p class="umsaetze__tipp">
        Sparkasse: Online-Banking → Umsätze → Zeitraum wählen → Export „CSV-CAMT“. Doppelte Umsätze erkennt das Vereinsheim selbst.
      </p>

      <p v-if="!data.umsaetze.length" class="umsaetze__leer">{{ ansicht === 'offen' ? 'Alle Kontoumsätze sind gebucht. 🎉' : 'Noch keine Kontoumsätze.' }}</p>
      <ul class="umsaetze__liste">
        <li v-for="u in data.umsaetze" :key="u.id" class="umsatz" :class="{ 'umsatz--fertig': u.buchung || u.ignoriert }">
          <span class="umsatz__datum">{{ datumLang(u.datum) }}</span>
          <div class="umsatz__text">
            <strong>{{ u.gegenpartei || u.buchungstext || 'Unbekannt' }}</strong>
            <span v-if="u.buchungstext && u.gegenpartei" class="klein"> · {{ u.buchungstext }}</span>
            <p v-if="u.verwendungszweck" class="klein umsatz__zweck">{{ u.verwendungszweck }}</p>
            <p v-if="vorschlag(u)" class="klein umsatz__erkannt">
              gehört wohl zu <strong>{{ vorschlag(u)!.projekt.name }}</strong> (erkannt an „{{ vorschlag(u)!.stichwort }}“)
            </p>
            <div v-if="!u.buchung && !u.ignoriert" class="umsatz__knoepfe">
              <button v-if="vorschlag(u) && Number(u.betrag) > 0" type="button" class="knopf knopf--haupt" :disabled="sortiert" @click="einsortieren([{ umsatz: u.id, projekt: vorschlag(u)!.projekt.id }])">
                → {{ vorschlag(u)!.projekt.name }} als {{ KATEGORIEN[projektKategorie(vorschlag(u)!.projekt)]?.text }}
              </button>
              <button type="button" class="knopf" :class="{ 'knopf--haupt': !(vorschlag(u) && Number(u.betrag) > 0) }" @click="buchenStarten(u)">Buchen</button>
              <template v-if="Number(u.betrag) > 0 && !vorschlag(u)">
                <button v-for="p in aktive" :key="p.id" type="button" class="knopf knopf--projekt" :disabled="sortiert" :title="`Als ${KATEGORIEN[projektKategorie(p)]?.text} für ${p.name} buchen`" @click="einsortieren([{ umsatz: u.id, projekt: p.id }])">→ {{ p.name }}</button>
              </template>
              <button v-for="b in passende(u)" :key="b.id" type="button" class="knopf" @click="aktion(u, 'zuordnen', { buchung: b.id })">= {{ b.belegnummer }} „{{ b.text.slice(0, 40) }}“</button>
              <button type="button" class="knopf knopf--leise" @click="aktion(u, 'ignorieren')">Ignorieren</button>
            </div>
            <p v-else class="klein">
              {{ u.buchung ? 'gebucht' : 'ignoriert' }}
              <button v-if="u.ignoriert" type="button" class="knopf knopf--leise" @click="aktion(u, 'zurueckholen')">zurückholen</button>
            </p>
          </div>
          <span class="umsatz__betrag" :class="Number(u.betrag) < 0 ? 'minus' : 'plus'">{{ euro(u.betrag) }}</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.umsaetze {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
}

.umsaetze__kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--abstand-s);
}

.umsaetze__filter button {
  padding: 0.3rem 0.9rem;
  border: 1.5px solid var(--farbe-schwarz);
  background: var(--farbe-weiss);
  font: inherit;
  cursor: pointer;
}

.umsaetze__filter button:first-child {
  border-radius: var(--radius-m) 0 0 var(--radius-m);
}

.umsaetze__filter button:last-child {
  border-left: 0;
  border-radius: 0 var(--radius-m) var(--radius-m) 0;
}

.umsaetze__filter button[aria-pressed='true'] {
  background: var(--farbe-lila);
  color: var(--farbe-creme);
}

.umsaetze__import {
  padding: 0.4rem 0.9rem;
  border: 1.5px dashed var(--farbe-schwarz);
  border-radius: var(--radius-m);
  background: var(--farbe-weiss);
  cursor: pointer;
}

.umsaetze__import:focus-within {
  outline: 2px solid var(--farbe-lila);
  outline-offset: 2px;
}

.umsaetze__datei {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

.umsaetze__tipp {
  margin: var(--abstand-s) 0 var(--abstand-m);
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}

.umsaetze__liste {
  margin: 0;
  padding: 0;
  list-style: none;
}

.umsatz {
  display: grid;
  grid-template-columns: 6.5rem 1fr auto;
  gap: var(--abstand-2xs) var(--abstand-m);
  padding: var(--abstand-s) 0;
  border-bottom: 1px solid var(--vh-rand);
}

.umsatz--fertig {
  color: var(--vh-gedaempft);
}

.umsatz__datum,
.klein {
  font-size: var(--groesse-xs);
}

.umsatz__zweck {
  margin: 0.2rem 0 0;
  overflow-wrap: anywhere;
}

.umsatz__text p {
  margin: 0.2rem 0 0;
}

.umsatz__knoepfe {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.4rem;
}

.knopf {
  padding: 0.2rem 0.7rem;
  border: 1.5px solid var(--farbe-schwarz);
  border-radius: var(--radius-m);
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.knopf--haupt {
  border-color: var(--farbe-lila);
  background: var(--farbe-lila);
  color: var(--farbe-creme);
}

.knopf--projekt {
  border-color: var(--farbe-orange);
}

.knopf:disabled {
  opacity: 0.5;
  cursor: wait;
}

.umsatz__erkannt {
  color: var(--farbe-orange-text, #8a4b00);
}

.knopf--leise {
  border-color: var(--vh-rand-stark);
  color: var(--vh-gedaempft);
}

.umsatz__betrag {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.minus {
  color: #a1260d;
}

.plus {
  color: #1f7a3a;
}

@media (max-width: 760px) {
  .umsatz {
    grid-template-columns: 1fr auto;
  }

  .umsatz__datum {
    grid-column: 1 / -1;
  }
}
</style>
