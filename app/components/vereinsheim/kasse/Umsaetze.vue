<script setup lang="ts">
// Kontoumsätze (Kasse): kommen vom Bank-Dienst oder per CSV-Upload. Wie in DATEV bleibt alles in der
// Liste; rechts Status + Schalter. Jeder Umsatz wird erledigt: neu buchen, vorhandenen Buchungen
// zuordnen (auch mehreren, wenn die Summe passt) oder „erledigt ohne Buchung“ (Schalter).
// Einzahlungen für ein Projekt (z.B. PayPal/Zeffy für DPAT) erkennt die Kasse an den Stichwörtern des
// Projekts und bucht sie auf Knopfdruck (einzeln oder alle) in dessen Topf. Passt kein Projekt, greifen
// die Stichwörter von „Verein allgemein“ (je Stichwort eine Kategorie, z.B. „Beitrag“ → Mitgliedsbeitrag).
import type { BuchungVorlage, KasseBuchung, KasseProjekt, KasseUmsatz } from '#shared/types/kasse'

const props = defineProps<{ termine: Record<string, string>, mitglieder: Record<string, string>, projekte?: Record<string, string>, regeln?: KasseProjekt[] }>()
const emit = defineEmits<{ geaendert: [] }>()
const { zeige, fehler } = useVereinsheimMeldung()

// Wie in DATEV: alles bleibt in der Liste, rechts der Status (offen / gebucht / erledigt ohne Buchung)
const ansicht = ref<'alle' | 'offen'>('alle')
type Kandidat = Pick<KasseBuchung, 'id' | 'belegnummer' | 'datum' | 'betrag' | 'text'>
const { data, refresh } = useAsyncData('vh-kasse-umsaetze', async () => {
  const [umsaetze, kandidaten] = await Promise.all([
    vh.liste<KasseUmsatz>('bank_umsaetze', {
      fields: 'id,datum,betrag,gegenpartei,gegen_iban,verwendungszweck,buchungstext,ignoriert,buchung',
      ...(ansicht.value === 'offen' ? { filter: { _and: [{ buchung: { _null: true } }, { ignoriert: { _neq: true } }] } } : { limit: 300 }),
      sort: '-datum,-id',
    }),
    // Bank-Buchungen ohne Kontoumsatz (z.B. ausgezahlte Auslagen) – zum Zuordnen
    vh.liste<Kandidat>('buchungen', {
      fields: 'id,belegnummer,datum,betrag,text',
      filter: { _and: [{ konto: { _eq: 'bank' } }, { bank_umsatz: { _null: true } }, { storniert: { _neq: true } }, { storno_von: { _null: true } }] },
      sort: '-datum',
      limit: 300,
    }),
  ])
  // welche Buchungen hängen an den gezeigten Umsätzen (auch mehrere je Umsatz)
  const ids = umsaetze.filter(u => u.buchung).map(u => u.id)
  const verknuepft = ids.length
    ? await vh.liste<{ id: number, belegnummer: string, bank_umsatz: number }>('buchungen', { fields: 'id,belegnummer,bank_umsatz', filter: { bank_umsatz: { _in: ids } }, sort: 'belegnummer' })
    : []
  const belege: Record<number, string[]> = {}
  for (const v of verknuepft) (belege[v.bank_umsatz] ??= []).push(v.belegnummer)
  return { umsaetze, kandidaten, belege }
}, { server: false, default: () => ({ umsaetze: [] as KasseUmsatz[], kandidaten: [] as Kandidat[], belege: {} as Record<number, string[]> }), watch: [ansicht] })

const anzahlOffen = computed(() => data.value.umsaetze.filter(offen).length)
const cent = (w: string | number) => Math.round(Number(w) * 100)
const tageZwischen = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000
/** Buchungen mit gleichem Vorzeichen in zeitlicher Nähe */
const naheBuchungen = (u: KasseUmsatz, tage = 21) => data.value.kandidaten.filter(b => Math.sign(Number(b.betrag)) === Math.sign(Number(u.betrag)) && tageZwischen(b.datum, u.datum) <= tage)

/**
 * Vorschläge: eine Buchung mit genau dem Betrag – oder eine Kombination aus bis zu 6 Buchungen,
 * deren Summe genau passt (z.B. mehrere Auslagen, die als eine Überweisung rausgingen).
 */
function vorschlaege(u: KasseUmsatz): Kandidat[][] {
  const ziel = cent(u.betrag)
  const nah = naheBuchungen(u).sort((a, b) => tageZwischen(a.datum, u.datum) - tageZwischen(b.datum, u.datum)).slice(0, 14)
  const einzeln = nah.filter(b => cent(b.betrag) === ziel).map(b => [b])
  if (einzeln.length) return einzeln.slice(0, 3)
  const treffer: Kandidat[][] = []
  const suche = (start: number, rest: number, wahl: Kandidat[]) => {
    if (treffer.length >= 2) return
    if (rest === 0 && wahl.length > 1) {
      treffer.push([...wahl])
      return
    }
    if (wahl.length >= 6) return
    for (let i = start; i < nah.length; i++) {
      const c = cent(nah[i]!.betrag)
      // gleiches Vorzeichen: nur weitersuchen, solange der Rest nicht überschritten wird
      if (Math.abs(c) > Math.abs(rest)) continue
      wahl.push(nah[i]!)
      suche(i + 1, rest - c, wahl)
      wahl.pop()
    }
  }
  suche(0, ziel, [])
  return treffer
}
const vorschlagText = (gruppe: Kandidat[]) => gruppe.length === 1
  ? `= ${gruppe[0]!.belegnummer} „${gruppe[0]!.text.slice(0, 40)}“`
  : `= ${gruppe.map(b => b.belegnummer).join(', ')} (${gruppe.length} Buchungen, Summe passt)`

// „Zuordnen …“ von Hand: Buchungen ankreuzen, bis die Summe stimmt
const waehlen = ref<{ umsatz: number, ids: Set<number> } | null>(null)
function waehlenStarten(u: KasseUmsatz) {
  waehlen.value = waehlen.value?.umsatz === u.id ? null : { umsatz: u.id, ids: new Set() }
}
function umschalten(id: number) {
  if (!waehlen.value) return
  const ids = new Set(waehlen.value.ids)
  if (ids.has(id)) ids.delete(id)
  else ids.add(id)
  waehlen.value = { ...waehlen.value, ids }
}
const auswahlSumme = computed(() => data.value.kandidaten.filter(b => waehlen.value?.ids.has(b.id)).reduce((s, b) => s + cent(b.betrag), 0))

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

// ---------- Stichwörter „Verein allgemein“ ----------
const { data: vereinsRegeln } = useVereinsRegeln()
const vereinVorschlag = (u: KasseUmsatz) => (offen(u) && !vorschlag(u) ? vereinsRegelFuer(u, vereinsRegeln.value) : null)
/** Mitgliedsbeitrag braucht das Mitglied (für „bezahlt bis“) – ohne Treffer übers Formular */
const vereinMitglied = (u: KasseUmsatz) => (vereinVorschlag(u)?.kategorie === 'mitgliedsbeitrag' ? mitgliedZu(u.gegenpartei) : undefined)
const vereinDirekt = (u: KasseUmsatz) => vereinVorschlag(u)?.kategorie !== 'mitgliedsbeitrag' || !!vereinMitglied(u)
async function vereinBuchen(u: KasseUmsatz) {
  const r = vereinVorschlag(u)
  if (!r) return
  if (!vereinDirekt(u)) return buchenStarten(u)
  sortiert.value = true
  try {
    const zweck = (u.verwendungszweck ?? '').trim()
    const neu = await $fetch<{ belegnummer: string }>('/api/vereinsheim/kasse/buchungen', {
      method: 'POST',
      body: {
        datum: u.datum, betrag: Number(u.betrag), konto: 'bank', kategorie: r.kategorie, bank_umsatz: u.id,
        text: (zweck || u.buchungstext || u.gegenpartei || KATEGORIEN[r.kategorie]!.text).slice(0, 200),
        gegenpartei: u.gegenpartei, mitglied: vereinMitglied(u) ?? null,
        notiz: `automatisch erkannt (Stichwort „${r.stichwort}“)`,
      },
    })
    zeige(`Gebucht: ${neu.belegnummer}`)
    await refresh()
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
  sortiert.value = false
}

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
    kategorie: vereinVorschlag(u)?.kategorie ?? (mitglied && /beitrag|mitglied/i.test(zweck) ? 'mitgliedsbeitrag' : /spende/i.test(zweck) && betrag > 0 ? 'spende' : /entgelt|kontof|geb(ü|ue)hr/i.test(`${zweck} ${u.buchungstext ?? ''}`) && betrag < 0 ? 'verwaltung' : undefined),
    mitglied,
  }
  if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
}

// „Zuordnung lösen“ fragt nach: Buchung mit löschen oder nur trennen
const loesenFrage = ref<number | null>(null)
async function loesen(u: KasseUmsatz, loeschen: boolean) {
  loesenFrage.value = null
  try {
    const r = await $fetch<{ geloescht: string[], behalten: string[] }>(`/api/vereinsheim/kasse/umsaetze/${u.id}/loesen`, { method: 'POST', body: { loeschen } })
    zeige(!loeschen
      ? 'Zuordnung gelöst – wieder offen.'
      : [r.geloescht.length ? `Gelöscht: ${r.geloescht.join(', ')}` : '', r.behalten.length ? `nur getrennt (Auslage o.ä.): ${r.behalten.join(', ')}` : ''].filter(Boolean).join(' · ') || 'Zuordnung gelöst.')
    await refresh()
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
}

async function aktion(u: KasseUmsatz, was: 'zuordnen' | 'loesen' | 'ignorieren' | 'zurueckholen', body: Record<string, unknown> = {}) {
  try {
    await $fetch(`/api/vereinsheim/kasse/umsaetze/${u.id}/${was}`, { method: 'POST', body })
    zeige({ zuordnen: 'Zugeordnet ✓', loesen: 'Zuordnung gelöst – wieder offen.', ignorieren: 'Erledigt ohne Buchung ✓', zurueckholen: 'Wieder offen.' }[was])
    waehlen.value = null
    await refresh()
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
}

/** Schalter rechts: offen ↔ erledigt ohne Buchung (gebuchte lassen sich nur über „lösen“ öffnen) */
function schalter(u: KasseUmsatz) {
  if (u.buchung) return
  aktion(u, u.ignoriert ? 'zurueckholen' : 'ignorieren')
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
          <button type="button" :aria-pressed="ansicht === 'alle'" @click="ansicht = 'alle'">Alle</button>
          <button type="button" :aria-pressed="ansicht === 'offen'" @click="ansicht = 'offen'">Nur offene<template v-if="ansicht === 'alle' && anzahlOffen"> ({{ anzahlOffen }})</template></button>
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

      <p v-if="!data.umsaetze.length" class="umsaetze__leer">{{ ansicht === 'offen' ? 'Alle Kontoumsätze sind erledigt. 🎉' : 'Noch keine Kontoumsätze.' }}</p>
      <ul class="umsaetze__liste">
        <li v-for="u in data.umsaetze" :key="u.id" class="umsatz" :class="{ 'umsatz--erledigt': !offen(u) }">
          <span class="umsatz__datum">{{ datumLang(u.datum) }}</span>
          <div class="umsatz__text">
            <strong>{{ u.gegenpartei || u.buchungstext || 'Unbekannt' }}</strong>
            <span v-if="u.buchungstext && u.gegenpartei" class="klein"> · {{ u.buchungstext }}</span>
            <p v-if="u.verwendungszweck" class="klein umsatz__zweck">{{ u.verwendungszweck }}</p>
            <p v-if="vorschlag(u)" class="klein umsatz__erkannt">
              gehört wohl zu <strong>{{ vorschlag(u)!.projekt.name }}</strong> (erkannt an „{{ vorschlag(u)!.stichwort }}“)
            </p>
            <p v-else-if="vereinVorschlag(u)" class="klein umsatz__erkannt">
              gehört wohl zu <strong>Verein allgemein</strong> · {{ KATEGORIEN[vereinVorschlag(u)!.kategorie]?.text }} (erkannt an „{{ vereinVorschlag(u)!.stichwort }}“)<template v-if="vereinMitglied(u)"> · Mitglied {{ props.mitglieder[String(vereinMitglied(u))] }}</template><template v-else-if="!vereinDirekt(u)"> · Mitglied bitte im Formular wählen</template>
            </p>
            <div v-if="offen(u)" class="umsatz__knoepfe">
              <button v-if="vereinVorschlag(u)" type="button" class="knopf knopf--haupt" :disabled="sortiert" @click="vereinBuchen(u)">
                → Verein allgemein als {{ KATEGORIEN[vereinVorschlag(u)!.kategorie]?.text }}{{ vereinDirekt(u) ? '' : ' …' }}
              </button>
              <button v-if="vorschlag(u) && Number(u.betrag) > 0" type="button" class="knopf knopf--haupt" :disabled="sortiert" @click="einsortieren([{ umsatz: u.id, projekt: vorschlag(u)!.projekt.id }])">
                → {{ vorschlag(u)!.projekt.name }} als {{ KATEGORIEN[projektKategorie(vorschlag(u)!.projekt)]?.text }}
              </button>
              <button type="button" class="knopf" :class="{ 'knopf--haupt': !(vorschlag(u) && Number(u.betrag) > 0) && !vereinVorschlag(u) }" @click="buchenStarten(u)">Buchen</button>
              <template v-if="Number(u.betrag) > 0 && !vorschlag(u) && !vereinVorschlag(u)">
                <button v-for="p in aktive" :key="p.id" type="button" class="knopf knopf--projekt" :disabled="sortiert" :title="`Als ${KATEGORIEN[projektKategorie(p)]?.text} für ${p.name} buchen`" @click="einsortieren([{ umsatz: u.id, projekt: p.id }])">→ {{ p.name }}</button>
              </template>
              <button v-for="(gruppe, gi) in vorschlaege(u)" :key="gi" type="button" class="knopf" @click="aktion(u, 'zuordnen', { buchungen: gruppe.map(b => b.id) })">{{ vorschlagText(gruppe) }}</button>
              <button type="button" class="knopf" :aria-expanded="waehlen?.umsatz === u.id" @click="waehlenStarten(u)">Zuordnen …</button>
            </div>
            <p v-else-if="u.buchung" class="klein">
              Belege: {{ (data.belege[u.id] ?? []).join(', ') || '–' }}
              <button v-if="loesenFrage !== u.id" type="button" class="knopf knopf--leise" @click="loesenFrage = u.id">Zuordnung lösen</button>
            </p>
            <div v-if="u.buchung && loesenFrage === u.id" class="umsatz__knoepfe" role="group" :aria-label="`Zuordnung von ${(data.belege[u.id] ?? []).join(', ')} lösen`">
              <span class="klein">{{ (data.belege[u.id] ?? []).join(', ') }} auch aus dem Kassenbuch löschen?</span>
              <button type="button" class="knopf knopf--haupt" @click="loesen(u, true)">Ja, Buchung löschen</button>
              <button type="button" class="knopf" @click="loesen(u, false)">Nein, nur trennen</button>
              <button type="button" class="knopf knopf--leise" @click="loesenFrage = null">Abbrechen</button>
            </div>

            <!-- Zuordnen von Hand -->
            <div v-if="waehlen?.umsatz === u.id" class="zuordnen">
              <p class="klein">Buchungen auf dem Bankkonto ohne Kontoumsatz – ankreuzen, bis die Summe {{ euro(u.betrag) }} erreicht:</p>
              <p v-if="!naheBuchungen(u, 90).length" class="klein">Keine passenden offenen Buchungen in den 90 Tagen um diesen Umsatz. Dann lieber „Buchen“.</p>
              <ul class="zuordnen__liste">
                <li v-for="b in naheBuchungen(u, 90)" :key="b.id">
                  <label>
                    <input type="checkbox" :checked="waehlen.ids.has(b.id)" @change="umschalten(b.id)">
                    <span class="klein">{{ b.belegnummer }} · {{ datumLang(b.datum) }} · {{ b.text }}</span>
                    <span class="zuordnen__betrag">{{ euro(b.betrag) }}</span>
                  </label>
                </li>
              </ul>
              <div class="zuordnen__fuss">
                <span :class="auswahlSumme === cent(u.betrag) ? 'plus' : 'klein'">Summe {{ euro(auswahlSumme / 100) }} von {{ euro(u.betrag) }}{{ auswahlSumme === cent(u.betrag) ? ' ✓' : '' }}</span>
                <button type="button" class="knopf knopf--haupt" :disabled="!waehlen.ids.size || auswahlSumme !== cent(u.betrag)" @click="aktion(u, 'zuordnen', { buchungen: [...waehlen.ids] })">Zuordnen</button>
                <button type="button" class="knopf knopf--leise" @click="waehlen = null">Abbrechen</button>
              </div>
            </div>
          </div>
          <span class="umsatz__betrag" :class="Number(u.betrag) < 0 ? 'minus' : 'plus'">{{ euro(u.betrag) }}</span>
          <div class="umsatz__status">
            <span class="status" :class="u.buchung ? 'status--gebucht' : u.ignoriert ? 'status--ohne' : 'status--offen'">
              {{ u.buchung ? 'gebucht' : u.ignoriert ? 'erledigt ohne Buchung' : 'offen' }}
            </span>
            <button
              type="button" role="switch" class="schalter" :aria-checked="!offen(u)" :disabled="!!u.buchung"
              :aria-label="u.buchung ? 'gebucht' : u.ignoriert ? 'Wieder auf offen stellen' : 'Als erledigt ohne Buchung markieren'"
              :title="u.buchung ? 'Gebucht – zum Öffnen „Zuordnung lösen“ oder die Buchung stornieren' : u.ignoriert ? 'Wieder auf offen stellen' : 'Erledigt ohne Buchung (z.B. schon im Anfangsbestand)'"
              @click="schalter(u)"
            >
              <span class="schalter__knopf" />
            </button>
          </div>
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
  grid-template-columns: 6.5rem 1fr auto auto;
  gap: var(--abstand-2xs) var(--abstand-m);
  padding: var(--abstand-s) 0;
  border-bottom: 1px solid var(--vh-rand);
}

.umsatz--erledigt .umsatz__text strong,
.umsatz--erledigt .umsatz__zweck {
  color: var(--vh-gedaempft);
}

.umsatz__status {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.35rem;
}

.status {
  padding: 0.1rem 0.55rem;
  border-radius: 999px;
  font-size: var(--groesse-xs);
  font-weight: 700;
  white-space: nowrap;
}

.status--offen {
  background: var(--farbe-pfirsich);
  color: var(--farbe-orange-text);
}

.status--gebucht,
.status--ohne {
  background: #dcefe1;
  color: #1f7a3a;
}

/* Schalter wie in DATEV: rechts = erledigt (grün) */
.schalter {
  position: relative;
  width: 2.6rem;
  height: 1.4rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--vh-rand-stark);
  cursor: pointer;
  transition: background-color 0.15s;
}

.schalter[aria-checked='true'] {
  background: #2e9b4f;
}

.schalter:disabled {
  cursor: default;
  opacity: 0.8;
}

.schalter__knopf {
  position: absolute;
  top: 0.15rem;
  left: 0.15rem;
  width: 1.1rem;
  height: 1.1rem;
  border-radius: 50%;
  background: var(--farbe-weiss);
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.25);
  transition: transform 0.15s;
}

.schalter[aria-checked='true'] .schalter__knopf {
  transform: translateX(1.2rem);
}

.zuordnen {
  margin-top: var(--abstand-s);
  padding: var(--abstand-s);
  border-radius: var(--radius-m);
  background: var(--farbe-creme);
}

.zuordnen p {
  margin: 0 0 0.4rem;
}

.zuordnen__liste {
  margin: 0;
  padding: 0;
  list-style: none;
}

.zuordnen__liste label {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.25rem 0;
  cursor: pointer;
}

.zuordnen__betrag {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.zuordnen__fuss {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-s);
  margin-top: 0.5rem;
}

.knopf:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

@media (prefers-reduced-motion: reduce) {
  .schalter,
  .schalter__knopf {
    transition: none;
  }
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

  .umsatz__status {
    flex-direction: row;
    grid-column: 1 / -1;
    align-items: center;
    justify-content: flex-end;
  }
}
</style>
