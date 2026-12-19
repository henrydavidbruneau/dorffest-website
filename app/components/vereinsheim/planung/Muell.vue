<script setup lang="ts">
// Mülleimer an einer Aufgabe oder Frage im Planungsbrett: fragt nach und löscht den Punkt endgültig.
// Bei Punkten aus Schema F gibt es den Tipp, sie lieber auszublenden.
import type { PlanungPunkt } from '#shared/types/planung'

const props = defineProps<{ punkt: PlanungPunkt }>()
const pl = usePlanungKontext()
const { zeige } = useVereinsheimMeldung()

async function loeschen() {
  const p = props.punkt
  const viel = (pl.kommentarAnzahl.value[p.id] ?? 0) > 0 || !!p.unterpunkte?.length || !!p.links?.length || !!p.dateien?.length
  const hinweis = [
    viel ? 'Kommentare, Unteraufgaben, Links und Dateien gehen mit.' : '',
    p.vorlage ? 'Tipp: Punkte aus dem Schema F lieber ausblenden (unter „Details“) – dann sieht man später, dass sie bewusst weggelassen wurden.' : '',
  ].filter(Boolean).join('\n\n')
  if (!window.confirm(`„${p.titel}“ endgültig löschen?${hinweis ? `\n\n${hinweis}` : ''}`)) return
  await pl.punktLoeschen(p.id)
  zeige('Gelöscht.')
}
</script>

<template>
  <button type="button" class="mu" :aria-label="`„${punkt.titel}“ löschen`" title="Löschen" @click="loeschen">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  </button>
</template>

<style scoped>
.mu {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 1.9rem;
  height: 1.9rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--vh-gedaempft);
  cursor: pointer;
}

.mu svg {
  width: 1.1rem;
  height: 1.1rem;
}

.mu:hover,
.mu:focus-visible {
  background: #fbe7e3;
  color: #a1260d;
}
</style>
