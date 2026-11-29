<script setup lang="ts">
// GiroCode (EPC-QR): Mit der Banking-App scannen (Sparkasse: „Scan2Bank“/Fotoüberweisung) –
// Empfänger, IBAN, Betrag und Verwendungszweck sind dann ausgefüllt.
import QRCode from 'qrcode'

const props = defineProps<{ name: string, iban: string, betrag: number, zweck: string }>()
const bild = ref<string | null>(null)

watchEffect(async () => {
  bild.value = await QRCode.toDataURL(girocode(props), { errorCorrectionLevel: 'M', margin: 2, width: 240 }).catch(() => null)
})
</script>

<template>
  <figure class="giro">
    <img v-if="bild" :src="bild" alt="GiroCode für die Überweisung" width="200" height="200" class="giro__qr">
    <figcaption class="giro__text">
      Mit der Banking-App scannen.<br>
      <strong>{{ name }}</strong><br>
      {{ ibanLesbar(iban) }}<br>
      {{ euro(betrag) }} · „{{ zweck }}“
    </figcaption>
  </figure>
</template>

<style scoped>
.giro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-s);
  margin: 0;
}

.giro__qr {
  width: 200px;
  height: 200px;
  border: 1px solid var(--vh-rand);
  border-radius: var(--radius-m);
  background: #fff;
  image-rendering: pixelated;
}

.giro__text {
  font-size: var(--groesse-xs);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
</style>
