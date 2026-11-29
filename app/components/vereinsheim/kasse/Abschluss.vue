<script setup lang="ts">
// Jahresabschluss (Vorstand): Einnahmen/Ausgaben je steuerlichem Bereich und Kategorie (Grundlage
// für Kassenbericht und Steuererklärung), Export als CSV und Archiv (ZIP mit allen Belegen),
// Jahr abschließen (danach keine Buchungen mehr mit Datum in diesem Jahr).
import { zipSync, strToU8 } from 'fflate'
import type { KasseBuchung, KasseProjekt } from '#shared/types/kasse'

const props = defineProps<{ gesperrtBis: string | null, projekte?: KasseProjekt[] }>()
const emit = defineEmits<{ geaendert: [] }>()
const { zeige, fehler } = useVereinsheimMeldung()

const jahr = ref(new Date().getFullYear() - (new Date().getMonth() < 3 ? 1 : 0))
const jahre = computed(() => Object.fromEntries(Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i).map(j => [String(j), String(j)])))

// Projekt: '' = alles, 'verein' = ohne Projekt, sonst Projekt-ID (Projektabrechnung, z.B. für DPAT)
const projekt = ref('')
const projektOptionen = computed(() => ({ '': 'alles', verein: 'Verein allgemein', ...Object.fromEntries((props.projekte ?? []).map(p => [String(p.id), p.name])) }))
const projektSlug = computed(() => projekt.value === 'verein' ? '-verein' : projekt.value ? `-${props.projekte?.find(p => String(p.id) === projekt.value)?.slug ?? projekt.value}` : '')

const { data: alle } = useAsyncData('vh-kasse-abschluss', () => vh.liste<KasseBuchung>('buchungen', {
  fields: 'id,belegnummer,datum,betrag,konto,kategorie,bereich,text,gegenpartei,notiz,storniert,storno_von.belegnummer,projekt,user_created.first_name,belege.directus_files_id.id,belege.directus_files_id.filename_download',
  filter: { datum: { _between: [`${jahr.value}-01-01`, `${jahr.value}-12-31`] } },
  sort: 'datum,belegnummer',
}), { server: false, default: () => [], watch: [jahr] })
const data = computed(() => alle.value.filter(b => !projekt.value || (projekt.value === 'verein' ? !b.projekt : String(b.projekt) === projekt.value)))

interface Zeile { einnahmen: number, ausgaben: number }
const auswertung = computed(() => {
  const bereiche: Record<string, Zeile & { kategorien: Record<string, Zeile> }> = {}
  for (const b of data.value) {
    if (KATEGORIEN[b.kategorie]?.art === 'neutral') continue
    const betrag = Number(b.betrag)
    const bereich = (bereiche[b.bereich] ??= { einnahmen: 0, ausgaben: 0, kategorien: {} })
    const kat = (bereich.kategorien[b.kategorie] ??= { einnahmen: 0, ausgaben: 0 })
    // Stornos heben sich in derselben Kategorie auf (Gegenbuchung hat das umgekehrte Vorzeichen)
    const feld = KATEGORIEN[b.kategorie]?.art === 'einnahme' ? 'einnahmen' : 'ausgaben'
    const wert = feld === 'einnahmen' ? betrag : -betrag
    bereich[feld] += wert
    kat[feld] += wert
  }
  return Object.entries(BEREICHE).filter(([k]) => k !== 'neutral').map(([k, name]) => ({ key: k as keyof typeof BEREICHE, name, ...(bereiche[k] ?? { einnahmen: 0, ausgaben: 0, kategorien: {} }) }))
})
const gesamt = computed(() => auswertung.value.reduce((s, b) => ({ einnahmen: s.einnahmen + b.einnahmen, ausgaben: s.ausgaben + b.ausgaben }), { einnahmen: 0, ausgaben: 0 }))
const anfang = (konto: string) => data.value.filter(b => b.konto === konto && b.kategorie === 'anfangsbestand').reduce((s, b) => s + Number(b.betrag), 0)
const bewegung = (konto: string) => data.value.filter(b => b.konto === konto).reduce((s, b) => s + Number(b.betrag), 0)
const ohneBeleg = computed(() => data.value.filter(b => !b.belege.some(x => x.directus_files_id) && !b.storno_von && KATEGORIEN[b.kategorie]?.art !== 'neutral' && b.konto !== 'ohne'))
const wirtschaftlichBrutto = computed(() => auswertung.value.find(b => b.key === 'wirtschaftlich')?.einnahmen ?? 0)
const abgeschlossen = computed(() => !!props.gesperrtBis && props.gesperrtBis >= `${jahr.value}-12-31`)

const kopf = ['Belegnr.', 'Datum', 'Betrag', 'Konto', 'Kategorie', 'Bereich', 'Text', 'Von/an', 'Storno', 'Belege', 'Notiz', 'Gebucht von']
const zeilen = () => data.value.map(b => [
  b.belegnummer, b.datum, Number(b.betrag).toFixed(2).replace('.', ','), KONTEN[b.konto], KATEGORIEN[b.kategorie]?.text ?? b.kategorie,
  BEREICHE[b.bereich as keyof typeof BEREICHE] ?? b.bereich, b.text, b.gegenpartei, b.storniert ? 'storniert' : b.storno_von ? `Storno von ${b.storno_von.belegnummer}` : '',
  b.belege.filter(x => x.directus_files_id).map(x => x.directus_files_id!.filename_download).join(', '), b.notiz, b.user_created?.first_name,
])

function csv() {
  csvHerunterladen(`kassenbuch-${jahr.value}${projektSlug.value}.csv`, kopf, zeilen())
}

// ZIP: Kassenbuch (CSV), Übersicht (Text) und alle Belege als <Belegnr>_<Dateiname>
const packt = ref<string | null>(null)
async function archiv() {
  packt.value = 'Sammelt Belege …'
  try {
    const zelle = (w: unknown) => `"${String(w ?? '').replace(/"/g, '""')}"`
    const dateien: Record<string, Uint8Array> = {
      [`kassenbuch-${jahr.value}${projektSlug.value}.csv`]: strToU8('\uFEFF' + [kopf, ...zeilen()].map(z => z.map(zelle).join(';')).join('\r\n')),
      [`uebersicht-${jahr.value}${projektSlug.value}.txt`]: strToU8(uebersichtText()),
    }
    const belege = data.value.flatMap(b => b.belege.filter(x => x.directus_files_id).map(x => ({ nr: b.belegnummer, ...x.directus_files_id! })))
    let n = 0
    for (const beleg of belege) {
      packt.value = `Beleg ${++n} von ${belege.length} …`
      const inhalt = new Uint8Array(await (await fetch(vh.datei(beleg.id))).arrayBuffer())
      dateien[`belege/${beleg.nr}_${beleg.filename_download.replace(/[\\/:*?"<>|]+/g, '_')}`] = inhalt
    }
    packt.value = 'Packt …'
    const zip = zipSync(dateien, { level: 0 })
    const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: 'application/zip' }))
    Object.assign(document.createElement('a'), { href: url, download: `kasse-${jahr.value}${projektSlug.value}.zip` }).click()
    URL.revokeObjectURL(url)
  }
  catch (e) {
    fehler(e)
  }
  packt.value = null
}

function uebersichtText() {
  const z = (w: number) => euro(w).padStart(14)
  const teil = projekt.value ? ` – ${projektOptionen.value[projekt.value as keyof typeof projektOptionen.value] ?? ''}` : ''
  const teile = [`Kassenbericht ${jahr.value}${teil} – Königsdorf rückt zusammen e.V.`, `Stand: ${datumLang(new Date().toISOString())}`, '']
  for (const b of auswertung.value) {
    teile.push(`${b.name}`, `  Einnahmen ${z(b.einnahmen)}`, `  Ausgaben  ${z(b.ausgaben)}`, `  Ergebnis  ${z(b.einnahmen - b.ausgaben)}`)
    for (const [k, w] of Object.entries(b.kategorien)) teile.push(`    ${(KATEGORIEN[k]?.text ?? k).padEnd(36)} ${z(w.einnahmen - w.ausgaben)}`)
    teile.push('')
  }
  teile.push(`Gesamt Einnahmen ${z(gesamt.value.einnahmen)}`, `Gesamt Ausgaben  ${z(gesamt.value.ausgaben)}`, `Überschuss       ${z(gesamt.value.einnahmen - gesamt.value.ausgaben)}`, '')
  teile.push(`Bank: Anfangsbestand ${z(anfang('bank'))}, Bewegung im Jahr ${z(bewegung('bank'))}`)
  teile.push(`Bar:  Anfangsbestand ${z(anfang('bar'))}, Bewegung im Jahr ${z(bewegung('bar'))}`)
  return teile.join('\n')
}

async function abschliessen() {
  if (!window.confirm(`Jahr ${jahr.value} abschließen? Danach sind keine Buchungen mit Datum in ${jahr.value} mehr möglich (Korrekturen dann im neuen Jahr). Vorher das Archiv herunterladen!`)) return
  try {
    await $fetch('/api/vereinsheim/kasse/sperren', { method: 'POST', body: { bis: `${jahr.value}-12-31` } })
    zeige(`${jahr.value} ist abgeschlossen.`)
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
}
</script>

<template>
  <div class="abschluss">
    <div class="abschluss__leiste">
      <BasisFeld :model-value="String(jahr)" label="Jahr" name="jahr-abschluss" :optionen="jahre" @update:model-value="jahr = Number($event)" />
      <BasisFeld v-if="props.projekte?.length" v-model="projekt" label="Projekt" name="projekt-abschluss" :optionen="projektOptionen" />
      <BasisKnopf variante="outline" groesse="klein" @click="csv">Kassenbuch als CSV</BasisKnopf>
      <BasisKnopf variante="outline" groesse="klein" :disabled="!!packt" @click="archiv">{{ packt ?? 'Archiv (ZIP mit Belegen)' }}</BasisKnopf>
      <BasisKnopf v-if="!abgeschlossen && !projekt && jahr < new Date().getFullYear()" groesse="klein" @click="abschliessen">Jahr abschließen</BasisKnopf>
      <span v-else-if="abgeschlossen" class="abschluss__zu">🔒 {{ jahr }} ist abgeschlossen</span>
    </div>

    <div class="vh-karte">
      <h2>Einnahmen und Ausgaben {{ jahr }}<template v-if="projekt"> · {{ projektOptionen[projekt as keyof typeof projektOptionen] }}</template></h2>
      <p class="abschluss__klein">Nach den vier Bereichen des Steuerrechts – so braucht es die Steuererklärung (Anlage Gem) und der Kassenbericht für die Mitgliederversammlung. Anfangsbestände und Umbuchungen zählen nicht mit.</p>
      <div class="abschluss__tabelle-huelle">
        <table class="abschluss__tabelle">
          <thead><tr><th scope="col">Bereich / Kategorie</th><th scope="col" class="zahl">Einnahmen</th><th scope="col" class="zahl">Ausgaben</th><th scope="col" class="zahl">Ergebnis</th></tr></thead>
          <tbody v-for="b in auswertung" :key="b.key">
            <tr class="abschluss__bereich">
              <th scope="row">{{ b.name }}<br><span class="abschluss__klein">{{ BEREICH_ERKLAERT[b.key] }}</span></th>
              <td class="zahl">{{ euro(b.einnahmen) }}</td>
              <td class="zahl">{{ euro(b.ausgaben) }}</td>
              <td class="zahl">{{ euro(b.einnahmen - b.ausgaben) }}</td>
            </tr>
            <tr v-for="(w, k) in b.kategorien" :key="k" class="abschluss__kategorie">
              <td>{{ KATEGORIEN[k]?.text ?? k }}</td>
              <td class="zahl">{{ w.einnahmen ? euro(w.einnahmen) : '' }}</td>
              <td class="zahl">{{ w.ausgaben ? euro(w.ausgaben) : '' }}</td>
              <td />
            </tr>
          </tbody>
          <tfoot>
            <tr><th scope="row">Gesamt</th><td class="zahl">{{ euro(gesamt.einnahmen) }}</td><td class="zahl">{{ euro(gesamt.ausgaben) }}</td><td class="zahl"><strong>{{ euro(gesamt.einnahmen - gesamt.ausgaben) }}</strong></td></tr>
          </tfoot>
        </table>
      </div>
    </div>

    <div class="abschluss__hinweise">
      <div class="vh-karte">
        <h3>Bestände</h3>
        <p>Bank: Anfangsbestand {{ euro(anfang('bank')) }}, im Jahr {{ euro(bewegung('bank') - anfang('bank')) }}<br>
          Bar: Anfangsbestand {{ euro(anfang('bar')) }}, im Jahr {{ euro(bewegung('bar') - anfang('bar')) }}</p>
        <p class="abschluss__klein">Anfangsbestand fürs erste Jahr als Buchung „Bestand / Umbuchung → Anfangsbestand“ anlegen (Kontostand am 1.1. bzw. Kasseninhalt).</p>
      </div>
      <div class="vh-karte">
        <h3>Prüfen vor dem Abschluss</h3>
        <ul class="abschluss__check">
          <li :class="{ ok: !ohneBeleg.length }">{{ ohneBeleg.length ? `${ohneBeleg.length} Buchung(en) ohne Beleg: ${ohneBeleg.slice(0, 5).map(b => b.belegnummer).join(', ')}${ohneBeleg.length > 5 ? ' …' : ''}` : 'Alle Buchungen haben Belege.' }}</li>
          <li :class="{ ok: wirtschaftlichBrutto < 45000 }">Wirtschaftlicher Geschäftsbetrieb: {{ euro(wirtschaftlichBrutto) }} Einnahmen (Freigrenze bisher 45.000 € brutto – aktuellen Wert prüfen).</li>
          <li>Kassenprüfung durch die gewählten Kassenprüfer*innen, Kassenbericht in der Mitgliederversammlung.</li>
          <li>Spendenquittungen (auch für Aufwandsspenden) für {{ jahr }} verschickt?</li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.abschluss {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
}

.abschluss__leiste {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: var(--abstand-s);
}

.abschluss__zu {
  font-weight: 700;
}

.abschluss h2,
.abschluss h3 {
  margin: 0 0 var(--abstand-2xs);
}

.abschluss h2 {
  font-size: var(--groesse-h4);
}

.abschluss__klein {
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
  font-weight: 400;
}

.abschluss__tabelle-huelle {
  overflow-x: auto;
}

.abschluss__tabelle {
  width: 100%;
  margin-top: var(--abstand-m);
  border-collapse: collapse;
}

.abschluss__tabelle th,
.abschluss__tabelle td {
  padding: 0.4rem 0.5rem;
  text-align: left;
  vertical-align: top;
}

.abschluss__bereich th,
.abschluss__bereich td {
  border-top: 2px solid var(--farbe-schwarz);
  font-weight: 700;
}

.abschluss__kategorie td {
  font-size: var(--groesse-xs);
}

.abschluss__kategorie td:first-child {
  padding-left: 1.5rem;
}

.abschluss__tabelle tfoot th,
.abschluss__tabelle tfoot td {
  border-top: 3px double var(--farbe-schwarz);
  font-weight: 700;
}

.zahl {
  font-variant-numeric: tabular-nums;
  text-align: right !important;
  white-space: nowrap;
}

.abschluss__hinweise {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: var(--abstand-m);
}

.abschluss__check {
  margin: 0;
  padding-left: 1.2rem;
}

.abschluss__check li {
  margin-bottom: 0.4rem;
}

.abschluss__check li.ok::marker {
  content: '✓ ';
  color: #1f7a3a;
}
</style>
