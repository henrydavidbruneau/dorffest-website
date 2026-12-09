<script setup lang="ts">
// Kassenbuch (Kasse): alle Buchungen eines Jahres, Summen je Konto, neue Buchung, Löschen (Fehlbuchungen) oder Stornieren.
import type { KasseBuchung } from '#shared/types/kasse'

const props = defineProps<{ termine: Record<string, string>, mitglieder: Record<string, string>, projekte?: Record<string, string>, aktiveProjekte?: Record<string, string> }>()
const emit = defineEmits<{ geaendert: [] }>()
const { zeige, fehler } = useVereinsheimMeldung()

const jahr = ref(new Date().getFullYear())
const konto = ref<'' | 'bank' | 'bar' | 'ohne'>('')
const suche = ref('')
const projekt = ref('')
const hatProjekte = computed(() => !!props.projekte && Object.keys(props.projekte).length > 0)
const neuOffen = ref(false)

const { data, refresh, status } = useAsyncData('vh-kasse-buchungen', () => vh.liste<KasseBuchung>('buchungen', {
  fields: 'id,belegnummer,datum,betrag,konto,kategorie,bereich,text,gegenpartei,notiz,storniert,storno_von.belegnummer,bank_umsatz,auslage,projekt,termin.titel,user_created.first_name,belege.directus_files_id.id,belege.directus_files_id.filename_download',
  filter: { datum: { _between: [`${jahr.value}-01-01`, `${jahr.value}-12-31`] } },
  sort: '-datum,-belegnummer',
}), { server: false, default: () => [], watch: [jahr] })

const liste = computed(() => {
  const s = suche.value.trim().toLowerCase()
  return data.value.filter(b => (!konto.value || b.konto === konto.value)
    && (!projekt.value || (projekt.value === 'verein' ? !b.projekt : String(b.projekt) === projekt.value))
    && (!s || [b.belegnummer, b.text, b.gegenpartei, KATEGORIEN[b.kategorie]?.text].some(t => t?.toLowerCase().includes(s))))
})
const summe = (filter: (b: KasseBuchung) => boolean) => data.value.filter(filter).reduce((s, b) => s + Number(b.betrag), 0)

/** Löschen geht nicht bei Auslagen, Stornos, Topf-Umbuchungen und im abgeschlossenen Jahr (Server prüft auch) */
const loeschbar = (b: KasseBuchung) => !b.auslage && !b.storniert && !b.storno_von && b.kategorie !== 'topf'
async function loeschen(b: KasseBuchung) {
  if (!window.confirm(`Buchung ${b.belegnummer} („${b.text}“, ${euro(b.betrag)}) endgültig löschen?\n\nDie Belegnummer fehlt dann in der Reihe. Ein zugeordneter Kontoumsatz wird wieder offen.`)) return
  try {
    await $fetch(`/api/vereinsheim/kasse/buchungen/${b.id}/loeschen`, { method: 'POST' })
    zeige(`${b.belegnummer} gelöscht.`)
    await refresh()
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
}

async function stornieren(b: KasseBuchung) {
  const grund = window.prompt(`Buchung ${b.belegnummer} stornieren? Es entsteht eine Gegenbuchung mit heutigem Datum.\n\nKurzer Grund:`)
  if (!grund?.trim()) return
  try {
    const r = await $fetch<{ belegnummer: string }>(`/api/vereinsheim/kasse/buchungen/${b.id}/storno`, { method: 'POST', body: { grund } })
    zeige(`Storniert (Gegenbuchung ${r.belegnummer}).`)
    await refresh()
    emit('geaendert')
  }
  catch (e) {
    fehler(e)
  }
}

async function gebucht() {
  neuOffen.value = false
  await refresh()
  emit('geaendert')
}

defineExpose({ refresh })
const jahre = computed(() => Object.fromEntries(Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i).map(j => [String(j), String(j)])))
</script>

<template>
  <div class="buchungen">
    <div class="buchungen__leiste">
      <BasisFeld :model-value="String(jahr)" label="Jahr" name="jahr" :optionen="jahre" @update:model-value="jahr = Number($event)" />
      <BasisFeld v-model="konto" label="Konto" name="konto" :optionen="{ '': 'alle', ...KONTEN }" />
      <BasisFeld v-if="hatProjekte" v-model="projekt" label="Projekt" name="projekt-filter" :optionen="{ '': 'alle', verein: 'Verein allgemein', ...projekte }" />
      <BasisFeld v-model="suche" label="Suchen" name="suche" placeholder="Text, Belegnr., Kategorie" />
      <BasisKnopf v-if="!neuOffen" @click="neuOffen = true">+ Neue Buchung</BasisKnopf>
    </div>

    <VereinsheimKasseBuchungFormular v-if="neuOffen" :termine="props.termine" :mitglieder="props.mitglieder" :projekte="props.aktiveProjekte" @fertig="gebucht" @abbrechen="neuOffen = false" />

    <div class="vh-karte">
      <dl class="buchungen__summen">
        <div><dt>Einnahmen {{ jahr }}</dt><dd>{{ euro(summe(b => Number(b.betrag) > 0 && KATEGORIEN[b.kategorie]?.art !== 'neutral')) }}</dd></div>
        <div><dt>Ausgaben {{ jahr }}</dt><dd>{{ euro(summe(b => Number(b.betrag) < 0 && KATEGORIEN[b.kategorie]?.art !== 'neutral')) }}</dd></div>
        <div><dt>Bewegung Bank</dt><dd>{{ euro(summe(b => b.konto === 'bank')) }}</dd></div>
        <div><dt>Bewegung Bar</dt><dd>{{ euro(summe(b => b.konto === 'bar')) }}</dd></div>
      </dl>
      <p v-if="status === 'pending' && !data.length">Lädt …</p>
      <p v-else-if="!liste.length" class="buchungen__leer">Keine Buchungen{{ suche || konto ? ' für diese Auswahl' : ` in ${jahr}` }}.</p>
      <div v-else class="buchungen__tabelle-huelle">
        <table class="buchungen__tabelle">
          <thead>
            <tr><th scope="col">Beleg</th><th scope="col">Datum</th><th scope="col">Text</th><th scope="col">Kategorie</th><th scope="col">Konto</th><th scope="col" class="zahl">Betrag</th><th scope="col"><span class="unsichtbar">Aktionen</span></th></tr>
          </thead>
          <tbody>
            <tr v-for="b in liste" :key="b.id" :class="{ 'ist-storniert': b.storniert, 'ist-storno': b.storno_von }">
              <td class="buchungen__nr">{{ b.belegnummer }}</td>
              <td>{{ datumLang(b.datum) }}</td>
              <td>
                {{ b.text }}
                <span v-if="b.gegenpartei" class="klein"> · {{ b.gegenpartei }}</span>
                <span v-if="b.termin" class="klein"> · {{ b.termin.titel }}</span>
                <span v-if="b.projekt" class="klein marke marke--projekt"> {{ projekte?.[String(b.projekt)] ?? 'Projekt' }}</span>
                <span v-if="b.storniert" class="klein marke"> storniert</span>
                <span v-if="!b.belege.some(x => x.directus_files_id) && !b.bank_umsatz && !b.auslage && !b.storno_von && KATEGORIEN[b.kategorie]?.art !== 'neutral'" class="klein marke marke--warn"> ohne Beleg</span>
                <span v-if="b.konto === 'bank' && !b.bank_umsatz && !b.storno_von && !b.storniert" class="klein marke"> nicht abgeglichen</span>
                <br v-if="b.belege.some(x => x.directus_files_id)">
                <a v-for="x in b.belege.filter(y => y.directus_files_id)" :key="x.directus_files_id!.id" :href="vh.datei(x.directus_files_id!.id)" target="_blank" rel="noopener" class="bon">🧾 {{ x.directus_files_id!.filename_download }}</a>
              </td>
              <td class="klein">{{ KATEGORIEN[b.kategorie]?.text ?? b.kategorie }}<br>{{ BEREICHE[b.bereich as keyof typeof BEREICHE] ?? b.bereich }}</td>
              <td class="klein">{{ KONTEN[b.konto] }}</td>
              <td class="zahl" :class="Number(b.betrag) < 0 ? 'minus' : 'plus'">{{ euro(b.betrag) }}</td>
              <td class="buchungen__aktionen">
                <button v-if="loeschbar(b)" type="button" class="buchungen__storno" @click="loeschen(b)">Löschen</button>
                <button v-if="!b.storniert && !b.storno_von" type="button" class="buchungen__storno buchungen__storno--leise" @click="stornieren(b)">Stornieren</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
.buchungen {
  display: flex;
  flex-direction: column;
  gap: var(--abstand-m);
}

.buchungen__leiste {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  align-items: end;
  gap: var(--abstand-s);
}

.buchungen__summen {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: var(--abstand-s);
  margin: 0 0 var(--abstand-m);
}

.buchungen__summen dt {
  font-size: var(--groesse-xs);
}

.buchungen__summen dd {
  margin: 0;
  font-size: var(--groesse-l);
  font-weight: 700;
}

.buchungen__tabelle-huelle {
  overflow-x: auto;
}

.buchungen__tabelle {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--groesse-s);
}

.buchungen__tabelle th {
  padding: 0.4rem 0.5rem;
  border-bottom: 2px solid var(--farbe-schwarz);
  font-size: var(--groesse-xs);
  text-align: left;
}

.buchungen__tabelle td {
  padding: 0.5rem;
  border-bottom: 1px solid var(--vh-rand);
  vertical-align: top;
}

.buchungen__nr {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.zahl {
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.minus {
  color: #a1260d;
}

.plus {
  color: #1f7a3a;
}

.klein {
  font-size: var(--groesse-xs);
}

.marke {
  font-weight: 700;
}

.marke--projekt {
  color: var(--farbe-lila);
}

.marke--warn {
  color: #a1260d;
}

.ist-storniert td,
.ist-storno td {
  color: var(--vh-gedaempft);
}

.ist-storniert td:nth-child(3) {
  text-decoration: line-through;
}

.bon {
  display: inline-block;
  margin: 0.2rem 0.5rem 0 0;
  color: inherit;
  font-size: var(--groesse-xs);
}

.buchungen__storno {
  padding: 0.15rem 0.5rem;
  border: 1px solid var(--vh-rand-stark);
  border-radius: var(--radius-m);
  background: var(--farbe-weiss);
  font: inherit;
  font-size: var(--groesse-xs);
  cursor: pointer;
}

.buchungen__aktionen {
  white-space: nowrap;
}

.buchungen__aktionen button + button {
  margin-left: 0.3rem;
}

.buchungen__storno--leise {
  border-color: transparent;
  background: none;
  text-decoration: underline;
}

.unsichtbar {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

@media (max-width: 760px) {
  .buchungen__leiste {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
