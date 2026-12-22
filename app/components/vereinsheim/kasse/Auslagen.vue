<script setup lang="ts">
// Auslagen-Liste. Mitglieder und Vorstand: die eigenen mit Status. Kasse (Policy): alle, mit den Schritten
// Genehmigen (Kategorie wählen) → Auszahlen (Standard pushTAN über die Bankanbindung, sonst GiroCode/bar) bzw.
// „gespendet“ bei Aufwandsspenden (Teilspende: Auszahlen nur des Rests); Ablehnen mit Grund.
// Rechnungen (art = rechnung) stehen mit drin: gleicher Ablauf, bezahlt wird direkt an die Rechnungsstellerin
// (mit ihrem Verwendungszweck); fällige/überfällige stehen in „Offen“ oben und sind markiert.
import type { BankZugang, KasseAuslage } from '#shared/types/kasse'

const props = defineProps<{ auslagen: KasseAuslage[], kasse: boolean, bankBereit?: boolean, projekte?: Record<string, string>, bankZugaenge?: BankZugang[] }>()
// Überweisen über die Bank läuft über den eigenen Online-Banking-Zugang (eigene S-pushTAN-App).
// Ist die Bankanbindung in Betrieb (ein Zugang einem Login zugeordnet), ist pushTAN der Standard beim
// Auszahlen/Bezahlen, und wer keinen eigenen eingerichteten Zugang hat, zahlt gar nicht aus (Brunos
// Wunsch, 21.12.2026; Server: pruefeAuszahlRecht()). Ohne Bankanbindung wie früher GiroCode/bar.
const eigenerZugang = computed(() => ich.value?.bank_zugang ?? null)
const bankInBetrieb = computed(() => !!props.bankBereit && (props.bankZugaenge ?? []).some(z => (z.vereinsheim ?? []).length))
const darfUeberweisen = computed(() => !!eigenerZugang.value?.eingerichtet || !bankInBetrieb.value)
const darfAuszahlen = (a: KasseAuslage) => a.als_spende || darfUeberweisen.value
const emit = defineEmits<{ geaendert: [] }>()
const { ich } = useVereinsheimIch()
const { zeige, fehler } = useVereinsheimMeldung()

const filter = ref<'offen' | 'alle'>('offen')
const projektFilter = ref('')
const artFilter = ref<'' | 'auslage' | 'rechnung'>('')
const offen = (a: KasseAuslage) => a.status === 'eingereicht' || a.status === 'genehmigt'
const imProjekt = (a: KasseAuslage) => !projektFilter.value || (projektFilter.value === 'verein' ? !a.projekt : String(a.projekt) === projektFilter.value)
const derArt = (a: KasseAuslage) => !artFilter.value || (artFilter.value === 'rechnung') === istRechnung(a)
const hatRechnungen = computed(() => props.auslagen.some(istRechnung))
const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
const faellig = (a: KasseAuslage) => faelligkeit(a, heute)
// offene Rechnungen, die (bald) fällig sind, nach vorn – die dringendste zuerst
const liste = computed(() => {
  const l = props.auslagen.filter(a => imProjekt(a) && derArt(a) && (filter.value === 'alle' || offen(a)))
  if (filter.value !== 'offen') return l
  const dringend = l.filter(a => faellig(a)).sort((x, y) => String(x.faellig_am).localeCompare(String(y.faellig_am)))
  return [...dringend, ...l.filter(a => !faellig(a))]
})
const summeOffen = computed(() => props.auslagen.filter(a => offen(a) && imProjekt(a) && derArt(a)).reduce((s, a) => s + erstattung(a), 0))
const name = (a: KasseAuslage) => istRechnung(a) ? 'Rechnung' : 'Auslage'
const hatProjekte = computed(() => !!props.projekte && Object.keys(props.projekte).length > 0)
const ausgaben = kategorienFuer('ausgabe')

// welche Auslage gerade aufgeklappt ist und was dort passiert
const aktiv = ref<{ id: number, schritt: 'genehmigen' | 'auszahlen' | 'ablehnen' } | null>(null)
const wahl = reactive({ kategorie: 'sonstige_ausgabe', bereich: '', grund: '', datum: '', projekt: '' })
const arbeitet = ref(false)
const markiert = ref<Set<number>>(new Set())

function oeffne(a: KasseAuslage, schritt: 'genehmigen' | 'auszahlen' | 'ablehnen') {
  aktiv.value = aktiv.value?.id === a.id && aktiv.value.schritt === schritt ? null : { id: a.id, schritt }
  Object.assign(wahl, { kategorie: a.kategorie ?? 'sonstige_ausgabe', bereich: '', grund: '', datum: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }), projekt: a.projekt ? String(a.projekt) : '' })
}

async function aktion(a: KasseAuslage, was: 'genehmigen' | 'ablehnen' | 'ausgezahlt' | 'gespendet', extra: Record<string, unknown> = {}) {
  arbeitet.value = true
  try {
    const r = await $fetch<{ belegnummer?: string }>(`/api/vereinsheim/kasse/auslagen/${a.id}/${was}`, { method: 'POST', body: extra })
    zeige({ genehmigen: 'Genehmigt.', ablehnen: 'Abgelehnt.', ausgezahlt: `Ausgezahlt und gebucht${r.belegnummer ? ` (${r.belegnummer})` : ''}.`, gespendet: `Als Aufwandsspende gebucht${r.belegnummer ? ` (${r.belegnummer})` : ''}. Spendenquittung nicht vergessen!` }[was])
    aktiv.value = null
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
  arbeitet.value = false
}

// Überweisung über die Bankanbindung (mehrere auf einmal = Sammelüberweisung, eine pushTAN)
const ueberweisbar = (a: KasseAuslage) => a.status === 'genehmigt' && !a.als_spende && (!a.bank_auftrag || a.bank_auftrag.status === 'fehler') && !!a.iban && ibanGueltig(a.iban)
const auswahlSumme = computed(() => props.auslagen.filter(a => markiert.value.has(a.id)).reduce((s, a) => s + erstattung(a), 0))
function umschalten(id: number) {
  const neu = new Set(markiert.value)
  if (neu.has(id)) neu.delete(id)
  else neu.add(id)
  markiert.value = neu
}
async function ueberweisen(einzeln?: KasseAuslage) {
  const ids = einzeln ? [einzeln.id] : [...markiert.value]
  const gewaehlt = props.auslagen.filter(x => ids.includes(x.id))
  const summe = gewaehlt.reduce((s, x) => s + erstattung(x), 0)
  // Auslagen an dieselbe Person (IBAN) gehen als EINE Überweisung raus, Rechnungen jede einzeln
  const empfaenger = new Set(gewaehlt.map(x => istRechnung(x) ? `rechnung-${x.id}` : ibanNormal(x.iban))).size
  const freigaben = empfaenger > 1 ? `Du bekommst nacheinander ${empfaenger} pushTANs (eine je Überweisung)` : 'Danach'
  if (!window.confirm(`${einzeln ? `${euro(summe)} an ${einzeln.kontoinhaber_in}` : `${gewaehlt.length} Posten über ${euro(summe)}`} überweisen? ${freigaben} in deiner S-pushTAN-App freigeben.`)) return
  arbeitet.value = true
  try {
    await $fetch('/api/vereinsheim/kasse/ueberweisen', { method: 'POST', body: { auslagen: ids } })
    zeige(empfaenger > 1 ? `${empfaenger} Überweisungen beauftragt – die pushTANs kommen nacheinander aufs Handy.` : 'Überweisung beauftragt – gleich kommt die pushTAN aufs Handy.')
    if (!einzeln) markiert.value = new Set()
    else markiert.value = new Set([...markiert.value].filter(x => x !== einzeln.id))
    aktiv.value = null
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
  arbeitet.value = false
}

const wer = (a: KasseAuslage) => a.einreicher_name || [a.user_created?.first_name, a.user_created?.last_name].filter(Boolean).join(' ')
const eigene = (a: KasseAuslage) => a.user_created?.id === ich.value?.id
</script>

<template>
  <div class="vh-karte auslagen">
    <div class="auslagen__kopf">
      <div class="auslagen__filter" role="group" aria-label="Welche Auslagen?">
        <button type="button" :aria-pressed="filter === 'offen'" @click="filter = 'offen'">Offen</button>
        <button type="button" :aria-pressed="filter === 'alle'" @click="filter = 'alle'">Alle</button>
      </div>
      <BasisFeld v-if="hatRechnungen" v-model="artFilter" label="Art" name="art-filter" :optionen="{ '': 'alle', auslage: 'Auslagen', rechnung: 'Rechnungen' }" class="auslagen__projekt" />
      <BasisFeld v-if="kasse && hatProjekte" v-model="projektFilter" label="Projekt" name="projekt-filter" :optionen="{ '': 'alle', verein: 'Verein allgemein', ...projekte }" class="auslagen__projekt" />
      <p class="auslagen__summe">Offen: <strong>{{ euro(summeOffen) }}</strong></p>
    </div>

    <div v-if="kasse && markiert.size" class="auslagen__sammel">
      <span>{{ markiert.size }} ausgewählt · {{ euro(auswahlSumme) }}</span>
      <BasisKnopf groesse="klein" :disabled="arbeitet" @click="ueberweisen">Über die Bank überweisen</BasisKnopf>
      <button type="button" class="auslagen__link" @click="markiert = new Set()">Auswahl aufheben</button>
    </div>

    <p v-if="!liste.length" class="auslagen__leer">{{ filter === 'offen' ? 'Nichts offen. Die Kasse stimmt!' : 'Noch keine Auslagen oder Rechnungen.' }}</p>
    <ul class="auslagen__zeilen">
      <li v-for="a in liste" :key="a.id" class="auslage" :class="{ 'auslage--auf': aktiv?.id === a.id, 'auslage--ueberfaellig': faellig(a)?.stufe === 'ueberfaellig' }">
        <div class="auslage__zeile">
          <span class="auslage__wahl-zelle">
            <input v-if="kasse && bankBereit && darfUeberweisen && ueberweisbar(a)" type="checkbox" class="auslage__wahl" :checked="markiert.has(a.id)" :aria-label="`${a.titel} für die Überweisung auswählen`" @change="umschalten(a.id)">
          </span>
          <span class="auslage__datum">{{ datumLang(a.datum) }}</span>
          <div class="auslage__text">
            <span v-if="istRechnung(a)" class="auslage__spende auslage__rechnung">Rechnung</span>
            <strong>{{ a.titel }}</strong>
            <span v-if="a.termin" class="auslage__klein"> · {{ a.termin.titel }}</span>
            <span v-if="kasse && a.user_created" class="auslage__klein"> – {{ wer(a) }}</span>
            <span v-if="a.projekt" class="auslage__spende auslage__projekt">{{ projekte?.[String(a.projekt)] ?? 'Projekt' }}</span>
            <span v-if="a.als_spende && !istRechnung(a)" class="auslage__spende">Spende</span>
            <span v-else-if="spendeTeil(a) > 0" class="auslage__spende" :title="`${euro(spendeTeil(a))} gespendet, ${euro(erstattung(a))} werden erstattet`">Teilspende {{ euro(spendeTeil(a)) }}</span>
            <span v-if="a.belege.some(x => istEigenbeleg(x.directus_files_id?.filename_download))" class="auslage__spende auslage__eigen" title="Kassenzettel verloren – Eigenbeleg statt Originalbeleg">Eigenbeleg</span>
            <p v-if="istRechnung(a)" class="auslage__klein">
              an <strong>{{ a.kontoinhaber_in || '?' }}</strong><template v-if="a.rechnungsnummer"> · Nr. {{ a.rechnungsnummer }}</template><template v-if="a.faellig_am"> · fällig am {{ datumLang(a.faellig_am) }}</template>
              <span v-if="faellig(a)" class="auslage__faellig" :class="`auslage__faellig--${faellig(a)!.stufe}`">{{ rechnungFaelligText(faellig(a)!) }}</span>
            </p>
            <p v-if="istRechnung(a) && kasse && a.verwendungszweck" class="auslage__klein">Verwendungszweck: {{ a.verwendungszweck }}</p>
            <p v-if="a.link" class="auslage__klein">über den Auslagen-Link „{{ a.link.name }}“<template v-if="a.einreicher_name"> · ohne Konto<template v-if="kasse && a.einreicher_email"> · <a :href="`mailto:${a.einreicher_email}`">{{ a.einreicher_email }}</a></template></template></p>
            <p v-else-if="kasse && a.einreicher_name" class="auslage__klein">eingereicht über {{ projekte?.[String(a.projekt)] ?? 'das Projekt' }}<template v-if="a.einreicher_email"> · <a :href="`mailto:${a.einreicher_email}`">{{ a.einreicher_email }}</a></template><template v-if="a.projekt_freigabe"> · im Projekt freigegeben von {{ a.projekt_freigabe }}</template></p>
            <p v-if="a.notiz" class="auslage__klein auslage__notiz">{{ a.notiz }}</p>
            <p v-if="a.status === 'abgelehnt' && a.grund" class="auslage__klein auslage__notiz">Grund: {{ a.grund }}</p>
            <p v-if="kasse && a.kategorie" class="auslage__klein">{{ KATEGORIEN[a.kategorie]?.text ?? a.kategorie }}<template v-if="a.genehmigt_von"> · genehmigt von {{ a.genehmigt_von.first_name }}</template><template v-if="a.buchung"> · Beleg {{ a.buchung.belegnummer }}</template></p>
            <p v-if="a.bank_auftrag && a.status === 'genehmigt'" class="auslage__klein auslage__bank">
              🏦 Überweisung {{ { offen: 'beauftragt', laeuft: 'läuft', tan: 'wartet auf pushTAN', erledigt: 'erledigt', fehler: 'fehlgeschlagen' }[a.bank_auftrag.status] ?? a.bank_auftrag.status }}
            </p>
            <p class="auslage__belege">
              <a v-for="b in a.belege.filter(x => x.directus_files_id)" :key="b.directus_files_id!.id" :href="vh.datei(b.directus_files_id!.id)" target="_blank" rel="noopener" class="auslage__bon">🧾 {{ b.directus_files_id!.filename_download }}</a>
              <span v-if="kasse && !a.belege.some(x => x.directus_files_id)" class="auslage__klein auslage__ohne">ohne Beleg</span>
            </p>
          </div>
          <span class="auslage__betrag">{{ euro(a.betrag) }}<small v-if="!a.als_spende && spendeTeil(a) > 0" class="auslage__klein"><br>erstattet {{ euro(erstattung(a)) }}</small></span>
          <div class="auslage__status">
            <VereinsheimStempel :status="a.status" />
            <div v-if="kasse" class="auslage__knoepfe">
              <button v-if="a.status === 'eingereicht'" type="button" class="auslage__knopf auslage__knopf--haupt" @click="oeffne(a, 'genehmigen')">Genehmigen</button>
              <button v-if="a.status === 'genehmigt' && darfAuszahlen(a) && !(a.bank_auftrag && ['offen', 'laeuft', 'tan', 'erledigt'].includes(a.bank_auftrag.status))" type="button" class="auslage__knopf auslage__knopf--haupt" @click="oeffne(a, 'auszahlen')">{{ istRechnung(a) ? 'Bezahlen' : a.als_spende ? 'Spende buchen' : 'Auszahlen' }}</button>
              <button v-if="a.status === 'eingereicht' || (a.status === 'genehmigt' && !a.bank_auftrag)" type="button" class="auslage__knopf" @click="oeffne(a, 'ablehnen')">Ablehnen</button>
              <p v-if="a.status === 'genehmigt' && !darfAuszahlen(a) && !a.bank_auftrag" class="auslage__klein auslage__nur-bank">{{ istRechnung(a) ? 'Bezahlen' : 'Auszahlen' }} nur mit eigenem pushTAN-Zugang</p>
            </div>
          </div>
        </div>

        <!-- Genehmigen: Kategorie wählen -->
        <form v-if="aktiv?.id === a.id && aktiv.schritt === 'genehmigen'" class="auslage__schritt" @submit.prevent="aktion(a, 'genehmigen', { kategorie: wahl.kategorie, bereich: wahl.bereich || undefined, ...(hatProjekte ? { projekt: wahl.projekt ? Number(wahl.projekt) : null } : {}) })">
          <BasisFeld v-model="wahl.kategorie" label="Kategorie" name="kategorie" :optionen="ausgaben" />
          <BasisFeld v-model="wahl.bereich" label="Bereich" name="bereich" :optionen="{ '': `wie Kategorie (${BEREICHE[KATEGORIEN[wahl.kategorie]?.bereich ?? 'ideell']})`, ...BEREICHE }" />
          <BasisFeld v-if="hatProjekte" v-model="wahl.projekt" label="Projekt" name="projekt" :optionen="{ '': 'Verein allgemein', ...projekte }" :hinweis="a.einreicher_name && !a.link ? 'über die Projekt-Schnittstelle eingereicht' : 'beim Einreichen vergessen? Hier korrigieren'" />
          <p v-if="eigene(a)" class="auslage__klein">Das ist deine eigene {{ name(a) }} – ab dem Freigabebetrag muss jemand anderes aus der Kasse genehmigen.</p>
          <BasisKnopf type="submit" groesse="klein" :disabled="arbeitet">Genehmigen</BasisKnopf>
        </form>

        <!-- Auszahlen / Bezahlen: mit Bankanbindung per pushTAN, von Hand nur noch zusammengeklappt -->
        <div v-if="aktiv?.id === a.id && aktiv.schritt === 'auszahlen'" class="auslage__schritt">
          <template v-if="a.als_spende && !istRechnung(a)">
            <p>Aufwandsspende: {{ wer(a) || 'Die Person' }} verzichtet auf die Erstattung. Gebucht werden Ausgabe und Spende ohne Geldfluss. <strong>Danach eine Zuwendungsbestätigung ausstellen.</strong></p>
            <BasisFeld v-model="wahl.datum" label="Datum" name="datum" type="date" />
            <BasisKnopf groesse="klein" :disabled="arbeitet" @click="aktion(a, 'gespendet', { datum: wahl.datum })">Als Spende buchen</BasisKnopf>
          </template>
          <template v-else>
            <p v-if="istRechnung(a)">Rechnung an <strong>{{ a.kontoinhaber_in || '?' }}</strong> über {{ euro(a.betrag) }} bezahlen<template v-if="a.faellig_am">, fällig am {{ datumLang(a.faellig_am) }}</template>.</p>
            <p v-else-if="spendeTeil(a) > 0">Teilspende: {{ wer(a) || 'Die Person' }} bekommt {{ euro(erstattung(a)) }} zurück und spendet {{ euro(spendeTeil(a)) }}. Gebucht werden Erstattung, gespendeter Teil und Spende. <strong>Danach eine Zuwendungsbestätigung über {{ euro(spendeTeil(a)) }} ausstellen.</strong></p>
            <p v-else>{{ euro(erstattung(a)) }} an <strong>{{ a.kontoinhaber_in || wer(a) || '?' }}</strong> erstatten.</p>

            <!-- Standard: Überweisung über die Bankanbindung mit pushTAN -->
            <template v-if="bankInBetrieb">
              <template v-if="ueberweisbar(a)">
                <p class="auslage__klein">An {{ a.kontoinhaber_in }} · {{ a.iban }}<br>Verwendungszweck: {{ ueberweisungsZweck(a) }}</p>
                <BasisKnopf groesse="klein" :disabled="arbeitet" @click="ueberweisen(a)">Mit pushTAN überweisen</BasisKnopf>
                <p class="auslage__klein">Danach in deiner S-pushTAN-App freigeben. Ins Kassenbuch kommt es von selbst, sobald die Überweisung durch ist.</p>
              </template>
              <p v-else class="auslage__ohne">{{ istRechnung(a) ? 'Rechnungssteller*in oder eine gültige IBAN fehlt – bitte auf der Rechnung nachsehen und die Rechnung korrigieren lassen.' : `Keine gültige IBAN angegeben – bitte bei ${wer(a) || 'der Person'} nachfragen.` }}</p>
              <details class="auslage__anders">
                <summary>Schon anders bezahlt (bar oder selbst überwiesen)?</summary>
                <p class="auslage__klein">Hier wird nur eingetragen und gebucht – es geht <strong>kein Geld</strong> raus.</p>
                <BasisFeld v-model="wahl.datum" :label="istRechnung(a) ? 'Bezahlt am' : 'Ausgezahlt am'" name="datum" type="date" />
                <div class="auslage__knoepfe auslage__knoepfe--zeile">
                  <BasisKnopf groesse="klein" variante="outline" :disabled="arbeitet" @click="aktion(a, 'ausgezahlt', { konto: 'bar', datum: wahl.datum })">{{ istRechnung(a) ? 'Bar bezahlt ✓' : 'Bar erstattet ✓' }}</BasisKnopf>
                  <BasisKnopf groesse="klein" variante="outline" :disabled="arbeitet" @click="aktion(a, 'ausgezahlt', { konto: 'bank', datum: wahl.datum })">Schon überwiesen ✓</BasisKnopf>
                </div>
              </details>
            </template>

            <!-- ohne Bankanbindung: GiroCode zum Scannen, danach eintragen -->
            <template v-else>
              <VereinsheimKasseGiroCode v-if="a.iban && ibanGueltig(a.iban)" :name="a.kontoinhaber_in ?? ''" :iban="a.iban" :betrag="erstattung(a)" :zweck="ueberweisungsZweck(a)" />
              <p v-else class="auslage__ohne">Keine gültige IBAN angegeben – {{ istRechnung(a) ? 'bitte auf der Rechnung nachsehen.' : `bitte bei ${wer(a) || 'der Person'} nachfragen oder bar erstatten.` }}</p>
              <p class="auslage__klein">Mit der Banking-App scannen und überweisen, danach hier eintragen.</p>
              <BasisFeld v-model="wahl.datum" :label="istRechnung(a) ? 'Bezahlt am' : 'Ausgezahlt am'" name="datum" type="date" />
              <div class="auslage__knoepfe auslage__knoepfe--zeile">
                <BasisKnopf groesse="klein" :disabled="arbeitet" @click="aktion(a, 'ausgezahlt', { konto: 'bank', datum: wahl.datum })">Überwiesen ✓</BasisKnopf>
                <BasisKnopf groesse="klein" variante="outline" :disabled="arbeitet" @click="aktion(a, 'ausgezahlt', { konto: 'bar', datum: wahl.datum })">{{ istRechnung(a) ? 'Bar bezahlt ✓' : 'Bar erstattet ✓' }}</BasisKnopf>
              </div>
            </template>
          </template>
        </div>

        <!-- Ablehnen -->
        <form v-if="aktiv?.id === a.id && aktiv.schritt === 'ablehnen'" class="auslage__schritt" @submit.prevent="aktion(a, 'ablehnen', { grund: wahl.grund })">
          <BasisFeld v-model="wahl.grund" label="Warum? (bekommt die Person zu sehen)" name="grund" mehrzeilig :zeilen="2" />
          <BasisKnopf type="submit" groesse="klein" variante="outline" :disabled="arbeitet">Ablehnen</BasisKnopf>
        </form>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.auslagen__kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--abstand-s);
  margin-bottom: var(--abstand-m);
}

.auslagen__filter button {
  padding: 0.3rem 0.9rem;
  border: 1.5px solid var(--farbe-schwarz);
  background: var(--farbe-weiss);
  font: inherit;
  cursor: pointer;
}

.auslagen__filter button:first-child {
  border-radius: var(--radius-m) 0 0 var(--radius-m);
}

.auslagen__filter button:last-child {
  border-left: 0;
  border-radius: 0 var(--radius-m) var(--radius-m) 0;
}

.auslagen__filter button[aria-pressed='true'] {
  background: var(--farbe-lila);
  color: var(--farbe-creme);
}

.auslagen__summe {
  margin: 0;
  font-size: var(--groesse-l);
}

.auslagen__sammel {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--abstand-s);
  margin-bottom: var(--abstand-m);
  padding: var(--abstand-s);
  border-radius: var(--radius-m);
  background: var(--farbe-gelb);
}

.auslagen__link {
  border: 0;
  background: none;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.auslagen__leer {
  font-size: var(--groesse-m);
}

.auslagen__zeilen {
  margin: 0;
  padding: 0;
  list-style: none;
}

.auslage {
  border-bottom: 1.5px solid var(--vh-rand);
}

.auslage__zeile {
  display: grid;
  grid-template-columns: auto 6.5rem 1fr auto 11rem;
  align-items: start;
  gap: var(--abstand-2xs) var(--abstand-m);
  padding: var(--abstand-s) 0;
}

.auslage__wahl {
  width: 1.2rem;
  height: 1.2rem;
  margin-top: 0.2rem;
  accent-color: var(--farbe-lila);
}

.auslage__datum,
.auslage__klein {
  font-size: var(--groesse-xs);
}

.auslage__notiz,
.auslage__belege {
  margin: 0.2rem 0 0;
  font-size: var(--groesse-xs);
}

.auslage__text p {
  margin: 0.2rem 0 0;
}

.auslage__spende {
  margin-left: 0.4rem;
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  background: var(--farbe-pfirsich);
  font-size: var(--groesse-xs);
  font-weight: 700;
}

.auslage__projekt {
  background: var(--farbe-flieder);
  color: var(--farbe-weiss);
}

.auslagen__projekt {
  min-width: 12rem;
}

.auslage__eigen {
  background: var(--farbe-gelb);
}

.auslage__rechnung {
  margin: 0 0.4rem 0 0;
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.auslage__faellig {
  margin-left: 0.4rem;
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  font-weight: 700;
}

.auslage__faellig--bald {
  background: var(--farbe-gelb);
}

.auslage__faellig--ueberfaellig {
  background: #b3261e;
  color: var(--farbe-weiss);
}

.auslage--ueberfaellig {
  box-shadow: inset 4px 0 0 #b3261e;
}

.auslage__bank {
  font-weight: 700;
}

.auslage__ohne {
  color: #a1260d;
}

.auslage__nur-bank {
  max-width: 11rem;
  margin: 0;
  text-align: right;
}

.auslage__anders {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-s);
  margin-top: var(--abstand-s);
}

.auslage__anders summary {
  cursor: pointer;
  font-size: 0.875rem;
  text-decoration: underline;
}

.auslage__anders[open] {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--abstand-s);
}

.auslage__bon {
  display: inline-block;
  margin-right: var(--abstand-s);
  padding: 0.1rem 0.5rem;
  border: 1px dashed var(--farbe-schwarz);
  background: var(--farbe-weiss);
  color: var(--farbe-schwarz);
  text-decoration: none;
}

.auslage__betrag {
  font-size: var(--groesse-s);
  white-space: nowrap;
}

.auslage__status {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--abstand-2xs);
}

.auslage__knoepfe {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.auslage__knoepfe--zeile {
  gap: var(--abstand-s);
}

.auslage__knopf {
  padding: 0.2rem 0.7rem;
  border: 1.5px solid var(--farbe-schwarz);
  border-radius: var(--radius-m);
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.auslage__knopf--haupt {
  border-color: var(--farbe-lila);
  background: var(--farbe-lila);
  color: var(--farbe-creme);
}

.auslage__schritt {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--abstand-s);
  margin: 0 0 var(--abstand-m);
  padding: var(--abstand-m);
  border-radius: var(--radius-m);
  background: var(--farbe-creme);
}

.auslage__schritt p {
  margin: 0;
}

@media (max-width: 760px) {
  .auslage__zeile {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .auslage__wahl-zelle {
    grid-column: 1;
    grid-row: 1 / 3;
  }

  .auslage__text {
    grid-column: 2;
    grid-row: 2;
    overflow-wrap: anywhere;
  }

  .auslage__betrag {
    grid-column: 3;
    grid-row: 2;
  }

  .auslage__datum {
    grid-column: 2 / -1;
    grid-row: 1;
  }

  /* ohne Auswahl-Kästchen ganz nach links */
  .auslage__zeile:not(:has(.auslage__wahl)) > .auslage__datum {
    grid-column: 1 / -1;
  }

  .auslage__zeile:not(:has(.auslage__wahl)) > .auslage__text {
    grid-column: 1 / 3;
  }

  .auslage__status {
    grid-column: 1 / -1;
  }
}
</style>
