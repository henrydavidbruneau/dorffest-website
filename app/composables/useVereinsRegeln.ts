import type { VereinsRegel } from '#shared/utils/kasse'

/**
 * Stichwörter von „Verein allgemein“ (Directus `kasse.regeln_verein`) – gepflegt unter Kasse → Projekte,
 * ausgewertet bei den Kontoumsätzen. Ein gemeinsamer Schlüssel, damit beide Reiter denselben Stand sehen.
 */
export function useVereinsRegeln() {
  return useAsyncData('vh-kasse-regeln-verein', () => vh.einzel<{ regeln_verein: unknown }>('kasse', { fields: 'regeln_verein' })
    .then(k => vereinsRegelnAus(k?.regeln_verein))
    .catch(() => [] as VereinsRegel[]), { server: false, default: () => [] as VereinsRegel[] })
}
