<script setup lang="ts">
// Formular für ein Material (neu oder bearbeiten). Neue Quelle → gleich ins Adressbuch.
import type { PlanungMaterial } from '#shared/types/planung'

const props = defineProps<{ start: PlanungMaterial | null, bereich: PlanungBereich }>()
const emit = defineEmits<{ speichern: [daten: Partial<PlanungMaterial>], abbrechen: [], loeschen: [] }>()

const { ich } = useVereinsheimIch()
const { personen } = usePlanungPersonen()
const { kontakte, anlegen: kontaktAnlegen } = useKontakte()
const { inventar } = useInventar()
const { fehler } = useVereinsheimMeldung()

const m = props.start
const idVon = (w: string | { id: string } | number | { id: number } | null | undefined) => (w && typeof w === 'object' ? w.id : w) ?? ''
const form = reactive({
  was: m?.was ?? '',
  menge: m?.menge ?? '',
  art: (m?.art ?? 'offen') as MaterialArt,
  status: (m?.status ?? 'idee') as MaterialStatus,
  quelle: String(idVon(m?.quelle)),
  inventar: String(idVon(m?.inventar)),
  neueQuelle: '',
  konditionen: m?.konditionen ?? '',
  kosten: m?.kosten === null || m?.kosten === undefined ? '' : String(m.kosten).replace('.', ','),
  zustaendig: String(idVon(m?.zustaendig)),
  notiz: m?.notiz ?? '',
  bereich: (m?.bereich ?? props.bereich) as PlanungBereich,
})
watch(() => form.art, (art) => {
  if (!materialStatusFuer(art).includes(form.status)) form.status = art === 'haben' ? 'da' : 'idee'
})

const BEREICHE_MAT = PLANUNG_BEREICHE.filter(b => MATERIAL_BEREICHE.includes(b.schluessel))
const id = useId()
const sendet = ref(false)

async function absenden() {
  if (!form.was.trim()) return fehler({ statusMessage: 'Was wird gebraucht?' })
  const kosten = form.kosten.trim() ? Number(form.kosten.replace(/\s|€/g, '').replace(',', '.')) : null
  if (kosten !== null && !(kosten >= 0)) return fehler({ statusMessage: 'Die Kosten bitte als Zahl, z.B. 12,50.' })
  sendet.value = true
  let quelle: number | null = form.quelle && form.quelle !== 'neu' ? Number(form.quelle) : null
  if (form.quelle === 'neu' && form.neueQuelle.trim()) {
    try {
      quelle = (await kontaktAnlegen({ name: form.neueQuelle.trim(), gepflegt_von: ich.value?.id ?? null })).id
    }
    catch (e) {
      sendet.value = false
      return fehler(e)
    }
  }
  emit('speichern', {
    was: form.was.trim(), menge: form.menge.trim() || null, art: form.art, status: form.status,
    quelle: form.art === 'haben' || form.art === 'offen' ? null : quelle,
    inventar: form.art === 'haben' && form.inventar ? Number(form.inventar) : null,
    konditionen: (form.art === 'leihen' || form.art === 'mieten') ? form.konditionen.trim() || null : null,
    kosten: form.art === 'haben' || form.art === 'offen' ? null : kosten,
    zustaendig: form.zustaendig || null, notiz: form.notiz.trim() || null, bereich: form.bereich,
  })
}
</script>

<template>
  <form class="mf" @submit.prevent="absenden">
    <div class="mf__reihe">
      <label class="mf__feld mf__feld--breit">
        <span class="vh-label">Was?</span>
        <input v-model="form.was" required maxlength="160" placeholder="z.B. Bierbänke, Lichterkette, Pappteller">
      </label>
      <label class="mf__feld">
        <span class="vh-label">Menge</span>
        <input v-model="form.menge" maxlength="60" placeholder="z.B. 10 Stück">
      </label>
    </div>
    <fieldset class="mf__arten">
      <legend class="vh-label">Woher?</legend>
      <label v-for="a in MATERIAL_ARTEN_WAHL" :key="a.schluessel" class="mf__art">
        <input v-model="form.art" type="radio" :name="`${id}-art`" :value="a.schluessel">
        <span>{{ a.name }}</span>
      </label>
    </fieldset>
    <div class="mf__reihe">
      <label v-if="form.art !== 'offen'" class="mf__feld">
        <span class="vh-label">Stand</span>
        <select v-model="form.status">
          <option v-for="s in materialStatusFuer(form.art)" :key="s" :value="s">{{ materialStatusName(s, form.art) }}</option>
        </select>
      </label>
      <label v-if="form.art === 'haben' && inventar.length" class="mf__feld">
        <span class="vh-label">Aus dem Lager</span>
        <select v-model="form.inventar">
          <option value="">–</option>
          <option v-for="i in inventar" :key="i.id" :value="String(i.id)">{{ i.name }}{{ i.lagerort ? ` (${i.lagerort})` : '' }}</option>
        </select>
      </label>
      <label v-if="form.art !== 'haben' && form.art !== 'offen'" class="mf__feld">
        <span class="vh-label">{{ form.art === 'kaufen' ? 'Wo (Kontakt)' : 'Von wem' }}</span>
        <select v-model="form.quelle">
          <option value="">–</option>
          <option v-for="k in kontakte" :key="k.id" :value="String(k.id)">{{ k.name }}</option>
          <option value="neu">+ Neuer Kontakt …</option>
        </select>
      </label>
      <label v-if="form.quelle === 'neu'" class="mf__feld">
        <span class="vh-label">Name des Kontakts</span>
        <input v-model="form.neueQuelle" maxlength="160" placeholder="z.B. Pfadis Königsdorf">
      </label>
      <label class="mf__feld">
        <span class="vh-label">Wer kümmert sich?</span>
        <select v-model="form.zustaendig">
          <option value="">noch niemand</option>
          <option v-for="p in personen" :key="p.id" :value="p.id">{{ p.first_name }} {{ p.last_name }}</option>
        </select>
      </label>
    </div>
    <div class="mf__reihe">
      <label v-if="form.art === 'leihen' || form.art === 'mieten'" class="mf__feld mf__feld--breit">
        <span class="vh-label">Gegenleistung / Konditionen</span>
        <input v-model="form.konditionen" maxlength="200" placeholder="z.B. 2 Kästen Bier, Abholung bis 18 Uhr">
      </label>
      <label v-if="form.art !== 'haben' && form.art !== 'offen'" class="mf__feld">
        <span class="vh-label">Kosten (€)</span>
        <input v-model="form.kosten" inputmode="decimal" maxlength="12" placeholder="geschätzt">
      </label>
      <label class="mf__feld">
        <span class="vh-label">Bereich</span>
        <select v-model="form.bereich">
          <option v-for="b in BEREICHE_MAT" :key="b.schluessel" :value="b.schluessel">{{ b.name }}</option>
        </select>
      </label>
    </div>
    <label class="mf__feld">
      <span class="vh-label">Notiz</span>
      <input v-model="form.notiz" maxlength="500" placeholder="z.B. steht im Keller vom Gemeindehaus">
    </label>
    <div class="mf__knoepfe">
      <BasisKnopf type="submit" groesse="klein" :disabled="sendet">{{ start ? 'Speichern' : '+ Auf die Liste' }}</BasisKnopf>
      <button type="button" class="vh-aktion" @click="emit('abbrechen')">Abbrechen</button>
      <button v-if="start" type="button" class="vh-aktion vh-aktion--gefahr mf__weg" @click="emit('loeschen')">Löschen</button>
    </div>
  </form>
</template>

<style scoped>
.mf {
  display: grid;
  gap: 0.75rem;
  padding: var(--abstand-s);
  border: 1.5px solid var(--farbe-flieder);
  border-radius: var(--vh-radius);
  background: var(--farbe-weiss);
}

.mf__reihe {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0.75rem;
}

.mf__feld {
  display: grid;
  gap: 0.3rem;
}

.mf__feld--breit {
  grid-column: span 2;
}

@media (max-width: 30rem) {
  .mf__feld--breit {
    grid-column: auto;
  }
}

.mf input,
.mf select {
  width: 100%;
  min-height: 2.5rem;
  padding: 0.4rem 0.6rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 0.6rem;
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-s);
}

.mf input[type='radio'] {
  width: auto;
  min-height: 0;
}

.mf input:focus,
.mf select:focus {
  border-color: var(--farbe-lila);
  outline: none;
  box-shadow: 0 0 0 3px rgb(122 42 126 / 0.18);
}

.mf__arten {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.mf__arten legend {
  margin-bottom: 0.3rem;
}

.mf__art {
  position: relative;
}

.mf__art input {
  position: absolute;
  opacity: 0;
}

.mf__art span {
  display: inline-block;
  padding: 0.35rem 0.85rem;
  border: 1.5px solid var(--vh-rand-stark);
  border-radius: 999px;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.mf__art input:checked + span {
  border-color: var(--farbe-lila);
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.mf__art input:focus-visible + span {
  outline: 2px solid var(--farbe-fokus);
  outline-offset: 2px;
}

.mf__knoepfe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
}

.mf__weg {
  margin-left: auto;
}
</style>
