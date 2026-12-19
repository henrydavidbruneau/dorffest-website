<script setup lang="ts">
// Liederliste eines Termins (z.B. „Königsdorf singt zusammen“): Lieder anlegen, sortieren, Text und
// YouTube-Link pflegen. Von hier aus geht die Bühne auf (Beamer/Laptop), die die Handys unter /mitsingen steuert.
import type { Lied } from '#shared/types/lied'

definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })
useSeoMeta({ title: 'Liederliste · Vereinsheim', robots: 'noindex, nofollow' })

type Eintrag = Pick<Lied, 'id' | 'sort' | 'titel' | 'interpret' | 'text' | 'youtube'>
interface Form { titel: string, interpret: string, youtube: string, text: string }

const route = useRoute()
const id = Number(route.params.id)
const { zeige, fehler } = useVereinsheimMeldung()

const { data, refresh } = useAsyncData(`vh-lieder-${id}`, async () => {
  const [termin, lieder] = await Promise.all([
    vh.eins<{ titel: string, slug: string, status: string, mitsingen_live?: boolean | null }>('termine', id, { fields: 'titel,slug,status,mitsingen_live' }),
    vh.liste<Eintrag>('lieder', { fields: 'id,sort,titel,interpret,text,youtube', filter: { termin: { _eq: id } }, sort: 'sort,id' }),
  ])
  return { termin, lieder }
}, { server: false })

const lieder = computed(() => data.value?.lieder ?? [])
const lesbar = useLesbarerLink()
const handyLink = computed(() => (import.meta.client ? lesbar(`${location.origin}/mitsingen`) : '/mitsingen'))

// Bearbeiten: id des offenen Lieds, 'neu' für ein neues
const offen = ref<number | 'neu' | null>(null)
const form = ref<Form>({ titel: '', interpret: '', youtube: '', text: '' })
const speichert = ref(false)

function oeffnen(l: Eintrag | 'neu') {
  offen.value = l === 'neu' ? 'neu' : l.id
  form.value = (l === 'neu' ? { titel: '', interpret: '', youtube: '', text: '' } : { titel: l.titel, interpret: l.interpret ?? '', youtube: l.youtube ?? '', text: l.text ?? '' })
}

async function speichern() {
  const f = form.value
  if (!f.titel.trim()) return
  speichert.value = true
  const daten = { titel: f.titel.trim(), interpret: f.interpret.trim() || null, youtube: f.youtube.trim() || null, text: f.text.replace(/\r\n?/g, '\n').trim() || null }
  try {
    if (offen.value === 'neu') {
      const sort = Math.max(0, ...lieder.value.map(l => l.sort ?? 0)) + 1
      await vh.anlegen('lieder', { ...daten, termin: id, sort })
      zeige('Lied hinzugefügt.')
    }
    else if (offen.value !== null) {
      await vh.aendern('lieder', offen.value, daten)
      zeige('Gespeichert.')
    }
    offen.value = null
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
  finally {
    speichert.value = false
  }
}

async function loeschen(l: Eintrag) {
  if (!window.confirm(`„${l.titel}“ aus der Liederliste löschen?`)) return
  try {
    await vh.loeschen('lieder', l.id)
    if (offen.value === l.id) offen.value = null
    zeige('Gelöscht.')
    await refresh()
  }
  catch (e) {
    fehler(e)
  }
}

/** Lied eine Stelle nach oben/unten: alle neu durchnummerieren, nur Geänderte speichern */
async function verschieben(i: number, schritt: number) {
  const liste = [...lieder.value]
  const ziel = i + schritt
  if (ziel < 0 || ziel >= liste.length) return
  ;[liste[i], liste[ziel]] = [liste[ziel]!, liste[i]!]
  if (data.value) data.value.lieder = liste
  try {
    await Promise.all(liste.map((l, n) => (l.sort === n + 1 ? null : vh.aendern('lieder', l.id, { sort: n + 1 }))))
    await refresh()
  }
  catch (e) {
    fehler(e)
    await refresh()
  }
}

async function kopieren() {
  try {
    await navigator.clipboard.writeText(handyLink.value)
    zeige('Link kopiert.')
  }
  catch {
    zeige(handyLink.value)
  }
}
</script>

<template>
  <div class="ll">
    <VereinsheimKopf :titel="data?.termin.titel ?? 'Liederliste'" zusatz="Liederliste" :zurueck="{ to: `/vereinsheim/termine/${id}`, text: 'Zum Termin' }" />

    <p v-if="!data" class="vh-leer">Wird geladen …</p>
    <template v-else>
      <section class="vh-karte ll__buehne" aria-labelledby="ll-buehne">
        <div>
          <h2 id="ll-buehne" class="vh-karte__titel">Mitsingen am Abend</h2>
          <p class="ll__klein">
            Öffne die <strong>Bühne</strong> am Laptop/Beamer. Dort zeigst du Text oder Video und klickst weiter –
            alle Handys unter <button type="button" class="vh-aktion" @click="kopieren">{{ handyLink }}</button> springen mit.
            Die Bühne zeigt dafür auch einen QR-Code.
          </p>
          <p v-if="data.termin.mitsingen_live" class="ll__live">● Gerade live</p>
        </div>
        <BasisKnopf :to="`/vereinsheim/termine/${id}/buehne`" target="_blank" groesse="klein">Bühne öffnen ↗</BasisKnopf>
      </section>

      <section class="vh-karte" aria-labelledby="ll-lieder">
        <h2 id="ll-lieder" class="vh-karte__titel">Lieder · {{ lieder.length }}</h2>
        <p v-if="!lieder.length" class="vh-leer">Noch keine Lieder.</p>
        <ol class="ll__liste">
          <li v-for="(l, i) in lieder" :key="l.id" class="ll__eintrag">
            <div class="ll__zeile">
              <span class="ll__nr">{{ i + 1 }}.</span>
              <span class="ll__titel">
                <strong>{{ l.titel }}</strong>
                <small>{{ l.interpret || 'ohne Interpret*in' }}<template v-if="!l.text"> · <em>kein Text</em></template></small>
              </span>
              <a v-if="youtubeId(l.youtube)" :href="l.youtube!" target="_blank" rel="noopener" class="ll__video" :title="`Video: ${l.youtube}`">▶ Video</a>
              <span v-else />
              <span class="ll__aktionen">
                <button type="button" class="ll__pfeil" :disabled="i === 0" :aria-label="`${l.titel} nach oben`" @click="verschieben(i, -1)">↑</button>
                <button type="button" class="ll__pfeil" :disabled="i === lieder.length - 1" :aria-label="`${l.titel} nach unten`" @click="verschieben(i, 1)">↓</button>
                <button type="button" class="vh-aktion" :aria-expanded="offen === l.id" @click="offen === l.id ? (offen = null) : oeffnen(l)">{{ offen === l.id ? 'Schließen' : 'Bearbeiten' }}</button>
                <button type="button" class="vh-aktion vh-aktion--gefahr" @click="loeschen(l)">Löschen</button>
              </span>
            </div>
            <VereinsheimLiederFormular v-if="offen === l.id" v-model="form" :speichert="speichert" class="ll__form" @speichern="speichern" @abbrechen="offen = null" />
          </li>
        </ol>

        <div v-if="offen === 'neu'" class="ll__form ll__form--neu">
          <h3 class="ll__neu-titel">Neues Lied</h3>
          <VereinsheimLiederFormular v-model="form" :speichert="speichert" @speichern="speichern" @abbrechen="offen = null" />
        </div>
        <p v-else class="ll__mehr">
          <BasisKnopf groesse="klein" variante="outline" @click="oeffnen('neu')">+ Lied hinzufügen</BasisKnopf>
        </p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.ll {
  display: grid;
  gap: var(--abstand-l);
}

.ll__buehne {
  display: flex;
  flex-wrap: wrap;
  gap: var(--abstand-m);
  align-items: center;
  justify-content: space-between;
}

.ll__buehne > div {
  flex: 1 1 24rem;
}

.ll__klein {
  margin: 0;
  font-size: var(--groesse-xs);
  line-height: 1.6;
}

.ll__live {
  margin: var(--abstand-s) 0 0;
  font-size: var(--groesse-xs);
  font-weight: var(--gewicht-text-fett);
  color: #a1260d;
}

.ll__liste {
  margin: 0;
  padding: 0;
  list-style: none;
}

.ll__eintrag {
  border-bottom: 1px solid var(--vh-rand);
}

.ll__eintrag:last-child {
  border-bottom: 0;
}

.ll__zeile {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr) auto auto;
  gap: 0.25rem 0.75rem;
  align-items: center;
  padding-block: 0.6rem;
}

.ll__nr {
  font-weight: var(--gewicht-text-fett);
  color: var(--farbe-lila);
  text-align: right;
}

.ll__titel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow-wrap: anywhere;
}

.ll__titel small {
  color: var(--vh-gedaempft);
}

.ll__video {
  font-size: var(--groesse-xs);
  color: var(--farbe-lila);
  white-space: nowrap;
}

.ll__aktionen {
  display: flex;
  gap: 0.6rem;
  align-items: center;
  font-size: var(--groesse-xs);
}

.ll__pfeil {
  width: 1.9rem;
  height: 1.9rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.4rem;
  background: var(--vh-flaeche);
  color: var(--farbe-lila);
  cursor: pointer;
}

.ll__pfeil:disabled {
  opacity: 0.35;
  cursor: default;
}

.ll__form {
  padding: var(--abstand-m) 0 var(--abstand-l) 2.75rem;
}

.ll__form--neu {
  margin-top: var(--abstand-m);
  padding-left: 0;
  border-top: 1px solid var(--vh-rand);
}

.ll__neu-titel {
  margin: var(--abstand-m) 0;
  font-family: var(--schrift-text);
  font-size: var(--groesse-s);
  text-transform: none;
}

.ll__mehr {
  margin: var(--abstand-m) 0 0;
}

@media (width < 40rem) {
  .ll__zeile {
    grid-template-columns: 1.5rem minmax(0, 1fr);
  }

  .ll__video,
  .ll__aktionen {
    grid-column: 2;
  }

  .ll__form {
    padding-left: 0;
  }
}
</style>
