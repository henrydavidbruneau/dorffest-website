<script setup lang="ts">
// Bühne fürs Mitsingen (Laptop/Beamer): zeigt das aktuelle Lied groß – Text (passt sich der Fläche an)
// oder, wenn eingetragen, das YouTube-Video. „Weiter“ setzt `termine.mitsingen_lied`; die Handys unter
// /mitsingen fragen das alle paar Sekunden ab und springen mit.
// Videos starten erst auf Klick (bzw. Leertaste/P): bis dahin Vorschaubild mit Play-Knopf. Der Klick landet so auf
// unserer Seite, nicht im YouTube-Fenster – die Tasten zum Weiterschalten funktionieren also weiter.
// Nach Lied MITSINGEN_PAUSE_NACH kommen ein Film (Instagram-Reel von Under One Tent) und eine Pause-Kachel (Spendenaktion),
// am Ende „Schön, dass ihr da wart“.
// Tasten (Brunos Wunsch): nur → weiter · ← zurück · Leertaste/P Video starten, danach Pause/weiter · V Text/Video · F Vollbild · Q QR-Code · L Liste.
// Eigene Videodateien (mit yt-dlp geladen, Name „… [YouTube-ID].mp4“) über „Videos laden“: bleiben im Browser
// dieses Laptops (IndexedDB, app/utils/videoAblage.ts), gehen nie auf den Server, und laufen statt YouTube –
// auch bei Kanälen, die das Einbetten verbieten, und ohne Internet.
// Die Leertaste schaltet nie weiter – auch nicht über einen Knopf, der gerade den Fokus hat (Knöpfe gehen per Enter).
import QRCode from 'qrcode'
import type { Lied } from '#shared/types/lied'

definePageMeta({ layout: false, middleware: 'vereinsheim' })
useSeoMeta({ title: 'Bühne · Mitsingen', robots: 'noindex, nofollow' })

type Eintrag = Pick<Lied, 'id' | 'titel' | 'interpret' | 'text' | 'youtube'>
interface TerminDaten { titel: string, mitsingen_live?: boolean | null, mitsingen_lied?: number | null }

const route = useRoute()
const id = Number(route.params.id)
const { meldung, zeige, fehler } = useVereinsheimMeldung()

const termin = ref<TerminDaten | null>(null)
const lieder = ref<Eintrag[]>([])
const geladen = ref(false)

async function laden() {
  try {
    const [t, l] = await Promise.all([
      vh.eins<TerminDaten>('termine', id, { fields: 'titel,mitsingen_live,mitsingen_lied' }),
      vh.liste<Eintrag>('lieder', { fields: 'id,titel,interpret,text,youtube', filter: { termin: { _eq: id } }, sort: 'sort,id' }),
    ])
    termin.value = t
    lieder.value = l
  }
  catch (e) {
    fehler(e)
  }
  finally {
    geladen.value = true
  }
}

const live = computed(() => !!termin.value?.mitsingen_live)

// Ablauf auf der Bühne: Lieder, nach Lied MITSINGEN_PAUSE_NACH eine Pause-Kachel (Spendenaktion), am Ende „Schön, dass ihr da wart“.
// Die Kacheln stehen als MITSINGEN_PAUSE/MITSINGEN_ENDE in `mitsingen_lied`, die Handys zeigen sie mit.
type Folie = { art: 'lied', id: number, lied: Eintrag } | { art: 'film' | 'pause' | 'ende', id: number }
const folien = computed<Folie[]>(() => {
  const f: Folie[] = []
  lieder.value.forEach((l, i) => {
    f.push({ art: 'lied', id: l.id, lied: l })
    if (i + 1 === MITSINGEN_PAUSE_NACH && i < lieder.value.length - 1) {
      f.push({ art: 'film', id: MITSINGEN_FILM })
      f.push({ art: 'pause', id: MITSINGEN_PAUSE })
    }
  })
  if (lieder.value.length) f.push({ art: 'ende', id: MITSINGEN_ENDE })
  return f
})
const position = computed(() => (live.value ? folien.value.findIndex(f => f.id === termin.value?.mitsingen_lied) : -1))
const folie = computed(() => folien.value[position.value] ?? null)
const naechsteFolie = computed(() => folien.value[position.value + 1] ?? null)
const lied = computed(() => (folie.value?.art === 'lied' ? folie.value.lied : null))
const index = computed(() => (lied.value ? lieder.value.indexOf(lied.value) : -1))
/** erstes Lied nach der Pause (für „Gleich geht's weiter mit …“) */
const nachPause = computed(() => (folie.value?.art === 'pause' && naechsteFolie.value?.art === 'lied' ? naechsteFolie.value.lied : null))
const KACHEL_NAMEN = { film: `Film: ${MITSINGEN_SPENDE.name}`, pause: 'Pause (Spendenaktion)', ende: 'Schön, dass ihr da wart' } as const
const KACHEL_ZEICHEN = { film: '🎬', pause: '☕', ende: '♥' } as const
const folienName = (f: Folie) => (f.art === 'lied' ? f.lied.titel : KACHEL_NAMEN[f.art])

/** Lied/Kachel setzen (null = Startbild mit QR-Code); schaltet live an */
async function setzen(liedId: number | null, liveAn = true) {
  if (!termin.value) return
  const vorher = { ...termin.value }
  termin.value = { ...termin.value, mitsingen_lied: liedId, mitsingen_live: liveAn }
  listeOffen.value = false
  try {
    await vh.aendern('termine', id, { mitsingen_lied: liedId, mitsingen_live: liveAn })
  }
  catch (e) {
    termin.value = vorher
    fehler(e)
  }
}

function weiter() {
  if (!folien.value.length) return
  const neu = folien.value[position.value + 1]
  if (neu) setzen(neu.id)
}

function zurueck() {
  if (position.value <= 0) return setzen(null)
  setzen(folien.value[position.value - 1]!.id)
}

function beenden() {
  if (!window.confirm('Mitsingen beenden? Die Handys zeigen dann „Gerade wird nicht gesungen“.')) return
  setzen(null, false)
}

// Text oder Video – je Lied umschaltbar, Standard: Video, wenn es eins gibt
const nurText = ref(new Set<number>())

// Eigene Videodateien (YouTube-IDs, für die eine Datei im Browser liegt)
const eigene = ref(new Set<string>())
const eigeneUrl = ref<string | null>(null)
const eigenesVideo = ref<HTMLVideoElement | null>(null)
const dateiWahl = ref<HTMLInputElement | null>(null)
async function eigeneLaden() {
  eigene.value = new Set(await videoAblage.ids().catch(() => []))
}
async function videosGewaehlt(e: Event) {
  const input = e.target as HTMLInputElement
  const dateien = [...(input.files ?? [])]
  input.value = ''
  const gesucht = new Set([...lieder.value.map(l => youtubeId(l.youtube)).filter(Boolean), MITSINGEN_FILM_INFO.instagram])
  let passend = 0
  const ohne: string[] = []
  for (const datei of dateien) {
    const vid = videoIdAusDateiname(datei.name)
    if (!vid || !gesucht.has(vid)) {
      ohne.push(datei.name)
      continue
    }
    try {
      await videoAblage.speichern(vid, datei)
      passend++
    }
    catch {
      ohne.push(datei.name)
    }
  }
  await eigeneLaden()
  if (ohne.length) zeige(`${passend} Video${passend === 1 ? '' : 's'} zugeordnet. Ohne passendes Lied: ${ohne.join(', ')}`, passend ? 'gut' : 'fehler')
  else zeige(`${passend} Video${passend === 1 ? '' : 's'} zugeordnet – sie laufen jetzt von diesem Laptop.`)
}
// der Film vor der Pause zählt mit, sobald es die Folie gibt
const hatFilm = computed(() => folien.value.some(f => f.art === 'film'))
const mitDatei = computed(() => lieder.value.filter(l => eigene.value.has(youtubeId(l.youtube) ?? '')).length + (hatFilm.value && eigene.value.has(MITSINGEN_FILM_INFO.instagram) ? 1 : 0))
const mitVideo = computed(() => lieder.value.filter(l => youtubeId(l.youtube)).length + (hatFilm.value ? 1 : 0))
const video = computed(() => {
  const l = lied.value
  if (!l) return null
  const vid = youtubeId(l.youtube)
  if (!vid) return null
  const start = youtubeStart(l.youtube)
  return {
    vid,
    eigen: eigene.value.has(vid),
    vorschau: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
    youtube: `https://www.youtube.com/watch?v=${vid}${start ? `&t=${start}s` : ''}`,
    // enablejsapi: Wiedergabe per postMessage steuern (Leertaste), ohne ins YouTube-Fenster zu klicken
    url: `https://www.youtube-nocookie.com/embed/${vid}?autoplay=1&rel=0&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}${start ? `&start=${start}` : ''}`,
  }
})
watch(() => (video.value?.eigen ? video.value.vid : null), async (vid) => {
  if (eigeneUrl.value) URL.revokeObjectURL(eigeneUrl.value)
  eigeneUrl.value = null
  if (!vid) return
  const datei = await videoAblage.holen(vid).catch(() => undefined)
  if (datei && video.value?.vid === vid) eigeneUrl.value = URL.createObjectURL(datei)
})
// Film vor der Pause: eigene Datei (falls geladen) groß, sonst der eingebettete Instagram-Post
const istFilm = computed(() => folie.value?.art === 'film')
const filmEigen = computed(() => eigene.value.has(MITSINGEN_FILM_INFO.instagram))
const filmUrl = ref<string | null>(null)
const filmVideo = ref<HTMLVideoElement | null>(null)
const filmEmbed = ref<HTMLIFrameElement | null>(null)
watch(() => istFilm.value && filmEigen.value, async (an) => {
  if (filmUrl.value) URL.revokeObjectURL(filmUrl.value)
  filmUrl.value = null
  if (!an) return
  const datei = await videoAblage.holen(MITSINGEN_FILM_INFO.instagram).catch(() => undefined)
  if (datei && istFilm.value) filmUrl.value = URL.createObjectURL(datei)
})
// Klick ins Instagram-Fenster holt den Tastatur-Fokus dorthin → zurückholen, damit die Pfeiltasten weiter gehen
// (das Video läuft dabei weiter)
function fensterVerlassen() {
  setTimeout(() => {
    if (filmEmbed.value && document.activeElement === filmEmbed.value) {
      filmEmbed.value.blur()
      window.focus()
    }
  }, 0)
}

/** Lied, dessen Video gerade läuft (null = Vorschaubild); ein anderes Lied zeigt wieder die Vorschau */
const spielt = ref<number | null>(null)
const laeuft = computed(() => !!video.value && spielt.value === lied.value?.id)
// Text-Ansicht (V): das Video bleibt im Hintergrund geladen und läuft weiter – Musik an, Text auf dem Beamer
const textAnsicht = computed(() => !video.value || (!!lied.value && nurText.value.has(lied.value.id)))
// YouTube-Player im iframe: Befehle per postMessage, Zustand kommt als Nachricht zurück
// (playerState: -1 nicht gestartet, 0 zu Ende, 1 läuft, 2 Pause, 3 lädt, 5 bereit)
const player = ref<HTMLIFrameElement | null>(null)
const playerZustand = ref<number | null>(null)
// Manche Kanäle (z.B. Sing King) erlauben ihre Videos nicht auf fremden Seiten → Fehler 101/150.
// Umgehen lässt sich das nicht; dann bietet die Bühne an, das Video auf YouTube zu öffnen.
const gesperrt = ref(new Set<number>())
const istGesperrt = computed(() => !!lied.value && !video.value?.eigen && gesperrt.value.has(lied.value.id))
function aufYoutube() {
  // immer dasselbe Fenster, das kann auf dem Beamer im Vollbild liegen bleiben
  if (video.value) window.open(video.value.youtube, 'buehne-youtube')
}
function befehl(func: 'playVideo' | 'pauseVideo') {
  player.value?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [], id: 'buehne', channel: 'widget' }), '*')
}
function playerGeladen() {
  playerZustand.value = null
  // anmelden, damit der Player seinen Zustand schickt; gestartet wird bei „onReady“
  player.value?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'buehne', channel: 'widget' }), '*')
}
function playerNachricht(e: MessageEvent) {
  if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin) || e.source !== player.value?.contentWindow) return
  try {
    const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data
    // bereit → starten (manche Browser ignorieren autoplay=1, nehmen aber den Befehl an)
    if (d?.event === 'onReady') befehl('playVideo')
    if (d?.event === 'onError' && [100, 101, 150].includes(d.info) && spielt.value) gesperrt.value = new Set(gesperrt.value).add(spielt.value)
    const zustand = d?.event === 'onStateChange' ? d.info : d?.info?.playerState
    if (typeof zustand === 'number') playerZustand.value = zustand
  }
  catch { /* keine Player-Nachricht */ }
}
/** Leertaste: Vorschau → Video laden und starten; läuft es → Pause; sonst (pausiert, blockiert, zu Ende) → abspielen */
function abspielen() {
  if (istFilm.value) {
    const el = filmVideo.value
    if (el?.paused) el.play().catch(() => {})
    else el?.pause()
    return
  }
  if (!video.value || !lied.value) return
  if (istGesperrt.value) return aufYoutube()
  if (!laeuft.value) {
    spielt.value = lied.value.id
    return
  }
  if (video.value.eigen) {
    const el = eigenesVideo.value
    if (el?.paused) el.play().catch(() => {})
    else el?.pause()
    return
  }
  if (playerZustand.value === 1 || playerZustand.value === 3) befehl('pauseVideo')
  else befehl('playVideo')
}
function umschalten() {
  const l = lied.value
  if (!l || !youtubeId(l.youtube)) return
  const neu = new Set(nurText.value)
  if (neu.has(l.id)) neu.delete(l.id)
  else neu.add(l.id)
  nurText.value = neu
}

// QR-Code zu /mitsingen
const handyLink = ref('')
const lesbar = useLesbarerLink()
const qr = ref<string | null>(null)
const qrGross = ref(false)
const spendenQr = ref<string | null>(null)
const listeOffen = ref(false)

// Text so groß wie möglich: 1–3 Spalten durchprobieren, je Spaltenzahl die größte Schrift suchen
const flaeche = ref<HTMLElement | null>(null)
const text = ref<HTMLElement | null>(null)
async function einpassen() {
  await nextTick()
  const box = flaeche.value
  const el = text.value
  if (!box || !el) return
  const passt = () => el.scrollHeight <= box.clientHeight + 1 && el.scrollWidth <= box.clientWidth + 1
  let beste = { groesse: 0, spalten: 1 }
  for (const spalten of [1, 2, 3]) {
    el.style.columnCount = String(spalten)
    let lo = 10
    let hi = 120
    while (hi - lo > 0.5) {
      const mitte = (lo + hi) / 2
      el.style.fontSize = `${mitte}px`
      if (passt()) lo = mitte
      else hi = mitte
    }
    if (lo > beste.groesse) beste = { groesse: lo, spalten }
  }
  el.style.columnCount = String(beste.spalten)
  el.style.fontSize = `${Math.floor(beste.groesse)}px`
}
watch([lied, textAnsicht], () => einpassen())

// Steuerleiste blendet sich im Vollbild nach ein paar Sekunden ohne Maus aus
const leisteSichtbar = ref(true)
let leisteZeit: ReturnType<typeof setTimeout> | undefined
function bewegt() {
  leisteSichtbar.value = true
  clearTimeout(leisteZeit)
  leisteZeit = setTimeout(() => {
    if (document.fullscreenElement && !listeOffen.value) leisteSichtbar.value = false
  }, 3000)
}

function vollbild() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  else document.documentElement.requestFullscreen().catch(() => {})
}

function taste(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return
  const k = e.key
  if (k === 'ArrowRight') weiter()
  else if (k === 'ArrowLeft') zurueck()
  else if (k === ' ') abspielen()
  else if (k === 'v' || k === 'V') umschalten()
  else if (k === 'p' || k === 'P') abspielen()
  else if (k === 'f' || k === 'F') vollbild()
  else if (k === 'q' || k === 'Q') qrGross.value = !qrGross.value
  else if (k === 'l' || k === 'L') listeOffen.value = !listeOffen.value
  else if (k === 'Escape') {
    qrGross.value = false
    listeOffen.value = false
    return
  }
  else return
  e.preventDefault()
}

let beobachter: ResizeObserver | undefined
// Höhe der Steuerleiste (bricht bei schmalen Fenstern um) → Platz unten freihalten, Text verdeckt sie nicht
const leisteEl = ref<HTMLElement | null>(null)
const leisteHoehe = ref<number | null>(null)
let leisteBeobachter: ResizeObserver | undefined
let neuLaden: ReturnType<typeof setInterval> | undefined
onMounted(async () => {
  window.addEventListener('message', playerNachricht)
  window.addEventListener('blur', fensterVerlassen)
  eigeneLaden()
  handyLink.value = `${location.origin}/mitsingen`
  qr.value = await QRCode.toDataURL(handyLink.value, { errorCorrectionLevel: 'M', margin: 1, width: 600, color: { dark: '#7a2a7e', light: '#fffdf7' } }).catch(() => null)
  spendenQr.value = await QRCode.toDataURL(MITSINGEN_SPENDE.link, { errorCorrectionLevel: 'M', margin: 2, width: 1000, color: { dark: '#7a2a7e', light: '#fffdf7' } }).catch(() => null)
  await laden()
  einpassen()
  window.addEventListener('keydown', taste)
  window.addEventListener('mousemove', bewegt)
  beobachter = new ResizeObserver(() => einpassen())
  leisteBeobachter = new ResizeObserver(() => (leisteHoehe.value = leisteEl.value?.offsetHeight ?? null))
  if (leisteEl.value) leisteBeobachter.observe(leisteEl.value)
  watch(flaeche, (el) => {
    beobachter?.disconnect()
    if (el) beobachter?.observe(el)
  }, { immediate: true })
  // Änderungen an der Liederliste (anderer Tab) nachladen, ohne den Stand zu verlieren
  neuLaden = setInterval(async () => {
    const l = await vh.liste<Eintrag>('lieder', { fields: 'id,titel,interpret,text,youtube', filter: { termin: { _eq: id } }, sort: 'sort,id' }).catch(() => null)
    if (l && JSON.stringify(l) !== JSON.stringify(lieder.value)) lieder.value = l
  }, 20_000)
})
onBeforeUnmount(() => {
  window.removeEventListener('message', playerNachricht)
  window.removeEventListener('blur', fensterVerlassen)
  if (eigeneUrl.value) URL.revokeObjectURL(eigeneUrl.value)
  if (filmUrl.value) URL.revokeObjectURL(filmUrl.value)
  window.removeEventListener('keydown', taste)
  window.removeEventListener('mousemove', bewegt)
  beobachter?.disconnect()
  leisteBeobachter?.disconnect()
  clearInterval(neuLaden)
  clearTimeout(leisteZeit)
})
</script>

<template>
  <div class="bn" :class="{ 'bn--ohne-leiste': !leisteSichtbar }" :style="leisteHoehe ? { '--leiste-hoehe': `${leisteHoehe}px` } : undefined">
    <p v-if="!geladen" class="bn__start-text">Wird geladen …</p>

    <!-- Startbild: QR-Code zum Mitlesen -->
    <section v-else-if="!folie" class="bn__start">
      <div>
        <p class="bn__hand">Texte aufs Handy</p>
        <h1 class="bn__start-titel">{{ termin?.titel }}</h1>
        <p class="bn__start-text">QR-Code scannen oder <strong>{{ lesbar(handyLink).replace(/^https?:\/\//, '') }}</strong> öffnen – der Text springt automatisch mit.</p>
        <p v-if="!lieder.length" class="bn__start-text">Noch keine Lieder in der Liederliste.</p>
        <button v-else type="button" class="bn__los" @click="setzen(lieder[0]!.id)">Los geht's: {{ lieder[0]!.titel }} →</button>
      </div>
      <img v-if="qr" :src="qr" alt="QR-Code zu den Liedtexten" class="bn__start-qr">
    </section>

    <!-- Film vor der Pause -->
    <section v-else-if="folie.art === 'film'" class="bn__start bn__kachel bn__film">
      <div>
        <p class="bn__hand">Film ab!</p>
        <h1 class="bn__start-titel">{{ MITSINGEN_SPENDE.name }}</h1>
        <p class="bn__start-text">{{ MITSINGEN_SPENDE.titel }}</p>
        <p v-if="filmUrl" class="bn__musik">Leertaste: Abspielen/Pause</p>
        <p v-else class="bn__musik">Mit „Videos laden“ und der Datei „… [{{ MITSINGEN_FILM_INFO.instagram }}].mp4“ läuft der Film groß und ohne Instagram.</p>
      </div>
      <div class="bn__film-rahmen">
        <video v-if="filmUrl" ref="filmVideo" :key="filmUrl" :src="filmUrl" playsinline controls :aria-label="`Film: ${MITSINGEN_SPENDE.name}`" />
        <iframe v-else-if="!filmEigen" ref="filmEmbed" :src="`https://www.instagram.com/p/${MITSINGEN_FILM_INFO.instagram}/embed/`" :title="`Film: ${MITSINGEN_SPENDE.name} (Instagram)`" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen scrolling="no" />
      </div>
    </section>

    <!-- Pause: Spendenaktion -->
    <section v-else-if="folie.art === 'pause'" class="bn__start bn__kachel bn__pause">
      <div>
        <h1 class="bn__pause-titel">Pause!</h1>
        <p class="bn__hand">{{ MITSINGEN_SPENDE.titel }}</p>
        <p class="bn__start-text">{{ MITSINGEN_SPENDE.text }}</p>
        <p class="bn__start-text">Jetzt spenden: QR-Code scannen oder <strong class="bn__adresse">{{ lesbar(MITSINGEN_SPENDE.link).replace(/^https?:\/\/(www\.)?/, '') }}</strong></p>
        <p v-if="nachPause" class="bn__weiter-mit">Gleich geht's weiter mit: <strong>{{ nachPause.titel }}</strong></p>
      </div>
      <figure class="bn__spende">
        <img v-if="spendenQr" :src="spendenQr" :alt="`QR-Code zur Spendenaktion ${MITSINGEN_SPENDE.name}`" class="bn__spende-qr">
        <figcaption>Spenden für {{ MITSINGEN_SPENDE.name }}</figcaption>
      </figure>
    </section>

    <!-- Schluss -->
    <section v-else-if="folie.art === 'ende'" class="bn__start bn__kachel bn__ende">
      <div>
        <p class="bn__hand">Danke fürs Mitsingen!</p>
        <h1 class="bn__start-titel">Schön, dass ihr da wart!</h1>
        <p class="bn__start-text bn__ende-text">Bis zum nächsten Mal!</p>
      </div>
    </section>

    <!-- Video -->
    <template v-else-if="lied">
    <section v-if="video && (laeuft || !textAnsicht)" v-show="!textAnsicht" class="bn__video">
      <video v-if="laeuft && video.eigen && eigeneUrl" ref="eigenesVideo" :key="eigeneUrl" :src="eigeneUrl" autoplay playsinline controls :aria-label="`Video: ${lied.titel}`" @error="zeige('Diese Videodatei kann der Browser nicht abspielen (Format?). Mit V auf den Text umschalten.', 'fehler')" />
      <iframe v-else-if="laeuft && !video.eigen" ref="player" :key="video.url" :src="video.url" :title="`Video: ${lied.titel}`" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" @load="playerGeladen" />
      <div v-if="laeuft && istGesperrt" class="bn__gesperrt">
        <strong>{{ lied.titel }}</strong>
        <p>Dieses Video darf nur direkt auf YouTube laufen – der Kanal erlaubt es nicht auf anderen Seiten.</p>
        <div class="bn__gesperrt-knoepfe">
          <button type="button" class="bn__los" @click="aufYoutube">Auf YouTube öffnen ↗ <small>(Leertaste)</small></button>
          <button type="button" class="bn__gesperrt-text" @click="dateiWahl?.click()">Videodatei laden …</button>
          <button type="button" class="bn__gesperrt-text" @click="umschalten">Text zeigen (V)</button>
        </div>
      </div>
      <button v-else-if="!laeuft" type="button" class="bn__vorschau" :aria-label="`Video zu ${lied.titel} abspielen`" @click="abspielen">
        <img :src="video.vorschau" alt="">
        <span class="bn__vorschau-text">
          <span class="bn__play" aria-hidden="true">▶</span>
          <strong>{{ lied.titel }}</strong>
          <small v-if="lied.interpret">{{ lied.interpret }}</small>
          <small class="bn__hinweis">Klicken oder Leertaste zum Abspielen</small>
        </span>
      </button>
    </section>

    <!-- Text (läuft ein Video, spielt es unsichtbar weiter) -->
    <section v-if="textAnsicht" class="bn__lied">
      <header class="bn__kopf">
        <div>
          <h1 class="bn__titel">{{ lied.titel }}</h1>
          <p v-if="lied.interpret" class="bn__interpret">{{ lied.interpret }}</p>
          <p v-if="laeuft" class="bn__musik">♪ Musik läuft weiter · Leertaste: Pause · V: Video</p>
        </div>
        <button v-if="qr" type="button" class="bn__mini-qr" aria-label="QR-Code groß zeigen" @click="qrGross = true">
          <img :src="qr" alt="">
          <span>Text aufs Handy</span>
        </button>
      </header>
      <div ref="flaeche" class="bn__flaeche">
        <div ref="text" class="bn__text">
          <MitsingenLiedtext :text="lied.text" />
        </div>
      </div>
    </section>
    </template>

    <!-- QR groß -->
    <div v-if="qrGross && qr" class="bn__overlay" role="dialog" aria-label="QR-Code" @click="qrGross = false">
      <img :src="qr" alt="QR-Code zu den Liedtexten" class="bn__qr-gross">
      <p>{{ lesbar(handyLink).replace(/^https?:\/\//, '') }}</p>
    </div>

    <!-- Liste zum Springen -->
    <nav v-if="listeOffen" class="bn__liste" aria-label="Lied auswählen">
      <ol>
        <li>
          <button type="button" :class="{ 'ist-aktiv': !folie }" @click="setzen(null)">Startbild (QR-Code)</button>
        </li>
        <li v-for="f in folien" :key="f.id">
          <button v-if="f.art === 'lied'" type="button" :class="{ 'ist-aktiv': f.id === folie?.id }" @click="setzen(f.id)">
            <span class="bn__liste-nr">{{ lieder.indexOf(f.lied) + 1 }}</span> {{ f.lied.titel }}<small v-if="eigene.has(youtubeId(f.lied.youtube) ?? '')" title="Videodatei auf diesem Laptop"> 🎞</small><small v-else-if="youtubeId(f.lied.youtube)"> ▶</small>
          </button>
          <button v-else type="button" class="bn__liste-kachel" :class="{ 'ist-aktiv': f.id === folie?.id }" @click="setzen(f.id)">
            <span class="bn__liste-nr">{{ KACHEL_ZEICHEN[f.art] }}</span> {{ folienName(f) }}
          </button>
        </li>
      </ol>
    </nav>

    <!-- Steuerleiste -->
    <footer ref="leisteEl" class="bn__leiste">
      <button type="button" class="bn__knopf" :disabled="!folie" @click="zurueck">‹ Zurück</button>
      <div class="bn__stand">
        <span v-if="live" class="bn__live">● live</span>
        <span v-else class="bn__aus">nicht live</span>
        <span v-if="lied">Lied {{ index + 1 }}/{{ lieder.length }}</span>
        <span v-else-if="folie">{{ folienName(folie) }}</span>
        <span v-if="naechsteFolie" class="bn__naechstes">Als Nächstes: {{ folienName(naechsteFolie) }}</span>
      </div>
      <button type="button" class="bn__knopf bn__knopf--weiter" :disabled="!lieder.length || (!!folie && !naechsteFolie)" @click="weiter">{{ folie ? 'Weiter ›' : 'Los ›' }}</button>
      <span class="bn__werkzeug">
        <button v-if="lied && youtubeId(lied.youtube)" type="button" class="bn__knopf" @click="umschalten">{{ textAnsicht ? 'Video zeigen (V)' : 'Text zeigen (V)' }}</button>
        <button type="button" class="bn__knopf" :title="`Mit yt-dlp geladene Dateien („… [ID].mp4“) – bleiben auf diesem Laptop. ${mitDatei}/${mitVideo} Videos haben eine Datei${hatFilm && !eigene.has(MITSINGEN_FILM_INFO.instagram) ? ' – es fehlt noch der Film vor der Pause' : ''}.`" @click="dateiWahl?.click()">Videos laden ({{ mitDatei }}/{{ mitVideo }})</button>
        <input ref="dateiWahl" type="file" accept="video/*" multiple hidden @change="videosGewaehlt">
        <button type="button" class="bn__knopf" :aria-expanded="listeOffen" @click="listeOffen = !listeOffen">Liste (L)</button>
        <button type="button" class="bn__knopf" @click="qrGross = !qrGross">QR (Q)</button>
        <button type="button" class="bn__knopf" @click="vollbild">Vollbild (F)</button>
        <button v-if="live" type="button" class="bn__knopf bn__knopf--aus" @click="beenden">Beenden</button>
        <NuxtLink v-else :to="`/vereinsheim/termine/${id}/lieder`" class="bn__knopf">Zur Liederliste</NuxtLink>
      </span>
    </footer>

    <p v-if="meldung" class="bn__meldung" :class="`bn__meldung--${meldung.art}`" role="status">{{ meldung.text }}</p>
  </div>
</template>

<style scoped>
.bn {
  --leiste: var(--leiste-hoehe, 4rem);
  --liedtext-akzent: var(--farbe-gelb);
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: var(--farbe-lila);
  color: var(--farbe-creme);
  font-family: var(--schrift-text);
  overflow: hidden;
}

.bn > section {
  flex: 1;
  min-height: 0;
  padding-bottom: var(--leiste);
}

.bn--ohne-leiste {
  --leiste: 0rem;
  cursor: none;
}

/* Startbild */
.bn__start {
  display: flex;
  gap: 5vw;
  align-items: center;
  justify-content: center;
  padding: 4vw 6vw;
}

.bn__hand {
  margin: 0;
  font-family: var(--schrift-hand);
  font-size: clamp(2rem, 4vw, 4rem);
  color: var(--farbe-pfirsich);
}

.bn__start-titel {
  margin: 0 0 2vh;
  color: var(--farbe-creme);
  font-family: var(--schrift-display);
  font-size: clamp(2.5rem, 6.5vw, 7rem);
  font-weight: 900;
  line-height: 0.95;
  text-transform: uppercase;
}

.bn__start-text {
  max-width: 34ch;
  font-size: clamp(1.1rem, 1.8vw, 1.8rem);
  line-height: 1.4;
}

.bn__start-qr {
  width: min(38vh, 34vw);
  height: auto;
  border-radius: 1rem;
}

.bn__los {
  margin-top: 2vh;
  padding: 0.8em 1.4em;
  border: 0;
  border-radius: 999px;
  background: var(--farbe-gelb);
  color: var(--farbe-lila);
  font-family: var(--schrift-display);
  font-size: clamp(1.1rem, 1.6vw, 1.6rem);
  font-weight: 900;
  text-transform: uppercase;
  cursor: pointer;
}

/* Pause- und Schluss-Kachel */
.bn__kachel .bn__start-text {
  max-width: 42ch;
}

.bn__adresse {
  white-space: nowrap;
}

.bn__weiter-mit {
  margin-top: 3vh;
  color: var(--farbe-gelb);
  font-size: clamp(1.1rem, 1.8vw, 1.8rem);
}

/* Film: Hochkant-Video so hoch wie möglich, Text daneben */
.bn__film {
  gap: 4vw;
  padding-block: 2vh;
}

.bn__film-rahmen {
  flex: none;
  height: calc(100vh - var(--leiste) - 4vh);
  aspect-ratio: 9 / 16;
  max-width: 50vw;
  overflow: hidden;
  border-radius: 1rem;
  background: #000;
}

.bn__film-rahmen video,
.bn__film-rahmen iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}

/* Instagram-Einbettung: weiß, mit Kopf- und Fußzeile → auf Creme setzen */
.bn__film-rahmen:has(iframe) {
  background: var(--farbe-creme);
}

.bn__pause {
  gap: 4vw;
  padding-inline: 4vw;
}

.bn__pause-titel {
  margin: 0;
  color: var(--farbe-gelb);
  font-family: var(--schrift-display);
  font-size: clamp(4rem, 13vw, 14rem);
  font-weight: 900;
  line-height: 0.9;
  text-transform: uppercase;
}

.bn__spende {
  flex: none;
  margin: 0;
  text-align: center;
}

/* groß, damit man ihn auch aus den hinteren Reihen scannen kann */
.bn__spende-qr {
  display: block;
  width: min(calc(100vh - var(--leiste) - 12rem), 46vw);
  height: auto;
  border-radius: 1rem;
}

.bn__spende figcaption {
  margin-top: 1rem;
  font-family: var(--schrift-display);
  font-size: clamp(1.2rem, 2.2vw, 2.2rem);
  font-weight: 900;
  text-transform: uppercase;
}

.bn__ende {
  text-align: center;
}

.bn__ende .bn__start-titel {
  font-size: clamp(3rem, 9vw, 10rem);
}

.bn__ende .bn__ende-text {
  max-width: none;
  font-family: var(--schrift-hand);
  font-size: clamp(2rem, 5vw, 5rem);
  color: var(--farbe-gelb);
}

/* Video, das nicht eingebettet werden darf */
.bn__gesperrt {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  padding: 2rem;
  background: var(--farbe-lila);
  color: var(--farbe-creme);
  text-align: center;
}

.bn__gesperrt strong {
  font-family: var(--schrift-display);
  font-size: clamp(2rem, 5vw, 4rem);
  text-transform: uppercase;
}

.bn__gesperrt p {
  max-width: 36rem;
  font-size: 1.25rem;
}

.bn__gesperrt-knoepfe {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  justify-content: center;
}

.bn__gesperrt-text {
  border: 2px solid var(--farbe-creme);
  border-radius: 999px;
  padding: 0.75rem 1.5rem;
  background: none;
  color: var(--farbe-creme);
  font: inherit;
  cursor: pointer;
}

/* Video */
.bn__video {
  position: relative;
  display: flex;
  background: #000;
}

.bn__vorschau {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  background: var(--farbe-lila);
  color: var(--farbe-creme);
  font: inherit;
  cursor: pointer;
  overflow: hidden;
}

.bn__vorschau img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.35;
  filter: blur(2px);
}

.bn__vorschau-text {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  align-items: center;
  text-align: center;
}

.bn__play {
  display: grid;
  place-items: center;
  width: clamp(5rem, 14vh, 9rem);
  height: clamp(5rem, 14vh, 9rem);
  margin-bottom: 1.5vh;
  padding-left: 0.3em;
  border-radius: 50%;
  background: var(--farbe-gelb);
  color: var(--farbe-lila);
  font-size: clamp(2rem, 6vh, 4rem);
  box-shadow: 0 0.5rem 2rem rgb(0 0 0 / 35%);
  transition: transform 0.15s ease;
}

.bn__vorschau:hover .bn__play,
.bn__vorschau:focus-visible .bn__play {
  transform: scale(1.06);
}

.bn__vorschau-text strong {
  font-family: var(--schrift-display);
  font-size: clamp(2rem, 6vh, 4.5rem);
  font-weight: 900;
  line-height: 1;
  text-transform: uppercase;
}

.bn__vorschau-text small {
  font-family: var(--schrift-hand);
  font-size: clamp(1.4rem, 3.5vh, 2.6rem);
  color: var(--farbe-pfirsich);
}

.bn__vorschau-text .bn__hinweis {
  margin-top: 1vh;
  font-family: var(--schrift-text);
  font-size: 0.95rem;
  color: var(--farbe-creme);
  opacity: 0.8;
}

.bn__video video,
.bn__video iframe {
  flex: 1;
  width: 100%;
  border: 0;
}

/* Text */
.bn__lied {
  display: flex;
  flex-direction: column;
  padding: 2.5vh 3vw 0;
}

.bn__kopf {
  display: flex;
  gap: 2vw;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 2vh;
}

.bn__titel {
  margin: 0;
  color: var(--farbe-creme);
  font-family: var(--schrift-display);
  font-size: clamp(2rem, 5vh, 4.5rem);
  font-weight: 900;
  line-height: 1;
  text-transform: uppercase;
}

.bn__musik {
  margin: 0.6em 0 0;
  font-size: 0.95rem;
  color: var(--farbe-pfirsich);
  opacity: 0.8;
}

.bn__interpret {
  margin: 0.2em 0 0;
  font-family: var(--schrift-hand);
  font-size: clamp(1.5rem, 3.5vh, 3rem);
  line-height: 1;
  color: var(--farbe-pfirsich);
}

.bn__mini-qr {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  gap: 0.3rem;
  align-items: center;
  padding: 0;
  border: 0;
  background: none;
  color: var(--farbe-pfirsich);
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}

.bn__mini-qr img {
  width: clamp(4.5rem, 11vh, 8rem);
  height: auto;
  border-radius: 0.4rem;
}

.bn__flaeche {
  flex: 1;
  min-height: 0;
  padding-bottom: 2vh;
  overflow: hidden;
}

.bn__text {
  height: 100%;
  column-gap: 3vw;
  column-fill: auto;
  font-weight: 400;
  line-height: 1.35;
}

/* QR groß */
.bn__overlay {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--farbe-lila) 94%, black);
  font-size: clamp(1.2rem, 3vw, 2.5rem);
  cursor: pointer;
}

.bn__qr-gross {
  width: min(70vh, 80vw);
  height: auto;
  border-radius: 1rem;
}

/* Liste */
.bn__liste {
  position: absolute;
  right: 1rem;
  bottom: calc(var(--leiste) + 0.5rem);
  z-index: 15;
  width: min(26rem, 90vw);
  max-height: calc(100vh - var(--leiste) - 2rem);
  overflow-y: auto;
  border-radius: 0.8rem;
  background: var(--farbe-creme);
  color: var(--farbe-schwarz);
  box-shadow: 0 0.5rem 2rem rgb(0 0 0 / 35%);
}

.bn__liste ol {
  margin: 0;
  padding: 0.4rem;
  list-style: none;
}

.bn__liste button {
  display: block;
  width: 100%;
  padding: 0.55rem 0.7rem;
  border: 0;
  border-radius: 0.4rem;
  background: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.bn__liste button:hover {
  background: var(--farbe-pfirsich);
}

.bn__liste button.ist-aktiv {
  background: var(--farbe-lila);
  color: var(--farbe-creme);
}

.bn__liste-nr {
  display: inline-block;
  width: 1.8rem;
  font-weight: 700;
}

/* Steuerleiste */
.bn__leiste {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 10;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
  min-height: 4rem;
  padding: 0.6rem 1rem;
  background: color-mix(in srgb, black 55%, var(--farbe-lila));
  transition: transform 0.25s ease, opacity 0.25s ease;
}

.bn--ohne-leiste .bn__leiste {
  transform: translateY(100%);
  opacity: 0;
}

.bn__stand {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 0.2rem 1rem;
  align-items: center;
  min-width: 10rem;
  font-size: 0.9rem;
}

.bn__live {
  font-weight: 700;
  color: #ff8a7a;
  text-transform: uppercase;
}

.bn__aus {
  opacity: 0.7;
}

.bn__naechstes {
  opacity: 0.8;
}

.bn__werkzeug {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.bn__knopf {
  padding: 0.5rem 0.9rem;
  border: 1.5px solid color-mix(in srgb, var(--farbe-creme) 55%, transparent);
  border-radius: 0.5rem;
  background: transparent;
  color: var(--farbe-creme);
  font: inherit;
  font-size: 0.9rem;
  text-decoration: none;
  cursor: pointer;
}

.bn__knopf:hover:not(:disabled) {
  background: color-mix(in srgb, var(--farbe-creme) 15%, transparent);
}

.bn__knopf:disabled {
  opacity: 0.4;
  cursor: default;
}

.bn__knopf--weiter {
  border-color: var(--farbe-gelb);
  background: var(--farbe-gelb);
  color: var(--farbe-lila);
  font-weight: 700;
}

.bn__knopf--weiter:hover:not(:disabled) {
  background: var(--farbe-gelb);
  filter: brightness(1.05);
}

.bn__knopf--aus {
  border-color: #ff8a7a;
  color: #ffd2cb;
}

.bn__meldung {
  position: absolute;
  bottom: calc(var(--leiste) + 1rem);
  left: 50%;
  z-index: 30;
  margin: 0;
  padding: 0.6rem 1rem;
  border-radius: 0.5rem;
  background: var(--farbe-creme);
  color: var(--farbe-schwarz);
  transform: translateX(-50%);
}

.bn__meldung--fehler {
  background: #a1260d;
  color: #fff;
}

@media (prefers-reduced-motion: reduce) {
  .bn__play {
    transition: none;
  }

  .bn__leiste {
    transition: none;
  }
}
</style>
