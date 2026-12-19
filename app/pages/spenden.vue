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

    <aside class="seite">
      <BasisNotizzettel farbe="pfirsich" tape="mitte" tape-farbe="flieder" :drehung="1.2" class="zettel">
        <h2 class="zettel__titel">{{ t.ueberweisung.titel }}</h2>
        <p>{{ t.ueberweisung.text }}</p>
        <p class="konto">
          <strong>{{ verein.kontoinhaber }}</strong><br>
          IBAN <strong class="konto__iban">{{ verein.iban }}</strong><br>
          Verwendungszweck: {{ t.ueberweisung.zweck }}
        </p>
        <figure v-if="qr" class="giro">
          <img :src="qr" alt="GiroCode für die Überweisung an unser Vereinskonto" width="160" height="160" class="giro__qr">
          <figcaption class="giro__text">Mit der Banking-App scannen, Betrag eintragen, fertig.</figcaption>
        </figure>
      </BasisNotizzettel>

      <BasisNotizzettel farbe="weiss" befestigung="pin" :drehung="-1" class="zettel">
        <h2 class="zettel__titel">{{ t.quittung.titel }}</h2>
        <p>
          {{ t.quittung.text }}
          <a :href="`mailto:${verein.kontakt_email}?subject=Spendenquittung`" class="zettel__mail">{{ verein.kontakt_email }}</a>.
        </p>
      </BasisNotizzettel>

      <p class="seite__mehr">
        Regelmäßig unterstützen?
        <NuxtLink :to="links.mitgliedWerden" class="handlink">→ Fördermitglied werden</NuxtLink>
      </p>
    </aside>
  </div>
</template>

<style scoped>
.spenden {
  display: grid;
  grid-template-areas: 'kopf' 'formular' 'seite';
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

.seite {
  grid-area: seite;
  display: grid;
  gap: var(--abstand-l);
}

.zettel {
  padding: 2rem 1.5rem 1.5rem;
}

.zettel p {
  margin: 0.6rem 0 0;
  font-size: var(--groesse-s);
  line-height: 1.55;
}

.zettel__titel {
  margin: 0;
  font-size: var(--groesse-h4);
  color: var(--farbe-lila);
}

.zettel__mail {
  font-weight: var(--gewicht-text-mittel);
  color: var(--farbe-lila);
  overflow-wrap: anywhere;
}

.konto__iban {
  white-space: nowrap;
}

.giro {
  display: flex;
  gap: var(--abstand-s);
  align-items: center;
  margin: var(--abstand-s) 0 0;
}

.giro__qr {
  flex: none;
  width: 160px;
  height: 160px;
  border-radius: var(--radius-m);
  background: var(--farbe-weiss);
  image-rendering: pixelated;
}

.giro__text {
  font-size: var(--groesse-xs);
  line-height: 1.5;
}

.seite__mehr {
  margin: 0;
  font-size: var(--groesse-s);
}

.seite__mehr .handlink {
  color: var(--farbe-lila);
}

/* breit: Formular gleich rechts neben der Überschrift, Überweisung + Quittung links darunter */
@media (min-width: 60rem) {
  .spenden {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
    grid-template-rows: auto 1fr;
    grid-template-areas: 'kopf formular' 'seite formular';
    column-gap: var(--abstand-l);
  }

  .seite {
    max-width: 30rem;
  }
}
</style>
