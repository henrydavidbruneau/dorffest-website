# Königsdorf rückt zusammen – Website (Relaunch)

Webseite des Vereins **„Königsdorf rückt zusammen e.V."**: Nachbar*innen, die Feste,
Treffpunkte und Hilfe im Dorf organisieren.

- **Ton:** herzlich, nahbar, ein bisschen verschmitzt; demokratisch und klar gegen
  Rassismus und Ausgrenzung.
- **Sprache:** nur Deutsch, gegendert mit Sternchen („Nachbar*innen"), wie im Design.
- **Bei Unklarheiten fragen, nicht raten.**

## Branches & Deployment

- Seit 05.12.2026 wird auf **`main`** gearbeitet (Bruno: direkt dorthin pushen, keine PRs
  nötig). `relaunch` ist darin aufgegangen und wird nicht mehr weitergeführt.
- Netlify baut `main` als Produktion (`netlify.toml`). Die Domain zeigt noch auf die alte
  Vue-CLI-Seite im Branch `gh-pages` (GitHub Pages), bis Bruno umstellt. `gh-pages` nicht anfassen.
- Assets der alten Seite liegen in der Git-History (letzter Stand der alten Seite: Commit
  `9ba1447`, also `git show 9ba1447:src/assets/…`), weitere Rohdateien unter `../Assets/`.

## Architektur

- **Nuxt 4** (`app/`-Verzeichnis), **SSR auf Netlify** (`nitro.preset: 'netlify'`).
- Module: `@nuxt/fonts` (Schriften lokal), `@nuxt/image` (Fotos als WebP), `@nuxt/eslint`.
- **Directus** (self-hosted, siehe `DIRECTUS.md`) für alles Dynamische – angebunden über `server/utils/*`.
- **Kein** Nuxt Content, **kein** Nuxt Studio, **kein** i18n.
- **Brevo** (Mails, `server/utils/mail.ts`; schlichtes HTML aus `shared/utils/mailHtml.ts` (seit 21.12.2026, Vorbild Campact): weißer Grund, Logo klein oben links + Rubrik grau rechts über feiner Linie, Systemschrift, Anrede normal, lila Knopf über die volle Breite, Kontakt/Impressum klein und grau; Syntax: `# Überschrift ==Hervorhebung==`, `## …`, `**fett**`, `[Knopf](url)` allein im Absatz, `![Bild](/bilder/… "Unterschrift")`, `- Liste`, `---`; Logo aus `public/mail/` (CORS über routeRules) von `mailBasis` = `https://<SITE_NAME>.netlify.app` (überschreibbar mit `NUXT_MAIL_BASIS`); Absender „Königsdorf rückt zusammen“) und **Cloudflare Turnstile** (Bot-Schutz, `<BasisTurnstile>`);
  ohne Schlüssel nur Log bzw. keine Prüfung.
- `.env` ist gitignored (`.env.example` zeigt die Variablen). Tokens nur serverseitig
  über `useRuntimeConfig()`, nie im Frontend.
- npm braucht `legacy-peer-deps=true` (steht in `.npmrc`), sonst bricht `npm install`
  mit dem Arborist-Fehler „edgesOut" ab.

### Ordner

```
app/
  assets/css/tokens.css   Design-Tokens (Farben, Schriften, Abstände, Radien, Schatten)
  assets/css/base.css     Reset, Fokus, reduced motion
  components/basis/       Basis-Komponenten (<BasisKnopf>, <BasisNotizzettel>, …)
  components/layout/      Kopf + Fuß
  components/start/       Sektionen der Startseite (<StartHero>, …); je Seite ein Ordner
  composables/            useTermine(), useDorfanzeiger(), …
  layouts/default.vue     Nav + Footer
  pages/                  Seiten
  texte.ts                längere Texte, die im Code gepflegt werden
shared/types/             Interfaces = spätere Directus-Collections
server/api/               Server-Routen (GET + POST)
server/routes/bilder/     Bild-Route: Directus-Dateien über den Server-Token
server/utils/             Directus-Zugriff (directus.ts), Lesen je Typ, Formular-Helfer, Mail
public/illustrationen/    Illustrationen (SVG)
public/fotos/             Fotos (WebP, über <NuxtImg>)
scripts/                  directus-setup.mjs (Schema/Rechte), directus-seed.mjs (Startinhalte)
```

### Inhalte: wo was liegt

**Faustregel:** Ändert es sich oft oder befüllen es andere? → Directus. Sonst → Code.

- **Im Code:** Nav, Footer, Buttons, Startseiten-Texte, „Was wir tun", Über uns,
  Leitbild, alles Strukturelle. Längere Texte gesammelt in **`app/texte.ts`** (nicht
  über Komponenten verstreut). `texte.ts` wird nicht auto-importiert:
  `import { texte } from '~/texte'`.
- **Später aus Directus (jetzt Platzhalter):** `termine`, `dorfanzeiger` (Artikel),
  `kleinanzeigen` (gesucht/biete/gefunden), `faq`, `stimmen` (Zitate „Stimmen aus dem
  Verein"), `formulare` + `einreichungen`,
  `abstimmungen` + `optionen` + `stimmen`, `newsletter`, evtl. `mitgliedsantraege`.

### Datenschicht (Directus nur an einer Stelle)

1. **Typen:** pro Datentyp ein Interface in `shared/types/`, benannt und aufgebaut wie die
   Directus-Collection (Feldnamen `snake_case`, `status`, `slug`, `date_created` …).
2. **Server-Routen** unter `server/api/…` sind dünn; Lesen + Mapping in `server/utils/<typ>.ts`
   über `directusServer()` (Server-Token, selbst auf `published` filtern).
3. **Composables** (`useTermine()`, `useDorfanzeiger()`, `useKleinanzeigen()`,
   `useFaq()` …) rufen nur die Server-Routen auf (`useFetch('/api/…')`).
4. **Seiten kennen nur Composables**, nie Server-Daten oder Directus direkt.
5. **Formulare** haben eine **POST-Route**: Rate-Limit → Honeypot → Validierung → Turnstile →
   Directus → Mail (Details in `DIRECTUS.md` → „Website-Anbindung“).
6. **Bilder** aus Directus sind Datei-IDs: `<NuxtImg :src="id" :provider="bildAnbieter(id)">`
   → `/bilder/:id`. Lokale Bilder (`/fotos/…`) wie bisher.
7. **Inhalte** pflegt der Verein in Directus (bald im Vereinsheim); Startinhalte kamen aus
   `scripts/directus-seed/inhalte.json`.

## Vorbild: DPAT („Don't Post About This")

Gleiche Architektur, fertig an Directus angebunden. Lokal unter
`/Users/brunobalscheit/Documents/Projects/WirSindRaus/dont-post-about-this`.
Dort **Muster** abschauen, **nicht das Design** (und nicht Nuxt Content/i18n, das nutzt
DPAT, wir nicht). **Am DPAT-Repo nichts ändern, nur lesen.**

- `server/api/*` + `server/utils/*`: Server-Routen, Directus-Zugriff, Fehlerbehandlung.
  Muster: Lesen + Mapping in `server/utils/<typ>.ts`, Route ist dünn;
  `directusServer()` mit Server-Token aus `useRuntimeConfig()`; selbst auf
  `status = published` filtern.
- POST-Routen (z.B. `newsletter.post.ts`): Rate-Limit → Honeypot → Turnstile →
  Validierung; Fehler als `createError({ statusCode, statusMessage, data: { code } })`;
  Newsletter antwortet immer `{ ok: true }` (keine Auskunft, wer eingetragen ist).
- `server/api/admin/*` + `server/utils/adminSession.ts`: Login mit httpOnly-Cookies
- `app/pages/admin/*`: Admin-Oberfläche (bei uns `/vereinsheim`)
- `scripts/directus-setup.mjs` + `DIRECTUS.md`: Collections/Rechte anlegen
- Newsletter mit Bestätigungslink (Double-Opt-in über Brevo), öffentliche Einreichung
  mit Status `eingereicht`

## Seiten

Nav: Startseite · Termine · Neuigkeiten · Über uns · [Button „Mitmachen"]

| Route | Quelle | Inhalt |
|---|---|---|
| `/` | Design S. 1 | Hero („Königsdorf rückt zusammen", Buttons Infochannel + „Was wir tun") · „Was wir tun" (4 nummerierte Zeilen mit Notizzetteln) · „Was kommt" (lila, Termin-Zettel, Text, Newsletter-Box „Neue Termine ins Postfach") · „Was bisher geschah" (Dorfanzeiger-Teaser, 3 Artikel) · „Nimm dir einen!" (Abreißzettel „Gesucht: Du!") · „Fragen?" (FAQ-Akkordeon + Notizzettel) · „Bis bald im Dorf!" (Newsletter) · Footer |
| `/ueber-uns` | Design S. 2 | Hero „Königsdorf gemeinsam gestalten", Bildreihe, Text, Leitbild-Block, „Stimmen aus dem Verein" (Polaroid + Zitat + Avatar-Auswahl), „Deine Ideen. Neue Begegnungen.", „Hier fehlt noch dein Name" (Mitgliedsausweis, Name live tippen, „Antrag starten") |
| `/dorfanzeiger` | Design S. 3 | „Neuigkeiten": Zeitungslayout auf lila Grund: Masthead, Ressort-Filter (Alle · Feste · Verein · Dorffunk · Rezepte · Feuilleton · Porträts), **keine Ausgaben** (seit 19.10.2026): neuester Artikel groß, Terminkalender-Kasten, darunter weitere Artikel in der Seitenspalte, bis sie neben dem Hauptartikel voll ist (`spalteFuellen()`), Link „Alle Artikel im Archiv“, 3er-Reihe mit den drei Artikeln davor, „Fünf Fragen an …", Kleinanzeigen, „Mach mit!"-Box, Leserbriefe zum Anpinnen, Newsletter-Zettel |
| `/dorfanzeiger/[slug]` | `Dorfanzeiger Beitrag.pdf` (von Bruno, 17.10.2026) | Kopfzeile, Titelei, Autor*in/Datum/Lesezeit, Bild, Markdown-Text mit Initialen, Zitatkasten, Aufruf-Kasten, Weitersagen, Mehr aus dem Dorfanzeiger |
| `/dorfanzeiger/archiv` | Brunos Wunsch (19.10.2026) | Alle Artikel nach Monat gruppiert (Datum · Ressort · Titel · Vorspann · kleines Bild), Ressort-Filter über denselben Zeitungskopf |
| `/termine/[slug]` | „Plakat“-Aufbau (von Bruno gewählt) | Lila Kopfband (Nav im lila Farbschema): Titel, Datumszettel, Wann/Wo, Anmelden + „Zum Kalender hinzufügen“ (Menü: Google · Outlook · Apple/.ics, Links aus `shared/utils/kalender.ts`), Bild als Polaroid (sonst Illustration), runder **Sticker** (Störer) → springt zum **Anmeldezettel** unter der Beschreibung. Anmeldung (`anmeldung_aktiv`) und „Was bringst du mit?“ (`mitbringen_position`: `aus` · `seite_1` = mit auf dem Anmeldezettel · `seite_2` = zweite Seite vor dem Absenden; eigene Frage statt „Was bringst du mit?“ über `mitbringen_frage`, z.B. „Welche Songs sollen wir singen?“) sind unabhängig; ohne Anmeldung ist der Zettel nur die Mitbring-Liste (`/beitrag`), ohne beides gibt es weder Zettel noch Sticker. Persönlicher Link aus Bestätigungsmail bzw. Rundmail (Platzhalter `{link}`) → eigene Seite `/meine-anmeldung` (Layout `schlicht`): Personenzahl ändern (mehr nur bei freien Plätzen) oder austragen; doppelte Anmeldung mit derselben Adresse → „Stattdessen Personenzahl anpassen?“ mit Link per Mail (DIRECTUS.md → „Anmeldung anpassen/austragen“). `/termine` → `/#was-kommt`. Startseite: Countdown-Band („in 29 Tagen: …“, Nextup) mit dem im Vereinsheim per Stern gewählten Termin (`im_fokus`, höchstens einer), sonst dem nächsten. **Regelmäßige Termine** (`wiederholung`, `shared/utils/wiederholung.ts`): ein Termin, die Website zeigt immer das nächste Datum + „jeden ersten Montag im Monat“, `.ics` mit RRULE, Plätze zählen je Runde (Anmeldungen seit dem letzten Treffen; Vereinsheim zeigt sie je Treffen, Rundmail nur an die gewählte Runde). „Monatlich am 31.“ = in kürzeren Monaten der Monatsletzte. **Wunschliste** (`wunschliste_aktiv`, z.B. Songwünsche bei „Königsdorf singt zusammen“): `<TerminWunschliste>` unter der Beschreibung, Knopf „Mitbestimmen“ im Kopfband; ohne Anmeldung Wunsch eintragen (höchstens 3 je Browser und Termin, `WUENSCHE_PRO_PERSON`) + mit ▲ abstimmen (eine Stimme je Wunsch und Browser, Cookie `wunsch_kennung`), meiste Stimmen oben; Moderation unter `/vereinsheim/termine/:id/wuensche`, neuer Wunsch → Push an alle Vereinsheim-Geräte (DIRECTUS.md → `wuensche`). |
| `/satzung`, `/impressum`, `/datenschutz` | Texte in `app/inhalte/*.md` | Textseiten über `<BasisTextseite>` (Markdown). Keine Kontaktseite: „Kontakt“ im Fuß ist ein Mail-Link. Datenschutz (Stand Dezember 2026) nennt Netlify, Hetzner/Directus, Turnstile, Brevo, IONOS, Zeffy – bei neuen Diensten ergänzen. |
| `/mitmachen` | von Bruno beschrieben | Intro (offene Gruppe, Plenum + Orga-WhatsApp nur für Mitglieder), 4 Wege, **Plenum** groß mit Erinnerungs-Anmeldung (`/api/plenum-erinnerung`), Dorffest-2027-Aufruf (07.09.2027) mit Ideen-Formular (`/api/vorschlaege`), **Ideenwand** „Was fehlt dir in Königsdorf?“ (`/api/ideen`), Kontakt-Mail |
| `/mitglied-werden` | von Bruno beschrieben | Fördermitglied (Standard; 3/5/10 € im Monat oder eigener Betrag ab 3 €) oder reguläres Mitglied (24 €+ / ermäßigt 12 € im Jahr; Voraussetzung: mind. einmal beim Plenum, wird abgefragt). Beiträge zentral in `shared/utils/mitgliedschaft.ts`. POST `/api/mitgliedsantrag`. Name kommt aus dem Ausweis (`?name=`). |
| `/spenden` | Brunos Wunsch (19.12.2026) | Spendenformular von Zeffy (Kampagne des Vereins, URL in `app/navigation.ts` → `links.zeffySpende`), lädt sofort (kein Klick davor), als iframe über `<SpendenZeffy>` – ohne Zeffys Einbett-Skript, Höhe über deren postMessage (`zeffy-embed:resized`). Daneben Überweisung mit IBAN + GiroCode ohne Betrag und Hinweis Spendenquittung (gemeinnützig). Zeffy zahlt monatlich gesammelt aus (zusammen mit der DPAT-Kampagne) → in der Kasse von Hand auf Verein/DPAT-Topf aufteilen, „Zeffy“ ist kein automatisches DPAT-Stichwort mehr. `?amount=…` füllt bei Zeffy den Betrag vor (nicht dokumentiert), den Rhythmus nicht. |
| `/auslage/[schluessel]` | Brunos Wunsch (21.12.2026, wie bei DPAT) | **Auslagen-Link** für einen Termin (Layout `schlicht`, `noindex`, `no-referrer`): Auslagen oder Rechnungen (Formular fragt) einreichen, auch **ohne Konto** (Name + Mail, Turnstile, Stand nur im eigenen Browser über Geräte-Codes, Bescheid per Mail); Hinweis „Melde dich an“ → mit Konto vorausgefüllt und in der eigenen Kasse. Formular = `<VereinsheimKasseAuslageFormular :link>`. Auslagen hängen am Termin (+ ggf. Projekt) und am Link. Links erstellt jedes Mitglied unter Termine → ⋯ → Auslagen-Link (DIRECTUS.md → „Auslagen-Links“). |
| `/gastbeitrag/[schluessel]` | von Bruno beschrieben | Privater Link für externe Gastbeiträge (Layout `schlicht`: keine Navigation, nur „zur Startseite“; `noindex`, `no-referrer`). Text, Rubrik, optional Foto (im Browser verkleinert) → POST multipart `/api/gastbeitrag/:schluessel`. Landet im Vereinsheim, ein Mitglied nimmt an/lehnt ab (siehe `DIRECTUS.md`). Links erstellt das Vereinsheim (Dorfanzeiger → Gastbeiträge). |
| `/vereinsheim` | von Bruno gewünscht: „gemütliches Vereinsheim“ | Admin-Bereich (nur im Browser, `ssr: false`), Look wie die Website: lila Kopf mit Navigation (Dashboard · Termine (mit Planung) · Dorfanzeiger · Kasse · Post · „Diverses“ ▾ mit Ideensammlung, Kontakte, Lager, Verteiler, Über uns, Mitglieder), Creme-Grund (Layout `vereinsheim`; `vollbreit` für Dashboard/Dorfanzeiger). Jede Unterseite beginnt mit einem lila Seitenkopf (`<VereinsheimKopf>`, Titel optional mit Hervorhebung). Arbeitsflächen bewusst ruhig: weiße Karten (`.vh-karte`), durchgezogene helle Rahmen, Beschriftungen in Poppins, **Reenie Beanie nur als Deko** (Dashboard-Gruß, Schriftzug „Vereinsheim“), nicht bei Funktionen. `/vereinsheim/tuer` Login (schlichte Karte auf Lila, Benutzername oder E-Mail) · „Tschüss“ führt zur Website (bleibt angemeldet; Abmelden nur unter Mein Profil; Sitzung endet 7 Tage nach dem letzten Besuch); angemeldet zeigt die Website bei Dorfanzeiger-Artikeln unten rechts schwebend „Bearbeiten“ (lesbarer Hinweis-Cookie `vh_angemeldet`, gesetzt/gelöscht mit den Tokens) · Profil-Knopf (rundes Profilbild bzw. Symbol + Vorname) links neben „Tschüss“ → Mein Profil (Name, Profilbild, Passwort, Tour wiederholen, Abmelden) · **Tour** (`<VereinsheimTour>`, Schritte in `useVereinsheimTour.ts`, Ziele per `data-tour`): auf dem Dashboard vorgeschlagen, bis gemacht oder abgelehnt („Später“ nur für die Sitzung), gemerkt in `directus_users.tour_erledigt_am`; danach (gemacht, beendet, abgelehnt oder „Später“ – und für alle, die sie schon hinter sich haben) einmalig das Popup **„Das Vereinsheim aufs Handy“** (`useVereinsheimApp()`, `<VereinsheimAppAnleitung>`: Android/Chrome echter Installieren-Knopf über `beforeinstallprompt` (Plugin `installieren.client.ts`), iPhone-Anleitung Teilen → Zum Home-Bildschirm, am Rechner „öffne … am Handy“); nach jedem Klick Hinweis „findest du in deinem Profil“, gemerkt in `directus_users.app_hinweis_am`; in Mein Profil dauerhaft als Karte „Vereinsheim aufs Handy“ · Dashboard nach Brunos Entwurf (Gruß-Spruch, Post für den Vorstand (Klick öffnet die Mail direkt im Postfach) bzw. eigene Kassen-Einreichungen, Icon-Kacheln) · Fuß auf jeder Seite (`<VereinsheimFuss>`: „Wir sehen uns im Plenum!“ + Link zur Website) · Termine (Liste nach Monat mit Kalenderblatt, Ort und Anmeldestand; Anmeldungen als Strichliste, CSV, Druck (auch „Gästeliste“: Name, „+x“, ein Kästchen je Person), Rundmail; **Einlass (iPad)** `/vereinsheim/termine/:id/einlass`: Suche, je Anmeldung antippen, wie viele gekommen sind (`erschienen`), Stapel „Frei für den Nacheinlass“ (nie vergebene + nicht erschienene Plätze) mit „Platz vergeben −1“ (`nacheinlass`), „Einlass schließen“ setzt Offene auf 0, mehrere Geräte gleichen sich alle 5 s ab; „Nachricht an uns“ gibt es im Anmeldeformular nicht mehr; **Rundmail an Vereine** über ⋯ je Termin (`/vereinsheim/termine/:id/verteiler`, an alle aktiven Einträge im Verteiler Zivilgesellschaft, gepflegt unter Diverses → Verteiler, DIRECTUS.md → `verteiler`); Bestätigungsmail mit „Zum Kalender hinzufügen“ (Google · Outlook · Apple/.ics als Knopfreihe) und signiertem Austragen-Link `/api/termine/austragen`; zweite Box „Rundbrief (Newsletter)“ → Bestätigungsknopf in derselben Mail) · Dorfanzeiger im Zeitungslook (Redaktionstisch: alle Artikel neueste zuerst, Kleinanzeigen, Leserbriefe, Gastbeitrag-Links + Posteingang; Artikel-Vorschau über `<ZeitungArtikel>`) · Ideensammlung (Vorschläge, Ideenwand) · **Plenum-Erinnerungen** (`plenum_erinnerungen`, Termin mit Adresse `plenum…`): stehen in der Anmeldeliste des Treffens, vor dem sie sich eingetragen haben (jedes Plenum eine neue Liste, ist für neue Leute; ältere „jedes Plenum“-Abos nur als Zahl), „Mail an alle“ erreicht die der Runde auch (mit Abmelde-Link); die Erinnerung selbst geht automatisch 3 Tage vorher raus (Netlify Scheduled Function `netlify/functions/plenum-erinnerung.mjs` → `/api/plenum-erinnerung/automatisch`, Schlüssel `NUXT_LINK_SECRET`; läuft nur auf dem Produktions-Deploy) · Rundmail mit Vorschau und Werkzeugleiste wie beim Rundbrief (`<VereinsheimMarkdownFeld art="mail">`: ▭ öffnet ein kleines Formular Knopftext + Adresse, „under-one-tent.eu“ bekommt https:// davor, bei Rundmails Abkürzung zum persönlichen `{link}`; 🖼 Foto) (verschickte mit „gelesen/geklickt“ aus Brevo, `server/utils/mailStatistik.ts`) · **Rundbrief** (Post → „+ Neuer Rundbrief“, Vorstand): Newsletter an die Brevo-Liste als Brevo-Kampagne (Name „Rundbrief …“, keine Tags – Gratis-Tarif, `server/utils/rundbrief.ts`), Live-Vorschau, Markdown-Feld `art="mail"` mit Bild-Upload (Directus-Ordner `rundbrief`), „Test an mich“, Entwürfe + verschickte in Directus `rundbriefe` (`?id=` bearbeiten, `?von=` duplizieren, Ansehen), Brevo-Status je Kampagne (Warteschlange/angehalten/verschickt, zugestellt/geöffnet) · Über uns · **Kasse** (`/vereinsheim/kassenbuch`; Mitglieder: Auslage **oder Rechnung** einreichen (Rechnung = `auslagen.art = 'rechnung'`, der Verein bezahlt direkt an die Rechnungssteller*in: deren Name + IBAN, Rechnungsnummer, Zahlbar bis, Verwendungszweck; auch über Auslagen-Links; gleicher Ablauf Genehmigen → Bezahlen, Bank-Überweisung immer einzeln mit vorgegebenem Zweck; fällige/überfällige oben markiert, kein Push; Reiter „Auslagen & Rechnungen“, DIRECTUS.md → `auslagen`) mit Beleg über `<VereinsheimBelegFeld>` (am Handy „Foto machen“ = Kamera, sonst Datei/Galerie), IBAN aus „Mein Profil“ vorausgefüllt, Häkchen „Ich spende den Betrag“ (Aufwandsspende), „Kassenzettel verloren?“ → Eigenbeleg als PDF aus wenigen Angaben (`app/utils/eigenbeleg.ts`, pdf-lib im Browser; Dateiname „Eigenbeleg_…“, Vorstand sieht Marke „Eigenbeleg“), eigene Auslagen mit Status + Push bei Änderungen; Vorstand zusätzlich Reiter Übersicht (Kontostand laut Bank/Kassenbuch, Barkasse, Zu-tun, Bankanbindung, Vier-Augen-Grenze `kasse.freigabe_ab`) · Auslagen (Genehmigen mit Kategorie und ggf. Projekt (korrigierbar) → Auszahlen/Bezahlen: ist die Bankanbindung in Betrieb, **Standard Bank-Überweisung mit pushTAN** („Mit pushTAN überweisen“; bar/„schon überwiesen“ nur zusammengeklappt, bucht ohne Geldfluss), und **nur wer einen eigenen eingerichteten Bank-Zugang hat, sieht „Auszahlen“** (Server `pruefeAuszahlRecht()`; Aufwandsspenden buchen darf die ganze Kasse); ohne Bankanbindung GiroCode/bar (Auslagen an dieselbe IBAN als eine Überweisung, je Empfänger*in ein Auftrag; keine SEPA-Sammler) bzw. Aufwandsspende buchen; Ablehnen mit Grund) · **„+ Überweisung“** im Kopf der Kasse (Brunos Wunsch, 22.12.2026; nur mit eigenem pushTAN-Zugang): freie Überweisung an beliebige IBAN mit Kategorie/Projekt/Beleg, bucht sich nach der Freigabe selbst; fehlgeschlagene in der Übersicht „Korrigieren und nochmal“; ab der Vier-Augen-Grenze nicht an die eigene IBAN · Kassenbuch (`buchungen`, Belegnummer `JJJJ-NNNN`, nie ändern; Fehlbuchungen löschen (Brunos Wunsch, Lücke in der Nummernreihe) oder stornieren – Auslagen-Buchungen, Stornos, Topf-Umbuchungen und gesperrte Jahre nur stornieren, `nichtLoeschbar()`; „Zuordnung lösen“ beim Kontoumsatz fragt „auch löschen?“) · Kontoumsätze (CSV-Import Sparkasse „CSV-CAMT“ oder Bank-Dienst; wie DATEV bleibt alles in der Liste mit Status rechts (offen/gebucht/erledigt ohne Buchung) und Schalter; buchen, zuordnen – auch mehreren Buchungen, wenn die Summe passt (Vorschläge per Summensuche, „Zuordnen …“ von Hand), Zuordnung lösen; Mitgliedsbeitrag trägt `beitrag_bezahlt_bis` nach; ausgezahlte Auslagen hängen sich beim Öffnen der Kasse bzw. nach dem CSV-Import selbst an ihre Überweisung – gleiche IBAN + genaue Summe je Bank-Auftrag, `ordneAuslagenZu()`) · Projekte (vorn eine Karte „Verein allgemein“ = alles ohne Projekt, mit Stichwörtern je Kategorie (`kasse.regeln_verein`, z.B. „Beitrag“ → Mitgliedsbeitrag; Projekt-Stichwörter gehen vor, Mitgliedsbeitrag sucht das Mitglied über den Namen, sonst Formular); Töpfe in Trägerschaft des Vereins, z.B. DPAT: Budget, Verantwortliche, Vorstandsbeschluss, Stand, Guthaben im Topf, „Geld umbuchen“ Verein ↔ Topf (zwei neutrale Buchungen, Kategorie `topf`), Stichwörter wie „Zeffy“/„PayPal“ zum Erkennen von Einzahlungen – unter Kontoumsätze dann „→ DPAT“ einzeln, alle auf einmal oder automatisch; Übersicht zeigt „Wem gehört das Geld?“, Projektschlüssel für die Schnittstelle `/api/projekte/auslagen` – Anleitung `docs/projekt-schnittstelle.md`) · Jahresabschluss (Einnahmen/Ausgaben nach steuerlichen Bereichen, auch je Projekt, CSV, ZIP-Archiv mit Belegen, Jahr sperren). Auslagen/Buchungen haben ein Feld `projekt` (Auswahl beim Einreichen, Filter, Marke). Server: `server/api/vereinsheim/kasse/*`, `server/utils/kasse.ts`; Kategorien/Bereiche/IBAN/GiroCode in `shared/utils/kasse.ts`; Bank-Dienst (FinTS, Python) in `hetzner/bank/`, kommuniziert nur über Directus `bank_auftraege`; mehrere Online-Banking-Zugänge (je eigene S-pushTAN-App) in `/opt/directus/bank.env`, Zuordnung zum Vereinsheim-Login über `BANK_<KÜRZEL>_VEREINSHEIM`, angezeigt mit dem Vornamen aus dem Profil – wer abruft/überweist, gibt über den eigenen Zugang frei; „Mein Profil“ zeigt ihn). **Rechte:** Die volle Kasse hat nur, wer die Policy **`Kasse`** hat (in Directus beim User zusätzlich zur Rolle angehängt, `ich.kasse`, Server `nurKasse()`); der übrige Vorstand sieht nur den Kontostand und reicht wie alle Auslagen ein · Mitglieder (Vorstand) · Post (Kontakt-Postfach lesen: HTML-Mails bereinigt (`sanitize-html`) im abgeschotteten iframe (`<VereinsheimMailInhalt>`), Bilder fremder Server erst nach Klick, Textmails mit klickbaren Links, Öffnen markiert als gelesen (zurück über ⋯/Rechtsklick); Anhänge über `/api/vereinsheim/post/:uid/anhang/:nr` (bis ~4 MB, sonst Webmail); Schreiben mit **Anhängen** (📎, zusammen bis ca. 4 MB wegen Netlify; beim Weiterleiten gehen die Anhänge der Originalmail mit, die holt der Server selbst aus dem Postfach, bis 10 MB); Aktionen über der Mail: Antworten · Allen antworten (übrige An/Kopie-Empfänger in „Kopie an“) · Löschen = in den IMAP-Papierkorb · „📌 Markieren für …“ (Directus `post_markierungen`: hervorgehoben + Reiter „Für mich“, zeigt wer markiert hat, „erledigt ✓“); über der Mail Symbol-Knöpfe mit Tooltip (`<VereinsheimSymbolKnopf>`: Löschen · Antworten bzw. Allen antworten · Markieren · ⋯ mit „Nur … antworten“, Weiterleiten, (un)gelesen); Rechtsklick-Menü an jeder Mail (`<VereinsheimKontextmenue>`); Handy: Liste oder Mail mit „← Zurück“; Webmail-Link im Kopftext (`NUXT_WEBMAIL_URL`); Vorstand) · Konto (Mein Profil, mit **Push-Benachrichtigungen** je Gerät: Vereinsheim als installierbare Web-App, Vorstand bekommt neue Post über Brevo Inbound sofort aufs Handy – DIRECTUS.md → „Vereinsheim (technisch)“). Bearbeiten über `<VereinsheimFormularSeite>` + Feldlisten in `app/utils/vereinsheimFelder.ts`; mit `GRUPPEN_*` zweispaltig (links Text, rechts Einstellungen in Abschnitten, Aktionsleiste klebt unten). Markdown-Felder mit Werkzeugleiste. |
| `/vereinsheim/planung/:id` | Brunos Wunsch (18.12.2026, statt WhatsApp) | **Planung** von Veranstaltungen, hängt an den **Terminen** (kein eigener Nav-Punkt; in der Terminliste Mini-Wimpelkette bzw. „+ Planung starten“, Titel/Datum vom Termin; `/vereinsheim/planung` leitet auf Termine um), startet mit **Schema F** (`shared/utils/planung.ts`). Brett: **Wimpelkette** (ein Wimpel je Bereich, füllt sich, überfällig = schief + roter Punkt, alles fertig = Stempel „Startklar!“ + einmal Konfetti), Reiter **Bereiche** (Ort („Ort anfragen“ mit Status Angefragt/Absage/Zusage, erst wenn „Wo?“ beantwortet ist) · Programm („Mitwirkende anfragen“ = Liste Redner*innen/Musik/Kulturacts nach nächstem Schritt, „✉ Anfragen“ mit vorgeschriebener Mail; die Karte zeigt sonst nur Zuständige, Fälligkeit und Verlauf) · Technik und Bühne · Gestaltung (mit Gestaltungskonzept, Deko und Möbel) · Verpflegung · Auf- und Abbau (genug Helfer*innen?, Logistikplan) · Rechtliches · Presse & Öffentlichkeit · Orga; je Bereich „Wer hat den Hut auf? 🎩“ (eine Person, nur hier, nicht an Aufgaben), „Zu klären“ (Fragen direkt beantworten, Ja/Nein schaltet Aufgaben frei, rechts „Details ›“ öffnet die Karte) + „Zu organisieren“), **Material** entsteht als Antwort auf „Was brauchen wir?“ in Technik und Bühne, Gestaltung, Verpflegung (jedes Enter = ein Materialpunkt, Vorschläge aus dem **Lager**; „woher?“ klärt man später), **Meine Tasks** (nur was mir zugewiesen und offen ist, nach Fälligkeit; Zahl am Reiter), **Programmplan** (Reiter; Acts aus den Zusagen, Redezeiten, Pausen, Uhrzeiten rechnen sich selbst; Übersicht im Bereich Programm; eigene Ansicht `/vereinsheim/planung/:id/programm` für Druck und iPad), **Ablaufplan** (Reiter; Skript für den Tag als Fließtext, Schema F = Abschnitte mit Leitfragen, „Am Stück lesen“/Drucken), **Logistik** (Reiter; Fuhrpark, Fahrten mit Material aus der Liste, auch Einkaufs- und Rückfahrten; abgehakt → Material „da“), **Raumplan** (Reiter; Grundriss in Metern, Elemente aus Werkzeugleiste oder Materialliste einfügen, ziehen, am Griff vergrößern, drehen, Tastatur; speichert selbst in `planungen.raumplan`, Typen in `shared/utils/raumplan.ts`; Vorschau in Gestaltung und beim „Aufbau“), **Material** (ganze Liste, Filter, Einkaufsliste = kaufen, Summe), **Notizen**. „Ausblenden“ statt „betrifft uns nicht“. **Freie ToDos:** über den Reitern „+ Schnell notieren …“ → Eingangskorb „Noch nicht zugeordnet“ oben unter Bereiche (`<VereinsheimPlanungEingang>`, `bereich = 'eingang'`), Zuordnen per Bereichsknopf (Vorschlag per Stichwort, `bereichVorschlag()`), vorher schon übernehmen/fällig setzen; im Fortschritt „· N unsortiert“, „Startklar!“ erst bei leerem Korb; in der TO „→ als ToDo“ an Punkt und Unterpunkten. Karte (`<VereinsheimPlanungPunktDialog>`, `?punkt=`): „Ich übernehm das ✋“, andere eintragen, Fälligkeit (Schema F setzt keine; „+ Fällig“ an jeder Aufgabe mit Schnellauswahl: Vorschlag aus Schema F relativ zum Datum, morgen, in 1 Woche, eigenes Datum), **Unteraufgaben** (Checkliste, optional mit Datum), Kontakt aus dem Adressbuch mit **„✉ Mail schreiben“** (über kontakt@, alle Mitglieder), Beschreibung, Links (Google Docs/Sheets erkannt), Dateien, Verlauf mit Kommentaren; Push an Zuständige. **Kontakte** (Diverses → Kontakte, `/vereinsheim/kontakte`): Adressbuch mit „Draht hat“ und „Dabei bei“. **Lager** (Diverses → Lager, `/vereinsheim/lager`): Inventar mit Lagerort bzw. „liegt bei“, „Eingeplant bei“. **Treffen** (Reiter): nächstes Orga-Treffen per Terminumfrage (Link `/treffen/:schluessel` zum Abstimmen, auch ohne Konto; Angemeldete mit Namen vorausgefüllt), „Festlegen“, Tagesordnung (TO; je Punkt Unterpunkte und Protokoll zum Mitschreiben); oben im Brett „Nächstes Treffen“. **Aufgaben vor Ort** (Reiter, Key `helfende`): Aufgaben am Tag mit Uhrzeit, Plätzen und einer Person aus der Orga, die den Hut aufhat 🎩; optional in **Schichten** geteilt (z.B. 16–22 → je 2 Std., Plätze je Schicht, man trägt sich in eine Schicht ein); „nur intern“ = nicht auf der Seite zum Eintragen; „Aufbau“ entsteht automatisch, sobald es in der Gestaltung etwas gibt (Deko-Material, Konzept, Raumplan), und hat unten „Gestaltungskonzept ansehen“ (Text zu Deko/Stimmung + Raumplan, im Vereinsheim auch Deko-Material; Schalter „Auch auf der Seite zum Eintragen zeigen“ = `konzept_intern`) – wer dekoriert, wird vor Ort eingeteilt; „Ich bin dabei ✋“, Link `/helfen/:schluessel` zum Eintragen ohne Konto (Layout `schlicht`). **Nachbesprechung** (Reiter, erst ab dem Datum; in der Terminliste steht an vergangenen Terminen „Nachbesprechung →“ statt der Planung, ohne Nextup-Stern): eigenes Schema F (`NACHBESPRECHUNG_VORLAGE`) fürs Plenum, mit „Alles zurückgeben, Gegenleistungen erledigen“ als Abhak-Liste (zählt so nicht gegen „Startklar!“ vor dem Fest). Keine eigene Dashboard-Kachel (Brunos Wunsch, 22.12.2026). Navigation: Zahl der eigenen offenen Aufgaben über „Termine“ (`useMeineAufgaben()`). Später: allgemeines Brett (Alltag). Daten: DIRECTUS.md → „Planung“. |
| `/newsletter/danke` | Brunos Wunsch (20.10.2026) | Ziel des Newsletter-Bestätigungslinks: lila Kopfband (Nav lila) mit „Geklappt!“-Zettel, „Du bist dabei!“, vier Wege zum Mitmachen (Plenum, Termine, Infochannel, Mitglied werden); `?link=ungueltig` mit Newsletter-Box zum neu Eintragen. `noindex`. |
| `/mitsingen` | Brunos Wunsch (18.12.2026, „Königsdorf singt zusammen“) | Liedtexte am Handy (Layout `schlicht`, lila): zeigt das Lied, das gerade auf der Bühne dran ist, und springt mit (fragt `/api/mitsingen/stand` alle 3 s ab, im Netlify-CDN kurz zwischengespeichert); „Alle Lieder“ zum selbst Blättern, dann Leiste „Jetzt dran: … →“; A−/A+ (gemerkt), Bildschirm bleibt an (Wake Lock); ohne Live-Abend „Gerade wird nicht gesungen“ + nächster Termin mit Liedern. Gepflegt am Termin im Vereinsheim (**Liederliste & Mitsingen**, `/vereinsheim/termine/:id/lieder`: Lieder sortieren, Text, YouTube-Link). **Bühne** `/vereinsheim/termine/:id/buehne` (ohne Layout, für Laptop/Beamer): Startbild mit QR-Code zu `/mitsingen`, Text füllt die Fläche (1–3 Spalten, Schrift per JS eingepasst) oder YouTube-Video (`youtube-nocookie`, startet nach Leertaste bzw. Klick sofort (YouTube-iframe-API per postMessage), danach Leertaste = Pause/weiter – bis dahin Vorschaubild; verbietet der Kanal das Einbetten (Fehler 101/150, z.B. Sing King), „Auf YouTube öffnen ↗“ im Fenster `buehne-youtube` (Leertaste) oder Text zeigen; **eigene Videodateien**: „Videos laden“ nimmt mit yt-dlp geladene Dateien (`… [YouTube-ID].mp4`, Brunos Wunsch) und ordnet sie über die ID zu – sie bleiben im Browser des Laptops (IndexedDB, `app/utils/videoAblage.ts`), gehen nie auf den Server und laufen statt YouTube (auch offline); je Lied mit V auf Text umschaltbar – das Video läuft dabei unsichtbar weiter, die Musik also auch), nach Lied 9 eine **Film-Folie** (Instagram-Reel von Under One Tent, eingebettet; liegt über „Videos laden“ die Datei „… [DhFjRuJByB3].mp4“ vor, läuft die groß; Handys „Film ab!“, `MITSINGEN_FILM` = −3), dann eine **Pause-Kachel** mit QR-Code zur Spendenaktion „Under One Tent“ und am Ende „Schön, dass ihr da wart!“ (Konstanten in `shared/utils/mitsingen.ts`, stehen als −1/−2 in `mitsingen_lied`, die Handys zeigen sie mit, Pause mit Spenden-Knopf), Weiter/Zurück nur mit den Pfeiltasten (Brunos Wunsch), Liste, Vollbild, Beenden. Daten: DIRECTUS.md → `lieder`. |
| 404 | – | eigene Fehlerseite im Stil der Seite |

Footer-Links: Über uns · Satzung · Mitglied werden · Spenden · Vereinsheim · Termine ·
Infochannel · Kontakt · Impressum · Datenschutz.

## Design-System

Das **Figma-PDF (3 Seiten: Startseite, Über uns, Dorfanzeiger) ist der maßgebliche
Zielzustand.** Abnahme Sektion für Sektion gegen das PDF. Im Konflikt gewinnt die Treue
zum Design. Datei: `~/Downloads/RücktZusammen.pdf` (3 Seiten, 1440pt breit; die
gleichnamige Datei auf dem Desktop ist ein älterer, anderer Stand). Daneben liegt
`~/Downloads/RücktZusammen.fig`.

- **Maße aus dem PDF messen, nicht schätzen:** Seite mit `pdftoppm -r 72` rendern
  (1pt = 1 CSS-px), Größen über Pixel-/Tintenmessung bestimmen (Versalhöhe Londrina =
  0.72em, Poppins = 0.70em; Reenie Beanie über die Textbreite kalibrieren). Danach
  Umsetzung bei 1440px screenshotten und Sektion für Sektion daneben legen.
- **Maße sind Referenz, Layout bleibt fluid:** Größen als
  `clamp(Minimum, Designwert/1440·100vw, Designwert)` – bei 1440px exakt das Design,
  darunter proportional kleiner, nie unter ein lesbares Minimum. Inhaltsbreite 1120px.
- Hero = volle Viewport-Höhe (`100svh` minus Kopf). Der gestrichelte Pfeil vom
  „Was wir tun“-Knopf zur Überschrift (`<StartWegweiser>`) wird per JS aus den echten
  Positionen gezeichnet (ResizeObserver) und entfällt auf Mobil.
- Aufbau-Animation Startseite: Nav fährt herein (nur erster Aufruf), Hero-Elemente gestaffelt
  (CSS in `StartHero`), danach zeichnet sich die Linie per JS (Maske), „hier entlang“ und Tanzpaar
  ploppen auf, wenn die Linie sie erreicht. Alles aus bei `prefers-reduced-motion`.
- Scroll-Einblendungen: Direktive `v-einblenden` (Plugin `einblenden.ts`) setzt einmalig `.ist-sichtbar`.
  Startzustand nur mit `:root.js .x` (nicht `:global(html.js)` – das macht Vue zu `html.js` allein!).
- Kontakt-Mail `kontakt@koenigsdorf-rueckt-zusammen.de` (ohne Umlaute, bei IONOS als E-Mail-Weiterleitung auf das Postfach `kontakt@königsdorf-rückt-zusammen.de`; Umlaut-Adressen machen bei Mail Ärger) und Vereinskonto (IBAN) in `shared/utils/kontakt.ts`.
- Logo: `public/logo-mobil.svg` (Schild ohne Pfosten), gerade, nicht gedreht.
- Navigation ohne gestrichelte Linie. Dorfanzeiger-Seiten (Layout `zeitung`) zeigen testweise
  dieselbe Navigation im lila Farbschema (`<LayoutKopf dunkel>`); sie fährt beim Betreten von oben herein.
- Blatt-Animation (`<ZeitungBlatt>`) nur beim Betreten des Dorfanzeigers von außen, nicht
  beim Wechsel zwischen Dorfanzeiger-Seiten (`useZeitungAnimation`, Plugin
  `vorherige-route`). Auf Mobil ist das Blatt nicht gedreht.

- **Tokens** in `app/assets/css/tokens.css`. Neue Werte kommen von Bruno aus Figma,
  **nicht aus dem PDF schätzen.** Stand Figma:
  - Lila `#7A2A7E` · Orange `#E8820C` · Flieder `#8E6FE0` · Creme `#FFFDF7` ·
    Pfirsich `#FCE0C5` · Gelb `#FADF84`. Textfarbe je nach Grund: Schwarz, Weiß,
    Pfirsich, Orange oder Lila.
  - `--farbe-orange-text` (`#A45C08`): dunkleres Orange für **kleinen** Text auf hellem
    Grund, weil Orange auf Creme nur 2.7:1 Kontrast hat.
  - Abstände, Radien, Schatten, Schriftgrößen sind **vorläufig** abgeleitet.
- **Schriften** (lokal per `@nuxt/fonts`, `global: true`, weil sie nur über
  CSS-Variablen genutzt werden): Display **Londrina Solid Black (900)**, Headlines in
  Versalien · Body **Poppins Light (300)**, auch Regular (400), einzelne Wörter fett
  (700) · Handschrift **Reenie Beanie** (Klasse `.handschrift`).
- **Basis-Komponenten** liegen in `app/components/basis/` und heißen im Template
  `<BasisKnopf>`, `<BasisHervorhebung>`, `<BasisNotizzettel>`, `<BasisKlebeband>`,
  `<BasisTerminZettel>`, `<BasisArtikelTeaser>`, `<BasisKleinanzeige>`,
  `<BasisNewsletterBox>`, `<BasisTrennlinie>`, `<BasisPolaroid>`. Kopf/Fuß:
  `app/components/layout/`. Alle Link-Ziele zentral in `app/navigation.ts`.
- Angezeigte/kopierte Links immer in Umlaut-Schreibweise (`königsdorf-rückt-zusammen.de/…`, nie `xn--…`): `useLesbarerLink()` bzw. `lesbarerLink()` aus `shared/utils/link.ts` (übersetzt xn-- selbst zurück, Brunos Wunsch). QR-Codes und hrefs dürfen xn-- behalten.
- Datumsformatierung nur über `shared/utils/datum.ts` (immer Europe/Berlin, Netlify
  läuft auf UTC).
- **Wiederkehrende Elemente als Komponenten mit Varianten** (Props statt Kopien):
  Button (lila gefüllt / Outline / klein), Hervorhebungs-Kasten (Flieder hinter Wörtern
  wie „RÜCKT ZUSAMMEN", „DORF!"), Notizzettel (Tape, leicht gedreht), Termin-Zettel,
  Artikel-Teaser, Kleinanzeige, Newsletter-Box, gepunktete Trennlinie, Polaroid.
  Unregelmäßigkeiten (Rotation, Tape-Position, Farbe) **als Props**, nicht
  weguniformieren.
- Basis-Komponenten zuerst, dann Sektionen. Nach jeder Sektion aufräumen (doppelten Code
  zusammenziehen, wo es die Optik nicht kostet).
- **Bilder/Illustrationen:** maßhaltige Platzhalter (richtige Größe + Seitenverhältnis)
  mit **finalen Dateinamen** (z.B. `public/illustrationen/tanzpaar.svg`,
  `public/fotos/dorffest-buffet.webp`). **Keine Bildextraktion aus dem PDF.** Bruno
  exportiert die echten Dateien aus Figma und kopiert sie namensgleich drüber.
  Illustrationen SVG, Fotos WebP über `@nuxt/image` (liegen in `public/`, weil
  `@nuxt/image`/Netlify Image CDN dort lesen).
- **Zwischenstand:** Fotos/Illustrationen stammen von der alten Seite (Commit `9ba1447`). Die
  Illustrations-SVGs sind vorerst nur WebP-Bitmaps in einer SVG-Hülle.

### Quality Floor (nicht verhandelbar)

Responsive bis Mobile (PDF zeigt nur Desktop, Mobile sinnvoll ableiten) · sichtbarer
Keyboard-Fokus · `prefers-reduced-motion` · semantisches HTML · Alt-Texte ·
ausreichende Kontraste · SEO-Meta pro Seite (`useSeoMeta`).

## Phasen

Nach jeder Phase: committen, pushen, Bruno kurz zeigen.

1. ✅ **Scaffold:** Nuxt 4, Netlify-Preset, `@nuxt/fonts`, `@nuxt/image`, ESLint,
   Ordnerstruktur, `CLAUDE.md`.
2. ✅ **Tokens + Basis-Komponenten** (nach Figma-Werten) + Layout (Nav, Footer).
3. ✅ **Startseite**, Sektion für Sektion.
4. ✅ **Über uns** (Stimmen-Zitate außer Thomas sind Platzhalter; „Antrag starten“ führt vorerst auf die Platzhalterseite `/mitglied-werden?name=…`).
5. ✅ **Dorfanzeiger**: Übersicht (Layout `zeitung`, Blatt gleitet von unten rechts in einer Kurve herein) und Artikelseite nach `Dorfanzeiger Beitrag.pdf` (Bereich um das Blatt dort veraltet). Artikeltext ist Markdown, wird in `server/utils/markdown.ts` gerendert (Bild allein in Zeile + Titel = Bild mit Unterschrift; `> — Quelle` = Zitatquelle).
6. ✅ **Termine**: Eventseiten mit Anmeldung (`anmeldung_aktiv`, `plaetze`) und Mitbringen (`mitbringen_aktiv`, `mitbringen_text`, `mitbringen_vorschlaege`); POST-Routen prüfen + loggen (Rate-Limit, Honeypot, Validierung in `server/utils/formular.ts`).
7. ✅ **Formulare**: Anmeldung/Mitbringen, Mitgliedsantrag, Plenum-Erinnerung, Ideen, Leserbriefe, Ideenwand (POST-Routen prüfen + loggen). Newsletter-Anmeldung und „Kleinanzeige aufgeben“ entfallen vorerst (Newsletter-Box ist nur Oberfläche).
8. Rechtliche Seiten, 404, SEO, Feinschliff Mobile. (404 ✅, SEO-Grundwerte/Canonical/robots.txt ✅, Impressum mit Vorstand + VR 22732 ✅, Datenschutz um Turnstile/Brevo/Newsletter/Hetzner/IONOS ergänzt ✅, Mobil-Feinschliff laufend.)

9. ✅ **Directus** eingerichtet und angebunden (`DIRECTUS.md`).
10. ✅ **Vereinsheim** (siehe Seiten-Tabelle und `DIRECTUS.md` → „Vereinsheim“).

## Regeln

- Keine Secrets committen. Nichts am DPAT-Repo ändern. `gh-pages` nicht anfassen.
- Vor jedem Push: `npm run build` und `npm run lint` müssen durchlaufen.
- Commits klein und auf Deutsch beschreibend.

## Befehle

```bash
npm install        # .npmrc setzt legacy-peer-deps
npm run dev        # http://localhost:3000
npm run lint
npm run build      # Netlify-Build (.netlify/, dist/)
```
