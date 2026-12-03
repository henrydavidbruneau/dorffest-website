// Welcher Online-Banking-Zugang gibt frei (wessen S-pushTAN-App)? Die Zugänge meldet der Bank-Dienst
// (kasse.bank_zugaenge); die Wahl merkt sich der Browser – meist gibt ja immer dieselbe Person frei.
import type { BankZugang } from '#shared/types/kasse'

const SPEICHER = 'vh-bank-zugang'

export function useBankZugang(zugaenge: MaybeRefOrGetter<BankZugang[] | null | undefined>) {
  const gewaehlt = useState<string>(SPEICHER, () => {
    try {
      return localStorage.getItem(SPEICHER) ?? ''
    }
    catch {
      return ''
    }
  })
  const nutzbar = computed(() => (toValue(zugaenge) ?? []).filter(z => z.eingerichtet))
  /** tatsächlich benutzter Zugang: der gewählte, sonst der erste eingerichtete */
  const aktiv = computed({
    get: () => nutzbar.value.find(z => z.schluessel === gewaehlt.value)?.schluessel ?? nutzbar.value[0]?.schluessel ?? '',
    set: (wert: string) => {
      gewaehlt.value = wert
      try {
        localStorage.setItem(SPEICHER, wert)
      }
      catch { /* privates Fenster o.ä. – dann eben nicht gemerkt */ }
    },
  })
  const optionen = computed(() => Object.fromEntries(nutzbar.value.map(z => [z.schluessel, z.name])))
  const name = (schluessel: string | null | undefined) => (toValue(zugaenge) ?? []).find(z => z.schluessel === schluessel)?.name ?? null
  return { aktiv, optionen, mehrere: computed(() => nutzbar.value.length > 1), name }
}
