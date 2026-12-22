<script setup lang="ts">
// Eine Aufgabe oder Frage im Detail: Antwort, Zuständige („Ich übernehm das ✋“), Fälligkeit,
// Kontakt (mit „Mail schreiben“ über kontakt@…), Beschreibung, Links, Dateien und Verlauf
// (Kommentare + verschickte Mails). Speichert jedes Feld beim Verlassen.
import type { PlanungKommentar, PlanungLink, PlanungDatei, PlanungUnterpunkt } from '#shared/types/planung'

const props = defineProps<{ punktId: number | null }>()
const emit = defineEmits<{ zu: [] }>()

const pl = usePlanungKontext()
const { ich } = useVereinsheimIch()
const { personen, name } = usePlanungPersonen()
const { kontakte, kontakt: kontaktVon, anlegen: kontaktAnlegen } = useKontakte()
const { zeige, fehler } = useVereinsheimMeldung()

const dialog = ref<HTMLDialogElement | null>(null)
const punkt = computed(() => pl.punkte.value.find(p => p.id === props.punktId) ?? null)
const ids = computed(() => (punkt.value ? zustaendigeIds(punkt.value) : []))
const binDabei = computed(() => !!ich.value && ids.value.includes(ich.value.id))
/** große Aufgabe: „Wer hat den Hut auf?“ */
const hut = computed(() => !!punkt.value && mitHut(punkt.value))
/** Karte „Mitwirkende anfragen“: aufs Anfragen reduziert (Kontakt, Beschreibung, Links nur, wenn schon etwas drinsteht) */
const istMitwirkende = computed(() => punkt.value?.vorlage === MITWIRKENDE_VORLAGE)
const kontakt = computed(() => kontaktVon(punkt.value?.kontakt as number | null))

// lokale Entwürfe der Textfelder (gespeichert beim Verlassen)
const entwurf = reactive({ titel: '', antwort: '', notiz: '' })
const kommentare = ref<PlanungKommentar[]>([])
const neuerKommentar = ref('')
const personenOffen = ref(false)

function schliessen() {
  speichereTexte()
  emit('zu')
}

function speichereTexte() {
  const p = punkt.value
  if (!p) return
  const daten: Record<string, string | null> = {}
  if (entwurf.titel.trim() && entwurf.titel.trim() !== p.titel) daten.titel = entwurf.titel.trim()
  if (p.art === 'frage' && !p.janein && p.vorlage !== AUFBAU_ZEITEN_VORLAGE && entwurf.antwort.trim() !== (p.antwort ?? '')) daten.antwort = entwurf.antwort.trim() || null
  if (entwurf.notiz.trim() !== (p.notiz ?? '')) daten.notiz = entwurf.notiz.trim() || null
  if (Object.keys(daten).length) pl.punktAendern(p.id, daten)
}

// Aufgaben mit eigenem Reiter (Ablaufplan, Logistikplan …) – der Reiter wartet, bis die Karte zu ist
const zuReiter = inject(PLANUNG_REITER_KEY, null)
const sprung = computed(() => (punkt.value?.vorlage ? AUFGABE_ZU_REITER[punkt.value.vorlage] ?? null : null))
function springen() {
  if (!sprung.value || !zuReiter) return
  speichereTexte()
  zuReiter(sprung.value.reiter)
}

// ---------- Zuständige ----------
function ichUebernehme() {
  if (!punkt.value || !ich.value) return
  const warDabei = binDabei.value // vorher merken: die Änderung gilt lokal sofort
  pl.zustaendigeSetzen(punkt.value, warDabei ? ids.value.filter(i => i !== ich.value!.id) : [...ids.value, ich.value.id])
  zeige(warDabei ? 'Okay, du bist raus.' : hut.value ? 'Super, du hast den Hut auf! 🎩' : 'Super, danke dir! ✋')
}
function umschalten(id: string) {
  if (!punkt.value) return
  pl.zustaendigeSetzen(punkt.value, ids.value.includes(id) ? ids.value.filter(i => i !== id) : [...ids.value, id])
}


// ---------- Kontakt + Mail ----------
const kontaktNeu = reactive({ offen: false, name: '', ansprechperson: '', email: '', telefon: '' })
async function kontaktWaehlen(wert: string) {
  if (!punkt.value) return
  if (wert === 'neu') {
    kontaktNeu.offen = true
    return
  }
  await pl.punktAendern(punkt.value.id, { kontakt: wert ? Number(wert) : null })
}
async function kontaktSpeichern() {
  if (!kontaktNeu.name.trim() || !punkt.value) return fehler({ statusMessage: 'Wie heißt der Kontakt?' })
  try {
    const k = await kontaktAnlegen({
      name: kontaktNeu.name.trim(),
      ansprechperson: kontaktNeu.ansprechperson.trim() || null,
      email: kontaktNeu.email.trim() || null,
      telefon: kontaktNeu.telefon.trim() || null,
      gepflegt_von: ich.value?.id ?? null,
    })
    await pl.punktAendern(punkt.value.id, { kontakt: k.id })
    Object.assign(kontaktNeu, { offen: false, name: '', ansprechperson: '', email: '', telefon: '' })
    zeige(`${k.name} steht jetzt im Adressbuch.`)
  }
  catch (e) {
    fehler(e)
  }
}

const mail = reactive({ offen: false, an: '', betreff: '', text: '', sendet: false })
function mailVorbereiten() {
  const k = kontakt.value
  if (!k?.email || !punkt.value) return
  const anrede = k.ansprechperson ? `Hallo ${k.ansprechperson.trim()},` : 'Hallo,'
  Object.assign(mail, {
    offen: true,
    an: k.email,
    betreff: `${pl.planung.value?.titel ?? 'Königsdorf rückt zusammen'}: ${punkt.value.titel}`,
    text: `${anrede}\n\n\n\nViele Grüße\n${ich.value?.first_name ?? ''}\nKönigsdorf rückt zusammen e.V.`,
  })
}
async function mailVermerkt() {
  if (!punkt.value) return
  const { id } = punkt.value
  pl.kommentarGezaehlt(id, 1)
  const neu = await pl.kommentareLaden(id).catch(() => null)
  if (neu && punkt.value?.id === id) kommentare.value = neu
}
async function mailSenden() {
  if (!punkt.value) return
  mail.sendet = true
  try {
    await $fetch('/api/vereinsheim/planung/mail', { method: 'POST', body: { punkt: punkt.value.id, an: mail.an, betreff: mail.betreff, text: mail.text } })
    zeige('Mail ist raus. Antworten kommen ins Kontakt-Postfach.')
    mail.offen = false
    await mailVermerkt()
  }
  catch (e) {
    fehler(e)
  }
  mail.sendet = false
}

// ---------- Unteraufgaben ----------
const unterNeu = reactive({ text: '', faellig: '' })
const unterFeld = ref<HTMLInputElement | null>(null)
function unterSetzen(liste: PlanungUnterpunkt[]) {
  if (punkt.value) pl.punktAendern(punkt.value.id, { unterpunkte: liste })
}
function unterHinzufuegen() {
  const text = unterNeu.text.trim()
  if (!text || !punkt.value) return
  unterSetzen([...(punkt.value.unterpunkte ?? []), { text, erledigt: false, faellig: unterNeu.faellig || null }])
  Object.assign(unterNeu, { text: '', faellig: '' })
  unterFeld.value?.focus()
}
function unterAbhaken(i: number) {
  unterSetzen((punkt.value?.unterpunkte ?? []).map((u, j) => (j === i ? { ...u, erledigt: !u.erledigt } : u)))
}
function unterEntfernen(i: number) {
  unterSetzen((punkt.value?.unterpunkte ?? []).filter((_, j) => j !== i))
}
const unterUeber = (u: PlanungUnterpunkt) => !u.erledigt && !!u.faellig && u.faellig < heuteIso()

// ---------- Links + Dateien ----------
const linkNeu = reactive({ offen: false, titel: '', url: '' })
function linkHinzufuegen() {
  if (!punkt.value) return
  let url = linkNeu.url.trim()
  if (!url) return
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`
  try {
    new URL(url)
  }
  catch {
    return fehler({ statusMessage: 'Das sieht nicht nach einem Link aus.' })
  }
  const titel = linkNeu.titel.trim() || linkTitel(url)
  pl.punktAendern(punkt.value.id, { links: [...(punkt.value.links ?? []), { titel, url }] })
  Object.assign(linkNeu, { offen: false, titel: '', url: '' })
}
function linkTitel(url: string) {
  const h = new URL(url).hostname
  if (h === 'docs.google.com') return url.includes('/spreadsheets/') ? 'Google Sheet' : url.includes('/presentation/') ? 'Google Slides' : 'Google Doc'
  if (h === 'drive.google.com') return 'Google Drive'
  return h.replace(/^www\./, '')
}
const linkSymbol = (l: PlanungLink) => (l.url.includes('/spreadsheets/') ? '▦' : l.url.includes('docs.google.com') ? '▤' : '🔗')
function linkEntfernen(i: number) {
  if (!punkt.value) return
  pl.punktAendern(punkt.value.id, { links: (punkt.value.links ?? []).filter((_, j) => j !== i) })
}

const laedtHoch = ref(false)
async function dateiHochladen(e: Event) {
  const input = e.target as HTMLInputElement
  const datei = input.files?.[0]
  input.value = ''
  if (!datei || !punkt.value) return
  if (datei.size > 5_500_000) return fehler({ statusMessage: 'Die Datei ist zu groß (höchstens ca. 5 MB). Größere bitte als Link (z.B. Google Drive).' })
  laedtHoch.value = true
  try {
    const id = await vh.hochladen(datei, datei.name, 'planung')
    const neu: PlanungDatei = { id, name: datei.name }
    await pl.punktAendern(punkt.value.id, { dateien: [...(punkt.value.dateien ?? []), neu] })
  }
  catch (err) {
    fehler(err)
  }
  laedtHoch.value = false
}
function dateiEntfernen(d: PlanungDatei) {
  if (!punkt.value || !window.confirm(`„${d.name}“ von der Aufgabe nehmen?`)) return
  pl.punktAendern(punkt.value.id, { dateien: (punkt.value.dateien ?? []).filter(x => x.id !== d.id) })
}

// ---------- Verlauf ----------
const sendetKommentar = ref(false)
async function kommentieren() {
  const t = neuerKommentar.value.trim()
  if (!t || !punkt.value) return
  sendetKommentar.value = true
  try {
    await pl.kommentieren(punkt.value.id, t)
    neuerKommentar.value = ''
    kommentare.value = await pl.kommentareLaden(punkt.value.id)
  }
  catch (e) {
    fehler(e)
  }
  sendetKommentar.value = false
}
async function kommentarLoeschen(k: PlanungKommentar) {
  if (!window.confirm('Kommentar löschen?')) return
  try {
    await vh.loeschen('planung_kommentare', k.id)
    kommentare.value = kommentare.value.filter(x => x.id !== k.id)
    pl.kommentarGezaehlt(k.punkt, -1)
  }
  catch (e) {
    fehler(e)
  }
}
const vonMir = (k: PlanungKommentar) => (typeof k.user_created === 'object' ? k.user_created?.id : k.user_created) === ich.value?.id
const autor = (k: PlanungKommentar) => (typeof k.user_created === 'object' ? k.user_created?.first_name : null) || 'Jemand'
const wann = (iso: string) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso))

// ---------- Ausblenden / Löschen ----------
function ausblenden() {
  if (!punkt.value) return
  const jetzt = !punkt.value.ausgeblendet
  pl.punktAendern(punkt.value.id, { ausgeblendet: jetzt })
  if (jetzt) {
    zeige('Ausgeblendet. Zählt nicht mehr mit.')
    emit('zu')
  }
}
async function loeschen() {
  if (!punkt.value) return
  const hinweis = punkt.value.vorlage ? '\n\nTipp: Punkte aus dem Schema F lieber ausblenden – dann sieht man später, dass es bewusst weggelassen wurde.' : ''
  if (!window.confirm(`„${punkt.value.titel}“ endgültig löschen?${hinweis}`)) return
  const id = punkt.value.id
  emit('zu')
  await pl.punktLoeschen(id)
}

const kontaktOptionen = computed(() => [{ wert: '', text: '– kein Kontakt –' }, ...kontakte.value.map(k => ({ wert: String(k.id), text: k.name })), { wert: 'neu', text: '+ Neuer Kontakt …' }])

// Öffnen/Wechseln (am Ende, weil es die Formulare oben zurücksetzt)
watch(() => props.punktId, async (id) => {
  if (!id) {
    dialog.value?.close()
    return
  }
  const p = punkt.value
  if (!p) return
  Object.assign(entwurf, { titel: p.titel, antwort: p.antwort ?? '', notiz: p.notiz ?? '' })
  personenOffen.value = false
  mail.offen = false
  kontaktNeu.offen = false
  linkNeu.offen = false
  kommentare.value = []
  await nextTick()
  zeigen()
  kommentare.value = await pl.kommentareLaden(id).catch(() => [])
}, { immediate: true })

onMounted(() => {
  if (props.punktId && punkt.value) zeigen()
})

// Fokus auf die Karte selbst: sonst bekommt das ✕ beim Öffnen sofort einen dicken Rahmen (iPhone)
function zeigen() {
  if (!dialog.value || dialog.value.open) return
  dialog.value.showModal()
  dialog.value.focus({ preventScroll: true })
}
</script>

<template>
  <dialog ref="dialog" class="pd" :class="{ 'pd--breit': istMitwirkende }" tabindex="-1" aria-labelledby="pd-titel" @close="emit('zu')" @cancel.prevent="schliessen">
    <div v-if="punkt" class="pd__innen">
      <header class="pd__kopf">
        <div class="pd__leiste">
          <p class="pd__art">
            {{ bereichName(punkt.bereich) }} · {{ punkt.art === 'frage' ? 'Zu klären' : 'Zu organisieren' }}
            <span v-if="punkt.ausgeblendet" class="pd__marke">ausgeblendet</span>
          </p>
          <button type="button" class="pd__zu" aria-label="Schließen" @click="schliessen">✕</button>
        </div>
        <label class="nur-screenreader" for="pd-titel">Titel</label>
        <textarea id="pd-titel" v-model="entwurf.titel" v-mitwachsen class="pd__titel" rows="1" maxlength="200" @blur="speichereTexte" @keydown.enter.prevent="($event.target as HTMLElement).blur()" />
        <p v-if="punkt.hinweis" class="pd__hinweis">{{ punkt.hinweis }}</p>
      </header>

      <!-- Antwort bzw. Erledigt -->
      <section v-if="punkt.art === 'frage'" class="pd__block">
        <h3 class="vh-label">Antwort</h3>
        <div v-if="punkt.janein" class="pd__janein" role="group" aria-label="Antwort">
          <button v-for="w in ['ja', 'nein']" :key="w" type="button" :aria-pressed="punkt.antwort === w" @click="pl.punktAendern(punkt.id, { antwort: punkt.antwort === w ? null : w })">{{ w === 'ja' ? 'Ja' : 'Nein' }}</button>
        </div>
        <VereinsheimPlanungAufbauZeiten v-else-if="punkt.vorlage === AUFBAU_ZEITEN_VORLAGE" :punkt="punkt" />
        <textarea v-else v-model="entwurf.antwort" v-mitwachsen class="pd__feld" rows="3" placeholder="Was wissen wir schon?" @blur="speichereTexte" />
      </section>
      <section v-else-if="istAnfrage(punkt)" class="pd__block">
        <h3 class="vh-label">Status</h3>
        <VereinsheimPlanungAnfrage :punkt="punkt" />
      </section>
      <section v-else-if="!istMitwirkende" class="pd__block pd__stand">
        <label class="pd__erledigt">
          <input type="checkbox" :checked="punkt.erledigt" @change="pl.punktAendern(punkt.id, { erledigt: !punkt.erledigt })">
          <span>{{ punkt.erledigt ? 'Erledigt!' : 'Erledigt?' }}</span>
        </label>
        <BasisKnopf v-if="sprung && zuReiter" groesse="klein" variante="outline" @click="springen">{{ sprung.text }} →</BasisKnopf>
      </section>

      <!-- Wer + wann -->
      <section class="pd__block pd__zwei" :class="{ 'pd__zwei--drei': istMitwirkende }">
        <div>
          <h3 class="vh-label">{{ hut ? 'Wer hat den Hut auf?' : 'Zuständig' }}</h3>
          <div class="pd__wer">
            <VereinsheimPlanungAvatare v-if="ids.length" :ids="ids" :groesse="32" />
            <span v-if="ids.length" class="pd__namen">{{ ids.map(name).join(', ') }}</span>
            <span v-else class="pd__niemand">noch niemand</span>
          </div>
          <div class="pd__knoepfe">
            <BasisKnopf groesse="klein" :variante="binDabei ? 'outline' : 'gefuellt'" @click="ichUebernehme">{{ hut ? (binDabei ? 'Hut abgeben' : 'Ich hab den Hut auf 🎩') : binDabei ? 'Ich doch nicht' : 'Ich übernehm das ✋' }}</BasisKnopf>
            <button type="button" class="vh-aktion" :aria-expanded="personenOffen" @click="personenOffen = !personenOffen">Andere eintragen</button>
          </div>
          <ul v-if="personenOffen" class="pd__personen">
            <li v-for="p in personen" :key="p.id">
              <label>
                <input type="checkbox" :checked="ids.includes(p.id)" @change="umschalten(p.id)">
                <VereinsheimPlanungAvatare :ids="[p.id]" :groesse="22" />
                {{ p.first_name }} {{ p.last_name }}
              </label>
            </li>
          </ul>
        </div>
        <div v-if="faelligAm(punkt, pl.datum.value) || !punktErledigt(punkt, pl.material.value)">
          <p class="vh-label">Fällig</p>
          <VereinsheimPlanungFaellig :punkt="punkt" gross />
        </div>
        <label v-if="istMitwirkende" class="pd__erledigt">
          <input type="checkbox" :checked="punkt.erledigt" @change="pl.punktAendern(punkt.id, { erledigt: !punkt.erledigt })">
          <span>{{ punkt.erledigt ? 'Erledigt!' : 'Erledigt?' }}</span>
        </label>
      </section>

      <!-- Redner*innen, Musik, Kulturacts -->
      <section v-if="istMitwirkende" class="pd__block">
        <VereinsheimPlanungMitwirkende :punkt-id="punkt.id" @mail="mailVermerkt" />
      </section>

      <!-- Kontakt -->
      <section v-if="!istMitwirkende || punkt.kontakt" class="pd__block">
        <label class="vh-label" for="pd-kontakt">Kontakt</label>
        <select id="pd-kontakt" class="pd__feld" :value="kontaktNeu.offen ? 'neu' : String(kontakt?.id ?? '')" @change="kontaktWaehlen(($event.target as HTMLSelectElement).value)">
          <option v-for="o in kontaktOptionen" :key="o.wert" :value="o.wert">{{ o.text }}</option>
        </select>
        <form v-if="kontaktNeu.offen" class="pd__mini" @submit.prevent="kontaktSpeichern">
          <input v-model="kontaktNeu.name" class="pd__feld" placeholder="Name / Organisation *" maxlength="160" required>
          <input v-model="kontaktNeu.ansprechperson" class="pd__feld" placeholder="Ansprechperson" maxlength="120">
          <input v-model="kontaktNeu.email" class="pd__feld" type="email" placeholder="E-Mail" maxlength="254">
          <input v-model="kontaktNeu.telefon" class="pd__feld" type="tel" placeholder="Telefon" maxlength="60">
          <div class="pd__knoepfe">
            <BasisKnopf type="submit" groesse="klein">Ins Adressbuch</BasisKnopf>
            <button type="button" class="vh-aktion" @click="kontaktNeu.offen = false">Abbrechen</button>
          </div>
        </form>
        <div v-else-if="kontakt" class="pd__kontakt">
          <p>
            <strong>{{ kontakt.name }}</strong><template v-if="kontakt.ansprechperson"> · {{ kontakt.ansprechperson }}</template>
            <br>
            <a v-if="kontakt.telefon" :href="`tel:${kontakt.telefon.replace(/\s/g, '')}`">{{ kontakt.telefon }}</a>
            <template v-if="kontakt.telefon && kontakt.email"> · </template>
            <span v-if="kontakt.email">{{ kontakt.email }}</span>
          </p>
          <p v-if="kontakt.gepflegt_von" class="pd__klein">Draht hat: {{ name(typeof kontakt.gepflegt_von === 'object' ? kontakt.gepflegt_von?.id : kontakt.gepflegt_von) }}</p>
          <p v-if="kontakt.notiz" class="pd__klein pd__vor">{{ kontakt.notiz }}</p>
          <BasisKnopf v-if="kontakt.email && !mail.offen" groesse="klein" variante="outline" @click="mailVorbereiten">✉ Mail schreiben</BasisKnopf>
        </div>

        <form v-if="mail.offen" class="pd__mail" @submit.prevent="mailSenden">
          <p class="pd__klein">Geht über <strong>kontakt@…</strong> raus, Antworten landen im gemeinsamen Postfach. Hier an der Aufgabe wird vermerkt, dass du geschrieben hast.</p>
          <label class="vh-label" for="pd-mail-an">An</label>
          <input id="pd-mail-an" v-model="mail.an" class="pd__feld" type="email" required>
          <label class="vh-label" for="pd-mail-betreff">Betreff</label>
          <input id="pd-mail-betreff" v-model="mail.betreff" class="pd__feld" required maxlength="200">
          <label class="vh-label" for="pd-mail-text">Text</label>
          <textarea id="pd-mail-text" v-model="mail.text" v-mitwachsen class="pd__feld" rows="9" required />
          <div class="pd__knoepfe">
            <BasisKnopf type="submit" groesse="klein" :disabled="mail.sendet">{{ mail.sendet ? 'Sendet …' : 'Abschicken' }}</BasisKnopf>
            <button type="button" class="vh-aktion" @click="mail.offen = false">Abbrechen</button>
          </div>
        </form>
      </section>

      <!-- Beschreibung -->
      <section v-if="!istMitwirkende || punkt.notiz" class="pd__block">
        <label class="vh-label" for="pd-notiz">Beschreibung</label>
        <textarea id="pd-notiz" v-model="entwurf.notiz" v-mitwachsen class="pd__feld" rows="3" placeholder="Was ist zu tun, was ist abgesprochen?" @blur="speichereTexte" />
      </section>

      <!-- Rückgabe: Dinge und Gegenleistungen aus der Materialliste -->
      <section v-if="punkt.vorlage === RUECKGABE_VORLAGE" class="pd__block">
        <h3 class="vh-label">Zurückgeben &amp; Gegenleistungen</h3>
        <VereinsheimPlanungRueckgabeListe />
      </section>

      <!-- Unteraufgaben -->
      <section v-if="punkt.art === 'aufgabe' && (!istMitwirkende || punkt.unterpunkte?.length)" class="pd__block">
        <h3 class="vh-label">Unteraufgaben<span v-if="punkt.unterpunkte?.length" class="pd__klein"> · {{ punkt.unterpunkte.filter(u => u.erledigt).length }}/{{ punkt.unterpunkte.length }}</span></h3>
        <ul v-if="punkt.unterpunkte?.length" class="pd__unter">
          <li v-for="(u, i) in punkt.unterpunkte" :key="i" :class="{ 'pd__unter--fertig': u.erledigt }">
            <label>
              <input type="checkbox" :checked="u.erledigt" @change="unterAbhaken(i)">
              <span>{{ u.text }}</span>
            </label>
            <span v-if="u.faellig" class="pd__klein" :class="{ 'pd__rot': unterUeber(u) }">{{ faelligText(u.faellig) }}</span>
            <button type="button" class="pd__weg" :aria-label="`${u.text} entfernen`" @click="unterEntfernen(i)">✕</button>
          </li>
        </ul>
        <form class="pd__unter-neu" @submit.prevent="unterHinzufuegen">
          <label class="nur-screenreader" for="pd-unter">Neue Unteraufgabe</label>
          <input id="pd-unter" ref="unterFeld" v-model="unterNeu.text" class="pd__feld" maxlength="200" placeholder="z.B. Playlist nachreichen">
          <label class="nur-screenreader" for="pd-unter-datum">bis wann (optional)</label>
          <input id="pd-unter-datum" v-model="unterNeu.faellig" class="pd__feld pd__unter-datum" type="date" title="bis wann (optional)">
          <BasisKnopf type="submit" groesse="klein" variante="outline">+</BasisKnopf>
        </form>
      </section>

      <!-- Links + Dateien -->
      <section v-if="!istMitwirkende || punkt.links?.length || punkt.dateien?.length" class="pd__block">
        <h3 class="vh-label">Links & Dateien</h3>
        <ul v-if="punkt.links?.length || punkt.dateien?.length" class="pd__anhaenge">
          <li v-for="(l, i) in punkt.links ?? []" :key="`l${i}`">
            <a :href="l.url" target="_blank" rel="noopener"><span aria-hidden="true">{{ linkSymbol(l) }}</span> {{ l.titel }}</a>
            <button type="button" class="pd__weg" :aria-label="`${l.titel} entfernen`" @click="linkEntfernen(i)">✕</button>
          </li>
          <li v-for="d in punkt.dateien ?? []" :key="d.id">
            <a :href="vh.datei(d.id)" target="_blank" rel="noopener"><span aria-hidden="true">📎</span> {{ d.name }}</a>
            <button type="button" class="pd__weg" :aria-label="`${d.name} entfernen`" @click="dateiEntfernen(d)">✕</button>
          </li>
        </ul>
        <form v-if="linkNeu.offen" class="pd__mini" @submit.prevent="linkHinzufuegen">
          <input v-model="linkNeu.url" class="pd__feld" placeholder="Link, z.B. Google Doc" required>
          <input v-model="linkNeu.titel" class="pd__feld" placeholder="Name (optional)" maxlength="120">
          <div class="pd__knoepfe">
            <BasisKnopf type="submit" groesse="klein">Anhängen</BasisKnopf>
            <button type="button" class="vh-aktion" @click="linkNeu.offen = false">Abbrechen</button>
          </div>
        </form>
        <div v-else class="pd__knoepfe">
          <button type="button" class="vh-aktion" @click="linkNeu.offen = true">+ Link</button>
          <label class="vh-aktion pd__datei">
            {{ laedtHoch ? 'Lädt hoch …' : '+ Datei' }}
            <input type="file" class="nur-screenreader" :disabled="laedtHoch" @change="dateiHochladen">
          </label>
        </div>
      </section>

      <!-- Verlauf -->
      <section class="pd__block">
        <h3 class="vh-label">Verlauf</h3>
        <ol v-if="kommentare.length" class="pd__verlauf">
          <li v-for="k in kommentare" :key="k.id" :class="{ 'pd__eintrag--mail': k.art === 'mail' }">
            <p class="pd__von">
              <strong>{{ autor(k) }}</strong> {{ k.art === 'mail' ? 'hat eine Mail geschrieben' : '' }} · {{ wann(k.date_created) }}
              <button v-if="vonMir(k) && k.art === 'kommentar'" type="button" class="pd__weg" aria-label="Kommentar löschen" @click="kommentarLoeschen(k)">✕</button>
            </p>
            <details v-if="k.art === 'mail'" class="pd__vor pd__mailtext">
              <summary>{{ k.text.split('\n')[0] }}</summary>
              {{ k.text.split('\n').slice(2).join('\n') }}
            </details>
            <p v-else class="pd__vor">{{ k.text }}</p>
          </li>
        </ol>
        <form class="pd__kommentar" @submit.prevent="kommentieren">
          <label class="nur-screenreader" for="pd-kommentar">Kommentar</label>
          <textarea id="pd-kommentar" v-model="neuerKommentar" v-mitwachsen class="pd__feld" rows="2" placeholder="Kommentar, Absprache, Zwischenstand …" @keydown.meta.enter="kommentieren" @keydown.ctrl.enter="kommentieren" />
          <BasisKnopf type="submit" groesse="klein" :disabled="sendetKommentar || !neuerKommentar.trim()">Senden</BasisKnopf>
        </form>
        <p v-if="ids.length" class="pd__klein">{{ hut ? 'Wer den Hut aufhat, bekommt' : 'Zuständige bekommen' }} eine Benachrichtigung (wenn sie Push eingeschaltet haben).</p>
      </section>

      <footer class="pd__fuss">
        <button type="button" class="vh-aktion" @click="ausblenden">{{ punkt.ausgeblendet ? 'Wieder einblenden' : 'Ausblenden' }}</button>
        <button type="button" class="vh-aktion vh-aktion--gefahr" @click="loeschen">Löschen</button>
        <BasisKnopf groesse="klein" variante="outline" class="pd__fertig" @click="schliessen">Fertig</BasisKnopf>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.pd {
  width: min(44rem, calc(100vw - 2rem));
  max-height: calc(100dvh - 2rem);
  padding: 0;
  border: 0;
  border-radius: var(--vh-radius);
  background: var(--farbe-creme);
  box-shadow: 0 20px 60px rgb(40 20 10 / 0.3);
  color: inherit;
}

.pd--breit {
  width: min(56rem, calc(100vw - 2rem));
}

.pd__stand {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
}

.pd:focus {
  outline: none;
}

/* dahinter nicht mitscrollen (iPhone) */
:global(html:has(dialog.pd[open])) {
  overflow: hidden;
}

.pd::backdrop {
  background: rgb(40 20 50 / 0.45);
}

.pd__innen {
  display: grid;
  gap: var(--abstand-s);
  padding: clamp(1rem, 3vw, 1.75rem);
}

.pd__leiste {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.pd__art {
  margin: 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.pd__marke {
  margin-left: 0.4rem;
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  background: var(--vh-rand);
}

.pd__zu {
  flex: none;
  width: 2.5rem;
  height: 2.5rem;
  border: 0;
  border-radius: 50%;
  background: none;
  font-size: 1.2rem;
  cursor: pointer;
}

.pd__zu:hover {
  background: var(--vh-rand);
}

.pd__titel {
  width: 100%;
  padding: 0.2rem 0.3rem;
  margin-left: -0.3rem;
  border: 1.5px solid transparent;
  border-radius: 0.4rem;
  background: none;
  color: var(--farbe-lila);
  font-family: var(--schrift-text);
  font-size: var(--groesse-h4);
  font-weight: var(--gewicht-text-fett);
  line-height: 1.25;
  resize: none;
  field-sizing: content;
}

.pd__titel:hover,
.pd__titel:focus {
  border-color: var(--vh-rand-stark);
  background: var(--farbe-weiss);
  outline: none;
}

.pd__hinweis {
  margin: 0.25rem 0 0;
  padding: 0.5rem 0.75rem;
  border-left: 3px solid var(--farbe-orange);
  background: var(--farbe-weiss);
  font-size: var(--groesse-xs);
}

.pd__block {
  padding: var(--abstand-s);
  border: 1px solid var(--vh-rand);
  border-radius: var(--vh-radius);
  background: var(--farbe-weiss);
}

.pd__block .vh-label {
  display: block;
  margin: 0 0 0.4rem;
}

.pd__zwei {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: var(--abstand-s);
}

.pd__zwei--drei {
  grid-template-columns: 1.6fr 1fr auto;
}

.pd__zwei--drei .pd__erledigt {
  align-self: start;
}

@media (max-width: 36rem) {
  .pd__zwei,
  .pd__zwei--drei {
    grid-template-columns: 1fr;
  }
}

.pd__feld {
  width: 100%;
  padding: 0.5rem 0.65rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-s);
}

.pd__feld:focus {
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

textarea.pd__feld {
  resize: vertical;
  field-sizing: content;
  min-height: 3.2rem;
}

.pd__datum {
  max-width: 12rem;
}

.pd__janein {
  display: inline-flex;
  border: 1.5px solid var(--farbe-lila);
  border-radius: 999px;
  overflow: hidden;
}

.pd__janein button {
  min-width: 4.5rem;
  padding: 0.45rem 1rem;
  border: 0;
  background: var(--farbe-weiss);
  color: var(--farbe-lila);
  font: inherit;
  font-weight: var(--gewicht-text-mittel);
  cursor: pointer;
}

.pd__janein button + button {
  border-left: 1.5px solid var(--farbe-lila);
}

.pd__janein button[aria-pressed='true'] {
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.pd__erledigt {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-weight: var(--gewicht-text-mittel);
  cursor: pointer;
}

.pd__erledigt input {
  width: 1.4rem;
  height: 1.4rem;
  accent-color: #1f7a3a;
}

.pd__wer {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2rem;
  margin-bottom: 0.5rem;
}

.pd__namen,
.pd__niemand {
  font-size: var(--groesse-xs);
}

.pd__niemand {
  color: #a1260d;
}

.pd__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
}

.pd__personen {
  display: grid;
  gap: 0.25rem;
  margin: 0.6rem 0 0;
  padding: 0.5rem;
  max-height: 14rem;
  overflow: auto;
  border: 1px solid var(--vh-rand);
  border-radius: 0.6rem;
  list-style: none;
}

.pd__personen label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.pd__klein {
  margin: 0.35rem 0 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.pd__vor {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.pd__mini,
.pd__mail {
  display: grid;
  gap: 0.5rem;
  margin-top: 0.6rem;
}

.pd__mail .vh-label {
  margin: 0.3rem 0 0;
}

.pd__kontakt p {
  margin: 0.5rem 0;
  font-size: var(--groesse-xs);
}

.pd__unter {
  display: grid;
  gap: 0.25rem;
  margin: 0 0 0.5rem;
  padding: 0;
  list-style: none;
}

.pd__unter li {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.3rem 0.6rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.5rem;
  background: var(--farbe-weiss);
  font-size: var(--groesse-xs);
}

.pd__unter label {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
}

.pd__unter--fertig label span {
  color: var(--vh-gedaempft);
  text-decoration: line-through;
}

.pd__rot {
  color: #a1260d;
  font-weight: var(--gewicht-text-mittel);
}

.pd__unter-neu {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.pd__unter-neu > .pd__feld:first-of-type {
  flex: 1 1 12rem;
}

.pd__unter-datum {
  flex: 0 0 auto;
  width: auto;
}

.pd__anhaenge {
  display: grid;
  gap: 0.3rem;
  margin: 0 0 0.6rem;
  padding: 0;
  list-style: none;
}

.pd__anhaenge li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.35rem 0.6rem;
  border: 1px solid var(--vh-rand);
  border-radius: 0.5rem;
  font-size: var(--groesse-xs);
  overflow-wrap: anywhere;
}

.pd__weg {
  flex: none;
  padding: 0.1rem 0.35rem;
  border: 0;
  border-radius: 0.3rem;
  background: none;
  color: var(--vh-gedaempft);
  cursor: pointer;
}

.pd__weg:hover {
  background: var(--vh-rand);
  color: #a1260d;
}

.pd__datei {
  cursor: pointer;
}

.pd__datei:focus-within {
  outline: 2px solid var(--farbe-fokus);
  outline-offset: 2px;
}

.pd__verlauf {
  display: grid;
  gap: 0.6rem;
  margin: 0 0 0.75rem;
  padding: 0;
  list-style: none;
}

.pd__verlauf li {
  padding: 0.5rem 0.75rem;
  border-radius: 0.6rem;
  background: var(--farbe-creme);
}

.pd__verlauf .pd__eintrag--mail {
  border-left: 3px solid var(--farbe-flieder);
}

.pd__verlauf p {
  margin: 0;
  font-size: var(--groesse-xs);
}

.pd__von {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--vh-gedaempft);
}

.pd__von strong {
  color: var(--farbe-schwarz);
}

.pd__von .pd__weg {
  margin-left: auto;
}

.pd__mailtext {
  font-size: var(--groesse-xs);
}

.pd__verlauf summary {
  cursor: pointer;
}

.pd__kommentar {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: end;
  gap: 0.5rem;
}

.pd__fuss {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
}

.pd__fertig {
  margin-left: auto;
}

@media (max-width: 40rem) {
  .pd {
    width: 100vw;
    max-width: none;
    height: 100dvh;
    max-height: none;
    margin: 0;
    border-radius: 0;
    overscroll-behavior: contain;
  }

  .pd__innen {
    align-content: start;
    padding-top: 0;
    padding-bottom: calc(1.5rem + env(safe-area-inset-bottom));
  }

  /* Bereich und ✕ bleiben beim Scrollen oben stehen */
  .pd__kopf {
    display: contents;
  }

  .pd__leiste {
    position: sticky;
    top: 0;
    z-index: 5;
    margin-inline: -1rem;
    padding: 0.4rem 0.5rem 0.4rem 1rem;
    border-bottom: 1px solid var(--vh-rand);
    background: var(--farbe-creme);
  }

  .pd__zu {
    width: 2.75rem;
    height: 2.75rem;
  }

  .pd__personen label,
  .pd__unter label {
    min-height: 2.5rem;
  }

  .pd__unter label {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .pd__unter input,
  .pd__personen input {
    flex: none;
    width: 1.3rem;
    height: 1.3rem;
  }

  .pd__weg {
    min-width: 2.25rem;
    min-height: 2.25rem;
  }

  .pd__kommentar {
    grid-template-columns: 1fr;
    justify-items: end;
  }
}
</style>
