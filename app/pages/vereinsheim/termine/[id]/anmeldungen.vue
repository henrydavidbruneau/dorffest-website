<script setup lang="ts">
// Anmeldungen zu einem Termin als Strichliste: wer kommt, wer bringt was mit,
// CSV, Druckliste für den Eingang und „Mail an alle Angemeldeten“.
definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })
useSeoMeta({ title: 'Anmeldungen · Vereinsheim', robots: 'noindex, nofollow' })

interface Anmeldung { id: number, status: string, name: string, email: string, personen: number, nachricht: string | null, mitbringen: string | null, date_created: string }
interface Beitrag { id: number, name: string, was: string, email: string | null, date_created: string }
interface Rundmail { id: number, betreff: string, empfaenger_anzahl: number | null, gesendet_am: string | null, user_created: { first_name: string | null } | null }
interface Erinnerung { id: number, name: string | null, email: string, wie: string, abgemeldet_am: string | null, zuletzt_erinnert_am: string | null, date_created: string }
interface Termin { id: number, slug: string, titel: string, beginn: string | null, ende: string | null, plaetze: number | null, mitbringen_frage?: string | null, wiederholung?: string | null, wiederholung_bis?: string | null }

const route = useRoute()
const id = Number(route.params.id)
const { zeige, fehler } = useVereinsheimMeldung()

const { data, refresh } = useAsyncData(`vh-anmeldungen-${id}`, async () => {
  const [termin, anmeldungen, beitraege, rundmails] = await Promise.all([
    // `*`: auch `mitbringen_frage` (eigene Frage, z.B. Liederwünsche), ohne dass ein fehlendes Feld stört
    vh.eins<Termin>('termine', id, { fields: '*' }),
    vh.liste<Anmeldung>('anmeldungen', { fields: 'id,status,name,email,personen,nachricht,mitbringen,date_created', filter: { termin: { _eq: id } }, sort: 'date_created' }),
    vh.liste<Beitrag>('beitraege', { fields: 'id,name,was,email,date_created', filter: { termin: { _eq: id } }, sort: 'date_created' }),
    vh.liste<Rundmail>('termin_rundmails', { fields: 'id,betreff,empfaenger_anzahl,gesendet_am,user_created.first_name', filter: { termin: { _eq: id } }, sort: '-gesendet_am' }),
  ])
  // Plenum: Erinnerungs-Abos zählen (wie Anmeldungen) zum Treffen, vor dem sie sich eingetragen haben
  const erinnerungen = istPlenum(termin.slug)
    ? await vh.liste<Erinnerung>('plenum_erinnerungen', { fields: 'id,name,email,wie,abgemeldet_am,zuletzt_erinnert_am,date_created', filter: { bestaetigt: { _eq: true } }, sort: 'date_created' })
    : []
  return { termin, anmeldungen, beitraege, rundmails, erinnerungen }
}, { server: false })

// Regelmäßige Termine: Anmeldungen je Runde (wie auf der Website: seit dem letzten Treffen
// zählen sie fürs nächste). Standard ist die nächste Runde, ältere lassen sich auswählen.
const regelmaessig = computed(() => !!data.value?.termin.wiederholung && data.value.termin.wiederholung !== 'aus')
const rundeVon = (zeit: string) => (data.value ? vorkommenFuer(data.value.termin, Date.parse(zeit))?.beginn ?? '' : '')
const naechsteRunde = computed(() => (data.value ? naechstesVorkommen(data.value.termin)?.beginn ?? '' : ''))
const runde = ref('')
const gewaehlt = computed(() => runde.value || naechsteRunde.value)
const runden = computed(() => {
  if (!regelmaessig.value || !data.value) return []
  const alle = new Set([naechsteRunde.value, ...[...data.value.anmeldungen, ...data.value.beitraege, ...data.value.erinnerungen].map(a => rundeVon(a.date_created))])
  return [...alle].filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))
})
const inRunde = (zeit: string) => !regelmaessig.value || rundeVon(zeit) === gewaehlt.value

const anmeldungen = computed(() => data.value?.anmeldungen.filter(a => inRunde(a.date_created)) ?? [])
const angemeldet = computed(() => anmeldungen.value.filter(a => a.status === 'angemeldet'))
const personen = computed(() => angemeldet.value.reduce((s, a) => s + (a.personen || 0), 0))
const mitbringen = computed(() => [
  ...angemeldet.value.filter(a => a.mitbringen).map(a => ({ name: a.name, was: a.mitbringen! })),
  ...(data.value?.beitraege ?? []).filter(b => inRunde(b.date_created)).map(b => ({ name: b.name, was: b.was })),
])
// „Nachricht an uns“ gibt es im Formular nicht mehr – Spalte nur für alte Anmeldungen mit Nachricht
const mitNachricht = computed(() => anmeldungen.value.some(a => a.nachricht))
// Plenum ist für neue Leute: jedes Treffen hat eine eigene Liste. Erinnerungs-Abos stehen nur bei
// dem Treffen, vor dem sie sich eingetragen haben; wer „jedes Plenum“ gewählt hat, wird danach
// weiter automatisch erinnert, steht aber nicht mehr auf der Liste („Bestand“, nur als Zahl).
const erinnerungen = computed(() => data.value?.erinnerungen.filter(e => inRunde(e.date_created) && (gewaehlt.value !== naechsteRunde.value || !e.abgemeldet_am)) ?? [])
const bestand = computed(() => (regelmaessig.value && gewaehlt.value === naechsteRunde.value
  ? data.value?.erinnerungen.filter(e => e.wie === 'jedes' && !e.abgemeldet_am && !inRunde(e.date_created)).length ?? 0
  : 0))
const aktiveErinnerungen = computed(() => erinnerungen.value.filter(e => !e.abgemeldet_am))
const angemeldeteMails = computed(() => new Set(angemeldet.value.map(a => a.email.toLowerCase())))
const nurErinnerung = computed(() => aktiveErinnerungen.value.filter(e => !angemeldeteMails.value.has(e.email.toLowerCase())))
const empfaengerAnzahl = computed(() => angemeldet.value.length + nurErinnerung.value.length)

async function erinnerungLoeschen(e: Erinnerung) {
  if (!window.confirm(`${e.name || e.email} nicht mehr ans Plenum erinnern?`)) return
  try {
    await vh.aendern('plenum_erinnerungen', e.id, { abgemeldet_am: new Date().toISOString() })
    zeige('Abgemeldet – keine Erinnerungen mehr.')
    await refresh()
  }
  catch (err) {
    fehler(err)
  }
}

// Vorschau der Rundmail, so wie sie bei der ersten Person ankommt
const vorschauAn = computed(() => angemeldet.value[0] ?? nurErinnerung.value[0] ?? null)
// {link} wird beim Versand je Person zum eigenen Anpassen-Link; in der Vorschau zeigt er auf die Terminseite
const vorschauText = computed(() => [`Hallo ${vorname(vorschauAn.value?.name) || 'du'},`, (mail.text.trim() || '…').replaceAll('{link}', `${useRuntimeConfig().public.siteUrl}/termine/${data.value?.termin.slug ?? ''}`), GRUSS].join('\n\n'))
const vorschauHtml = computed(() => mailHtml(vorschauText.value, { basis: window.location.origin }))

const kopfDatum = computed(() => (regelmaessig.value ? gewaehlt.value : data.value?.termin.beginn) || null)

async function umschalten(a: Anmeldung) {
  try {
    await vh.aendern('anmeldungen', a.id, { status: a.status === 'angemeldet' ? 'abgemeldet' : 'angemeldet' })
    zeige(a.status === 'angemeldet' ? `${a.name} ist abgemeldet – der Platz ist wieder frei.` : `${a.name} ist wieder dabei.`)
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
}

async function loeschen(a: Anmeldung) {
  if (!window.confirm(`Anmeldung von ${a.name} wirklich löschen?`)) return
  try {
    await vh.loeschen('anmeldungen', a.id)
    zeige('Gelöscht.')
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
}

// „Liste drucken“ = ganze Liste; „Gästeliste“ = nur Name + „+x“ zum Abhaken am Eingang
const gaesteDruck = ref(false)
async function drucken(gaeste = false) {
  gaesteDruck.value = gaeste
  await nextTick()
  window.print()
  gaesteDruck.value = false
}
const gaeste = computed(() => [...angemeldet.value].sort((a, b) => a.name.localeCompare(b.name, 'de')))
const LEERZEILEN = 6

function csv() {
  csvHerunterladen(`anmeldungen-${id}.csv`, ['Name', 'E-Mail', 'Personen', data.value?.termin.mitbringen_frage || 'Mitbringen', 'Nachricht', 'Status', 'Angemeldet am'],
    anmeldungen.value.map(a => [a.name, a.email, a.personen, a.mitbringen, a.nachricht, a.status, datumLang(a.date_created)]))
}

// Rundmail
const mail = reactive({ betreff: '', text: '' })
const sendet = ref(false)
async function rundmail() {
  if (!window.confirm(`Mail an ${empfaengerAnzahl.value} Leute schicken?`)) return
  sendet.value = true
  try {
    const r = await $fetch<{ gesendet: number }>(`/api/vereinsheim/termine/${id}/rundmail`, { method: 'POST', body: { ...mail, ids: angemeldet.value.map(a => a.id), erinnerungIds: aktiveErinnerungen.value.map(e => e.id) } })
    zeige(`Ab in die Post: ${r.gesendet} Mails verschickt.`)
    mail.betreff = ''
    mail.text = ''
    await Promise.all([refresh(), ladeStatistik()])
  }
  catch (e) {
    fehler(e)
  }
  sendet.value = false
}

// Öffnungen und Klicks je Rundmail aus Brevo (getrennt geladen, die Liste wartet nicht darauf)
interface RundmailZahlen { empfaenger: number, geoeffnet: number, nurApple: number, geklickt: number, links: { link: string, personen: number }[] }
const { data: statistik, refresh: ladeStatistik } = useAsyncData(`vh-rundmail-statistik-${id}`,
  () => $fetch<{ zahlen: Record<number, RundmailZahlen> }>(`/api/vereinsheim/termine/${id}/rundmail-statistik`).catch(() => ({ zahlen: {} as Record<number, RundmailZahlen> })),
  { server: false, lazy: true })
const gelesen = (z: RundmailZahlen) => (z.nurApple ? `${z.geoeffnet}–${z.geoeffnet + z.nurApple}` : `${z.geoeffnet}`)

watch(() => data.value?.termin, (t) => {
  if (t && !mail.betreff) mail.betreff = `Neues zu: ${t.titel}`
})
</script>

<template>
  <div class="anm" :class="{ 'anm--gaeste': gaesteDruck }">
    <VereinsheimKopf :titel="data?.termin.titel ?? 'Anmeldungen'" :zusatz="`Anmeldungen${kopfDatum ? ` · ${datumAusgeschrieben(kopfDatum)}` : ''}`" :zurueck="{ to: `/vereinsheim/termine/${id}`, text: 'Zum Termin' }">
      <BasisKnopf variante="outline" groesse="klein" :to="`/vereinsheim/termine/${id}/einlass`">Einlass (iPad)</BasisKnopf>
      <BasisKnopf variante="outline" groesse="klein" @click="csv">CSV</BasisKnopf>
      <BasisKnopf variante="outline" groesse="klein" @click="drucken()">Liste drucken</BasisKnopf>
      <BasisKnopf variante="outline" groesse="klein" :disabled="!angemeldet.length" @click="drucken(true)">Gästeliste drucken</BasisKnopf>
    </VereinsheimKopf>

    <!-- Nur im Druck (Gästeliste): Name + „+x“ zum Abhaken, alphabetisch, unten Platz für Spontane -->
    <section class="anm__gaeste" aria-hidden="true">
      <h1>{{ data?.termin.titel }}</h1>
      <p>Gästeliste{{ kopfDatum ? ` · ${datumAusgeschrieben(kopfDatum)}` : '' }} · {{ personen }} Personen{{ data?.termin.plaetze ? ` von ${data.termin.plaetze} Plätzen` : '' }} · {{ angemeldet.length }} Anmeldungen · ein Kästchen je Person</p>
      <table>
        <tbody>
          <tr v-for="a in gaeste" :key="a.id">
            <td>{{ a.name }}</td>
            <td class="anm__plus">{{ a.personen > 1 ? `+${a.personen - 1}` : '' }}</td>
            <td class="anm__kaestchen">{{ '☐'.repeat(Math.max(a.personen, 1)) }}</td>
          </tr>
          <tr v-for="n in LEERZEILEN" :key="`leer-${n}`">
            <td />
            <td class="anm__plus" />
            <td class="anm__kaestchen">☐</td>
          </tr>
        </tbody>
      </table>
      <p class="anm__nacheinlass">Nicht abgehakt = frei für den Nacheinlass: ________</p>
    </section>

    <div class="anm__blatt">
      <label v-if="runden.length > 1" class="anm__runde">
        Treffen
        <select v-model="runde">
          <option value="">{{ datumAusgeschrieben(naechsteRunde) }} (nächstes)</option>
          <option v-for="r in runden.filter(r => r !== naechsteRunde)" :key="r" :value="r">{{ datumAusgeschrieben(r) }}</option>
        </select>
      </label>
      <p v-else-if="regelmaessig" class="anm__runde">Regelmäßiger Termin: hier stehen die Anmeldungen fürs nächste Treffen.</p>
      <p class="anm__summe">
        <span class="anm__striche" aria-hidden="true">
          <span v-for="n in Math.min(Math.floor(personen / 5), 20)" :key="n" class="anm__fuenf">||||</span>{{ '|'.repeat(personen % 5) }}
        </span>
        <strong>{{ personen }} Personen</strong>{{ data?.termin.plaetze ? ` von ${data.termin.plaetze} Plätzen` : '' }}
        · {{ angemeldet.length }} Anmeldungen
      </p>

      <div v-if="anmeldungen.length" class="anm__scroll">
      <table class="anm__tabelle">
        <thead>
          <tr><th>Name</th><th>Pers.</th><th>{{ data?.termin.mitbringen_frage ? 'Antwort' : 'Mitbringen' }}</th><th v-if="mitNachricht">Nachricht</th><th class="anm__nicht-drucken">E-Mail</th><th class="anm__nicht-drucken"><span class="nur-screenreader">Aktionen</span></th><th class="anm__nur-drucken">da?</th></tr>
        </thead>
        <tbody>
          <tr v-for="a in anmeldungen" :key="a.id" :class="{ 'anm__ab': a.status !== 'angemeldet' }">
            <td>{{ a.name }}</td>
            <td>{{ a.personen }}</td>
            <td>{{ a.mitbringen }}</td>
            <td v-if="mitNachricht">{{ a.nachricht }}</td>
            <td class="anm__nicht-drucken"><a :href="`mailto:${a.email}`">{{ a.email }}</a></td>
            <td class="anm__nicht-drucken anm__aktionen">
              <button type="button" @click="umschalten(a)">{{ a.status === 'angemeldet' ? 'abmelden' : 'wieder anmelden' }}</button>
              <button type="button" class="anm__weg" @click="loeschen(a)">löschen</button>
            </td>
            <td class="anm__nur-drucken">☐</td>
          </tr>
        </tbody>
      </table>
      </div>
      <p v-else class="anm__leer">Noch niemand angemeldet. Sag’s im Infochannel weiter!</p>

      <section v-if="erinnerungen.length" class="anm__erinnerung" aria-labelledby="erinnerung-titel">
        <h2 id="erinnerung-titel">Wollen erinnert werden <span>· {{ erinnerungen.length }}</span></h2>
        <p class="anm__erinnerung-info">
          Für dieses Treffen über „Mitmachen“ eingetragen. Die Erinnerung geht automatisch {{ ERINNERUNG_TAGE_VORHER }} Tage vorher raus; „Mail an alle“ unten erreicht sie auch.
        </p>
        <ul>
          <li v-for="e in erinnerungen" :key="e.id">
            <span><strong>{{ e.name || '–' }}</strong> · {{ e.email }} · {{ e.wie === 'jedes' ? 'jedes Plenum' : 'nur das nächste' }}<template v-if="e.zuletzt_erinnert_am"> · zuletzt erinnert {{ datumLang(e.zuletzt_erinnert_am) }}</template></span>
            <button v-if="!e.abgemeldet_am" type="button" class="anm__weg anm__nicht-drucken" @click="erinnerungLoeschen(e)">nicht mehr erinnern</button>
          </li>
        </ul>
      </section>
      <p v-if="bestand" class="anm__erinnerung-info anm__nicht-drucken">
        Dazu {{ bestand === 1 ? 'eine Person' : `${bestand} Leute` }} aus früheren Runden, die vor jedem Plenum erinnert {{ bestand === 1 ? 'wird' : 'werden' }} – nicht auf dieser Liste, die Erinnerung bekommen sie trotzdem.
      </p>

      <section v-if="mitbringen.length" class="anm__mitbringen">
        <h2>{{ data?.termin.mitbringen_frage || 'Wer bringt was mit?' }}</h2>
        <ul>
          <li v-for="(m, i) in mitbringen" :key="i"><strong>{{ m.name }}:</strong> {{ m.was }}</li>
        </ul>
      </section>
    </div>

    <section class="anm__rundmail anm__nicht-drucken" aria-labelledby="rundmail-titel">
      <div class="vh-karte anm__rundmail-zettel">
        <h2 id="rundmail-titel">Mail an alle Angemeldeten</h2>
        <p>Jede*r bekommt die Mail einzeln mit persönlicher Anrede („Hallo …“) und unserem Gruß darunter.<template v-if="nurErinnerung.length"> Auch an die {{ nurErinnerung.length }}, die ans Plenum erinnert werden wollen (mit Abmelde-Link).</template></p>
        <form class="anm__form" @submit.prevent="rundmail">
          <BasisFeld v-model="mail.betreff" label="Betreff" name="betreff" required :maxlength="200" />
          <VereinsheimMarkdownFeld
            v-model="mail.text"
            label="Text"
            art="mail"
            bild-ordner="rundbrief"
            persoenlicher-link
            pflicht
            hinweis="▭ fügt einen Knopf ein, 🖼 ein Foto · {link} = persönlicher Link zum Anpassen der Personenzahl · Anrede und Gruß kommen automatisch dazu."
          />
          <div v-if="vorschauAn" class="anm__vorschau" aria-live="polite">
            <p class="anm__vorschau-titel">Vorschau</p>
            <dl class="anm__vorschau-kopf">
              <dt>An</dt><dd>{{ vorschauAn.name || vorschauAn.email }}{{ empfaengerAnzahl > 1 ? ` (und ${empfaengerAnzahl - 1} weitere, jede*r einzeln)` : '' }}</dd>
              <dt>Betreff</dt><dd>{{ mail.betreff || '…' }}</dd>
            </dl>
            <iframe :srcdoc="vorschauHtml" title="Vorschau der Mail" class="anm__vorschau-mail" sandbox="" />
            <p v-if="nurErinnerung.length" class="anm__vorschau-hinweis">Wer nur ans Plenum erinnert werden will, bekommt unten noch einen Abmelde-Link.</p>
          </div>
          <BasisKnopf type="submit" :disabled="sendet || !empfaengerAnzahl">{{ sendet ? 'Wird gesendet …' : `An ${empfaengerAnzahl} schicken` }}</BasisKnopf>
        </form>
        <div v-if="data?.rundmails.length" class="anm__protokoll">
          <h3>Schon verschickt</h3>
          <ul>
            <li v-for="r in data.rundmails" :key="r.id">
              „{{ r.betreff }}“ – {{ r.gesendet_am ? datumLang(r.gesendet_am) : '' }} an {{ r.empfaenger_anzahl }}{{ r.user_created?.first_name ? `, von ${r.user_created.first_name}` : '' }}
              <details v-if="statistik?.zahlen[r.id]" class="anm__zahlen">
                <summary>
                  gelesen {{ gelesen(statistik.zahlen[r.id]!) }} · geklickt {{ statistik.zahlen[r.id]!.geklickt }}
                </summary>
                <p>
                  Von {{ statistik.zahlen[r.id]!.empfaenger }} Mails sicher geöffnet: {{ statistik.zahlen[r.id]!.geoeffnet }}<template v-if="statistik.zahlen[r.id]!.nurApple">, dazu {{ statistik.zahlen[r.id]!.nurApple }} mit Apple Mail – die lädt jede Mail vor, ob sie gelesen wurde, weiß man nicht</template>.
                  Programme, die keine Bilder laden, zählen gar nicht mit. Klicks sind dagegen genau.
                </p>
                <ul v-if="statistik.zahlen[r.id]!.links.length">
                  <li v-for="l in statistik.zahlen[r.id]!.links" :key="l.link">
                    {{ l.personen }} × {{ l.link }}
                  </li>
                </ul>
              </details>
            </li>
          </ul>
          <p v-if="data.rundmails.length && statistik && !Object.keys(statistik.zahlen).length" class="anm__vorschau-hinweis">
            Keine Zahlen von Brevo – die gibt es nur für die letzten 90 Tage.
          </p>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.anm {
  max-width: 62rem;
  margin-inline: auto;
}

.anm__scroll {
  overflow-x: auto;
}

.anm__blatt {
  padding: var(--abstand-l) clamp(0.75rem, 3vw, 2rem);
  border: 1px solid var(--vh-rand);
  border-radius: var(--vh-radius);
  background: var(--farbe-weiss);
  box-shadow: var(--vh-schatten);
}

.anm__runde {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 var(--abstand-m);
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.anm__runde select {
  padding: 0.35rem 0.6rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.4rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-s);
  color: var(--farbe-schwarz);
}

@media print {
  .anm__runde select {
    border: 0;
    appearance: none;
  }
}

.anm__summe {
  margin: 0 0 var(--abstand-m);
  font-size: var(--groesse-l);
}

.anm__striche {
  margin-right: 0.6rem;
  font-size: 2rem;
  letter-spacing: 0.1em;
  color: var(--farbe-lila);
}

.anm__fuenf {
  position: relative;
  display: inline-block; /* bricht zwischen den Bündeln um */
  line-height: 1.2;
  margin-right: 0.4rem;
}

.anm__fuenf::after {
  content: '';
  position: absolute;
  left: -0.15rem;
  right: -0.15rem;
  top: 50%;
  border-top: 2px solid currentColor;
  rotate: -25deg;
}

.anm__tabelle {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--groesse-s);
}

.anm__tabelle th {
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  text-align: left;
  text-transform: uppercase;
  border-bottom: 2px solid var(--farbe-schwarz);
}

.anm__tabelle th,
.anm__tabelle td {
  padding: 0.45rem 0.5rem;
  vertical-align: top;
}

.anm__tabelle td {
  border-bottom: 1px solid var(--vh-rand);
}

.anm__ab td {
  color: #777;
  text-decoration: line-through;
}

.anm__aktionen {
  white-space: nowrap;
}

.anm__aktionen button,
.anm__erinnerung button {
  margin-right: 0.6rem;
  padding: 0;
  border: 0;
  background: none;
  color: var(--farbe-lila);
  font: inherit;
  font-size: var(--groesse-xs);
  text-decoration: underline;
  cursor: pointer;
}

.anm__aktionen .anm__weg {
  color: #a1260d;
}

.anm__leer {
  font-size: var(--groesse-m);
}

.anm__mitbringen h2,
.anm__rundmail h2 {
  margin: var(--abstand-l) 0 var(--abstand-xs);
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.anm__rundmail-zettel {
  margin-top: var(--abstand-xl);
}

.anm__rundmail h2 {
  margin-top: 0;
}

.anm__form {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-s);
}

.anm__erinnerung h2 {
  margin: var(--abstand-l) 0 var(--abstand-2xs);
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.anm__erinnerung h2 span {
  color: var(--vh-gedaempft);
}

.anm__erinnerung-info {
  margin: 0 0 var(--abstand-xs);
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.anm__erinnerung ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.anm__erinnerung li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.25rem var(--abstand-s);
  padding: 0.5rem 0;
  border-bottom: 1px solid var(--vh-rand);
  font-size: var(--groesse-s);
}

.anm__erinnerung .anm__weg {
  color: #a1260d;
}

/* Rundmail-Vorschau: sieht aus wie eine schlichte Mail */
.anm__vorschau {
  padding: var(--abstand-s) var(--abstand-m);
  border: 1px solid var(--vh-rand);
  border-radius: var(--vh-radius);
  background: var(--farbe-creme);
}

.anm__vorschau-titel {
  margin: 0 0 var(--abstand-2xs);
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--vh-gedaempft);
}

.anm__vorschau-kopf {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.15rem var(--abstand-s);
  margin: 0;
  padding-bottom: var(--abstand-xs);
  border-bottom: 1px solid var(--vh-rand);
  font-size: var(--groesse-xs);
}

.anm__vorschau-kopf dt {
  color: var(--vh-gedaempft);
}

.anm__vorschau-kopf dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.anm__vorschau-mail {
  display: block;
  width: 100%;
  height: 32rem;
  margin-top: var(--abstand-xs);
  border: 0;
  border-radius: var(--vh-radius);
  background: var(--farbe-lila);
}

.anm__vorschau-hinweis {
  margin: var(--abstand-xs) 0 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.anm__zahlen {
  margin-block: var(--abstand-3xs) var(--abstand-xs);
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.anm__zahlen summary {
  cursor: pointer;
  inline-size: fit-content;
}

.anm__zahlen p {
  margin: var(--abstand-3xs) 0;
  max-inline-size: 60ch;
}

.anm__zahlen ul {
  margin: 0;
  padding-inline-start: 1.2em;
  overflow-wrap: anywhere;
}

.anm__protokoll h3 {
  margin: var(--abstand-l) 0 var(--abstand-2xs);
  font-size: var(--groesse-m);
}

.anm__nur-drucken {
  display: none;
}

@media (max-width: 700px) {
  .anm__tabelle {
    display: block;
    overflow-x: auto;
  }
}

.anm__gaeste {
  display: none;
}

@media print {
  .anm__nicht-drucken {
    display: none;
  }

  .anm__nur-drucken {
    display: table-cell;
  }

  .anm__blatt {
    box-shadow: none;
    background: none;
  }

  /* Gästeliste: nur der Abhak-Zettel */
  .anm--gaeste > :not(.anm__gaeste) {
    display: none;
  }

  .anm--gaeste .anm__gaeste {
    display: block;
  }

  .anm__gaeste h1 {
    margin: 0;
    font-size: 1.8rem;
  }

  .anm__gaeste p {
    margin: 0.2rem 0 1rem;
    font-size: 0.95rem;
  }

  .anm__gaeste table {
    width: 100%;
    border-collapse: collapse;
    font-size: 1.15rem;
  }

  .anm__gaeste td {
    height: 2.4rem;
    padding: 0 0.5rem;
    border-bottom: 1px solid #999;
    vertical-align: middle;
    break-inside: avoid;
  }

  .anm__kaestchen {
    width: 1%;
    font-size: 1.5rem;
    letter-spacing: 0.25em;
    white-space: nowrap;
  }

  .anm__plus {
    width: 3.5rem;
    font-weight: 700;
    text-align: right;
  }

  .anm__gaeste .anm__nacheinlass {
    margin-top: 1.5rem;
    font-size: 1.15rem;
    font-weight: 700;
  }
}
</style>
