<script setup lang="ts">
// Kleine runde Profilbilder (bzw. Anfangsbuchstaben) der Zuständigen, überlappend
const props = withDefaults(defineProps<{ ids: string[], groesse?: number }>(), { groesse: 28 })
const { person } = usePlanungPersonen()
const leute = computed(() => props.ids.map(id => person(id) ?? { id, first_name: '?', last_name: null, avatar: null }))
const FARBEN = ['#7a2a7e', '#a45c08', '#5b46a8', '#1f7a3a', '#1f5f9a']
const farbe = (id: string) => FARBEN[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % FARBEN.length]
</script>

<template>
  <span class="av" :style="{ '--g': `${groesse}px` }">
    <span v-for="p in leute" :key="p.id" class="av__person" :title="[p.first_name, p.last_name].filter(Boolean).join(' ')" :style="{ background: farbe(p.id) }">
      <img v-if="p.avatar" :src="vh.bild(p.avatar, groesse * 2)" alt="" :width="groesse" :height="groesse">
      <template v-else>{{ (p.first_name || '?').slice(0, 1) }}</template>
      <span class="nur-screenreader">{{ p.first_name }}</span>
    </span>
  </span>
</template>

<style scoped>
.av {
  display: inline-flex;
  align-items: center;
}

.av__person {
  display: inline-grid;
  place-items: center;
  width: var(--g);
  height: var(--g);
  border: 2px solid var(--farbe-weiss);
  border-radius: 50%;
  overflow: hidden;
  color: var(--farbe-weiss);
  font-size: calc(var(--g) * 0.45);
  font-weight: var(--gewicht-text-fett);
  line-height: 1;
}

.av__person + .av__person {
  margin-left: calc(var(--g) * -0.3);
}

.av__person img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
