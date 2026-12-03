// Session des Vereinsheims (Muster aus DPAT `adminSession.ts`).
//
// Mitglieder melden sich mit ihrem EIGENEN Directus-Account an (Benutzername oder E-Mail).
// Access- und Refresh-Token liegen nur in httpOnly-Cookies – im Browser-JS ist nichts davon
// erreichbar. Alles im Vereinsheim läuft mit dem persönlichen Token: Directus prüft die Rechte
// (Policies `Mitglied` / `Vorstand`) und trägt ein, wer etwas angelegt oder geändert hat.
import { isError, type H3Event } from 'h3'
import type { VereinsheimIch } from '#shared/types/vereinsheim'

const AT = 'vh_at' // Access-Token, kurzlebig (~15 min)
const RT = 'vh_rt' // Refresh-Token, holt neue Access-Tokens
const RT_MAX_AGE = 60 * 60 * 24 * 7 // Directus-Standard für Refresh-Tokens

interface DirectusAuth {
  access_token: string
  expires: number // Millisekunden bis zum Ablauf
  refresh_token: string
}

export interface PersonAnfrage {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  query?: Record<string, unknown>
  body?: unknown
  headers?: Record<string, string>
}

const nichtAngemeldet = () => createError({ statusCode: 401, statusMessage: 'Bitte melde dich an.', data: { code: 'login' } })

// secure nur in Produktion – sonst kommt das Cookie über http://localhost nie an
const cookieBasis = () => ({ httpOnly: true, secure: !import.meta.dev, sameSite: 'lax' as const, path: '/' })
// Lesbarer Hinweis „vermutlich angemeldet“ (kein Geheimnis): Damit zeigt die Website z.B. bei
// Dorfanzeiger-Artikeln „Bearbeiten“, ohne für jede*n Besucher*in die Sitzung zu prüfen.
export const HINWEIS_COOKIE = 'vh_angemeldet'
const hinweisBasis = () => ({ ...cookieBasis(), httpOnly: false })

function directusBasis() {
  const { directusUrl } = useRuntimeConfig()
  if (!directusUrl) throw createError({ statusCode: 503, statusMessage: 'Directus ist nicht konfiguriert.' })
  return directusUrl.replace(/\/+$/, '')
}

function speichereTokens(event: H3Event, auth: DirectusAuth) {
  setCookie(event, AT, auth.access_token, { ...cookieBasis(), maxAge: Math.max(60, Math.floor(auth.expires / 1000)) })
  setCookie(event, RT, auth.refresh_token, { ...cookieBasis(), maxAge: RT_MAX_AGE })
  setCookie(event, HINWEIS_COOKIE, '1', { ...hinweisBasis(), maxAge: RT_MAX_AGE })
}

export function loescheTokens(event: H3Event) {
  deleteCookie(event, AT, cookieBasis())
  deleteCookie(event, RT, cookieBasis())
  deleteCookie(event, HINWEIS_COOKIE, hinweisBasis())
}

/** Benutzername → E-Mail (Directus meldet nur per E-Mail an). Mit `@` = schon eine E-Mail. */
export async function loginEmail(eingabe: string): Promise<string | null> {
  if (eingabe.includes('@')) return eingabe.toLowerCase()
  if (!/^[a-z0-9._-]{3,30}$/.test(eingabe)) return null
  const [user] = await directusServer<{ id: string, email: string | null }[]>('/users', { query: { fields: 'id,email', filter: { benutzername: { _eq: eingabe } }, limit: 1 } })
    .catch(() => [])
  if (!user) return null
  if (user.email) return user.email
  // Konto ohne E-Mail: Platzhalter eintragen (Server-Token darf nur leere E-Mails so füllen)
  const email = platzhalterMail(eingabe)
  return directusServer(`/users/${user.id}`, { method: 'PATCH', body: { email } })
    .then(() => email, (e) => {
      console.error('[vereinsheim-login] Platzhalter-E-Mail', eingabe, e?.data ?? e)
      return null
    })
}

/** Anmelden; gibt den frischen Access-Token zurück (die Cookies stehen erst in der Antwort) */
export async function anmelden(event: H3Event, email: string, passwort: string): Promise<string> {
  const res = await $fetch<{ data: DirectusAuth }>(`${directusBasis()}/auth/login`, {
    method: 'POST',
    body: { email, password: passwort, mode: 'json' },
  })
  speichereTokens(event, res.data)
  return res.data.access_token
}

export async function abmelden(event: H3Event) {
  const refresh_token = getCookie(event, RT)
  if (refresh_token) {
    await $fetch(`${directusBasis()}/auth/logout`, { method: 'POST', body: { refresh_token, mode: 'json' } }).catch(() => {})
  }
  loescheTokens(event)
}

// Directus-Refresh-Tokens gelten nur einmal. Laufen zwei Anfragen gleichzeitig mit demselben
// alten Token, bekommt die zweite das Ergebnis der ersten (pro Function-Instanz, kurz gemerkt).
const letzteErneuerungen = new Map<string, { um: number, auth: Promise<DirectusAuth> }>()

function erneuereEinmal(refresh_token: string): Promise<DirectusAuth> {
  const jetzt = Date.now()
  for (const [k, v] of letzteErneuerungen) if (jetzt - v.um > 30_000) letzteErneuerungen.delete(k)
  const treffer = letzteErneuerungen.get(refresh_token)
  if (treffer) return treffer.auth
  const auth = $fetch<{ data: DirectusAuth }>(`${directusBasis()}/auth/refresh`, {
    method: 'POST',
    body: { refresh_token, mode: 'json' },
  }).then(r => r.data)
  letzteErneuerungen.set(refresh_token, { um: jetzt, auth })
  auth.catch(() => letzteErneuerungen.delete(refresh_token))
  return auth
}

async function erneuereTokens(event: H3Event): Promise<string> {
  const refresh_token = getCookie(event, RT)
  if (!refresh_token) throw nichtAngemeldet()
  try {
    const auth = await erneuereEinmal(refresh_token)
    speichereTokens(event, auth)
    return auth.access_token
  }
  catch {
    // Keine Cookies löschen: eine parallele Anfrage könnte gerade frische gesetzt haben
    throw nichtAngemeldet()
  }
}

const istAbgelaufen = (e: unknown) => (e as { status?: number, statusCode?: number })?.status === 401
  || (e as { statusCode?: number })?.statusCode === 401

/** `aufruf` mit dem Token der angemeldeten Person; bei abgelaufenem Token einmal erneuern */
export async function mitSession<T>(event: H3Event, aufruf: (token: string) => Promise<T>): Promise<T> {
  const token = getCookie(event, AT) || await erneuereTokens(event)
  try {
    return await aufruf(token)
  }
  catch (e) {
    if (!istAbgelaufen(e)) throw e
    return await aufruf(await erneuereTokens(event))
  }
}

/** Directus-Fehler für das Vereinsheim verständlich machen */
function alsFehler(e: unknown): never {
  const err = e as { status?: number, data?: { errors?: { message: string, extensions?: { code?: string } }[] } }
  const status = err.status ?? 502
  const meldung = err.data?.errors?.[0]?.message
  if (status === 401) throw nichtAngemeldet()
  if (status === 403) {
    // Directus meldet ein Feld, das es (noch) nicht gibt, ebenfalls als fehlendes Recht
    const feld = meldung?.match(/field "([^"]+)"/)?.[1]
    if (feld) throw createError({ statusCode: 409, statusMessage: `Das Feld „${feld}“ gibt es in Directus noch nicht (oder es fehlt das Recht dafür). Bitte einmal scripts/directus-setup.mjs ausführen.`, data: { code: 'feld_fehlt' } })
    throw createError({ statusCode: 403, statusMessage: 'Dafür fehlen dir die Rechte. Frag im Vorstand nach.', data: { code: 'rechte' } })
  }
  if (status === 404) throw createError({ statusCode: 404, statusMessage: 'Nicht gefunden.', data: { code: 'nicht_gefunden' } })
  console.error('[vereinsheim] Directus:', status, meldung ?? e)
  // Meldungen aus Flows (z.B. max. 4 Kleinanzeigen) und Validierung weitergeben
  throw createError({ statusCode: status >= 400 && status < 500 ? status : 502, statusMessage: meldung ?? 'Das hat gerade nicht geklappt.', data: { code: 'directus' } })
}

/** Directus-Aufruf im Namen der angemeldeten Person; liefert `data` */
export async function directusPerson<T>(event: H3Event, pfad: string, anfrage: PersonAnfrage = {}): Promise<T> {
  const basis = directusBasis()
  const query = Object.fromEntries(Object.entries(anfrage.query ?? {})
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : v]))
  try {
    const antwort = await mitSession(event, token => $fetch<{ data: T } | undefined>(`${basis}${pfad}`, {
      method: anfrage.method ?? 'GET',
      query,
      body: anfrage.body as BodyInit | Record<string, unknown> | undefined,
      headers: { ...anfrage.headers, Authorization: `Bearer ${token}` },
    }))
    return antwort?.data as T
  }
  catch (e) {
    if (isError(e)) throw e // eigener Fehler (z.B. nicht angemeldet), kein Directus-Fehler
    alsFehler(e)
  }
}

/** Wer ist angemeldet? Vorstand = darf `mitglieder` lesen (Policy `Vorstand`). */
export async function ich(event: H3Event): Promise<VereinsheimIch> {
  // fields=* liefert nur die Felder, die die Person lesen darf – so klappt es auch, solange
  // `tour_erledigt_am` noch nicht angelegt ist (directus-setup.mjs), statt mit 403 abzubrechen
  const [user, vorstand, kasse] = await Promise.all([
    directusPerson<Partial<VereinsheimIch>>(event, '/users/me', { query: { fields: '*' } }),
    istVorstand(event),
    istKasse(event),
  ])
  const bankZugang = kasse ? await eigenerBankZugang(event, user).catch(() => null) : null
  return {
    id: user.id ?? '',
    first_name: user.first_name ?? null,
    last_name: user.last_name ?? null,
    email: user.email ?? null,
    benutzername: user.benutzername ?? null,
    avatar: user.avatar ?? null,
    tour_erledigt_am: user.tour_erledigt_am ?? null,
    app_hinweis_am: user.app_hinweis_am ?? null,
    kontoinhaber_in: user.kontoinhaber_in ?? null,
    iban: user.iban ?? null,
    vorstand,
    kasse,
    bank_zugang: bankZugang,
  }
}

/** Nur die Vorstands-Frage (eine Anfrage an Directus statt zwei) */
export function istVorstand(event: H3Event): Promise<boolean> {
  return directusPerson(event, '/items/mitglieder', { query: { limit: 0 } }).then(() => true, () => false)
}

/** Kasse = darf Buchungen lesen (Policy `Kasse`, zusätzlich zur Rolle beim User angehängt) */
export function istKasse(event: H3Event): Promise<boolean> {
  return directusPerson(event, '/items/buchungen', { query: { limit: 0 } }).then(() => true, () => false)
}

/** Für die Middleware: am Anfang einer Vereinsheim-Anfrage einmal erneuern, wenn nur noch das Refresh-Cookie da ist */
export async function erneuereWennNoetig(event: H3Event) {
  if (getCookie(event, AT) || !getCookie(event, RT)) return
  await erneuereTokens(event).catch(() => {})
}
