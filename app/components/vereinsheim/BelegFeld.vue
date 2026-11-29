<script setup lang="ts">
// Belege (Kassenbon, Rechnung) auswählen: am Handy direkt die Kamera öffnen („Foto machen“) oder
// Fotos/PDFs aus der Galerie bzw. vom Rechner wählen. Fotos bekommen eine kleine Vorschau.
// Hochgeladen wird erst beim Absenden (belegeHochladen in app/utils/beleg.ts).
const dateien = defineModel<File[]>({ default: () => [] })
const props = withDefaults(defineProps<{ label?: string, max?: number, hinweis?: string }>(), { label: 'Belege', max: 6, hinweis: 'Foto oder PDF' })

const id = useId()
// Kamera-Knopf nur, wo es eine Kamera zum Draufhalten gibt (Handy/Tablet); am Rechner reicht „Datei wählen“
const handy = ref(false)
onMounted(() => {
  handy.value = window.matchMedia('(pointer: coarse)').matches
})

const vorschauen = ref<Map<File, string>>(new Map())
watch(dateien, (neu) => {
  for (const [datei, url] of vorschauen.value) {
    if (!neu.includes(datei)) {
      URL.revokeObjectURL(url)
      vorschauen.value.delete(datei)
    }
  }
  for (const datei of neu) {
    if (datei.type.startsWith('image/') && !vorschauen.value.has(datei)) vorschauen.value.set(datei, URL.createObjectURL(datei))
  }
}, { immediate: true, deep: false })
onBeforeUnmount(() => {
  for (const url of vorschauen.value.values()) URL.revokeObjectURL(url)
})

function gewaehlt(e: Event) {
  const feld = e.target as HTMLInputElement
  dateien.value = [...dateien.value, ...(feld.files ?? [])].slice(0, props.max)
  feld.value = '' // dasselbe Foto nochmal wählen können
}

function weg(i: number) {
  dateien.value = dateien.value.filter((_, n) => n !== i)
}
</script>

<template>
  <fieldset class="beleg">
    <legend class="beleg__label">{{ label }} <span class="beleg__hinweis">({{ hinweis }}, bis zu {{ max }})</span></legend>
    <ul v-if="dateien.length" class="beleg__liste">
      <li v-for="(d, i) in dateien" :key="`${i}-${d.name}-${d.size}`" class="beleg__eintrag">
        <img v-if="vorschauen.get(d)" :src="vorschauen.get(d)" alt="" class="beleg__vorschau">
        <span v-else class="beleg__vorschau beleg__vorschau--datei" aria-hidden="true">PDF</span>
        <span class="beleg__name">{{ d.name }}</span>
        <button type="button" class="beleg__weg" :aria-label="`${d.name} entfernen`" @click="weg(i)">×</button>
      </li>
    </ul>
    <div v-if="dateien.length < max" class="beleg__knoepfe">
      <label v-if="handy" :for="`${id}-kamera`" class="beleg__knopf beleg__knopf--kamera">
        <span aria-hidden="true">📷</span> Foto machen
      </label>
      <input :id="`${id}-kamera`" type="file" accept="image/*" capture="environment" class="beleg__datei" @change="gewaehlt">
      <label :for="`${id}-datei`" class="beleg__knopf">
        <span aria-hidden="true">📎</span> {{ handy ? 'Aus Galerie / Dateien' : 'Datei wählen' }}
      </label>
      <input :id="`${id}-datei`" type="file" accept="image/*,application/pdf" multiple class="beleg__datei" @change="gewaehlt">
    </div>
  </fieldset>
</template>

<style scoped>
.beleg {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-2xs);
  margin: 0;
  padding: 0;
  border: 0;
}

.beleg__label {
  margin-bottom: var(--abstand-2xs);
  padding: 0;
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  text-transform: uppercase;
}

.beleg__hinweis {
  font-family: var(--schrift-text, inherit);
  font-size: var(--groesse-xs);
  font-weight: 400;
  text-transform: none;
}

.beleg__liste {
  display: flex;
  flex-wrap: wrap;
  gap: var(--abstand-xs, 0.5rem);
  margin: 0;
  padding: 0;
  list-style: none;
}

.beleg__eintrag {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  max-width: 100%;
  padding: 0.3rem 0.3rem 0.3rem 0.3rem;
  border: 1px solid var(--vh-rand);
  border-radius: var(--radius-m);
  background: var(--farbe-weiss);
}

.beleg__vorschau {
  width: 3rem;
  height: 3rem;
  border-radius: calc(var(--radius-m) / 2);
  object-fit: cover;
}

.beleg__vorschau--datei {
  display: grid;
  place-items: center;
  background: var(--farbe-pfirsich);
  font-size: var(--groesse-xs);
  font-weight: 700;
}

.beleg__name {
  overflow: hidden;
  max-width: 12rem;
  font-size: var(--groesse-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.beleg__weg {
  padding: 0.2rem 0.5rem;
  border: 0;
  background: none;
  font: inherit;
  font-size: 1.3em;
  line-height: 1;
  cursor: pointer;
}

.beleg__knoepfe {
  display: flex;
  flex-wrap: wrap;
  gap: var(--abstand-2xs) var(--abstand-s);
}

.beleg__knopf {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.55rem 1rem;
  border: 1.5px dashed var(--farbe-schwarz);
  border-radius: var(--radius-m);
  background: var(--farbe-weiss);
  cursor: pointer;
}

.beleg__knopf--kamera {
  border-style: solid;
  background: var(--farbe-gelb);
  font-weight: 700;
}

.beleg__datei {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

.beleg__datei:focus-visible + .beleg__knopf {
  outline: 2px solid var(--farbe-lila);
  outline-offset: 2px;
}
</style>
