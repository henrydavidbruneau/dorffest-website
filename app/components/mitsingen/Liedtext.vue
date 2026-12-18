<script setup lang="ts">
// Liedtext in Strophen (Handy und Bühne). Strophen, die schon einmal vorkamen (meist der Refrain),
// sind abgesetzt, damit man beim Singen schneller wiederfindet, wo man ist.
const props = defineProps<{ text: string | null }>()

const teile = computed(() => {
  const gesehen = new Set<string>()
  return strophen(props.text).map((zeilen) => {
    const schluessel = zeilen.join('\n').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
    const wiederholt = gesehen.has(schluessel)
    gesehen.add(schluessel)
    return { zeilen, wiederholt }
  })
})
</script>

<template>
  <div class="liedtext">
    <p v-for="(s, i) in teile" :key="i" class="liedtext__strophe" :class="{ 'liedtext__strophe--wieder': s.wiederholt }">
      <template v-for="(z, j) in s.zeilen" :key="j">
        <span class="liedtext__zeile">{{ z }}</span><br v-if="j < s.zeilen.length - 1">
      </template>
    </p>
    <p v-if="!teile.length" class="liedtext__leer">Zu diesem Lied gibt es keinen Text.</p>
  </div>
</template>

<style scoped>
.liedtext__strophe {
  margin: 0 0 1.1em;
  break-inside: avoid;
}

.liedtext__strophe--wieder {
  padding-left: 0.8em;
  border-left: 0.2em solid var(--liedtext-akzent, var(--farbe-gelb));
}

.liedtext__zeile {
  display: inline-block;
  padding-left: 1em;
  text-indent: -1em;
}

.liedtext__leer {
  opacity: 0.7;
}
</style>
