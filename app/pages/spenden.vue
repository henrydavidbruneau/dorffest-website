<script setup lang="ts">
// Spenden: Zeffy-Formular (Kampagne des Vereins) + Überweisung mit GiroCode + Hinweis Spendenquittung.
// Zeffy-Auszahlungen kommen gesammelt am Monatsende aufs Konto (zusammen mit der DPAT-Kampagne) –
// in der Kasse von Hand auf Verein und DPAT-Topf aufteilen.
import QRCode from 'qrcode'
import { links } from '~/navigation'
import { texte } from '~/texte'

const t = texte.spenden
const verein = useVerein()

useSeoMeta({ title: 'Spenden', description: t.meta, ogTitle: 'Spenden – Königsdorf rückt zusammen', ogDescription: t.meta })

// GiroCode ohne Betrag: Banking-App öffnet die Überweisung, den Betrag trägt man selbst ein
const qr = ref<string | null>(null)
watchEffect(async () => {
  if (import.meta.server) return
  const code = girocode({ name: verein.value.kontoinhaber, iban: verein.value.iban, zweck: t.ueberweisung.zweck })
  qr.value = await QRCode.toDataURL(code, { errorCorrectionLevel: 'M', margin: 1, width: 320 }).catch(() => null)
})
</script>

<template>
  <div class="spenden inhalt">
    <header class="kopf">
      <p class="kopf__zusatz handschrift">{{ t.zusatz }}</p>
      <h1 class="kopf__titel">Spende für <BasisHervorhebung>Zusammenhalt</BasisHervorhebung></h1>
      <p class="kopf__text">{{ t.intro }}</p>
    </header>

    <section class="formular" aria-label="Spendenformular">
      <SpendenZeffy :url="links.zeffySpende" />
      <p class="formular__hinweis">{{ t.zeffy }}</p>
    </section>

    <!-- weitere Wege bewusst schlicht (keine Zettel), damit das Formular im Mittelpunkt bleibt -->
    <div class="unten">
      <BasisTrennlinie class="unten__linie" />
      <div class="wege">
        <section class="weg" aria-labelledby="ueberweisen-titel">
          <h2 id="ueberweisen-titel" class="weg__titel">{{ t.ueberweisung.titel }}</h2>
          <p>{{ t.ueberweisung.text }}</p>
          <div class="ueberweisung">
            <p class="konto">
              <strong>{{ verein.kontoinhaber }}</strong><br>
              IBAN <strong class="konto__iban">{{ verein.iban }}</strong><br>
              Verwendungszweck: {{ t.ueberweisung.zweck }}
            </p>
            <figure v-if="qr" class="giro">
              <img :src="qr" alt="GiroCode für die Überweisung an unser Vereinskonto" width="112" height="112" class="giro__qr">
              <figcaption class="giro__text">GiroCode für die Banking-App</figcaption>
            </figure>
          </div>
        </section>

        <section class="weg" aria-labelledby="quittung-titel">
          <h2 id="quittung-titel" class="weg__titel">{{ t.quittung.titel }}</h2>
          <p>
            {{ t.quittung.text }}
            <a :href="`mailto:${verein.kontakt_email}?subject=Spendenquittung`" class="weg__mail">{{ verein.kontakt_email }}</a>.
          </p>
        </section>

        <section class="weg" aria-labelledby="regelmaessig-titel">
          <h2 id="regelmaessig-titel" class="weg__titel">Regelmäßig unterstützen?</h2>
          <p>Als Fördermitglied hilfst du uns mit einem kleinen monatlichen Beitrag, ganz ohne Verpflichtungen.</p>
          <NuxtLink :to="links.mitgliedWerden" class="weg__link handlink">→ Fördermitglied werden</NuxtLink>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.spenden {
  display: grid;
  grid-template-areas: 'kopf' 'formular' 'unten';
  gap: var(--abstand-xl);
  align-items: start;
  padding-block: clamp(2.5rem, 5vw, 4.5rem) var(--abstand-sektion);
}

.kopf {
  grid-area: kopf;
}

.kopf__zusatz {
  margin: 0;
  color: var(--farbe-orange);
  transform: rotate(-3deg);
  transform-origin: left;
}

.kopf__titel {
  margin-top: 0.3rem;
  /* „Zusammenhalt“ muss in die halbe Breite passen */
  font-size: clamp(2.5rem, 5.4vw, 4.75rem);
  line-height: 0.95;
}

.kopf__text {
  max-width: 34rem;
  margin: var(--abstand-m) 0 0;
  font-size: var(--groesse-l);
  line-height: 1.6;
}

/* Formular auf lila Fläche, damit die weiße Zeffy-Karte auf Creme nicht verschwimmt */
.formular {
  grid-area: formular;
  padding: clamp(1rem, 3vw, 2rem);
  border-radius: var(--radius-xl);
  background: var(--farbe-lila);
}

.formular__hinweis {
  max-width: 600px;
  margin: var(--abstand-s) auto 0;
  font-size: var(--groesse-xs);
  line-height: 1.55;
  color: var(--farbe-creme);
}

.unten {
  grid-area: unten;
}

.unten__linie {
  margin-bottom: var(--abstand-l);
}

.wege {
  display: grid;
  gap: var(--abstand-l);
}

.weg p {
  margin: 0.5rem 0 0;
  font-size: var(--groesse-s);
  line-height: 1.55;
}

.weg__titel {
  margin: 0;
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.weg__mail {
  font-weight: var(--gewicht-text-mittel);
  color: var(--farbe-lila);
  overflow-wrap: anywhere;
}

.weg__link {
  display: inline-block;
  margin-top: 0.5rem;
  color: var(--farbe-lila);
}

.ueberweisung {
  display: flex;
  flex-wrap: wrap;
  gap: var(--abstand-s);
  align-items: flex-start;
}

.konto {
  flex: 1 1 12rem;
}

.konto__iban {
  white-space: nowrap;
}

.giro {
  margin: 0.5rem 0 0;
  text-align: center;
}

.giro__qr {
  display: block;
  width: 112px;
  height: 112px;
  image-rendering: pixelated;
}

.giro__text {
  max-width: 112px;
  margin-top: 0.25rem;
  font-size: 0.75rem;
  line-height: 1.3;
}

@media (min-width: 48rem) {
  .wege {
    grid-template-columns: 1.3fr 1fr 1fr;
    column-gap: var(--abstand-xl);
  }
}

/* breit: Formular gleich rechts neben der Überschrift, die anderen Wege über die volle Breite darunter */
@media (min-width: 60rem) {
  .spenden {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
    grid-template-areas: 'kopf formular' 'unten unten';
    column-gap: var(--abstand-l);
  }
}
</style>
