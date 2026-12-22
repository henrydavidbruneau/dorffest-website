// v-mitwachsen: Textfeld so hoch wie sein Inhalt. Neue Browser können das selbst (`field-sizing: content`
// im CSS), ältere iPhones nicht – dort wäre z.B. ein zweizeiliger Titel abgeschnitten.
const beobachter = new WeakMap<HTMLTextAreaElement, ResizeObserver>()

function anpassen(el: HTMLTextAreaElement) {
  if (!el.offsetParent) return // zugeklappt: kommt über den ResizeObserver dran
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
}

export default defineNuxtPlugin((nuxtApp) => {
  const noetig = import.meta.client && !CSS.supports('field-sizing', 'content')

  nuxtApp.vueApp.directive<HTMLTextAreaElement>('mitwachsen', {
    getSSRProps: () => ({}),
    mounted(el) {
      if (!noetig) return
      let breite = 0
      const ro = new ResizeObserver(() => {
        if (el.clientWidth === breite) return
        breite = el.clientWidth
        anpassen(el)
      })
      ro.observe(el)
      beobachter.set(el, ro)
      el.addEventListener('input', () => anpassen(el))
    },
    updated(el) {
      if (noetig) anpassen(el)
    },
    unmounted(el) {
      beobachter.get(el)?.disconnect()
    },
  })
})
