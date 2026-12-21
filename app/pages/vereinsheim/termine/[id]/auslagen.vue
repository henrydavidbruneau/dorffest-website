<script setup lang="ts">
// Auslagen-Link zu einem Termin: Wer für die Veranstaltung etwas gekauft hat, reicht über den Link
// (/auslage/:schluessel) ein – auch ohne Konto. Die Auslagen hängen dann am Termin (und ggf. Projekt).
// Alle Mitglieder erstellen und widerrufen Links; Anzahl und Summe der Einreichungen sieht nur die Kasse.
import type { AuslagenLink } from '#shared/types/kasse'

definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })
useSeoMeta({ title: 'Auslagen-Link · Vereinsheim', robots: 'noindex, nofollow' })

interface LinkZeile extends AuslagenLink { notiz: string | null, date_created: string, user_created: { first_name: string | null } | null }
interface Eingang { id: number, link: number, betrag: string | number, status: string }

const route = useRoute()
const id = Number(route.params.id)
const { ich } = useVereinsheimIch()
const { zeige, fehler } = useVereinsheimMeldung()

const { data, refresh } = useAsyncData(`vh-auslagen-links-${id}`, async () => {
  const [termin, links, projekte] = await Promise.all([
    vh.eins<{ id: number, titel: string, beginn: string | null }>('termine', id, { fields: 'id,titel,beginn' }),
    vh.liste<LinkZeile>('auslagen_links', { fields: 'id,status,schluessel,name,termin,projekt,gueltig_bis,notiz,date_created,user_created.first_name', filter: { termin: { _eq: id } }, sort: '-date_created' }),
    vh.liste<{ id: number, name: string, status: string }>('projekte', { fields: 'id,name,status', sort: 'name' }).catch(() => []),
  ])
  // Die Kasse sieht alle Auslagen, alle anderen nur die eigenen – dann lieber gar keine Zahlen
  const eingang = ich.value?.kasse && links.length
    ? await vh.liste<Eingang>('auslagen', { fields: 'id,link,betrag,status', filter: { link: { _in: links.map(l => l.id) } } }).catch(() => [])
    : []
  return { termin, links, projekte, eingang }
}, { server: false })

const projektNamen = computed(() => Object.fromEntries((data.value?.projekte ?? []).filter(p => p.status === 'aktiv').map(p => [String(p.id), p.name])))
const alleProjekte = computed(() => Object.fromEntries((data.value?.projekte ?? []).map(p => [p.id, p.name])))
const lesbar = useLesbarerLink()
const linkVon = (schluessel: string) => lesbar(`${window.location.origin}/auslage/${schluessel}`)
const abgelaufen = (l: LinkZeile) => !!l.gueltig_bis && l.gueltig_bis.slice(0, 10) < new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
const eingangVon = (l: LinkZeile) => {
  const liste = (data.value?.eingang ?? []).filter(a => a.link === l.id && a.status !== 'abgelehnt')
  return { anzahl: liste.length, summe: liste.reduce((s, a) => s + Number(a.betrag), 0) }
}

// ---------- Link erstellen ----------
const form = reactive({ name: '', projekt: '', gueltig_bis: '', notiz: '' })
const neuerLink = ref('')
watch(() => data.value?.termin, (t) => {
  if (!t) return
  if (!form.name) form.name = t.titel
  // Vorschlag: vier Wochen nach dem Termin – bis dahin sollten alle Belege da sein
  if (!form.gueltig_bis && t.beginn) {
    const bis = new Date(t.beginn)
    bis.setDate(bis.getDate() + 28)
    form.gueltig_bis = bis.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
  }
}, { immediate: true })

function zufallsSchluessel() {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function erstellen() {
  if (!form.name.trim()) return fehler({ statusMessage: 'Wofür ist der Link? Bitte einen Namen eintragen.' })
  try {
    const schluessel = zufallsSchluessel()
    await vh.anlegen('auslagen_links', {
      schluessel,
      name: form.name.trim(),
      termin: id,
      projekt: form.projekt ? Number(form.projekt) : null,
      gueltig_bis: form.gueltig_bis || null,
      notiz: form.notiz.trim() || null,
      status: 'aktiv',
    })
    neuerLink.value = linkVon(schluessel)
    form.notiz = ''
    await kopieren(neuerLink.value)
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
}

async function kopieren(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    zeige('Link kopiert – jetzt weitergeben, z.B. in die Orga-Gruppe.')
  }
  catch {
    window.prompt('Link kopieren:', text)
  }
}

async function widerrufen(l: LinkZeile) {
  if (!window.confirm(`Link „${l.name}“ widerrufen? Danach kann darüber niemand mehr einreichen. Schon eingereichte Auslagen bleiben.`)) return
  try {
    await vh.aendern('auslagen_links', l.id, { status: 'widerrufen' })
    zeige('Link widerrufen.')
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
}
</script>

<template>
  <div class="al-links">
    <VereinsheimKopf :titel="data?.termin.titel ?? 'Auslagen-Link'" zusatz="Auslagen-Link · Belege sammeln, auch ohne Konto" :zurueck="{ to: '/vereinsheim/termine', text: 'Zu den Terminen' }">
      <BasisKnopf v-if="ich?.kasse" variante="outline" groesse="klein" to="/vereinsheim/kassenbuch?reiter=auslagen">Zur Kasse</BasisKnopf>
    </VereinsheimKopf>

    <p v-if="!data" class="vh-leer">Wird geladen …</p>
    <template v-else>
      <div class="vh-karte">
        <h2>Neuer Link</h2>
        <p class="al-links__info">
          Wer für die Veranstaltung etwas gekauft hat, reicht die Auslage über diesen Link ein: Beleg knipsen, Betrag, IBAN – fertig.
          Das geht <strong>ohne Konto</strong> (mit Name und Mail, Bescheid kommt per Mail). Wer ein Vereinsheim-Konto hat, kann sich
          dort anmelden – dann ist alles vorausgefüllt. Jede Auslage hängt danach an diesem Termin{{ form.projekt ? ' und am Projekt' : '' }},
          die Kasse prüft und überweist wie immer. Den Link darfst du ruhig in eine Gruppe geben: Was andere eingereicht haben, sieht dort niemand.
        </p>
        <form class="al-links__form" @submit.prevent="erstellen">
          <BasisFeld v-model="form.name" label="Wofür?" name="name" required :maxlength="120" hinweis="steht groß auf der Seite, z.B. „Dorffest 2027“" />
          <div class="al-links__reihe">
            <BasisFeld v-if="Object.keys(projektNamen).length" v-model="form.projekt" label="Projekt" name="projekt" :optionen="{ '': 'Verein allgemein', ...projektNamen }" />
            <BasisFeld v-model="form.gueltig_bis" label="Gültig bis" name="gueltig_bis" type="date" hinweis="leer = unbegrenzt" />
          </div>
          <BasisFeld v-model="form.notiz" label="Notiz (intern)" name="notiz" mehrzeilig :zeilen="2" hinweis="z.B. für wen der Link ist" />
          <div>
            <BasisKnopf type="submit">Link erstellen &amp; kopieren</BasisKnopf>
          </div>
        </form>
        <p v-if="neuerLink" class="al-links__neu">
          <span>Frisch gedruckt:</span>
          <code>{{ neuerLink }}</code>
          <button type="button" class="al-links__knopf" @click="kopieren(neuerLink)">nochmal kopieren</button>
        </p>
      </div>

      <div v-if="data.links.length" class="vh-karte">
        <h2>Links zu diesem Termin</h2>
        <ul class="al-links__liste">
          <li v-for="l in data.links" :key="l.id" class="al-links__zeile">
            <div class="al-links__text">
              <strong>{{ l.name }}</strong>
              <span class="al-links__klein">
                {{ l.projekt ? alleProjekte[l.projekt] ?? 'Projekt' : 'Verein allgemein' }}
                · {{ l.gueltig_bis ? `bis ${datumLang(l.gueltig_bis)}` : 'unbegrenzt' }}
                · erstellt {{ datumLang(l.date_created) }}{{ l.user_created?.first_name ? ` von ${l.user_created.first_name}` : '' }}
              </span>
              <span v-if="ich?.kasse" class="al-links__klein">
                {{ eingangVon(l).anzahl ? `${eingangVon(l).anzahl} eingereicht · ${euro(eingangVon(l).summe)}` : 'noch nichts eingereicht' }}
              </span>
              <span v-if="l.notiz" class="al-links__klein">{{ l.notiz }}</span>
            </div>
            <VereinsheimStempel :status="l.status === 'aktiv' && abgelaufen(l) ? 'abgelaufen' : l.status" />
            <div v-if="l.status === 'aktiv'" class="al-links__aktionen">
              <button v-if="!abgelaufen(l)" type="button" class="al-links__knopf" @click="kopieren(linkVon(l.schluessel))">kopieren</button>
              <a v-if="!abgelaufen(l)" :href="`/auslage/${l.schluessel}`" target="_blank" rel="noopener" class="al-links__knopf">ansehen ↗</a>
              <button type="button" class="al-links__knopf al-links__weg" @click="widerrufen(l)">widerrufen</button>
            </div>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<style scoped>
.al-links {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
}

.al-links h2 {
  margin: 0 0 var(--abstand-2xs);
  font-size: var(--groesse-h4);
}

.al-links__info {
  margin: 0 0 var(--abstand-m);
  max-width: 65ch;
  line-height: 1.6;
}

.al-links__form {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
  max-width: 40rem;
}

.al-links__reihe {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  align-items: start;
  gap: var(--abstand-m);
}

.al-links__neu {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: var(--abstand-m) 0 0;
  padding: var(--abstand-s);
  border-radius: var(--radius-m);
  background: var(--farbe-pfirsich);
}

.al-links__neu code {
  overflow-wrap: anywhere;
}

.al-links__liste {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.al-links__zeile {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem var(--abstand-m);
  padding: var(--abstand-s) 0;
  border-bottom: 1px solid var(--vh-rand);
}

.al-links__text {
  display: grid;
  flex: 1 1 18rem;
  gap: 0.15rem;
}

.al-links__klein {
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}

.al-links__aktionen {
  display: flex;
  gap: 0.8rem;
}

.al-links__knopf {
  padding: 0;
  border: 0;
  background: none;
  color: var(--farbe-lila);
  font: inherit;
  font-size: var(--groesse-xs);
  text-decoration: underline;
  cursor: pointer;
}

.al-links__knopf:focus-visible {
  outline: 2px solid var(--farbe-lila);
  outline-offset: 2px;
}

.al-links__weg {
  color: #a1260d;
}
</style>
