<script setup lang="ts">
// Projekte (Kasse): Projekte in Trägerschaft des Vereins mit eigenem Topf, z.B. DPAT.
// Anlegen/Bearbeiten (Zweck, Budget, Verantwortliche, Vorstandsbeschluss), Stand je Projekt
// (Einnahmen, Ausgaben, Rest-Budget, offene Auslagen) und der Projektschlüssel für die Schnittstelle,
// über die das System des Projekts Auslagen einreicht (docs/projekt-schnittstelle.md).
// Guthaben = was vom Geld auf dem Konto dem Projekt gehört; Stichwörter (z.B. Zeffy, PayPal) ordnen
// Einzahlungen unter „Kontoumsätze“ dem Projekt zu; „Geld umbuchen“ verschiebt zwischen Verein und Topf.
// Ganz vorn steht „Verein allgemein“ (alles ohne Projekt, Schlüssel 0) mit denselben Zahlen und
// eigenen Stichwörtern je Kategorie (Directus `kasse.regeln_verein`), z.B. „Beitrag“ → Mitgliedsbeitrag.
import type { KasseProjekt } from '#shared/types/kasse'
import type { VereinsRegel } from '#shared/utils/kasse'

const props = defineProps<{ projekte: KasseProjekt[] }>()
const emit = defineEmits<{ geaendert: [] }>()
const { zeige, fehler } = useVereinsheimMeldung()

interface Zahl { einnahmen: number, ausgaben: number, offen: number, guthaben: number }
const null0 = (): Zahl => ({ einnahmen: 0, ausgaben: 0, offen: 0, guthaben: 0 })
const { data: zahlen, refresh } = useAsyncData('vh-kasse-projekte', async () => {
  const [buchungen, auslagen] = await Promise.all([
    vh.liste<{ betrag: string, projekt: number | null, kategorie: string }>('buchungen', { fields: 'betrag,projekt,kategorie' }),
    vh.liste<{ betrag: string, projekt: number | null }>('auslagen', { fields: 'betrag,projekt', filter: { status: { _in: ['eingereicht', 'genehmigt'] } } }),
  ])
  const je: Record<number, Zahl> = {}
  for (const b of buchungen) {
    const z = (je[b.projekt ?? 0] ??= null0())
    z.guthaben += Number(b.betrag)
    if (KATEGORIEN[b.kategorie]?.art === 'neutral') continue
    if (KATEGORIEN[b.kategorie]?.art === 'einnahme') z.einnahmen += Number(b.betrag)
    else z.ausgaben -= Number(b.betrag)
  }
  for (const a of auslagen) (je[a.projekt ?? 0] ??= null0()).offen += Number(a.betrag)
  return je
}, { server: false, default: () => ({}) as Record<number, Zahl> })
const z = (id: number): Zahl => zahlen.value[id] ?? null0()
const rest = (p: KasseProjekt) => Number(p.budget) - z(p.id).ausgaben - z(p.id).offen

// ---------- Stichwörter „Verein allgemein“ ----------
const { data: vereinsRegeln, refresh: regelnNeu } = useVereinsRegeln()
const REGEL_KATEGORIEN = { ...Object.fromEntries(Object.entries(kategorienFuer('einnahme')).map(([k, t]) => [k, `Einnahme: ${t}`])), ...Object.fromEntries(Object.entries(kategorienFuer('ausgabe')).map(([k, t]) => [k, `Ausgabe: ${t}`])) }
const regelnOffen = ref(false)
const regelnForm = ref<VereinsRegel[]>([])
function regelnBearbeiten() {
  regelnForm.value = vereinsRegeln.value.map(r => ({ ...r }))
  if (!regelnForm.value.length) regelnForm.value.push({ stichwort: '', kategorie: 'mitgliedsbeitrag' })
  regelnOffen.value = true
}
async function regelnSpeichern() {
  speichert.value = true
  try {
    await vh.einzelAendern('kasse', { regeln_verein: vereinsRegelnAus(regelnForm.value) })
    await regelnNeu()
    zeige('Gespeichert.')
    regelnOffen.value = false
  }
  catch (e) {
    fehler(e)
  }
  speichert.value = false
}

// ---------- Anlegen / Bearbeiten ----------
const leer = () => ({ id: 0, name: '', slug: '', status: 'aktiv', beschreibung: '', budget: '', verantwortliche: '', beschluss_am: '', laeuft_bis: '', webhook_url: '', stichwoerter: '', kategorie_einnahme: 'spende', automatisch_buchen: false })
const EINNAHME_KATEGORIEN = kategorienFuer('einnahme')
const formOffen = ref(false)
const form = reactive(leer())
const speichert = ref(false)

function bearbeiten(p?: KasseProjekt) {
  formOffen.value = true
  Object.assign(form, p
    ? { id: p.id, name: p.name, slug: p.slug, status: p.status, beschreibung: p.beschreibung ?? '', budget: p.budget ? String(Number(p.budget)) : '', verantwortliche: p.verantwortliche ?? '', beschluss_am: p.beschluss_am ?? '', laeuft_bis: p.laeuft_bis ?? '', webhook_url: p.webhook_url ?? '', stichwoerter: p.stichwoerter ?? '', kategorie_einnahme: projektKategorie(p), automatisch_buchen: !!p.automatisch_buchen }
    : leer())
}
watch(() => form.name, (name) => {
  if (!form.id) form.slug = slugAus(name).slice(0, 30)
})

async function speichern() {
  const f = form
  if (!f.name.trim() || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug)) return fehler({ statusMessage: 'Bitte Name und Kurzname (a–z, 0–9, Bindestriche) angeben.' })
  if (f.webhook_url && !/^https:\/\/\S+$/.test(f.webhook_url)) return fehler({ statusMessage: 'Die Webhook-Adresse muss mit https:// beginnen.' })
  speichert.value = true
  const daten = {
    name: f.name.trim(), slug: f.slug, status: f.status, beschreibung: f.beschreibung.trim() || null,
    budget: f.budget ? Number(String(f.budget).replace(',', '.')) : null, verantwortliche: f.verantwortliche.trim() || null,
    beschluss_am: f.beschluss_am || null, laeuft_bis: f.laeuft_bis || null, webhook_url: f.webhook_url.trim() || null,
    stichwoerter: stichwoerterAus(f.stichwoerter).join('\n') || null, kategorie_einnahme: f.kategorie_einnahme || 'spende',
    automatisch_buchen: f.automatisch_buchen && stichwoerterAus(f.stichwoerter).length > 0,
  }
  try {
    if (f.id) await vh.aendern('projekte', f.id, daten)
    else await vh.anlegen('projekte', daten)
    zeige('Gespeichert.')
    formOffen.value = false
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
  speichert.value = false
}

// ---------- Geld umbuchen (Verein ↔ Topf) ----------
const heute = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
const umbuchen = reactive({ projekt: 0, richtung: 'zum' as 'zum' | 'vom', betrag: '', datum: heute(), text: '' })
const bucht = ref(false)
function umbuchenStarten(p: KasseProjekt) {
  Object.assign(umbuchen, { projekt: umbuchen.projekt === p.id ? 0 : p.id, richtung: 'zum', betrag: '', datum: heute(), text: z(p.id).guthaben ? '' : 'Startguthaben' })
}
async function umbuchenSenden(p: KasseProjekt) {
  const betrag = Math.abs(Number(String(umbuchen.betrag).replace(',', '.')))
  if (!(betrag > 0)) return fehler({ statusMessage: 'Bitte einen Betrag angeben.' })
  bucht.value = true
  try {
    const r = await $fetch<{ belegnummern: string[] }>('/api/vereinsheim/kasse/topf', {
      method: 'POST',
      body: { projekt: p.id, betrag: umbuchen.richtung === 'zum' ? betrag : -betrag, datum: umbuchen.datum, text: umbuchen.text },
    })
    zeige(`Umgebucht: ${r.belegnummern.join(' + ')}`)
    umbuchen.projekt = 0
    await refresh()
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
  bucht.value = false
}

// ---------- Projektschlüssel ----------
const neuerSchluessel = ref<{ projekt: string, schluessel: string } | null>(null)
async function schluesselErzeugen(p: KasseProjekt) {
  if (p.api_schluessel_hash && !window.confirm(`Neuen Schlüssel für „${p.name}“ erzeugen? Der alte gilt dann sofort nicht mehr – das System des Projekts braucht den neuen.`)) return
  try {
    const r = await $fetch<{ schluessel: string }>(`/api/vereinsheim/projekte/${p.id}/schluessel`, { method: 'POST' })
    neuerSchluessel.value = { projekt: p.name, schluessel: r.schluessel }
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
}
async function kopieren() {
  if (!neuerSchluessel.value) return
  await navigator.clipboard.writeText(neuerSchluessel.value.schluessel).then(() => zeige('Kopiert.'), () => zeige('Bitte von Hand markieren und kopieren.', 'fehler'))
}

const adresse = computed(() => (import.meta.client ? `${window.location.origin}/api/projekte/auslagen` : '/api/projekte/auslagen'))
defineExpose({ refresh })
</script>

<template>
  <div class="projekte">
    <div class="vh-karte projekte__info">
      <h2>Projekte in Trägerschaft des Vereins</h2>
      <p>
        Ein Projekt (z.B. Don't Post About This) ist rechtlich ein Vorhaben <strong>des Vereins</strong> – mit eigenem Topf in der Kasse.
        Grundlage ist ein Vorstandsbeschluss (Satzung § 8 Nr. 8: Arbeitsgruppen und Projektverantwortliche) mit Zweck, Budget und Verantwortlichen.
        Geld darf nur für Zwecke ausgegeben werden, die zur Satzung passen; Überschüsse bleiben beim Verein.
      </p>
    </div>

    <div class="projekte__leiste">
      <BasisKnopf v-if="!formOffen" @click="bearbeiten()">+ Neues Projekt</BasisKnopf>
    </div>

    <form v-if="formOffen" class="vh-karte projekte__form" @submit.prevent="speichern">
      <h2>{{ form.id ? 'Projekt bearbeiten' : 'Neues Projekt' }}</h2>
      <div class="projekte__reihe">
        <BasisFeld v-model="form.name" label="Name" name="name" required :maxlength="80" />
        <BasisFeld v-model="form.slug" label="Kurzname" name="slug" required :maxlength="30" hinweis="z.B. dpat – steht im Projektschlüssel" />
        <BasisFeld v-model="form.status" label="Status" name="status" :optionen="{ aktiv: 'Aktiv', beendet: 'Beendet' }" />
      </div>
      <BasisFeld v-model="form.beschreibung" label="Zweck und Bezug zur Satzung" name="beschreibung" mehrzeilig :zeilen="3" hinweis="am besten wörtlich aus dem Vorstandsbeschluss" />
      <div class="projekte__reihe">
        <BasisFeld v-model="form.budget" label="Budget (€)" name="budget" type="number" step="1" :min="0" hinweis="leer = ohne Rahmen" />
        <BasisFeld v-model="form.verantwortliche" label="Projektverantwortliche" name="verantwortliche" :maxlength="255" />
        <BasisFeld v-model="form.beschluss_am" label="Vorstandsbeschluss vom" name="beschluss_am" type="date" />
        <BasisFeld v-model="form.laeuft_bis" label="Läuft bis" name="laeuft_bis" type="date" />
      </div>
      <fieldset class="projekte__gruppe">
        <legend>Einzahlungen erkennen</legend>
        <BasisFeld v-model="form.stichwoerter" label="Stichwörter" name="stichwoerter" mehrzeilig :zeilen="3" placeholder="Zeffy&#10;PayPal&#10;DPAT" hinweis="eins je Zeile – steht eins davon im Verwendungszweck, Namen oder in der IBAN eines Kontoumsatzes, schlägt die Kasse das Projekt vor" />
        <div class="projekte__reihe">
          <BasisFeld v-model="form.kategorie_einnahme" label="Buchen als" name="kategorie_einnahme" :optionen="EINNAHME_KATEGORIEN" />
          <label class="projekte__haken">
            <input v-model="form.automatisch_buchen" type="checkbox" :disabled="!stichwoerterAus(form.stichwoerter).length">
            Erkannte Einzahlungen automatisch buchen (ohne Nachfrage, sobald jemand die Kasse öffnet)
          </label>
        </div>
      </fieldset>
      <BasisFeld v-model="form.webhook_url" label="Webhook (optional)" name="webhook_url" placeholder="https://…" hinweis="Das System des Projekts bekommt hier einen Ping, wenn sich der Status einer Auslage ändert." />
      <div class="projekte__knoepfe">
        <BasisKnopf type="submit" :disabled="speichert">Speichern</BasisKnopf>
        <button type="button" class="projekte__link" @click="formOffen = false">Abbrechen</button>
      </div>
    </form>

    <div v-if="neuerSchluessel" class="vh-karte projekte__schluessel" role="alert">
      <h2>Projektschlüssel für „{{ neuerSchluessel.projekt }}“</h2>
      <p><strong>Wird nur jetzt angezeigt.</strong> Sicher an die Verantwortlichen des Projekts geben (nicht per Chat-Gruppe) – dort kommt er in die Server-Einstellungen, nie in den Browser.</p>
      <code class="projekte__code">{{ neuerSchluessel.schluessel }}</code>
      <div class="projekte__knoepfe">
        <BasisKnopf groesse="klein" @click="kopieren">Kopieren</BasisKnopf>
        <button type="button" class="projekte__link" @click="neuerSchluessel = null">Habe ich gespeichert</button>
      </div>
      <p class="projekte__klein">Schnittstelle: <code>{{ adresse }}</code> · Anleitung fürs Projekt: <code>docs/projekt-schnittstelle.md</code></p>
    </div>

    <p v-if="!props.projekte.length && !formOffen" class="projekte__leer">Noch keine Projekte. Alles läuft über „Verein allgemein“.</p>
    <ul class="projekte__liste">
      <li class="vh-karte projekt">
        <div class="projekt__kopf">
          <h3>Verein allgemein</h3>
        </div>
        <p class="projekt__text">Alles, was keinem Projekt zugeordnet ist – das eigene Geld des Vereins.</p>
        <p class="projekt__guthaben">
          <span>Guthaben</span>
          <strong :class="{ projekt__minus: z(0).guthaben < 0 }">{{ euro(z(0).guthaben) }}</strong>
        </p>
        <dl class="projekt__zahlen">
          <div><dt>Einnahmen</dt><dd>{{ euro(z(0).einnahmen) }}</dd></div>
          <div><dt>Ausgaben</dt><dd>{{ euro(z(0).ausgaben) }}</dd></div>
          <div><dt>Offene Auslagen</dt><dd>{{ euro(z(0).offen) }}</dd></div>
        </dl>
        <p v-if="vereinsRegeln.length && !regelnOffen" class="projekte__klein">
          Erkennt Kontoumsätze an: <template v-for="(r, i) in vereinsRegeln" :key="r.stichwort">{{ i ? ', ' : '' }}„{{ r.stichwort }}“ → {{ KATEGORIEN[r.kategorie]?.text }}</template>
        </p>
        <form v-if="regelnOffen" class="projekt__umbuchen" @submit.prevent="regelnSpeichern">
          <p class="projekte__klein">
            Steht ein Stichwort im Verwendungszweck, Namen oder in der IBAN eines Kontoumsatzes, schlägt die Kasse „Verein allgemein“ mit dieser Kategorie vor –
            Einnahme-Kategorien nur bei Eingängen, Ausgabe-Kategorien nur bei Abgängen. Passen mehrere, gilt die obere. Projekt-Stichwörter gehen vor.
          </p>
          <div v-for="(r, i) in regelnForm" :key="i" class="projekt__regel">
            <BasisFeld v-model="r.stichwort" label="Stichwort" :name="`regel-wort-${i}`" :maxlength="60" placeholder="z.B. Beitrag" />
            <BasisFeld v-model="r.kategorie" label="Buchen als" :name="`regel-kategorie-${i}`" :optionen="REGEL_KATEGORIEN" />
            <button type="button" class="projekte__link" :aria-label="`Regel ${i + 1} entfernen`" @click="regelnForm.splice(i, 1)">Entfernen</button>
          </div>
          <div class="projekte__knoepfe">
            <button type="button" class="projekte__link" @click="regelnForm.push({ stichwort: '', kategorie: 'spende' })">+ Stichwort</button>
          </div>
          <div class="projekte__knoepfe">
            <BasisKnopf type="submit" groesse="klein" :disabled="speichert">Speichern</BasisKnopf>
            <button type="button" class="projekte__link" @click="regelnOffen = false">Abbrechen</button>
          </div>
        </form>
        <div v-else class="projekte__knoepfe">
          <button type="button" class="projekte__link" @click="regelnBearbeiten">Stichwörter bearbeiten</button>
        </div>
      </li>
      <li v-for="p in props.projekte" :key="p.id" class="vh-karte projekt" :class="{ 'projekt--aus': p.status !== 'aktiv' }">
        <div class="projekt__kopf">
          <h3>{{ p.name }}</h3>
          <VereinsheimStempel :status="p.status === 'aktiv' ? 'aktiv' : 'archived'" />
        </div>
        <p v-if="p.beschreibung" class="projekt__text">{{ p.beschreibung }}</p>
        <p class="projekte__klein">
          <template v-if="p.verantwortliche">Verantwortlich: {{ p.verantwortliche }} · </template>
          <template v-if="p.beschluss_am">Beschluss {{ datumLang(p.beschluss_am) }} · </template>
          <template v-if="p.laeuft_bis">bis {{ datumLang(p.laeuft_bis) }} · </template>
          Schnittstelle: {{ p.api_schluessel_hash ? 'Schlüssel vergeben' : 'kein Schlüssel' }}
        </p>
        <p class="projekt__guthaben">
          <span>Guthaben im Topf</span>
          <strong :class="{ projekt__minus: z(p.id).guthaben < 0 }">{{ euro(z(p.id).guthaben) }}</strong>
        </p>
        <p v-if="stichwoerterAus(p.stichwoerter).length" class="projekte__klein">
          Erkennt Einzahlungen an: {{ stichwoerterAus(p.stichwoerter).join(', ') }} → {{ KATEGORIEN[projektKategorie(p)]?.text }}{{ p.automatisch_buchen ? ' · bucht automatisch' : '' }}
        </p>
        <dl class="projekt__zahlen">
          <div><dt>Einnahmen</dt><dd>{{ euro(z(p.id).einnahmen) }}</dd></div>
          <div><dt>Ausgaben</dt><dd>{{ euro(z(p.id).ausgaben) }}</dd></div>
          <div><dt>Offene Auslagen</dt><dd>{{ euro(z(p.id).offen) }}</dd></div>
          <div v-if="p.budget">
            <dt>Rest-Budget</dt>
            <dd :class="{ projekt__minus: rest(p) < 0 }">{{ euro(rest(p)) }} <small>von {{ euro(p.budget) }}</small></dd>
          </div>
        </dl>
        <div class="projekte__knoepfe">
          <button type="button" class="projekte__link" @click="bearbeiten(p)">Bearbeiten</button>
          <button type="button" class="projekte__link" :aria-expanded="umbuchen.projekt === p.id" @click="umbuchenStarten(p)">Geld umbuchen</button>
          <button v-if="p.status === 'aktiv'" type="button" class="projekte__link" @click="schluesselErzeugen(p)">{{ p.api_schluessel_hash ? 'Neuen Schlüssel erzeugen' : 'Schlüssel für die Schnittstelle erzeugen' }}</button>
        </div>
        <form v-if="umbuchen.projekt === p.id" class="projekt__umbuchen" @submit.prevent="umbuchenSenden(p)">
          <p class="projekte__klein">Hält fest, wie viel vom Geld auf dem Konto {{ p.name }} gehört – z.B. einmal das Startguthaben. Es fließt kein Geld, es entstehen zwei neutrale Buchungen (Verein ↔ Topf).</p>
          <BasisFeld v-model="umbuchen.richtung" label="Richtung" :name="`richtung-${p.id}`" :optionen="{ zum: `Verein allgemein → ${p.name}`, vom: `${p.name} → Verein allgemein` }" />
          <div class="projekte__reihe">
            <BasisFeld v-model="umbuchen.betrag" label="Betrag (€)" :name="`betrag-${p.id}`" type="number" step="0.01" :min="0.01" required />
            <BasisFeld v-model="umbuchen.datum" label="Datum" :name="`datum-${p.id}`" type="date" required />
          </div>
          <BasisFeld v-model="umbuchen.text" label="Anlass (optional)" :name="`anlass-${p.id}`" :maxlength="120" placeholder="z.B. Startguthaben, PayPal-Spenden 2026" />
          <div class="projekte__knoepfe">
            <BasisKnopf type="submit" groesse="klein" :disabled="bucht">{{ bucht ? 'Bucht …' : 'Umbuchen' }}</BasisKnopf>
            <button type="button" class="projekte__link" @click="umbuchen.projekt = 0">Abbrechen</button>
          </div>
        </form>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.projekte {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
}

.projekte h2,
.projekte h3 {
  margin: 0 0 var(--abstand-2xs);
}

.projekte h2 {
  font-size: var(--groesse-h4);
}

.projekte__info p {
  margin: 0;
}

.projekte__form {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
}

.projekte__reihe {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: var(--abstand-m);
}

.projekte__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-m);
}

.projekte__link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.projekte__schluessel {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-s);
  border: 2px solid var(--farbe-orange);
}

.projekte__schluessel p {
  margin: 0;
}

.projekte__code {
  display: block;
  padding: var(--abstand-s);
  border-radius: var(--radius-m);
  background: var(--farbe-creme);
  font-size: var(--groesse-s);
  overflow-wrap: anywhere;
  user-select: all;
}

.projekte__klein {
  margin: 0;
  color: var(--vh-gedaempft);
  font-size: var(--groesse-xs);
}

.projekte__leer {
  font-size: var(--groesse-m);
}

.projekte__liste {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr));
  gap: var(--abstand-m);
  margin: 0;
  padding: 0;
  list-style: none;
}

.projekt {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-s);
}

.projekt--aus {
  opacity: 0.7;
}

.projekt__kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--abstand-s);
}

.projekt__text {
  margin: 0;
}

.projekte__gruppe {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-s);
  margin: 0;
  padding: var(--abstand-s) var(--abstand-m) var(--abstand-m);
  border: 1px solid var(--vh-rand);
  border-radius: var(--radius-m);
}

.projekte__gruppe legend {
  padding: 0 0.3rem;
  font-weight: 700;
}

.projekte__haken {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  font-size: var(--groesse-xs);
}

.projekt__guthaben {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--abstand-s);
  margin: 0;
  padding: var(--abstand-s);
  border-radius: var(--radius-m);
  background: var(--farbe-creme);
}

.projekt__guthaben strong {
  font-family: var(--schrift-display);
  font-size: var(--groesse-l);
  font-variant-numeric: tabular-nums;
}

.projekt__umbuchen {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-s);
  padding-top: var(--abstand-s);
  border-top: 1px solid var(--vh-rand);
}

.projekt__regel {
  display: grid;
  grid-template-columns: 1fr 1.4fr auto;
  align-items: end;
  gap: var(--abstand-s);
}

@media (max-width: 40rem) {
  .projekt__regel {
    grid-template-columns: 1fr;
  }
}

.projekt__zahlen {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--abstand-s);
  margin: 0;
}

.projekt__zahlen dt {
  font-size: var(--groesse-xs);
}

.projekt__zahlen dd {
  margin: 0;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.projekt__zahlen small {
  font-weight: 400;
}

.projekt__minus {
  color: #a1260d;
}
</style>
