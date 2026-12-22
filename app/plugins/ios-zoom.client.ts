// iPhone/iPad: Safari vergrößert die Seite, sobald man in ein Feld mit Schrift unter 16px tippt – in der
// installierten App bleibt sie danach verschoben. `maximum-scale=1` stellt nur das ab: In Safari kann man
// trotzdem mit zwei Fingern zoomen. Android würde das Zoomen ganz sperren, deshalb nur auf iOS.
export default defineNuxtPlugin(() => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
  if (ios) useHead({ meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1, maximum-scale=1' }] })
})
