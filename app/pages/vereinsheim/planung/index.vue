<script setup lang="ts">
// Planung: alle Veranstaltungen in Vorbereitung mit Mini-Wimpelkette, Countdown und „deine offenen“.
// Neue Planung (optional zu einem Termin der Website) bekommt alle Punkte aus Schema F.
import type { Planung, PlanungMaterial, PlanungPunkt } from '#shared/types/planung'

definePageMeta({ layout: 'vereinsheim', middleware: 'vereinsheim' })
useSeoMeta({ title: 'Planung · Vereinsheim', robots: 'noindex, nofollow' })

const { ich } = useVereinsheimIch()
const { fehler } = useVereinsheimMeldung()

const { data, status } = useAsyncData('vh-planungen', async () => {
  const [planungen, punkte, material] = await Promise.all([
    vh.liste<Planung>('planungen', { fields: 'id,status,titel,datum,termin', sort: 'datum,id' }),
    vh.liste<PlanungPunkt>('planung_punkte', { fields: 'id,planung,bereich,art,antwort,erledigt,ausgeblendet,bedingung,vorlage,faellig,tage_vorher,zustaendige.directus_users_id', filter: { planung: { status: { _eq: 'aktiv' } } } }),
    vh.liste<PlanungMaterial>('planung_material', { fields: 'id,planung,bereich,art,status,konditionen,gegenleistung_erledigt', filter: { planung: { status: { _eq: 'aktiv' } } } }),
  ])
  return planungen.map((p) => {
    const eigene = punkte.filter(x => x.planung === p.id)
    const stand = planungStand(eigene, material.filter(m => m.planung === p.id), p.datum)
    const meine = eigene.filter(x => punktSichtbar(x, eigene) && !punktErledigt(x) && ich.value && zustaendigeIds(x).includes(ich.value.id)).length
    return { ...p, stand, meine }
  })
}, { server: false, default: () => [] })

const aktive = computed(() => data.value.filter(p => p.status === 'aktiv'))
const abgeschlossen = computed(() => data.value.filter(p => p.status !== 'aktiv').reverse())

// ---------- neue Planung ----------
const { data: termine } = useAsyncData('vh-planung-termine', () => vh.liste<{ id: number, titel: string, beginn: string | null }>('termine', {
  fields: 'id,titel,beginn', filter: { _or: [{ beginn: { _gte: '$NOW' } }, { beginn: { _null: true } }] }, sort: 'beginn', limit: 40,
}).catch(() => []), { server: false, default: () => [] })
const terminOptionen = computed(() => ({ '': '– ohne Termin –', ...Object.fromEntries(termine.value.map(t => [String(t.id), `${t.titel}${t.beginn ? ` (${datumLang(t.beginn)})` : ''}`])) }))

const neu = reactive({ offen: false, titel: '', datum: '', termin: '' })
const legtAn = ref(false)
watch(() => neu.termin, (id) => {
  const t = termine.value.find(x => String(x.id) === id)
  if (!t) return
  if (!neu.titel.trim()) neu.titel = t.titel
  if (t.beginn) neu.datum = new Date(t.beginn).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
})
async function anlegen() {
  if (!neu.titel.trim()) return fehler({ statusMessage: 'Wie heißt die Veranstaltung?' })
  legtAn.value = true
  try {
    const id = await planungAnlegen({ titel: neu.titel.trim(), datum: neu.datum || null, termin: neu.termin ? Number(neu.termin) : null })
    await navigateTo(`/vereinsheim/planung/${id}`)
  }
  catch (e) {
    fehler(e)
    legtAn.value = false
  }
}
</script>

<template>
  <div class="pu">
    <VereinsheimKopf titel="Gemeinsam" hervorhebung="planen" zusatz="Veranstaltungen planen: Aufgaben verteilen, Fragen klären, Material und Kontakte sammeln.">
      <BasisKnopf v-if="!neu.offen" variante="hell" groesse="klein" @click="neu.offen = true">+ Neue Planung</BasisKnopf>
    </VereinsheimKopf>

    <form v-if="neu.offen" class="vh-karte pu__neu" @submit.prevent="anlegen">
      <h2 class="vh-karte__titel">Neue Veranstaltung planen</h2>
      <div class="pu__felder">
        <BasisFeld v-model="neu.termin" label="Termin auf der Website" name="termin" :optionen="terminOptionen" hinweis="optional – übernimmt Titel und Datum" />
        <BasisFeld v-model="neu.titel" label="Veranstaltung" name="titel" required :maxlength="160" placeholder="z.B. Dorffest 2027" />
        <BasisFeld v-model="neu.datum" label="Datum" name="datum" type="date" hinweis="leer lassen, wenn es noch nicht feststeht" />
      </div>
      <p class="pu__info">Die Planung startet mit dem <strong>Schema F</strong>: Fragen und Aufgaben für Ort, Programm, Material, Deko, Verpflegung, Rechtliches, Presse und Orga. Was nicht passt, blendet ihr einfach aus.</p>
      <div class="pu__knoepfe">
        <BasisKnopf type="submit" groesse="klein" :disabled="legtAn">{{ legtAn ? 'Legt an …' : 'Los geht’s' }}</BasisKnopf>
        <button type="button" class="vh-aktion" @click="neu.offen = false">Abbrechen</button>
      </div>
    </form>

    <p v-if="status === 'pending'" class="vh-leer">Wird geladen …</p>
    <p v-else-if="!aktive.length && !neu.offen" class="vh-karte vh-leer">
      Gerade wird nichts geplant. <button type="button" class="vh-aktion" @click="neu.offen = true">Neue Planung anlegen</button>
    </p>
    <ul v-else class="pu__liste">
      <li v-for="p in aktive" :key="p.id">
        <NuxtLink :to="`/vereinsheim/planung/${p.id}`" class="vh-karte pu__karte">
          <span class="pu__kopf">
            <span class="pu__titel">{{ p.titel }}</span>
            <span class="pu__countdown handschrift">{{ countdownText(p.datum) }}</span>
          </span>
          <VereinsheimPlanungWimpelkette :stand="p.stand" klein class="pu__kette" />
          <span class="pu__meta">
            <span>{{ p.datum ? datumLang(`${p.datum}T12:00:00Z`) : 'Datum offen' }}</span>
            <span>{{ p.stand.erledigt }}/{{ p.stand.gesamt }} erledigt</span>
            <span v-if="p.stand.ueberfaellig" class="pu__rot">{{ p.stand.ueberfaellig }} überfällig</span>
            <span v-if="p.meine" class="pu__meine">{{ p.meine }} für dich</span>
          </span>
        </NuxtLink>
      </li>
    </ul>

    <details v-if="abgeschlossen.length" class="pu__alt">
      <summary>Abgeschlossen ({{ abgeschlossen.length }})</summary>
      <ul>
        <li v-for="p in abgeschlossen" :key="p.id">
          <NuxtLink :to="`/vereinsheim/planung/${p.id}`">{{ p.titel }}</NuxtLink>
          <span v-if="p.datum"> · {{ datumLang(`${p.datum}T12:00:00Z`) }}</span>
        </li>
      </ul>
    </details>
  </div>
</template>

<style scoped>
.pu {
  display: grid;
  gap: var(--abstand-m);
}

.pu > :deep(.vh-kopf) {
  margin-bottom: 0;
}

.pu__felder {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--abstand-s);
}

.pu__info {
  margin: var(--abstand-s) 0;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.pu__knoepfe {
  display: flex;
  gap: 1rem;
  align-items: center;
}

.pu__liste {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
  gap: var(--abstand-m);
  margin: 0;
  padding: 0;
  list-style: none;
}

.pu__karte {
  display: grid;
  gap: var(--abstand-s);
  height: 100%;
  color: inherit;
  text-decoration: none;
  transition: transform var(--dauer-kurz) ease, border-color var(--dauer-kurz) ease;
}

.pu__karte:hover {
  border-color: var(--farbe-flieder);
  transform: translateY(-2px);
}

.pu__kopf {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.25rem 1rem;
}

.pu__titel {
  font-family: var(--schrift-display);
  font-size: var(--groesse-h3);
  line-height: 1.05;
  text-transform: uppercase;
  color: var(--farbe-lila);
}

.pu__countdown {
  font-size: var(--groesse-hand-m);
  color: var(--farbe-orange-text);
}

.pu__kette {
  max-width: 26rem;
}

.pu__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem 0.9rem;
  font-size: var(--groesse-xs);
  color: var(--vh-gedaempft);
}

.pu__rot {
  color: #a1260d;
  font-weight: var(--gewicht-text-mittel);
}

.pu__meine {
  padding: 0 0.5rem;
  border-radius: 999px;
  background: var(--farbe-lila);
  color: var(--farbe-weiss);
}

.pu__alt summary {
  cursor: pointer;
  color: var(--farbe-lila);
  font-weight: var(--gewicht-text-mittel);
}

.pu__alt ul {
  margin: 0.5rem 0 0;
  padding-left: 1.2rem;
  font-size: var(--groesse-xs);
}

@media (prefers-reduced-motion: reduce) {
  .pu__karte {
    transition: none;
  }
}
</style>
