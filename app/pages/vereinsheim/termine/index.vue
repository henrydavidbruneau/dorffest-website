<script setup lang="ts">
// Termine: kommend / vergangen / Entwürfe, nach Monat gruppiert, mit Ort und Anmeldestand.
// Jeder Termin kann eine Planung haben (Mini-Wimpelkette → Planungsbrett) bzw. bekommt sie per Klick.
import type { Planung, PlanungMaterial, PlanungPunkt } from '#shared/types/planung'

definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })
useSeoMeta({ title: 'Termine · Vereinsheim', robots: 'noindex, nofollow' })

interface TerminZeile { id: number, status: string, titel: string, slug: string, beginn: string | null, ende: string | null, datum_text: string | null, uhrzeit_folgt: boolean | null, ort: string | null, plaetze: number | null, anmeldung_aktiv: boolean, wiederholung?: string | null, wiederholung_bis?: string | null, im_fokus?: boolean | null }

const { zeige, fehler } = useVereinsheimMeldung()
const { ich } = useVereinsheimIch()
const ansicht = ref<'kommend' | 'vergangen' | 'entwuerfe'>('kommend')

const { data, refresh, status } = useAsyncData('vh-termine', async () => {
  const [termine, summen] = await Promise.all([
    // `*`: auch `wiederholung`, sobald es angelegt ist (fehlende Felder brechen so nichts)
    vh.liste<TerminZeile>('termine', { fields: '*', sort: 'beginn' }),
    vh.liste<{ termin: number, personen: number | null, date_created: string }>('anmeldungen', {
      fields: 'termin,personen,date_created', filter: { status: { _eq: 'angemeldet' } },
    }).catch(() => []),
  ])
  // regelmäßige Termine mit ihrem nächsten Datum zeigen (und danach sortieren);
  // angemeldet zählen dort nur die Anmeldungen seit dem letzten Treffen (wie auf der Website)
  const jetzt = Date.now()
  return termine
    .map((t) => {
      const regelmaessig = !!t.wiederholung && t.wiederholung !== 'aus'
      const naechstes = regelmaessig ? naechstesVorkommen(t, jetzt) : null
      const seit = naechstes?.vorher ? Date.parse(naechstes.vorher) : -Infinity
      const angemeldet = summen
        .filter(a => a.termin === t.id && Date.parse(a.date_created) > seit)
        .reduce((n, a) => n + (Number(a.personen) || 0), 0)
      return {
        ...t,
        beginn: naechstes?.beginn ?? t.beginn,
        ende: naechstes?.ende ?? t.ende,
        rhythmus: regelmaessig ? wiederholungText(t.wiederholung, t.beginn) : '',
        angemeldet,
      }
    })
    .sort((a, b) => (Date.parse(a.beginn ?? '') || Infinity) - (Date.parse(b.beginn ?? '') || Infinity))
}, { server: false, default: () => [] })

// ---------- Planungen zu den Terminen ----------
const { data: planungen, refresh: planungenNeu } = useAsyncData('vh-termine-planungen', async () => {
  const [liste, punkte, material] = await Promise.all([
    vh.liste<Planung>('planungen', { fields: 'id,status,titel,datum,termin', sort: 'datum,id' }),
    vh.liste<PlanungPunkt>('planung_punkte', { fields: 'id,planung,bereich,art,antwort,erledigt,ausgeblendet,bedingung,vorlage,faellig,tage_vorher,zustaendige.directus_users_id', filter: { planung: { status: { _eq: 'aktiv' } } }, limit: -1 }),
    vh.liste<PlanungMaterial>('planung_material', { fields: 'id,planung,bereich,art,status,konditionen,gegenleistung_erledigt', filter: { planung: { status: { _eq: 'aktiv' } } }, limit: -1 }),
  ])
  return liste.map((p) => {
    const eigene = punkte.filter(x => x.planung === p.id)
    const mat = material.filter(m => m.planung === p.id)
    const meine = eigene.filter(x => punktSichtbar(x, eigene) && !punktErledigt(x, mat) && ich.value && zustaendigeIds(x).includes(ich.value.id)).length
    return { ...p, stand: planungStand(eigene, mat, p.datum), meine }
  })
}, { server: false, default: () => [] })
const planungZu = (id: number) => planungen.value.find(p => (typeof p.termin === 'object' ? p.termin?.id : p.termin) === id) ?? null
const ohneTermin = computed(() => planungen.value.filter(p => !p.termin && p.status === 'aktiv'))

const startet = ref<number | null>(null)
async function planungStarten(t: TerminZeile) {
  startet.value = t.id
  try {
    const datum = t.beginn ? new Date(t.beginn).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }) : null
    const id = await planungAnlegen({ titel: t.titel, datum, termin: t.id })
    await navigateTo(`/vereinsheim/planung/${id}`)
  }
  catch (e) {
    fehler(e)
    startet.value = null
    await planungenNeu()
  }
}

const istVorbei = (t: TerminZeile) => !!t.beginn && Date.parse(t.ende ?? t.beginn) + (t.ende ? 0 : 86_400_000) < Date.now()
const liste = computed(() => {
  const alle = data.value
  if (ansicht.value === 'entwuerfe') return alle.filter(t => t.status !== 'published')
  const veroeffentlicht = alle.filter(t => t.status === 'published')
  return ansicht.value === 'kommend' ? veroeffentlicht.filter(t => !istVorbei(t)) : veroeffentlicht.filter(istVorbei).reverse()
})
const anzahl = computed(() => ({
  kommend: data.value.filter(t => t.status === 'published' && !istVorbei(t)).length,
  vergangen: data.value.filter(t => t.status === 'published' && istVorbei(t)).length,
  entwuerfe: data.value.filter(t => t.status !== 'published').length,
}))

async function duplizieren(t: TerminZeile) {
  try {
    // alles laden, nur die Formularfelder kopieren (fehlende Felder brechen so nichts)
    const alles = await vh.eins<Record<string, unknown>>('termine', t.id, { fields: '*' })
    const voll = Object.fromEntries(FELDER_TERMIN.filter(f => f.feld in alles).map(f => [f.feld, alles[f.feld]]))
    const kopie = await vh.anlegen<{ id: number }>('termine', { ...voll, slug: `${t.slug}-kopie-${Date.now().toString(36).slice(-4)}`, titel: `${t.titel} (Kopie)`, status: 'draft' })
    zeige('Kopie angelegt (als Entwurf).')
    await navigateTo(`/vereinsheim/termine/${kopie.id}`)
  }
  catch (e) {
    fehler(e)
  }
}

// Nextup: höchstens ein Termin steht im Countdown-Band der Startseite
const nextupMoeglich = computed(() => data.value.some(t => 'im_fokus' in t))
async function nextup(t: TerminZeile) {
  const an = !t.im_fokus
  try {
    if (an) {
      for (const alt of data.value.filter(x => x.im_fokus && x.id !== t.id)) await vh.aendern('termine', alt.id, { im_fokus: false })
    }
    await vh.aendern('termine', t.id, { im_fokus: an })
    zeige(an ? `„${t.titel}“ steht jetzt im Nextup auf der Startseite.` : 'Nextup zeigt wieder den nächsten Termin.')
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
}

async function loeschen(t: TerminZeile & { angemeldet: number }) {
  const zusatz = t.angemeldet ? ` Die ${t.angemeldet} Anmeldungen werden mitgelöscht.` : ''
  if (!window.confirm(`„${t.titel}“ wirklich löschen?${zusatz}`)) return
  try {
    await vh.loeschen('termine', t.id)
    zeige('Gelöscht.')
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
}

// nach Monat gruppieren; Termine ohne Datum kommen in „Datum folgt“
const gruppen = computed(() => {
  const ergebnis: { titel: string, termine: typeof liste.value }[] = []
  for (const t of liste.value) {
    const titel = t.beginn ? monatJahr(t.beginn) : 'Datum folgt'
    const letzte = ergebnis.at(-1)
    if (letzte?.titel === titel) letzte.termine.push(t)
    else ergebnis.push({ titel, termine: [t] })
  }
  return ergebnis
})

const zeit = (t: TerminZeile) => (!t.beginn ? (t.datum_text ?? 'Datum folgt') : t.uhrzeit_folgt ? 'Uhrzeit folgt' : `${uhrzeit(t.beginn)} Uhr`)
const fuellung = (t: TerminZeile & { angemeldet: number }) => (t.plaetze ? Math.min(100, Math.round(t.angemeldet / t.plaetze * 100)) : 0)

// Weitere Aktionen in einem kleinen Menü je Termin
const menue = ref<number | null>(null)
function schliessen(e: Event) {
  if (!(e.target as HTMLElement).closest('.termin__mehr')) menue.value = null
}
onMounted(() => document.addEventListener('click', schliessen))
onBeforeUnmount(() => document.removeEventListener('click', schliessen))
</script>

<template>
  <div class="termine">
    <VereinsheimKopf titel="Unsere" hervorhebung="Termine" zusatz="Termine für die Website und ihre Planung. Noch nicht spruchreif? Als Entwurf anlegen und schon mal planen.">
      <BasisKnopf to="/vereinsheim/termine/neu" groesse="klein" data-tour="termin-neu">+ Neuer Termin</BasisKnopf>
    </VereinsheimKopf>

    <VereinsheimReiter
      v-model="ansicht"
      :reiter="[
        { key: 'kommend', text: `Kommend · ${anzahl.kommend}` },
        { key: 'vergangen', text: `Vergangen · ${anzahl.vergangen}` },
        { key: 'entwuerfe', text: `Entwürfe · ${anzahl.entwuerfe}` },
      ]"
    />

    <p v-if="status === 'pending'" class="vh-leer">Termine werden geladen …</p>
    <p v-else-if="!liste.length" class="vh-leer vh-karte">
      {{ ansicht === 'entwuerfe' ? 'Keine Entwürfe.' : ansicht === 'kommend' ? 'Gerade ist nichts geplant. Zeit für ein Fest?' : 'Noch nichts vorbei.' }}
    </p>

    <section v-for="g in gruppen" v-else :key="g.titel" class="monat">
      <h2 class="monat__titel">{{ g.titel }}</h2>
      <ul class="monat__liste">
        <li v-for="t in g.termine" :key="t.id" class="termin-zeile" :class="{ 'termin-zeile--nextup': nextupMoeglich && ansicht !== 'vergangen' }">
          <!-- Nextup (Stern) steht links neben der Karte, nicht darin -->
          <button
            v-if="nextupMoeglich && t.status === 'published' && !istVorbei(t)"
            type="button"
            class="termin__nextup"
            :class="{ 'termin__nextup--an': t.im_fokus }"
            :aria-pressed="!!t.im_fokus"
            :aria-label="`${t.titel} im Nextup auf der Startseite zeigen`"
            :title="t.im_fokus ? 'Steht im Nextup auf der Startseite – zum Entfernen klicken' : 'Im Nextup auf der Startseite zeigen'"
            @click="nextup(t)"
          >
            <span aria-hidden="true" class="termin__stern">{{ t.im_fokus ? '★' : '☆' }}</span>
            <span class="termin__nextup-text">Nextup</span>
          </button>
          <span v-else-if="nextupMoeglich && ansicht !== 'vergangen'" class="termin__nextup-platz" aria-hidden="true" />
          <div class="termin vh-karte">
          <NuxtLink :to="`/vereinsheim/termine/${t.id}`" class="termin__datum" :aria-label="`${t.titel} bearbeiten`">
            <template v-if="t.beginn">
              <span class="termin__wochentag">{{ wochentagKurz(t.beginn) }}</span>
              <span class="termin__tag">{{ tagZahl(t.beginn) }}</span>
              <span class="termin__monat">{{ monatKurz(t.beginn) }}</span>
            </template>
            <span v-else class="termin__tag termin__tag--offen">?</span>
          </NuxtLink>

          <div class="termin__text">
            <h3 class="termin__titel">
              <NuxtLink :to="`/vereinsheim/termine/${t.id}`">{{ t.titel }}</NuxtLink>
            </h3>
            <p class="termin__meta">
              <span>{{ zeit(t) }}</span>
              <span>{{ t.ort || 'Ort folgt' }}</span>
              <span v-if="t.rhythmus" class="termin__rhythmus">↻ {{ t.rhythmus }}</span>
              <span v-if="t.im_fokus && !istVorbei(t)" class="termin__fokus">★ Nextup</span>
              <VereinsheimStempel v-if="t.status !== 'published'" :status="t.status" />
            </p>
            <div class="termin__leiste">
              <!-- nach dem Termin zählt nur noch die Nachbesprechung (das Brett bleibt im ⋯-Menü) -->
              <NuxtLink v-if="planungZu(t.id) && istVorbei(t)" :to="`/vereinsheim/planung/${planungZu(t.id)!.id}?reiter=nachbesprechung`" class="termin__nach">
                Nachbesprechung <span aria-hidden="true">→</span>
              </NuxtLink>
              <NuxtLink v-else-if="planungZu(t.id)" :to="`/vereinsheim/planung/${planungZu(t.id)!.id}`" class="termin__planung" :aria-label="`Planung von ${t.titel}`">
                <VereinsheimPlanungWimpelkette :stand="planungZu(t.id)!.stand" klein class="termin__kette" />
                <span class="termin__planung-text">
                  <strong>Planung</strong>
                  <span>{{ planungZu(t.id)!.stand.erledigt }}/{{ planungZu(t.id)!.stand.gesamt }}</span>
                  <span v-if="planungZu(t.id)!.stand.ueberfaellig" class="termin__rot">{{ planungZu(t.id)!.stand.ueberfaellig }} überfällig</span>
                  <span v-if="planungZu(t.id)!.meine" class="termin__meine">{{ planungZu(t.id)!.meine }} für dich</span>
                  <span v-if="planungZu(t.id)!.status !== 'aktiv'">abgeschlossen</span>
                  <span aria-hidden="true">→</span>
                </span>
              </NuxtLink>
              <button v-else-if="!istVorbei(t)" type="button" class="termin__planen" :disabled="startet === t.id" @click="planungStarten(t)">
                {{ startet === t.id ? 'Legt an …' : '+ Planung starten' }}
              </button>
            </div>
          </div>

          <NuxtLink v-if="t.anmeldung_aktiv" :to="`/vereinsheim/termine/${t.id}/anmeldungen`" class="termin__anmeldungen">
            <span><strong>{{ t.angemeldet }}</strong>{{ t.plaetze ? ` von ${t.plaetze}` : '' }} angemeldet</span>
            <span v-if="t.plaetze" class="termin__balken" :class="{ 'termin__balken--voll': t.angemeldet >= t.plaetze }">
              <span :style="{ width: `${fuellung(t)}%` }" />
            </span>
          </NuxtLink>
          <span v-else class="termin__anmeldungen termin__anmeldungen--aus">ohne Anmeldung</span>

          <div class="termin__aktionen">
            <BasisKnopf :to="`/vereinsheim/termine/${t.id}`" groesse="klein" variante="outline">Bearbeiten</BasisKnopf>
            <div class="termin__mehr">
              <button type="button" class="termin__mehr-knopf" :aria-expanded="menue === t.id" :aria-label="`Mehr zu ${t.titel}`" @click="menue = menue === t.id ? null : t.id">⋯</button>
              <ul v-if="menue === t.id" class="termin__menue">
                <li v-if="planungZu(t.id)"><NuxtLink :to="`/vereinsheim/planung/${planungZu(t.id)!.id}`">Planung</NuxtLink></li>
                <li v-if="nextupMoeglich && t.status === 'published' && !istVorbei(t)" class="termin__menue-nextup">
                  <button type="button" @click="menue = null; nextup(t)">{{ t.im_fokus ? '★ Aus dem Nextup nehmen' : '☆ Ins Nextup (Startseite)' }}</button>
                </li>
                <li><NuxtLink :to="`/vereinsheim/termine/${t.id}/anmeldungen`">Anmeldungen &amp; Rundmail</NuxtLink></li>
                <li><NuxtLink :to="`/vereinsheim/termine/${t.id}/verteiler`">Rundmail an Vereine</NuxtLink></li>
                <li><NuxtLink :to="`/vereinsheim/termine/${t.id}/auslagen`">Auslagen-Link</NuxtLink></li>
                <li v-if="t.status === 'published'"><a :href="`/termine/${t.slug}`" target="_blank" rel="noopener">Auf der Website ansehen ↗</a></li>
                <li><button type="button" @click="duplizieren(t)">Duplizieren</button></li>
                <li><button type="button" class="termin__weg" @click="loeschen(t)">Löschen</button></li>
              </ul>
            </div>
          </div>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="ohneTermin.length" class="monat">
      <h2 class="monat__titel">Planungen ohne Termin</h2>
      <ul class="termine__ohne">
        <li v-for="p in ohneTermin" :key="p.id"><NuxtLink :to="`/vereinsheim/planung/${p.id}`">{{ p.titel }}</NuxtLink> · {{ p.stand.erledigt }}/{{ p.stand.gesamt }}</li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.termine {
  max-width: 62rem;
}

.monat + .monat {
  margin-top: var(--abstand-l);
}

.monat__titel {
  margin: 0 0 var(--abstand-xs);
  color: var(--vh-gedaempft);
  font-family: var(--schrift-text);
  font-weight: var(--gewicht-text-mittel);
  font-size: var(--groesse-xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.monat__liste {
  display: grid;
  gap: var(--abstand-xs);
  margin: 0;
  padding: 0;
  list-style: none;
}

.termin {
  display: grid;
  grid-template-columns: 4rem minmax(0, 1fr) 11rem auto;
  align-items: center;
  gap: var(--abstand-xs) var(--abstand-m);
  padding: var(--abstand-s) var(--abstand-m);
}

.termin__planung {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem 0.8rem;
  margin-top: 0.45rem;
  padding: 0.3rem 0.6rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
  background: var(--farbe-creme);
  color: var(--farbe-schwarz);
  font-size: var(--groesse-xs);
  text-decoration: none;
}

.termin__planung:hover {
  border-color: var(--farbe-lila);
}

.termin__kette {
  width: 9rem;
}

.termin__planung-text {
  display: flex;
  flex-wrap: wrap;
  gap: 0.1rem 0.6rem;
}

.termin__rot {
  color: #a1260d;
  font-weight: var(--gewicht-text-mittel);
}

.termin__meine {
  color: var(--farbe-lila);
  font-weight: var(--gewicht-text-mittel);
}

.termin__nach {
  display: inline-block;
  padding: 0.25rem 0.7rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--farbe-gelb) 55%, #fff);
  color: var(--farbe-schwarz);
  font-size: var(--groesse-xs);
  white-space: nowrap;
  text-decoration: none;
}

.termin__nach:hover {
  outline: 1px solid var(--farbe-lila);
}

.termin__planen {
  margin-top: 0.4rem;
  padding: 0.25rem 0.7rem;
  border: 1.5px dashed var(--vh-rand-stark);
  border-radius: 999px;
  background: none;
  color: var(--farbe-lila);
  font: inherit;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
  cursor: pointer;
}

.termin__planen:hover {
  border-color: var(--farbe-lila);
  background: #f6eef7;
}

.termine__ohne {
  margin: 0;
  padding-left: 1.2rem;
  font-size: var(--groesse-s);
}

/* Kalenderblatt */
.termin__datum {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.35rem 0 0.45rem;
  border-radius: 0.6rem;
  background: var(--farbe-pfirsich);
  color: var(--farbe-schwarz);
  line-height: 1;
  text-decoration: none;
}

.termin__wochentag,
.termin__monat {
  font-size: 0.75rem;
  font-weight: var(--gewicht-text-mittel);
}

.termin__tag {
  margin-block: 0.15rem;
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  font-size: 1.7rem;
  color: var(--farbe-lila);
}

.termin__tag--offen {
  margin-block: 0.6rem;
}

.termin__titel {
  margin: 0;
  font-family: var(--schrift-text);
  font-weight: var(--gewicht-text-mittel);
  font-size: var(--groesse-m);
  text-transform: none;
}

.termin__titel a {
  color: var(--farbe-schwarz);
  text-decoration: none;
}

.termin__titel a:hover {
  color: var(--farbe-lila);
  text-decoration: underline;
}

.termin__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem 0.5rem;
  margin: 0.2rem 0 0;
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}

.termin__meta > span:not(.stempel, .termin__fokus) + span:not(.stempel, .termin__fokus)::before {
  content: '·';
  margin-right: 0.5rem;
}

/* Handy: Ort rutscht oft in die nächste Zeile – ohne Punkt davor */
@media (max-width: 40rem) {
  .termin__meta > span:not(.stempel, .termin__fokus) + span:not(.stempel, .termin__fokus)::before {
    content: none;
  }
}

.termin__rhythmus {
  color: var(--farbe-lila);
  font-weight: var(--gewicht-text-mittel);
}

.termin__anmeldungen {
  display: grid;
  gap: 0.3rem;
  color: var(--farbe-schwarz);
  font-size: var(--groesse-xs);
  text-decoration: none;
}

a.termin__anmeldungen:hover {
  color: var(--farbe-lila);
}

.termin__anmeldungen--aus {
  color: var(--vh-gedaempft);
}

.termin__balken {
  height: 0.4rem;
  overflow: hidden;
  border-radius: 999px;
  background: #efe8dc;
}

.termin__balken > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--farbe-lila);
}

.termin__balken--voll > span {
  background: #d8342a;
}

.termin__leiste {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.6rem;
}

.termin__leiste > * {
  margin-top: 0.45rem;
}

/* Planungs-Kachel bricht notfalls innen um */
@media (min-width: 40rem) {
  .termin__leiste {
    flex-wrap: nowrap;
  }

  .termin__leiste > .termin__planung {
    flex: 0 1 auto;
    min-width: 0;
  }

}

.termin__aktionen {
  display: flex;
  align-items: center;
  gap: var(--abstand-2xs);
}

.termin-zeile {
  display: block;
}

.termin-zeile--nextup {
  display: grid;
  grid-template-columns: 4.6rem minmax(0, 1fr);
  align-items: center;
  gap: var(--abstand-s);
}

/* Stern + „Nextup“ untereinander, links neben der Karte */
.termin__nextup {
  display: grid;
  justify-items: center;
  gap: 0.1rem;
  padding: 0.45rem 0.3rem;
  border: 1px dashed var(--vh-rand-stark);
  border-radius: 0.8rem;
  background: transparent;
  color: var(--vh-gedaempft);
  font: inherit;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-mittel);
  cursor: pointer;
}

.termin__stern {
  font-size: 1.4rem;
  line-height: 1;
}

.termin__nextup:hover {
  border-style: solid;
  background: var(--farbe-weiss);
  color: inherit;
}

.termin__nextup--an {
  border: 1px solid var(--farbe-orange);
  background: var(--farbe-gelb);
  color: var(--farbe-schwarz, #1a1a1a);
}

.termin__nextup--an .termin__stern {
  color: var(--farbe-orange-text);
}

.termin__menue-nextup,
.termin__fokus {
  display: none;
}

.termin__fokus {
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  background: var(--farbe-gelb);
  font-size: var(--groesse-xs);
}

@media (max-width: 48rem) {
  .termin__menue-nextup {
    display: list-item;
  }

  .termin__fokus {
    display: inline-block;
  }
}

.termin__mehr {
  position: relative;
}

.termin__mehr-knopf {
  width: 2.4rem;
  height: 2.4rem;
  border: 1px solid var(--vh-rand);
  border-radius: 50%;
  background: var(--farbe-weiss);
  font-size: 1.2rem;
  line-height: 1;
  cursor: pointer;
}

.termin__mehr-knopf:hover {
  background: var(--farbe-pfirsich);
}

.termin__menue {
  position: absolute;
  top: calc(100% + 0.3rem);
  right: 0;
  z-index: 10;
  min-width: 14rem;
  margin: 0;
  padding: 0.3rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
  box-shadow: 0 10px 24px rgb(0 0 0 / 0.15);
  list-style: none;
}

.termin__menue a,
.termin__menue button {
  display: block;
  width: 100%;
  padding: 0.5rem 0.7rem;
  border: 0;
  border-radius: 0.4rem;
  background: none;
  color: var(--farbe-schwarz);
  font: inherit;
  font-size: var(--groesse-xs);
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.termin__menue a:hover,
.termin__menue button:hover {
  background: var(--farbe-pfirsich);
}

.termin__menue .termin__weg {
  color: #a1260d;
}

@media (max-width: 48rem) {
  /* am Handy steht Nextup im ⋯-Menü statt links neben der Karte */
  .termin-zeile--nextup {
    display: block;
  }

  .termin__nextup,
  .termin__nextup-platz {
    display: none;
  }

  .termin {
    grid-template-columns: 3.5rem minmax(0, 1fr);
    padding: var(--abstand-s);
  }

  .termin__anmeldungen,
  .termin__aktionen {
    grid-column: 2;
  }
}
</style>
