<script setup lang="ts">
// Persönlicher Link aus Anmeldebestätigung bzw. Rundmail ({link}):
// mit mehr oder weniger Personen kommen oder ganz austragen.
const props = defineProps<{ id: string, sig: string }>()
const emit = defineEmits<{ erledigt: [] }>()

const { data: stand, error: standFehler } = useFetch<{ personen: number, max: number }>('/api/termine/anpassen/stand', {
  query: { id: props.id, sig: props.sig },
  server: false,
})

const personen = ref(1)
watch(stand, s => (personen.value = s?.personen || 1), { immediate: true })

const sendet = ref(false)
const fehler = ref('')
/** gespeicherte Personenzahl nach dem Absenden (null = noch nicht abgeschickt, 0 = ausgetragen) */
const gespeichert = ref<number | null>(null)

const vorher = computed(() => stand.value?.personen ?? 0)
const max = computed(() => stand.value?.max ?? 0)
const mitPersonen = (n: number) => (n === 1 ? 'allein' : `mit ${n} Personen`)

function aendern(um: number) {
  personen.value = Math.min(max.value, Math.max(1, personen.value + um))
}

async function speichern(neu: number) {
  sendet.value = true
  fehler.value = ''
  try {
    const antwort = await $fetch<{ personen: number }>('/api/termine/anpassen', {
      method: 'POST',
      body: { id: props.id, sig: props.sig, personen: neu },
    })
    gespeichert.value = antwort.personen
    emit('erledigt')
  }
  catch (e) {
    fehler.value = (e as { data?: { statusMessage?: string } }).data?.statusMessage ?? 'Das hat leider nicht geklappt. Probier es gleich noch einmal.'
  }
  finally {
    sendet.value = false
  }
}
</script>

<template>
  <section id="anpassen" class="anpassen" aria-labelledby="anpassen-titel" aria-live="polite">
    <template v-if="gespeichert !== null">
      <h2 id="anpassen-titel" class="anpassen__titel">Erledigt!</h2>
      <p v-if="gespeichert === 0" class="anpassen__text">
        Du bist ausgetragen, deine Plätze sind wieder frei. Schade – vielleicht beim nächsten Mal!
      </p>
      <p v-else class="anpassen__text">
        Danke fürs Bescheidsagen! Du bist jetzt {{ mitPersonen(gespeichert) }} angemeldet.
      </p>
    </template>

    <template v-else-if="standFehler">
      <h2 id="anpassen-titel" class="anpassen__titel">Hoppla</h2>
      <p class="anpassen__text">
        Der Link stimmt leider nicht (mehr). Antworte einfach auf deine Bestätigungsmail, dann kümmern wir uns.
      </p>
    </template>

    <template v-else-if="stand && vorher === 0">
      <h2 id="anpassen-titel" class="anpassen__titel">Schon ausgetragen</h2>
      <p class="anpassen__text">Du bist für diesen Termin nicht mehr angemeldet. Magst du doch kommen? Melde dich einfach neu an.</p>
    </template>

    <form v-else-if="stand" class="anpassen__form" @submit.prevent="speichern(personen)">
      <h2 id="anpassen-titel" class="anpassen__titel">Deine Anmeldung</h2>
      <p class="anpassen__text">
        Du bist <strong>{{ mitPersonen(vorher) }}</strong> angemeldet. Mit wie vielen Personen kommst du?
      </p>

      <div class="anpassen__zeile">
        <div class="zaehler" role="group" aria-label="Personen">
          <button type="button" class="zaehler__knopf" :disabled="personen <= 1" aria-label="Eine Person weniger" @click="aendern(-1)">−</button>
          <output class="zaehler__zahl" aria-live="polite">{{ personen }}</output>
          <button type="button" class="zaehler__knopf" :disabled="personen >= max" aria-label="Eine Person mehr" @click="aendern(1)">+</button>
        </div>
        <BasisKnopf type="submit" groesse="klein" :disabled="sendet || personen === vorher">Speichern</BasisKnopf>
      </div>
      <p v-if="personen >= max && max < 10" class="anpassen__klein">
        {{ max > vorher ? 'Mehr Plätze sind gerade nicht frei.' : 'Mehr Personen gehen gerade leider nicht.' }}
      </p>

      <button type="button" class="anpassen__austragen" :disabled="sendet" @click="speichern(0)">
        Ich kann doch nicht – ganz austragen
      </button>
      <p v-if="fehler" class="anpassen__fehler" role="alert">{{ fehler }}</p>
    </form>

    <p v-else class="anpassen__text">Einen Moment …</p>
  </section>
</template>

<style scoped>
.anpassen {
  --farbe-fokus: var(--farbe-lila);

  margin: var(--abstand-s) 0 0;
  padding: var(--abstand-s) var(--abstand-m);
  border-radius: var(--radius-m, 0.6rem);
  background: var(--farbe-pfirsich);
  color: var(--farbe-lila);
  scroll-margin-top: 6rem;
}

.anpassen__titel {
  margin: 0 0 var(--abstand-3xs);
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  font-size: 1.5rem;
  line-height: 1.1;
  text-transform: uppercase;
}

.anpassen__text {
  margin: 0;
  font-weight: var(--gewicht-text-normal);
}

.anpassen__zeile {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--abstand-s);
  margin-top: var(--abstand-xs);
}

.zaehler {
  display: inline-flex;
  align-items: center;
  border: var(--linie-dicke, 2px) solid var(--farbe-lila);
  border-radius: 999px;
  background: var(--farbe-creme);
}

.zaehler__knopf {
  width: 2.5rem;
  height: 2.5rem;
  border: 0;
  border-radius: 999px;
  background: none;
  color: var(--farbe-lila);
  font-size: 1.4rem;
  line-height: 1;
  cursor: pointer;
}

.zaehler__knopf:disabled {
  opacity: 0.35;
  cursor: default;
}

.zaehler__zahl {
  min-width: 1.5rem;
  font-family: var(--schrift-display);
  font-weight: var(--gewicht-display);
  font-size: 1.4rem;
  text-align: center;
}

.anpassen__klein {
  margin: var(--abstand-2xs) 0 0;
  font-size: 0.875rem;
}

.anpassen__austragen {
  margin-top: var(--abstand-xs);
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 0.875rem;
  text-decoration: underline;
  cursor: pointer;
}

.anpassen__fehler {
  margin: var(--abstand-2xs) 0 0;
  font-weight: var(--gewicht-text-fett);
}
</style>
