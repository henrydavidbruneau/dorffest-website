<script setup lang="ts">
// Formular für ein Lied der Liederliste (bearbeiten und neu anlegen)
const form = defineModel<{ titel: string, interpret: string, youtube: string, text: string }>({ required: true })
defineProps<{ speichert: boolean }>()
const emit = defineEmits<{ speichern: [], abbrechen: [] }>()

const youtubeFalsch = computed(() => !!form.value.youtube.trim() && !youtubeId(form.value.youtube))
</script>

<template>
  <form class="lf" @submit.prevent="!youtubeFalsch && emit('speichern')">
    <div class="lf__reihe">
      <BasisFeld v-model="form.titel" label="Titel" name="titel" required :maxlength="120" />
      <BasisFeld v-model="form.interpret" label="Interpret*in" name="interpret" :maxlength="120" placeholder="z.B. Bläck Fööss" />
    </div>
    <BasisFeld
      v-model="form.youtube"
      label="YouTube-Video"
      name="youtube"
      type="url"
      :maxlength="255"
      placeholder="https://www.youtube.com/watch?v=…"
      :hinweis="youtubeFalsch ? 'Das sieht nicht nach einem YouTube-Link aus.' : 'Karaoke- oder Lyric-Video: läuft dann auf der Bühne statt des Texts (umschaltbar). Die Handys zeigen immer den Text.'"
    />
    <BasisFeld v-model="form.text" label="Liedtext" name="text" mehrzeilig :zeilen="16" hinweis="Zeilen untereinander, Strophen durch eine Leerzeile getrennt. Was sich wiederholt (Refrain), wird automatisch markiert." />
    <p class="lf__knoepfe">
      <BasisKnopf type="submit" groesse="klein" :disabled="speichert || youtubeFalsch">{{ speichert ? 'Speichert …' : 'Speichern' }}</BasisKnopf>
      <button type="button" class="vh-aktion" @click="emit('abbrechen')">Abbrechen</button>
    </p>
  </form>
</template>

<style scoped>
.lf {
  display: grid;
  gap: var(--abstand-m);
}

.lf__reihe {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--abstand-m);
}

.lf :deep(textarea) {
  font-family: var(--schrift-text);
  line-height: 1.45;
}

.lf__knoepfe {
  display: flex;
  gap: var(--abstand-m);
  align-items: center;
  margin: 0;
}
</style>
