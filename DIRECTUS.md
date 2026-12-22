# Directus – was die Website braucht

Bauplan für das Directus der Königsdorf-Seite und das **Vereinsheim** (Admin-Bereich unter
`/vereinsheim`). Vorbild ist DPAT (`~/Documents/Projects/WirSindRaus/dont-post-about-this`,
dort `DIRECTUS.md`, `scripts/directus-setup.mjs`, `server/utils/adminSession.ts`).

Stand: 18.10.2026. **Directus ist eingerichtet und die Website angebunden** (Collections, Rechte,
Rollen, Flows, Startinhalte – siehe „Einrichtung“ unten). Lesen und Formulare laufen über
`server/utils/*` mit dem Server-Token. Die Typen in `shared/types/*.ts` entsprechen den Collections
unten. Das Vereinsheim unter `/vereinsheim` nutzt dieselben Collections mit den persönlichen Konten.

Server: `https://api.xn--knigsdorf-rckt-zusammen-7kc4n.de` (= `api.königsdorf-rückt-zusammen.de`,
in Konfigurationen immer Punycode), Directus 12.5.0, Lizenz: Open Innovation Grant.

## Grundsätze

- **Directus 12** (Policies statt Rollen), self-hosted auf Hetzner – Einrichtung des Servers:
  `hetzner/README.md`.
- **Lizenz-Seats:** Ohne Lizenz (Core-Tier) zählen nur Nutzer*innen mit *App Access*/*Admin Access*
  (Directus-Studio), nach heutigem Stand max. 3. Deshalb haben `Mitglied` und `Vorstand`
  **kein App Access** – sie arbeiten nur im Vereinsheim (Login über die API). Studio nur für
  Admins. Flows sparsam. Der Open Innovation Grant ist eingetragen (`LICENSE_KEY` in der
  Server-`.env`) – eigene Filter in Rechten brauchen eine Lizenz.
- Die Website spricht Directus **nur serverseitig** an (`server/utils/*`), nie aus dem Browser.
  Dafür gibt es einen **Server-User** mit statischem Token (`NUXT_DIRECTUS_TOKEN`).
  → **Keine öffentlichen Rechte** in Directus nötig.
- Das **Vereinsheim** ist eine eigene Oberfläche in Nuxt (`app/pages/vereinsheim/*`). Login mit
  dem eigenen Directus-Account, Session als httpOnly-Cookie (wie DPAT `adminSession.ts`).
  Was jemand sehen/ändern darf, regeln die Policies unten.
- Feldnamen `snake_case`. Jede Collection bekommt die Systemfelder `id`, `status` (wo sinnvoll),
  `date_created`, `date_updated`, `user_created`, `user_updated`.
- Personenbezogene Daten (Anmeldungen, Anträge, Mitglieder, Auslagen) sind **nie** über den
  Server-Token lesbar, nur anlegbar – außer wo die Website sie zum Rechnen braucht (Plätze zählen).

## Policies

| Policy | Wer | Kurz |
|---|---|---|
| `Server` | Server-User (Token auf Netlify) | liest Veröffentlichtes, legt Einreichungen an |
| `Mitglied` | alle Vereinsmitglieder mit Vereinsheim-Zugang | Inhalte pflegen, Anmeldungen sehen, eigene Auslagen |
| `Vorstand` | Vorstand (zusätzlich zu `Mitglied`) | Mitgliedsanträge, Mitgliederliste, Post; von der Kasse nur der Kontostand |
| `Kasse` | wer die Kasse führt – **keine Rolle**, in Directus beim User unter „Policies“ zusätzlich zur Rolle anhängen | alle Auslagen, Kassenbuch, Kontoumsätze, Bank-Aufträge, Projekte, Belege, Beiträge nachtragen |
| `Bank` | User `bank-dienst` (Token im Bank-Dienst auf Hetzner, `hetzner/bank/`) | Bank-Aufträge abholen, Kontoumsätze anlegen, Kontostand eintragen |

## Collections im Überblick

| Collection | Wofür | Server | Mitglied | Vorstand |
|---|---|---|---|---|
| `termine` | Events (`/termine/:slug`, Startseite) | read (published) | alles | alles |
| `anmeldungen` | Anmeldungen zu Terminen (inkl. Mitbringen) | create, read (nur `termin`, `personen`) | read, update, delete | alles |
| `beitraege` | „Was bringst du mit?“ bei Terminen ohne Anmeldung | create | read, update, delete | alles |
| `termin_rundmails` | Mails an alle Angemeldeten (Protokoll) | – | create, read | alles |
| `nacheinlass` | Einlass: am Abend vergebene freie Plätze (je Vergabe ein Eintrag) | – | alles | alles |
| `wuensche` | Wunschliste bei Terminen (z.B. Songwünsche; sofort sichtbar, moderierbar) | create, read (published) | read, update, delete | alles |
| `wunsch_stimmen` | Stimmen für Wünsche (eine je Wunsch und Browser) | create, read, delete | read | alles |
| `lieder` | Liederliste eines Termins (Mitsingen: `/mitsingen` + Bühne im Vereinsheim) | read | alles | alles |
| `verteiler` | Verteiler Zivilgesellschaft (Vereine, Initiativen, Gruppen) | – | alles | alles |
| `verteiler_mails` | Protokoll der Rundmails an den Verteiler | – | create, read | alles |
| `ressorts` | Ressorts des Dorfanzeigers | read | read | alles |
| `ausgaben` | **ungenutzt seit 19.10.2026** (Dorfanzeiger ohne Ausgaben) | read | alles | alles |
| `artikel` | Dorfanzeiger-Artikel | read (published) | alles | alles |
| `kleinanzeigen` | max. 4 Kleinanzeigen im Dorfanzeiger | read (published) | alles | alles |
| `leserbriefe` | Leserbriefe (sofort sichtbar, moderierbar) | create, read (published) | read, update, delete | alles |
| `gastbeitrag_einladungen` | private Links für Gastbeiträge | read, update (`status`) | alles | alles |
| `gastbeitraege` | eingereichte Gastbeiträge (warten aufs Okay) | create | read, update | alles |
| `stimmen` | „Stimmen aus dem Verein“ (Über uns) | read (published) | alles | alles |
| `faq` | Fragen auf der Startseite | read (published) | alles | alles |
| `ideen` | Ideenwand „Was fehlt dir in Königsdorf?“ | create, read (published) | read, update, delete | alles |
| `vorschlaege` | eingereichte Ideen/Angebote (Mitmachen) | create | read, update | alles |
| `plenum_erinnerungen` | Erinnerungen ans Plenum | create | read, delete | alles |
| `push_abos` | Geräte mit Push-Benachrichtigungen | read, delete | create, read/delete **eigene** | alles (`post` setzen) |
| `mitgliedsantraege` | Anträge von `/mitglied-werden` | create | – | alles |
| `mitglieder` | Mitgliederliste | – | – | alles |
| `auslagen` (+ `auslagen_belege`) | Finanzen: Auslagen und Rechnungen (`art`) einreichen | create/read nur mit Projekt oder Auslagen-Link | create, read/update **eigene** | alles |
| `auslagen_links` | Links `/auslage/:schluessel` (Auslagen für einen Termin, auch ohne Konto) | read | create, read, update | alles |
| `kasse` (Singleton) | Kassen-Einstellungen, Kontostand, Bank-Status | – | – | alles (Bank: Kontostand/Status schreiben) |
| `projekte` | Projekte in Trägerschaft des Vereins (eigener Topf, z.B. DPAT) | read (Schlüssel-Hash, Webhook) | read (`id`, `name`, `slug`, `status`) | alles |
| `buchungen` (+ `buchungen_belege`) | Kassenbuch | – | – | create, read; update nur Belege/Notiz/Kontoumsatz/storniert; **kein delete** |
| `bank_umsaetze` | Kontoumsätze (CSV-Import / Bank-Dienst) | – | – | create, read, update (Bank: create, read) |
| `bank_auftraege` | Aufträge an den Bank-Dienst (Abruf, Überweisung) | – | – | create, read, update (Bank: read, Status setzen) |
| `verein` (Singleton) | Kontakt, Konto, Infochannel-Link | read | read | alles |
| `kontakte` | Adressbuch (Locations, Leihgeber*innen, Presse, Ämter) | – | alles | alles |
| `planungen` | Veranstaltungen in Planung | – | alles | alles |
| `planung_punkte` (+ `planung_punkte_personen`) | Fragen/Aufgaben einer Planung, Zuständige (M2M zu Usern) | – | alles | alles |
| `planung_material` | Material einer Planung | – | alles | alles |
| `inventar` | Lager: was der Verein besitzt, Lagerort / bei wem | – | alles | alles |
| `planung_kommentare` | Verlauf an Punkten (Kommentare, verschickte Mails) | – | create, read; update/delete **eigene** | alles |
| `planung_treffen` (+ `_optionen`, `_stimmen`, `planung_to`) | Orga-Treffen: Terminumfrage, Antworten, Tagesordnung | read (Umfrage per Schlüssel), Stimmen create/update | alles | alles |
| `planung_schichten` (+ `planung_helfende`) | Helfer*innen-Plan: Aufgaben am Tag, wer hilft | read (per `planungen.helfer_schluessel`), Helfende create/delete | alles | alles |

Dateien (`directus_files`): Ordner `termine`, `artikel`, `gastbeitraege`, `stimmen`, `belege`, `planung` (Belege nur
Vorstand + Ersteller*in lesbar). Server darf Dateien lesen, die an veröffentlichten Inhalten hängen.

---

## Termine

### `termine`

| Feld | Typ | Hinweis |
|---|---|---|
| `status` | Auswahl: `draft` · `published` · `archived` | nur `published` erscheint |
| `titel` | Text, Pflicht | |
| `slug` | Text, eindeutig, Pflicht | URL `/termine/:slug`, nur a–z 0–9 - |
| `beginn` | Datum+Zeit, optional | leer = Datum steht noch nicht fest |
| `ende` | Datum+Zeit, optional | |
| `uhrzeit_folgt` | Boolean, Standard false | Datum fest, Uhrzeit offen (Kalenderdatei ganztägig) |
| `datum_text` | Text, optional | ersetzt das Datum, solange `beginn` leer ist („2027“) |
| `wiederholung` | Auswahl: `aus` · `woechentlich` · `zweiwoechentlich` · `monatlich_wochentag` · `monatlich_datum` | regelmäßiger Termin; `beginn`/`ende` = das erste Mal, Website/Vereinsheim rechnen das nächste aus (`shared/utils/wiederholung.ts`, Ortszeit) |
| `wiederholung_bis` | Datum, optional | letzter Tag der Wiederholung (einschließlich) |
| `rhythmus_kurz` | Text, optional | Kurzform im Terminkalender; leer = automatisch („1. Mo“, „jeden Mi“) |
| `hinweis` | Text, optional | ersetzt Uhrzeit/Ort auf dem Zettel („Programm folgt – hilf mit planen“) |
| `ort` | Text, optional | leer = „Ort folgt“ |
| `adresse` | Text, optional | |
| `bild` | Datei (Bild), optional | Polaroid auf der Eventseite |
| `bild_alt` | Text | Pflicht, wenn `bild` gesetzt |
| `kurzbeschreibung` | Text (≈ 200 Zeichen) | Countdown-Band, Zettel, Kalender, Vorschau |
| `beschreibung` | Markdown | „Worum geht’s?“ |
| `aufruf_text` | Text, optional | Linktext auf dem Zettel, Standard „Details“ |
| `hervorgehoben` | Boolean | auf der Startseite unter „Was kommt“ |
| `im_fokus` | Boolean | im Nextup-Band (Countdown) auf der Startseite – höchstens einer, das Vereinsheim nimmt ihn beim alten weg; ohne Auswahl der nächste Termin |
| `anmeldung_aktiv` | Boolean | Anmeldezettel anzeigen |
| `plaetze` | Zahl, optional | leer = unbegrenzt; sonst begrenzt – die Website nennt freie Plätze erst ab den letzten 20 (`PLAETZE_KNAPP_AB`) |
| `mitbringen_position` | Auswahl: `aus` · `seite_1` · `seite_2` | „Was bringst du mit?“ aus / auf dem Anmeldezettel / als 2. Seite |
| `mitbringen_frage` | Text, optional (max. 120) | Eigene Frage statt „Was bringst du mit?“, z.B. „Welche Songs sollen wir singen?“ (Vorschläge = Wunschliste) |
| `mitbringen_text` | Text, optional | Einleitung, z.B. „Wir stellen einen Tisch mit Getränken …“ |
| `mitbringen_vorschlaege` | Tags (JSON-Liste) | antippbare Vorschläge |

### `anmeldungen`

| Feld | Typ | Hinweis |
|---|---|---|
| `termin` | M2O → `termine`, Pflicht | |
| `name` | Text | |
| `email` | Text | |
| `personen` | Zahl, 1–10 | Summe ergibt belegte Plätze |
| `nachricht` | Text, optional | |
| `mitbringen` | Text, optional | „Was bringst du mit?“ (Seite 1 oder 2) |
| `erschienen` | Zahl 0–10, optional | Einlass: wie viele gekommen sind; leer = noch nicht abgehakt |
| `status` | Auswahl: `angemeldet` · `abgemeldet` | abgemeldete zählen nicht |

O2M an `termine`: Alias-Feld `anmeldungen` (für die Übersicht im Vereinsheim).

### `nacheinlass`

Einlass am Abend (`/vereinsheim/termine/:id/einlass`): jede Vergabe eines freien Platzes ist ein Eintrag
(`termin`, `runde` = Beginn des Treffens bei regelmäßigen Terminen, `personen`), damit mehrere iPads
gleichzeitig vergeben können, ohne sich zu überschreiben. „Zurücknehmen“ löscht den letzten Eintrag.
Freie Plätze = (`plaetze` − Angemeldete) + Plätze nicht Erschienener (`personen` − `erschienen`) − vergebene.

### `beitraege`
Mitbring-Liste bei Terminen **ohne** Anmeldung: `termin` (M2O), `name`, `was`, `email` (optional).

### `wuensche` + `wunsch_stimmen`
Öffentliche Wunschliste auf der Terminseite (`termine.wunschliste_aktiv`, Überschrift `wunschliste_frage`, z.B.
„Welche Lieder sollen wir singen?“, Einleitung `wunschliste_text`), ohne Anmeldung, wie die Ideenwand:
`wuensche` = `termin` (M2O), `text` (≤ 120), `name` (freiwillig), `status` `published`/`hidden` (sofort sichtbar),
`waehler` (wer ihn angelegt hat, derselbe Hash wie bei den Stimmen): **höchstens 3 eigene Wünsche je Termin und Browser**
(`WUENSCHE_PRO_PERSON` in `shared/utils/wuensche.ts`; danach nur noch abstimmen, ein schon vorhandener Wunsch zählt
als Stimme und geht immer). Fehlt das Feld noch, läuft die Liste ohne Grenze weiter. Wünsche von vor dem 16.11.2026
haben kein `waehler` und zählen nicht mit.
`wunsch_stimmen` = `wunsch` (M2O, CASCADE), `waehler` (SHA-256 einer zufälligen Kennung aus dem httpOnly-Cookie
`wunsch_kennung`, ~400 Tage). Eine Stimme je Wunsch und Browser; nochmal tippen nimmt sie zurück. Gezählt wird per
Aggregat, sortiert nach Stimmen (Gleichstand: älterer Wunsch zuerst). Wer etwas wünscht, stimmt automatisch dafür;
ein schon vorhandener Wunsch (Groß/klein, Satzzeichen egal) wird nicht doppelt angelegt, sondern bekommt die Stimme.
Routen: `GET/POST /api/termine/:slug/wuensche`, `POST /api/termine/:slug/wuensche/:id/stimme` (`{ an }`),
Logik in `server/utils/wuensche.ts`. Nach dem Termin ist die Liste nur noch zu sehen. Neuer Wunsch → Push an alle
Vereinsheim-Geräte mit Benachrichtigungen (öffnet `/vereinsheim/termine/:id/wuensche`: ausblenden/löschen).

### `lieder` (Mitsingen)
Liederliste eines Termins, z.B. „Königsdorf singt zusammen“: `termin` (M2O, CASCADE), `sort`, `titel`, `interpret`,
`text` (Zeilen untereinander, Strophen durch Leerzeile; Strophen, die sich wiederholen, markiert die Website als Refrain),
`youtube` (Karaoke-/Lyric-Video, nur Bühne). Gepflegt im Vereinsheim unter Termin → „Liederliste & Mitsingen“
(`/vereinsheim/termine/:id/lieder`). Live-Stand am Termin: `termine.mitsingen_live` + `mitsingen_lied` (ID des Lieds; −1 = Pause-Kachel, −2 = Schluss-Kachel),
gesetzt von der Bühne (`/vereinsheim/termine/:id/buehne`, Mitglied darf `termine` ändern). `GET /api/mitsingen`
(Liste, 5 s im Netlify-CDN) und `GET /api/mitsingen/stand` (Termin, Lied, Versions-Fingerabdruck; 2 s im CDN) – die Handys
fragen den Stand alle 3 s ab und laden die Liste nur neu, wenn sich die Version ändert. „Live“ gilt nur, solange der
Termin in den letzten 8 Stunden angefasst wurde (`MITSINGEN_LIVE_STUNDEN`), falls jemand vergisst, die Bühne zu beenden.
Logik in `server/utils/mitsingen.ts`, Helfer in `shared/utils/mitsingen.ts`.

### `termin_rundmails`
Protokoll der Mails an alle Angemeldeten: `termin` (M2O), `betreff`, `text` (Markdown),
`empfaenger_anzahl`, `gesendet_am`, `user_created` (wer geschickt hat). Versand über Brevo
(transaktional, BCC-frei: einzeln je Empfänger*in).
Unter „Schon verschickt“ stehen je Rundmail **gelesen/geklickt** aus dem Brevo-Ereignis-Log
(`GET /api/vereinsheim/termine/:id/rundmail-statistik`, `server/utils/mailStatistik.ts`): Mails mit Tag
`rundmail` und gleichem Betreff bis 30 min vor `gesendet_am`, Öffnungen/Klicks über die `messageId`.
„gelesen 35–66“ = sicher geöffnet bis inkl. Apple-Mail-Vorladen (`loadedByProxy`); Klicks je Link
ohne persönliche Teile. Brevo liefert nur 90 Tage.

### `verteiler` + `verteiler_mails`
Verteiler Zivilgesellschaft: Vereine, Initiativen und Gruppen, die wir zu Terminen einladen. `verteiler` =
`organisation` (Pflicht), `ansprechperson` (freiwillig), `email` (Pflicht), `aktiv` (aus = pausiert), `notiz` (intern).
Gepflegt im Vereinsheim unter **Diverses → Verteiler** (`/vereinsheim/verteiler`). Versand über die Terminliste:
**⋯ → Rundmail an Vereine** (`/vereinsheim/termine/:id/verteiler`): Betreff/Text mit den Termindaten und Link
vorbefüllt, Vorschau, dann `POST /api/vereinsheim/termine/:id/verteiler-mail` – einzeln je aktiver Adresse
(doppelte nur einmal), als **schlichte Textmail** (`sendeMail({ nurText: true })`, kein Website-Look) mit
gemeinsamer Anrede im Text, Brevo-Tag `verteiler`, Protokoll in `verteiler_mails` (`termin` M2O, SET NULL).
Läuft mit dem Token der Person (alle Mitglieder).

### Planung (`kontakte`, `inventar`, `planungen`, `planung_*`)
Veranstaltungen gemeinsam planen. Jede Planung hängt an einem **Termin** (Vereinsheim → Termine:
Mini-Wimpelkette je Termin bzw. „+ Planung starten“; noch nicht spruchreif = Termin als Entwurf).
Titel und Datum kommen vom Termin (beim Öffnen des Bretts nachgezogen). `/vereinsheim/planung` leitet
auf die Termine um, das Brett ist `/vereinsheim/planung/:id`. Alle Mitglieder dürfen Planungen anlegen,
Aufgaben verteilen und abhaken.
- **Feste Bereiche** und **Schema F** stehen im Code (`shared/utils/planung.ts`: `PLANUNG_BEREICHE`,
  `PLANUNG_VORLAGE`): Ort, Programm, Technik und Bühne (Schlüssel `material`), Gestaltung
  (`deko`), Verpflegung, Auf- und Abbau (`aufbau`), Rechtliches, Presse & Öffentlichkeit, Orga. Eine neue
  Planung bekommt alle Vorlage-Punkte (`vorlage` = Schlüssel). Ändert sich Schema F, zieht
  `vorlageAbgleich()` laufende Planungen beim Öffnen nach: Bereich, Bedingung, Hinweis und nicht selbst
  geänderte Titel; Entfallenes wird ausgeblendet, mit Inhalt bleibt es als eigener Punkt stehen.
- `planung_punkte`: `art` = `frage` („zu klären“, erledigt = `antwort` gefüllt) oder `aufgabe` („zu
  organisieren“, `erledigt`). Ja/Nein-Fragen (`janein`) schalten Aufgaben frei: `bedingung` = Schlüssel
  der Frage, die Aufgabe zählt erst bei Antwort „ja“ (z.B. Ausschank → Schankgenehmigung), bei offenen Fragen
  („Wo findet es statt?“ → „Ort anfragen“, „Schlüssel …“) bei jeder Antwort. „Ort anfragen“ hat einen Status in
  `antwort` (`angefragt`/`absage`/`zusage`; Zusage = `erledigt`), ein neuer Ort nach einer Absage setzt ihn zurück.
  `ausgeblendet` = zählt nicht mit (statt „betrifft uns nicht“). Fälligkeit: `tage_vorher` relativ zu
  `planungen.datum` (wandert mit) oder festes `faellig`; neue Punkte aus Schema F haben keine – die
  `tage` der Vorlage sind nur der Vorschlag im Knopf „+ Fällig“ (`vorschlagTage()`). Zuständige: M2M `zustaendige` über
  `planung_punkte_personen` (abgewählte Zeilen werden gelöscht, `one_deselect_action: delete`).
  `bereich` = `eingang`: freies ToDo im Eingangskorb („Unsortiert“, zählt nicht in der Wimpelkette, aber
  „Startklar!“ erst, wenn keins mehr offen ist); Zuordnen setzt einfach `bereich`. `nachbesprechung` = Nachbesprechung.
  `links` und `dateien` sind JSON-Listen (Dateien im Ordner `planung`), `unterpunkte` die Unteraufgaben
  (`[{ text, erledigt, faellig }]`, an der Aufgabe als „☑ 1/2“).
- **Material = Antwort auf „Was brauchen wir?“:** In Technik und Bühne, Gestaltung und Verpflegung ist je eine
  Frage (`MATERIAL_FRAGEN`: `mat_technik`, `deko_material`, `verp_material`) selbst die Materialliste:
  eintippen + Enter legt `planung_material` mit `art = offen` („woher?“) an, Treffer aus dem Lager werden
  vorgeschlagen (→ `art = haben`, `inventar`). Geklärt, sobald Material da ist oder „Brauchen wir nicht“
  (`antwort = 'brauchen wir nicht'`).
- `planung_material`: `art` offen/haben/leihen/mieten/kaufen, `inventar` = Ding aus dem Lager, `status` idee → angefragt → zugesagt → da →
  zurückgegeben (Zurück nur bei leihen/mieten), `quelle` = Kontakt, `konditionen` (Gegenleistung, nach der
  Veranstaltung abzuhaken: `gegenleistung_erledigt`), `kosten`, `zustaendig` (eine Person). Gekauftes →
  „Auslage einreichen“ (Kasse, über `?neu=1&titel=…&betrag=…&termin=…` vorausgefüllt).
- **Mitwirkende** (`planung_mitwirkende`): Liste in der Karte „Mitwirkende anfragen“, sortiert nach
  dem nächsten Schritt; „✉ Anfragen“ verschickt eine vorgeschriebene Mail über kontakt@ und setzt „angefragt“: `name`, `art`
  (rede/musik/kultur/sonstiges), `kontaktdaten`, `kontaktiert` (User), `status` (leer = noch offen).
- **Logistikplan** (Reiter „Logistik“): Fuhrpark `planung_fahrzeuge` und Fahrten `planung_fahrten`
  (`art` abholen/einkauf/zurueck, von/nach, Tag, Uhrzeit, Fahrzeug, `material` = JSON-Liste von IDs aus
  `planung_material`). Einkauf: Was gekauft wird, steht in der Materialliste, wer es wann holt, als
  Einkaufsfahrt. Fahrt abgehakt → Material „da“ bzw. „gekauft“/„zurückgegeben“ (`statusNachFahrt()`).
  Helfende für Auf- und Abbau kommen aus den „Aufgaben vor Ort“ (Aufgaben „Aufbau“ und „Abbau“).
  „Ab wann aufbauen, bis wann abbauen?“ setzt dort direkt `von`/`bis` (`<VereinsheimPlanungAufbauZeiten>`).
- **Programmplan** (`planung_programm`, Reiter „Programmplan“, Übersicht im Bereich Programm): Punkte und Pausen
  mit `dauer`; jeder beginnt nach dem davor, außer er hat eine feste `zeit` (`programmZeiten()`). `mitwirkende`
  = aus der Liste der Mitwirkenden. Ansicht für Druck und iPad: `/vereinsheim/planung/:id/programm`
  (Login nötig, gleicht sich alle 20 s ab, hebt am Tag hervor, wer dran ist).
- **Ablaufplan** (`planung_ablauf`): Abschnitte mit Uhrzeit, Überschrift und Fließtext; Leitfragen aus
  `ABLAUF_VORLAGE`; „Am Stück lesen“ zum Drucken und Kopieren.
- **Rückgabe:** Die Aufgabe `mat_rueckgabe` (steht in der Nachbesprechung, weil sie erst nach dem Fest geht) („Alles zurückgeben, Gegenleistungen erledigen“) zeigt als
  Checkliste alle geliehenen/gemieteten Dinge (Haken = `status = zurueck`) und alle Gegenleistungen
  (`gegenleistung_erledigt`) – nur Material, das zugesagt/da ist (`rueckgabeListe()`). Alles abgehakt = Aufgabe erledigt.
- **Fortschritt** (`planungStand()`): je Bereich erledigt/gesamt aus sichtbaren Punkten + Material;
  nach dem Datum zählen Leihgaben erst zurückgegeben und Gegenleistungen erst erledigt. Alles fertig =
  „Startklar!“ (Wimpelkette, `<VereinsheimPlanungWimpelkette>`).
- **Mail aus einer Aufgabe:** `POST /api/vereinsheim/planung/mail` (alle Mitglieder) schickt über das
  Kontakt-Postfach (`sendePost`, wie „Post“), Antworten landen dort; an der Aufgabe entsteht ein Eintrag
  `planung_kommentare` mit `art = mail`.
- **Push:** `POST /api/vereinsheim/planung/benachrichtigen` – neu Zugeteilte bzw. bei Kommentaren alle
  Zuständigen (nie man selbst), Link `/vereinsheim/planung/:id?punkt=…` öffnet die Karte.
- `kontakte`: Adressbuch mit `gepflegt_von` (wer den Draht hat), gepflegt unter Diverses → Kontakte
  oder direkt aus einer Aufgabe/einem Material („+ Neuer Kontakt“).
- `inventar` (Diverses → Lager, `/vereinsheim/lager`): `name`, `menge`, `kategorie` (Technik & Möbel,
  Deko, Küche & Ausschank, Sonstiges), `lagerort`, `bei_person`; zeigt, in welchen aktiven Planungen
  etwas eingeplant ist.
- Auswahl der Zuständigen: aktive User mit `benutzername` (Mitglied liest dafür zusätzlich `status`, `role`).
- **Treffen** (Reiter „Treffen“, `<VereinsheimPlanungTreffen>`): `planung_treffen` mit `schluessel` →
  Terminumfrage `/treffen/:schluessel` (Layout `schlicht`, noindex). Abstimmen ohne Konto: Name +
  je Vorschlag ja/vielleicht/nein (`planung_treffen_stimmen.antworten` = `{ optionId: antwort }`),
  `POST /api/treffen/:schluessel` (Rate-Limit → Honeypot → Validierung → Turnstile). Dieselbe Person ändert
  ihre Zeile: im Vereinsheim Angemeldete über `person` (Name vorausgefüllt), sonst über das Cookie
  `planung_kennung` (in Directus nur der Hash, `waehler`). „Festlegen“ setzt `beginn` und schließt die
  Umfrage. Tagesordnung `planung_to` (abhaken; aufklappbar mit `unterpunkte` = `[{ text, erledigt }]` und `notiz` = Ausführung/Protokoll, „Alle aufklappen (Protokoll)“ fürs Mitschreiben im Treffen). Das nächste Treffen steht oben im Brett; vorbei = 6 h
  nach `beginn` (dann unter „Frühere Treffen“).
- **Helfende** (Reiter „Helfende“, `<VereinsheimPlanungHelfende>`): `planung_schichten` (Titel, `von`/`bis`
  als HH:MM, `plaetze`, `verantwortlich` = wer aus der Orga „den Hut aufhat“, `zeiten` = Schichten `[{ id, von, bis }]` (Plätze gelten dann je Schicht; `planung_helfende.zeit` = Schicht-ID), `intern` = nicht auf /helfen/…, `konzept_intern` = beim „Aufbau“ das Gestaltungskonzept nicht auf /helfen/… zeigen (Schalter auf der Karte), `vorlage` = automatisch angelegt (`aufbau`: entsteht im Brett, sobald es in der Gestaltung Deko-Material, Konzept oder Raumplan gibt; zeigt das Gestaltungskonzept), Beschreibung). `planungen.dekokonzept`: Gestaltungskonzept (Deko, Stimmung) aus der Gestaltung, angezeigt bei „Dekorieren“; `planungen.raumplan` (JSON `{ breite, tiefe, elemente: [{ id, typ, text, x, y, b, h, drehung }] }`, Meter; wer zuletzt speichert, gilt); `planungen.huete` (JSON `{ bereich: User-ID }`): wer in welchem Bereich „den Hut aufhat“, `planung_helfende` (`name`, `person` bei Vereinsheim-Leuten,
  `kontakt` nur fürs Vereinsheim, `waehler`). „Ich bin dabei ✋“ im Vereinsheim; Link
  `/helfen/:schluessel` (`planungen.helfer_schluessel`, abschaltbar) zum Eintragen ohne Konto,
  `POST /api/helfen/:schluessel` (volle Aufgaben → 409) und `…/austragen` (nur eigene: gleicher Browser
  oder angemeldete Person). Neue Helfende → Push an alle Vereinsheim-Geräte. Server: `server/utils/planungLinks.ts`.
  **Löschen:** Flow „Aufräumen: Umfragen und Helfende nach Abschluss löschen“ (täglich 3:15 Uhr) löscht
  `planung_treffen_stimmen` und `planung_helfende` abgeschlossener Planungen, spätestens nach einem Jahr
  (steht so in der Datenschutzerklärung).
- **Nachbesprechung:** Punkte mit `bereich = 'nachbesprechung'` aus `NACHBESPRECHUNG_VORLAGE`, angelegt
  per Knopf, sobald das Datum erreicht ist (Reiter „Nachbesprechung“; Terminliste: „🎉 Nachbesprechung“ an
  vergangenen Terminen mit Planung). Zählen nicht in der Wimpelkette.

### Vereinsheim: Termine
- Liste aller Termine (kommend / vergangen / Entwürfe) mit Datum, Status, Anmeldezahl,
  Restplätzen. Aktionen: **Bearbeiten**, **Duplizieren** (kopiert alles außer `id`, `slug` → `…-kopie`,
  Status → `draft`, Anmeldungen nicht), **Löschen** (mit Rückfrage; Anmeldungen werden mitgelöscht).
- Termin-Formular mit allen Feldern oben, Bild-Upload, Markdown-Vorschau.
- **Anmeldungen** je Termin: Tabelle (Name, Mail, Personen, Nachricht, **Mitbringen**) +
  Mitbring-Liste aus `beitraege`, Summe Personen, CSV-Export.
- **„Mail an alle Angemeldeten“**: Betreff + Text → Server-Route schickt über Brevo, legt
  `termin_rundmails` an.
- **Einlass (iPad)** je Termin: Namen suchen, je Anmeldung antippen, wie viele gekommen sind
  (`erschienen`); Stapel „Frei für den Nacheinlass“ mit Knopf „Platz vergeben −1“ (`nacheinlass`);
  „Einlass schließen“ setzt alle noch Offenen auf 0. Gleicht sich alle 5 s mit anderen Geräten ab.
  „Gästeliste drucken“ unter Anmeldungen: Name, „+x“, ein Kästchen je Person.

---

## Dorfanzeiger

### `ressorts`
`name`, `slug`, `sort`. Inhalt: **Feste · Verein · Dorffunk · Rezepte · Feuilleton · Porträts**
(Slugs `feste`, `verein`, `dorffunk`, `rezepte`, `feuilleton`, `portraets`). Als eigene
Collection, damit sie ohne Code-Änderung ergänzt werden können.

### `ausgaben` (ungenutzt)
Seit 19.10.2026 gibt es **keine Ausgaben mehr** (Brunos Entscheidung): Website und Vereinsheim lesen die
Collection nicht mehr; sie bleibt in Directus stehen (nichts löschen). Früher: `nummer` (Zahl, eindeutig), `jahreszeit` (Auswahl `fruehling` · `sommer` · `herbst` · `winter`),
`jahr`, `motto` (optional), `bild` (Datei, optional), `bild_alt`, `erschienen_am` (Datum;
leer = angekündigt). Die neueste erschienene Ausgabe ist die aktuelle.

### `artikel`

| Feld | Typ | Hinweis |
|---|---|---|
| `status` | `draft` · `published` · `archived` | |
| `titel` | Text, Pflicht | |
| `slug` | Text, eindeutig | `/dorfanzeiger/:slug` |
| `teaser_titel` | Text, optional | kürzerer Titel für Teaser („So war das erste Dorffest“) |
| `teaser` | Text | Vorspann / Teaser im Dorfanzeiger |
| `teaser_kurz` | Text, optional | noch kürzer für die Startseite |
| `ressort` | M2O → `ressorts`, Pflicht | |
| `ausgabe` | M2O → `ausgaben` | ungenutzt |
| `sort` | Zahl | ungenutzt (Reihenfolge = Erscheinungsdatum) |
| `titelgeschichte` | Boolean | ungenutzt (groß oben steht immer der neueste Artikel) |
| `hervorgehoben` | Boolean | Startseite „Was bisher geschah“ (3 Stück) |
| `autor_in` | Text, optional | |
| `autor_in_bild` | Datei, optional | kleines Rundbild |
| `veroeffentlicht_am` | Datum, optional | **bestimmt die Reihenfolge** (neueste zuerst); setzt das Vereinsheim beim Veröffentlichen auf heute, wenn leer. Ohne Datum steht ein Artikel ganz hinten |
| `datum_text` | Text, optional | statt Datum („November“, „Datum folgt“) |
| `lesedauer_minuten` | Zahl, optional | kann das Vereinsheim aus dem Text schätzen |
| `seite` | Zahl, optional | „Seite 1“ in der Kopfzeile |
| `bild`, `bild_alt`, `bildunterschrift` | Datei / Text / Text | |
| `inhalt` | Markdown | Bild allein in einer Zeile mit Titel = Bild mit Unterschrift: `![Alt](url "Unterschrift")`; Zitat mit `> …` und `> — Quelle` |
| `aufruf_titel`, `aufruf_text`, `aufruf_knopf`, `aufruf_link` | Text | gelber Kasten am Ende (optional) |
| `portraet_name`, `portraet_zitat` | Text, optional | nur Ressort „Porträts“: speist „Fünf Fragen an …“ |

> Code-Anpassung bei der Umstellung: Die bisherige Collection-Idee `portraets` und das Feld
> `art: interview` entfallen – ein Porträt ist ein Artikel im Ressort „Porträts“ mit
> `portraet_name`/`portraet_zitat`. Bild = `bild`.

### `kleinanzeigen`

| Feld | Typ | Hinweis |
|---|---|---|
| `status` | `draft` · `published` | |
| `ueberschrift` | Text, Pflicht | z.B. „Gesucht: Kuchen“ |
| `kurzbeschreibung` | Text (≈ 80 Zeichen) | |
| `link_text` | Text | z.B. „melde dich!“ |
| `ziel_email` | E-Mail | Ziel des Links (`mailto:` mit Betreff „Kleinanzeige: …“) |
| `sort` | Zahl | |

**Maximal 4** veröffentlichte Anzeigen: im Vereinsheim („Neue Anzeige“ ist bei 4 gesperrt)
und als Absicherung per Directus-Flow (Filter-Hook auf create/update → Fehler, wenn schon 4
`published` existieren).

> Code-Anpassung bei der Umstellung: `shared/types/kleinanzeige.ts` bekommt diese Felder
> (statt `art`, `titel`, `text`, `link`).

### `leserbriefe`
`status` (`published` · `hidden`, Standard `published` – erscheint sofort), `anrede` (eigene Überschrift, leer = „Liebe Nachbar*innen,“), `name`, `text`
(≤ 600 Zeichen), optional `artikel` (M2O, „zu welchem Beitrag“). Bot-Schutz über Turnstile.

### Gastbeiträge

Externe schreiben über einen **privaten Link** `/gastbeitrag/:schluessel` (ohne Navigation, nur
„zur Startseite“, `noindex`, `no-referrer`). Ein Mitglied erzeugt den Link im Vereinsheim und
gibt ihn privat weiter.

**`gastbeitrag_einladungen`**

| Feld | Typ | Hinweis |
|---|---|---|
| `schluessel` | Text, eindeutig | zufällig (≥ 24 Zeichen, `crypto.randomBytes(18).toString('base64url')`), vom Vereinsheim erzeugt |
| `name` | Text | für wen („Hallo Marta!“) |
| `ressort` | M2O → `ressorts`, optional | Vorauswahl |
| `gueltig_bis` | Datum, optional | leer = unbegrenzt |
| `mehrfach` | Boolean | mehrere Beiträge über denselben Link (z.B. Kita-Gruppe) |
| `status` | `offen` · `eingereicht` · `widerrufen` | nach dem ersten Beitrag `eingereicht` (außer `mehrfach`) |
| `notiz` | Text, optional | intern: worum es gehen soll |

**`gastbeitraege`**

| Feld | Typ | Hinweis |
|---|---|---|
| `status` | `eingereicht` · `angenommen` · `abgelehnt` | |
| `einladung` | M2O → `gastbeitrag_einladungen` | |
| `titel`, `teaser`, `inhalt` | Text / Text / Markdown | Leerzeile = Absatz |
| `ressort` | M2O → `ressorts` | |
| `bild`, `bildunterschrift`, `foto_von` | Datei (Ordner `gastbeitraege`) / Text / Text | Foto kommt verkleinert (≤ 2000 px, JPEG, ≤ 4 MB) |
| `autor_in` | Text | Name unter dem Beitrag |
| `email` | E-Mail | nur für Rückfragen, nie öffentlich |
| `rechte_bestaetigt` | Boolean | Pflicht |
| `geprueft_von` | M2O → `directus_users` | wer angenommen/abgelehnt hat |
| `artikel` | M2O → `artikel` | nach dem Annehmen |

**Ablauf:** Einreichung → `gastbeitraege` (`eingereicht`) + Hinweis-Mail an den Verein →
im Vereinsheim liest **ein Mitglied** und klickt **Annehmen** (legt einen `artikel`-Entwurf mit
Text, Bild und `autor_in` an, verknüpft ihn, `geprueft_von` = Mitglied) oder **Ablehnen**
(optional kurze Mail). Der Artikel-Entwurf wird wie jeder Artikel geprüft und
veröffentlicht; dann geht eine „Dein Beitrag ist erschienen“-Mail an `email`. Abgelehnte
Gastbeiträge nach 6 Monaten löschen (Flow).

### Vereinsheim: Dorfanzeiger (ein Tab mit vier Reitern)
1. **Artikel** – alle Artikel neueste zuerst (Alle · Veröffentlicht · Entwürfe), mit Hinweis, wo ein Artikel
   auf der Website steht (groß oben / Reihe / „Fünf Fragen an …“); Bearbeiten/Duplizieren/Löschen,
   Markdown-Editor mit Bild-Upload und Vorschau im Zeitungslook.
2. **Kleinanzeigen** – vier Kärtchen, bearbeiten/löschen/neu (max. 4).
3. **Leserbriefe** – neueste zuerst, „Ausblenden“ / „Löschen“ (wie DPAT-Freundebuch).
4. **Gastbeiträge** – oben „Link erstellen“ (Name, Rubrik, gültig bis → Link kopieren) und die
   Liste der Links (widerrufen); darunter eingereichte Beiträge mit Vorschau im Zeitungslook,
   **Annehmen** / **Ablehnen**.

**Website-Aufbau ohne Ausgaben:** neuester Artikel groß, die drei davor in der Reihe (mit Bild), weitere in
der Seitenspalte unter dem Terminkalender, so viele neben den Hauptartikel passen, darunter „Alle Artikel im
Archiv“ → `/dorfanzeiger/archiv` (alle Artikel nach Monat, Ressort-Filter). Porträts laufen nur über
„Fünf Fragen an …“ (das neueste).

---

## Über uns, Startseite, Mitmachen

### `stimmen`
`status`, `name`, `zitat` (≤ 400 Zeichen; Feld ist `text`, die Grenze prüft das Vereinsheim), `bild` (Datei, quadratisch), `bild_alt`, `sort`.

### `faq`
`status`, `frage`, `antwort` (Markdown), `sort`.

### `ideen` (Ideenwand)
`status` (`published` · `hidden`), `name`, `text` (≤ 280 Zeichen). Sofort sichtbar, moderierbar.

### `vorschlaege`
`status` (`neu` · `in_planung` · `umgesetzt` · `abgelehnt`), `name`, `email`, `idee`,
`dorffest` (Boolean), `selbst_mitmachen` (Boolean), `notiz` (intern).

### `plenum_erinnerungen`
`name`, `email`, `wie` (`jedes` · `naechstes`), `bestaetigt` (Boolean, Double-Opt-in),
`abgemeldet_am`. Alternativ direkt als Brevo-Liste „Plenum“ – dann entfällt die Collection.

---

## Mitglieder & Finanzen (Vorstand)

### `mitgliedsantraege`

| Feld | Typ | Hinweis |
|---|---|---|
| `status` | `eingereicht` · `angenommen` · `abgelehnt` | Standard `eingereicht` |
| `art` | `foerder` · `regulaer` | in der Satzung: fördernd / stimmberechtigt |
| `beitrag_stufe` | `foerder_3` · `foerder_5` · `foerder_10` · `standard` · `ermaessigt` | |
| `beitrag_jahr` | Zahl (€) | bei `standard` ggf. mehr als 24 |
| `vorname`, `nachname`, `strasse`, `plz`, `ort`, `email`, `telefon` | Text | |
| `plenum_besucht` | Boolean | nur `regulaer` (Selbstauskunft) |
| `nachricht` | Text | |
| `satzung_anerkannt_am` | Datum+Zeit | Zeitpunkt der Bestätigung (Textform-Nachweis) |
| `entschieden_am`, `entschieden_von` | Datum / M2O → Users | |
| `mitglied` | M2O → `mitglieder` | gesetzt bei Annahme |

### `mitglieder`
`status` (`aktiv` · `ausgetreten` · `gestrichen`), `art` (`foerder` · `stimmberechtigt`),
Stammdaten wie oben, `mitglied_seit`, `austritt_zum`, `beitrag_jahr`,
`beitrag_bezahlt_bis` (Datum), `notiz`, optional `user` (M2O → Directus-User für Vereinsheim-Zugang).

### `auslagen`

| Feld | Typ | Hinweis |
|---|---|---|
| `status` | `eingereicht` · `genehmigt` · `ausgezahlt` · `abgelehnt` | |
| `titel` | Text | wofür |
| `betrag` | Dezimal (€) | |
| `datum` | Datum | Datum der Ausgabe |
| `termin` | M2O → `termine`, optional | Zuordnung zu einer Veranstaltung |
| `belege` | Dateien (M2M über `auslagen_belege`, Ordner `belege`) | Foto/PDF des Kassenbons, mehrere möglich |
| `kontoinhaber_in`, `iban` | Text | für die Erstattung |
| `notiz` | Text | |
| `user_created` | Systemfeld | Mitglieder sehen nur ihre eigenen |

Neue Felder (Kasse): `als_spende` (Aufwandsspende statt Erstattung, setzt die einreichende Person),
`spende_betrag` (Teilspende in €: erstattet wird der Rest; gebucht werden Erstattung übers Konto,
gespendeter Teil als Ausgabe ohne Geldfluss und die Spende ohne Geldfluss),
`kategorie` + `bereich` (beim Genehmigen), `genehmigt_von`/`genehmigt_am`, `ausgezahlt_von`/
`ausgezahlt_am`, `grund` (Ablehnung), `buchung` (M2O → `buchungen`), `bank_auftrag` (M2O →
`bank_auftraege`). Status zusätzlich `gespendet`. Ab `kasse.freigabe_ab` darf niemand die eigene
Auslage genehmigen (Vier-Augen-Prinzip, geprüft in `/api/vereinsheim/kasse/auslagen/:id/genehmigen`).
`directus_users` bekommt `kontoinhaber_in` + `iban` (eigene ändern, Vorstand liest).

**Rechnungen** (seit 21.12.2026) sind Auslagen mit `art = rechnung` (Standard `auslage`): Der Verein bezahlt
direkt an die Rechnungssteller*in – `kontoinhaber_in` + `iban` gehören dann ihr, dazu `rechnungsnummer`,
`faellig_am` (Zahlungsziel) und `verwendungszweck` (wie auf der Rechnung vorgegeben, max. 140 Zeichen; leer →
„Rechnung <Nr.> <Titel>“, `ueberweisungsZweck()` in `shared/utils/kasse.ts`). Keine Spende, kein Eigenbeleg, die
Rechnung als Beleg ist Pflicht. Einreichen dürfen alle Mitglieder (Vereinsheim, Kasse → „+ Auslage oder Rechnung“)
und Leute ohne Konto über Auslagen-Links (das Formular fragt „Auslage oder Rechnung?“). Ablauf wie bei Auslagen:
Genehmigen (Vier-Augen-Grenze gilt) → Bezahlen per GiroCode, bar oder Bank-Überweisung mit pushTAN – jede Rechnung
als **eigener** Bank-Auftrag (eigener Verwendungszweck), nie mit anderen an dieselbe IBAN zusammengefasst → Buchung
„Rechnung <Nr.> <Rechnungssteller*in>: <Titel>“ mit `auslage` → Abgleich mit dem Kontoumsatz wie bei Auslagen
(`ordneAuslagenZu()`). Fälligkeit wird nur angezeigt: in der Kasse (Reiter „Auslagen & Rechnungen“) stehen in
„Offen“ Rechnungen, die in höchstens 3 Tagen fällig oder überfällig sind, oben und markiert; Übersicht → „Zu tun“
und die Dashboard-Kachel „Kasse“ zählen sie (`faelligkeit()`).

Projekt-Felder an `auslagen`: `projekt` (M2O → `projekte`), `einreicher_name`, `einreicher_email`,
`extern_id`, `projekt_freigabe` – die letzten vier setzt die Projekt-Schnittstelle
(`/api/projekte/auslagen`, Anleitung `docs/projekt-schnittstelle.md`). Der **Server** darf Auslagen
nur **mit** Projekt anlegen und nur solche lesen (Status zurückmelden), Belege in den Ordner `belege`
hochladen und Ordner lesen. Auch `buchungen` haben `projekt`.

### Auslagen-Links (`auslagen_links`)

Für eine Veranstaltung Belege sammeln, auch von Leuten ohne Konto: Ein Mitglied erstellt im Vereinsheim
(Termine → ⋯ → **Auslagen-Link**, `/vereinsheim/termine/:id/auslagen`) einen Link `/auslage/:schluessel` und
gibt ihn weiter (darf in eine Gruppe).

| Feld | Typ | Hinweis |
|---|---|---|
| `status` | `aktiv` · `widerrufen` | |
| `schluessel` | Text, eindeutig | zufällig (24 Zeichen), vom Vereinsheim erzeugt |
| `name` | Text | wofür („Dorffest 2027“), steht groß auf der Seite; Vorschlag: Titel des Termins |
| `termin` | M2O → `termine` | jede Auslage über den Link hängt an diesem Termin |
| `projekt` | M2O → `projekte`, optional | leer = Verein allgemein |
| `gueltig_bis` | Datum, optional | Vorschlag: 4 Wochen nach dem Termin; leer = unbegrenzt |
| `notiz` | Text | intern |

An `auslagen`: `link` (M2O → `auslagen_links`) und `geraet_hash`.

- **Ohne Konto:** POST multipart `/api/auslage/:schluessel` (Rate-Limit → Link → Honeypot → Validierung →
  Turnstile → Belege in `belege` → Auslage mit Server-Token, `einreicher_name`/`einreicher_email` Pflicht) →
  Hinweis-Mail an den Verein + Bestätigung an die Person. Die Antwort enthält einen **Geräte-Code** (localStorage);
  in Directus steht nur dessen Hash (`geraet_hash`). Nur damit zeigt die Seite den Stand
  (`/api/auslage/:schluessel/stand`) – wer bloß den Link hat, sieht nichts. Bei Genehmigen, Ablehnen,
  Auszahlen bekommt die Person eine **Mail** (`meldeAuslage()` in `server/utils/kasse.ts`).
- **Mit Konto:** Hinweis „Melde dich an“ (`/vereinsheim/tuer?weiter=/auslage/…`), dann reicht die Seite über das
  Vereinsheim ein (eigene Auslage mit `link`, Bankverbindung aus dem Profil, Push wie immer).
- In der Kasse steht an der Auslage „über den Auslagen-Link „…““; die Verwaltungsseite zeigt der Kasse Anzahl und
  Summe je Link.

### `projekte`
`status` (`aktiv` · `beendet`), `name`, `slug`, `beschreibung` (Zweck/Satzungsbezug aus dem
Vorstandsbeschluss, Satzung § 8 Nr. 8), `budget`, `verantwortliche`, `beschluss_am`, `laeuft_bis`,
`api_schluessel_hash` (sha256 des Projektschlüssels `rz_<slug>_…`; den Schlüssel zeigt das
Vereinsheim nur einmal, `/api/vereinsheim/projekte/:id/schluessel`), `webhook_url` (Ping bei
Statuswechsel, nur Kennungen).
`stichwoerter` (Text, eins je Zeile, z.B. „Zeffy“, „PayPal“: Kontoumsätze mit einem davon in
Verwendungszweck, Name oder IBAN gehören zum Projekt – `projektFuerUmsatz()` in
`shared/utils/kasse.ts`; passen mehrere Projekte, gibt es keinen Vorschlag), `kategorie_einnahme`
(Kategorie für erkannte Einzahlungen, Standard `spende`), `automatisch_buchen` (erkannte
Einzahlungen bucht `/api/vereinsheim/kasse/stand` ohne Nachfrage).

**Töpfe:** Guthaben eines Projekts = Summe aller Buchungen mit diesem `projekt` (Bank, Bar und
Topf-Umbuchungen); „Verein allgemein“ ist der Rest. Umbuchen zwischen Verein und Topf (z.B. einmal
das Startguthaben von DPAT festhalten) = zwei neutrale Buchungen ohne Geldfluss, Kategorie `topf`
(`/api/vereinsheim/kasse/topf`). Einzahlungen einsortieren: `/api/vereinsheim/kasse/einsortieren`.
Bei schon eingerichteten Directus-Instanzen fehlt `topf` in der Auswahlliste von
`buchungen.kategorie` (das Setup ändert vorhandene Felder nicht) – speichern geht trotzdem, in der
Directus-App erscheint der Rohwert.

### `kasse` (Singleton, nur Vorstand)
`freigabe_ab` (€, Standard 100), `gesperrt_bis` (Datum: Jahresabschluss, davor keine Buchungen),
`kontostand`, `kontostand_am`, `bank_status` (`nicht_eingerichtet` · `ok` · `tan_noetig` · `fehler`),
`bank_meldung`, `bank_lebenszeichen`, `bank_zugaenge` (JSON `[{ schluessel, name, eingerichtet,
vereinsheim }]`: die Online-Banking-Zugänge und wem sie gehören – `vereinsheim` = Benutzernamen/
E-Mails; wer im Vereinsheim abruft oder überweist, gibt über den eigenen Zugang frei) – die letzten sechs schreibt der Bank-Dienst.

### `buchungen` (Kassenbuch, nur Vorstand)

| Feld | Typ | Hinweis |
|---|---|---|
| `belegnummer` | Text, eindeutig | `JJJJ-NNNN`, fortlaufend je Jahr (vergibt der Server) |
| `datum` | Datum | |
| `betrag` | Dezimal (€) | Einnahme positiv, Ausgabe negativ |
| `konto` | `bank` · `bar` · `ohne` | `ohne` = ohne Geldfluss (Aufwandsspende) |
| `kategorie` | Auswahl | Liste in `shared/utils/kasse.ts` (`KATEGORIEN`, gleiche Schlüssel im Setup) |
| `bereich` | `ideell` · `vermoegen` · `zweckbetrieb` · `wirtschaftlich` · `neutral` | steuerlicher Bereich (`neutral` = Anfangsbestand/Umbuchung) |
| `text`, `gegenpartei`, `notiz` | Text | |
| `termin`, `auslage`, `mitglied` | M2O | `mitglied` bei Beiträgen → `beitrag_bezahlt_bis` wird nachgetragen |
| `bank_umsatz` | M2O → `bank_umsaetze` | abgeglichener Kontoumsatz |
| `storno_von` | M2O → `buchungen` | Gegenbuchung zu … |
| `storniert` | Boolean | durch Gegenbuchung aufgehoben |
| `belege` | Dateien (M2M über `buchungen_belege`, Ordner `belege`) | |

### `bank_umsaetze`
`schluessel` (eindeutig: sha1 aus Datum, Cent, IBAN, Zweck, laufende Nr. – `umsatzRoh()` in
`shared/utils/kasse.ts`, gleiche Formel im Bank-Dienst), `datum`, `betrag`, `gegenpartei`,
`gegen_iban`, `verwendungszweck`, `buchungstext`, `quelle` (`csv` · `bank`), `buchung` (M2O; Merker
„gebucht“ – bei Sammelzuordnung die erste, alle Buchungen hängen über `buchungen.bank_umsatz` dran),
`ignoriert` (= „erledigt ohne Buchung“).

### `bank_auftraege`
`art` (`abruf` · `ueberweisung`), `status` (`offen` · `laeuft` · `tan` · `erledigt` · `fehler`),
`posten` (JSON: `[{ auslage, name, iban, betrag, zweck }]`; freie Überweisung ohne Auslage: statt `auslage`
`frei: { kategorie, bereich, text, projekt, termin, belege }`, angelegt über `/api/vereinsheim/kasse/ueberweisung`,
daraus entsteht die Buchung mit der Notiz „Überweisung per pushTAN, Bank-Auftrag <id>“ – über die wird sie auch ihrem
Kontoumsatz zugeordnet, also nicht ändern), `summe`, `zugang` (wessen
Online-Banking-Zugang bzw. S-pushTAN-App, leer = erster), `meldung`, `erledigt_am`,
`verbucht` (Überweisung ins Kassenbuch übernommen – macht `/api/vereinsheim/kasse/stand`).

### `verein` (Singleton)
`kontakt_email`, `kontoinhaber`, `iban`, `infochannel_url`, `naechstes_dorffest` (Datum).
Ersetzt `shared/utils/kontakt.ts` und `app/navigation.ts` (`links.infochannel`).

### Vereinsheim: Übersicht
Startseite des Vereinsheims als gemütliches „Schwarzes Brett“ im Look der Seite: Kacheln für
**Termine** (nächster Termin + neue Anmeldungen), **Dorfanzeiger** (Entwürfe, neue Leserbriefe, eingereichte Gastbeiträge),
**Mitmachen** (neue Vorschläge, Ideenwand), **Über uns** (Stimmen), **Finanzen**
(„Auslage einreichen“, offene Auslagen) und – nur für den Vorstand – **Mitglieder**
(offene Anträge).

---

## Mitgliedsanträge – Ablauf

1. Antrag auf `/mitglied-werden` → `mitgliedsantraege` mit Status `eingereicht`
   (Satzung § 4: Antrag in Textform, auch online; Satzung gilt mit dem Antrag als anerkannt).
2. Automatisch: Eingangsbestätigung an Antragsteller*in (Brevo) mit Beitrag, IBAN und
   Verwendungszweck; Hinweis-Mail an den Vorstand.
3. Vorstand entscheidet im Vereinsheim (Reiter „Mitglieder“ → „Anträge“): **Annehmen** legt
   einen Datensatz in `mitglieder` an und schickt eine Willkommens-Mail; **Ablehnen** braucht
   keine Begründung (Satzung). Bei `regulaer` prüft der Vorstand die Plenums-Angabe.
4. Nach der Entscheidung bleibt der Antrag als Nachweis gespeichert; abgelehnte Anträge nach
   6 Monaten löschen (Flow).
5. Zugang zum Vereinsheim / Orga-Gruppe: Vorstand legt bei Bedarf einen Directus-User an und
   verknüpft ihn mit dem Mitglied.

Sichtbar nur für die Policy `Vorstand`. Der Server-Token darf nur **anlegen**, nicht lesen.

---

## Umgebungsvariablen (Netlify)

| Variable | Wofür |
|---|---|
| `NUXT_DIRECTUS_URL` | z.B. `https://api.königsdorf-rückt-zusammen.de` (Punycode-Domain) |
| `NUXT_DIRECTUS_TOKEN` | statischer Token des Server-Users |
| `NUXT_BREVO_API_KEY` | Mails (Anmeldebestätigung, Rundmails, Anträge) |
| `NUXT_BREVO_NEWSLETTER_LISTE` | ID der Newsletter-Liste in Brevo |
| `NUXT_IMAP_HOST` / `NUXT_IMAP_BENUTZER` / `NUXT_IMAP_PASSWORT` | Kontakt-Postfach im Vereinsheim (lesen + senden; Passwort als Secret) |
| `NUXT_TURNSTILE_SECRET_KEY` / `NUXT_PUBLIC_TURNSTILE_SITE_KEY` | Bot-Schutz für Formulare |
| `NUXT_PUBLIC_VAPID_PUBLIC_KEY` / `NUXT_VAPID_PRIVATE_KEY` | Push-Benachrichtigungen (Schlüsselpaar: `npx web-push generate-vapid-keys`; privater Teil als Secret) |
| `NUXT_EINGANG_ADRESSE` / `NUXT_EINGANG_SCHLUESSEL` | Push bei neuer Post: geheime Weiterleitungs-Adresse bei Brevo und Schlüssel im Webhook-Link (Secret) |
| `NUXT_LINK_SECRET` | Schlüssel für signierte Bestätigungslinks (Newsletter, Plenum-Erinnerung; bei DPAT `NUXT_NEWSLETTER_SECRET`). Kommt mit dem Double-Opt-in. Das Vereinsheim braucht keinen eigenen Session-Schlüssel (Directus-Tokens im httpOnly-Cookie, wie DPAT). |

## Einrichtung (Skripte)

Beide Skripte legen nur an, was fehlt, ändern und löschen nichts und sind beliebig oft
ausführbar. Admin-Token als `DIRECTUS_ADMIN_TOKEN` setzen (nie committen), Node 22+.

```bash
node scripts/directus-setup.mjs --dry-run   # Probelauf
node scripts/directus-setup.mjs             # Collections, Felder, Relationen, Ordner, Policies, Rechte
node scripts/directus-setup.mjs --list      # Policies, Zuordnungen, Rechte je Policy
node scripts/directus-seed.mjs --dry-run    # Startinhalte (Probelauf)
node scripts/directus-seed.mjs              # Startinhalte
```

`directus-setup.mjs` ist der Bauplan in Code: Neue Felder/Rechte dort ergänzen und erneut
ausführen. An vorhandene Rechte werden neue Felder angehängt; sonstige Abweichungen meldet das
Skript nur. Stand 18.10.2026: 21 Collections, 5 Ordner, 3 Policies, 2 Rollen, 2 Flows, alles angelegt.
**Neu seit 19.10.2026 (ausgeführt am 19.10.2026; danach noch `termine.im_fokus`):** Ordner `profilbilder`, Feld `directus_users.tour_erledigt_am` und die
Rechte dafür (Mitglied: lesen + eigenes Konto ändern); `termine.wiederholung` + `wiederholung_bis`;
`leserbriefe.anrede` (Server: anlegen + lesen); Server liest bei `anmeldungen` zusätzlich `date_created`
(Plätze bei regelmäßigen Terminen je Runde). Fehlt ein Feld einmal, blendet das Vereinsheim es im Formular aus
und nennt es; Directus meldet unbekannte Felder als „fehlendes Recht“ – die Meldung sagt dann, welches Feld fehlt.

**Neu am 29.10.2026 (noch ausführen!):** Wunschliste bei Terminen – Felder `termine.wunschliste_aktiv`,
`wunschliste_frage`, `wunschliste_text`; Collections `wuensche` + `wunsch_stimmen` mit Rechten (Server, Mitglied).

**Neu am 16.11.2026 (noch ausführen!):** `wuensche.waehler` (Server: anlegen + lesen) für die Grenze von 3 Wünschen
je Browser.

**Neu am 19.12.2026 (ausgeführt am 20.12.2026):** Einlass – Feld `anmeldungen.erschienen`, Collection `nacheinlass`
(Mitglied/Vorstand: alles).

**Neu am 21.11.2026 (noch ausführen!):** Collections `verteiler` + `verteiler_mails` mit Rechten (Mitglied) für die
Rundmail an Vereine.
Bis das Skript gelaufen ist, liest die Website Termine ohne diese Felder (keine Wunschliste) und das Vereinsheim
blendet sie im Formular aus.
**Neu am 21.12.2026 (ausgeführt am 21.12.2026):** Rechnungen – Felder `auslagen.art` (`auslage` · `rechnung`),
`rechnungsnummer`, `faellig_am`, `verwendungszweck`; Mitglied darf sie anlegen/ändern (eigene, eingereicht), Server darf
sie beim Anlegen über Auslagen-Links setzen und `art`/`faellig_am` lesen. Die Kasse fragt die Felder ab.
**Neu am 21.12.2026 (ausgeführt am 21.12.2026):** Auslagen-Links – Collection `auslagen_links` (Server: lesen; Mitglied:
anlegen, lesen, ändern; Vorstand: alles), Felder `auslagen.link` + `geraet_hash`; Server darf Auslagen jetzt mit
Projekt **oder** Link anlegen/lesen (Filter angeglichen), zusätzlich `termin`, `link`, `geraet_hash` beim Anlegen.
**Neu am 18.12.2026 (ausgeführt am 18.12.2026):** Mitsingen – Collection `lieder` (Server: lesen; Mitglied/Vorstand: alles),
Felder `termine.mitsingen_live` + `mitsingen_lied`. Startinhalt: die 20 Lieder aus „Liedtexte Königsdorf singt zusammen.docx“ am Termin 5.
**Neu am 23.10.2026 (ausgeführt):** Feld `directus_users.app_hinweis_am` (Popup „Vereinsheim aufs Handy“ gesehen; Mitglied: lesen + eigenes Konto ändern).
**Neu am 22.10.2026 (ausgeführt am 22.10.2026):** Collection `push_abos` mit Rechten (Server, Mitglied, Vorstand) und
Flow „Push: Post-Benachrichtigungen bei Rollenwechsel aus“ (mit Test-User geprüft: Statuswechsel setzt `post` auf `false`).

### Was angelegt ist

- **Systemfelder** an jeder Collection: `date_created`, `date_updated`, `user_created`,
  `user_updated`. IDs sind Ganzzahlen (Dateien/User: UUID). `verein` ist ein Singleton.
- **Löschen:** Termin löschen löscht seine `anmeldungen`, `beitraege`, `wuensche` (samt Stimmen) und `termin_rundmails`
  mit. Ein Ressort mit Artikeln lässt sich nicht löschen. Sonst wird die Verknüpfung geleert.
- `termine.anmeldungen` ist das O2M-Gegenstück zu `anmeldungen.termin`.
- `status`-Felder legen wir selbst an (Directus 12 schlägt für neue Collections sonst
  `archived` vor). `termine` und `artikel` archivieren über `status = archived`.
- **Ordner:** `termine`, `artikel` (auch Ausgaben), `gastbeitraege`, `stimmen`, `belege`. Die
  Datei-Felder schlagen ihren Ordner vor.
- **Dezimalzahlen** (`betrag`, `beitrag_jahr`) liefert Directus als String.

### Rechte im Detail

- **Öffentlich:** keine Rechte (`/items/…`, `/assets/…`, `/files` → 403).
- **`Server`** (User `website-server`):
  - liest `published` bei `termine`, `artikel`, `kleinanzeigen`, `stimmen`, `faq`, `leserbriefe`,
    `ideen`; alles bei `ressorts`, `ausgaben`, `verein`
  - `anmeldungen`: liest nur `termin`, `personen`, `status` (Plätze zählen); `personen` muss 1–10 sein
  - `gastbeitrag_einladungen`: liest ohne `notiz`; `status` nur von `offen` auf `eingereicht`
  - `gastbeitraege`: Anlegen nur mit `rechte_bestaetigt = true`
  - legt an: `anmeldungen`, `beitraege`, `leserbriefe`, `gastbeitraege`, `ideen`, `vorschlaege`,
    `plenum_erinnerungen`, `mitgliedsantraege` (nur die Formularfelder, Status = Standard)
  - **Dateien:** liest nur Ordner `termine`, `artikel`, `stimmen`; lädt nur in `gastbeitraege`
    hoch. Beim Annehmen eines Gastbeitrags verschiebt das Vereinsheim das Foto nach `artikel`.
  - `directus_users`: nur `id`, `email` + `benutzername` aktiver User mit Benutzernamen (Login, s.u.);
    `email` ändern nur, wenn leer, und nur auf den Platzhalter (Konten ohne E-Mail)
  - `plenum_erinnerungen`: liest nur `id` (für den signierten Link), ändert nur `bestaetigt` /
    `abgemeldet_am` (Double-Opt-in)
- **`Mitglied`:** wie in der Tabelle. Auslagen: eigene lesen, bearbeiten nur solange
  `eingereicht`. Dateien: alles außer fremden Belegen lesen/bearbeiten, hochladen (nicht
  löschen). Ordner lesen. User: `id`, Name, `email`, `avatar`, `benutzername`, `status`, `role` aller lesen; eigenes
  Konto (Name, E-Mail, Passwort, Avatar) bearbeiten.
- **`Vorstand`:** alles auf allen Collections außer der Kasse (`auslagen`, `auslagen_belege`,
  `kasse`, `projekte`, `buchungen`, `bank_*`) – von `kasse` nur `kontostand`, `kontostand_am`,
  `bank_status` lesen; Dateien außer fremden Belegen; User lesen (ohne Bankverbindung).
- **`Kasse`** (Policy ohne Rolle, beim User angehängt): alles auf `auslagen`, `auslagen_belege`,
  `projekte`, `kasse` (lesen/ändern); `buchungen` anlegen/lesen, ändern nur Belege, Notiz,
  Kontoumsatz, `storniert` (nie löschen – stornieren); `bank_umsaetze`/`bank_auftraege` anlegen,
  lesen, ändern; Dateien im Ordner `belege`; `mitglieder` lesen (Name, Beitrag) und
  `beitrag_bezahlt_bis` ändern; User lesen inkl. `iban`/`kontoinhaber_in`. Das Setup-Skript hat
  diese Rechte 12/2026 vom Vorstand hierher verschoben (`RECHTE_ENTFERNEN`).
- **`Bank`:** nur `bank_auftraege` (lesen, `status`/`meldung`/`erledigt_am` setzen),
  `bank_umsaetze` (anlegen, `schluessel` lesen), `kasse` (lesen, Kontostand/Bank-Status schreiben). Vorstandsleute bekommen
  **beide** Policies (`Mitglied` + `Vorstand`). User anlegen/Policies vergeben bleibt beim Admin
  im Studio (sonst könnte man sich selbst Admin-Rechte geben).

### Bilder auf der Website

Ohne öffentliche Rechte kann der Browser `/assets/<id>` nicht direkt laden. Die Website braucht
deshalb eine Bild-Route (z.B. `server/routes/bilder/[id].ts`), die mit dem Server-Token von
Directus holt (mit Transformationen wie `?width=…&format=webp`) und mit Cache-Headern ausliefert.
Bilder im Markdown (`inhalt`) zeigen auf `https://api.xn--knigsdorf-rckt-zusammen-7kc4n.de/assets/<id>`
– `server/utils/markdown.ts` schreibt diese Adressen beim Umstellen auf die Bild-Route um.

### Vereinsheim-Zugang (User anlegen)

1. Studio → **User Directory** → **+**: Vorname, Nachname, E-Mail, **Benutzername**,
   Startpasswort (privat weitergeben; keine Einladungs-Mail – die führt ins Studio).
2. **Role** `Mitglied` wählen, Vorstandsleute bekommen `Vorstand` (enthält beide Policies – jeder
   User hat nur eine Rolle). Ohne App Access → kein Lizenz-Seat.
3. Optional mit `mitglieder.user` verknüpfen.

**Profilbild und Tour:** `directus_users.avatar` (Directus-Standardfeld) ist das Profilbild im Vereinsheim
(Upload in den Ordner `profilbilder`, rund in der Navigation). `directus_users.tour_erledigt_am` (eigenes Feld,
`directus-setup.mjs`) merkt sich, dass die Vereinsheim-Tour gemacht oder abgelehnt wurde; Mitglieder dürfen beides
am eigenen Konto lesen/ändern. Fehlt das Feld noch, merkt sich der Browser die Tour (`localStorage`).

**Login mit Benutzernamen:** Directus meldet nur per E-Mail an. Das Feld
`directus_users.benutzername` (eindeutig, 3–30 Zeichen a–z 0–9 . _ -) erlaubt im Vereinsheim
trotzdem den Benutzernamen: Die Login-Route (`server/api/vereinsheim/login.post.ts`) nimmt
Benutzername **oder** E-Mail; enthält die Eingabe kein `@`, sucht sie mit dem Server-Token die
E-Mail zum Benutzernamen und meldet dann mit E-Mail + Passwort bei `/auth/login` an. Gleiche
Fehlermeldung für „unbekannt“ und „falsches Passwort“; Rate-Limit wie bei den Formularen.
Konten **ohne E-Mail** gehen auch: Fehlt sie, trägt die Login-Route beim ersten Anmelden den Platzhalter
`<benutzername>@ohne-mail.koenigsdorf-rueckt-zusammen.de` ein (`shared/utils/konto.ts`; die Server-Policy darf
`email` nur so und nur, wenn sie leer ist). An Platzhalter geht nie eine Mail; „Mein Profil“ zeigt „keine“.
Ohne echte E-Mail gibt es kein „Passwort vergessen“ – dann setzt ein Admin das Passwort in Directus.

### Rollen

- `Mitglied` → Policy `Mitglied`
- `Vorstand` → Policies `Mitglied` + `Vorstand`

### Flows

- **Kleinanzeigen: max. 4 veröffentlicht** – Filter-Hook auf `items.create`/`items.update`: liest die
  veröffentlichten Anzeigen und bricht ab, wenn es mit dieser mehr als 4 wären (Meldung „Es sind
  schon 4 Kleinanzeigen veröffentlicht …“). Getestet am 18.10.2026.
- **Aufräumen: Abgelehntes nach 6 Monaten löschen** – täglich 3 Uhr: `gastbeitraege` und
  `mitgliedsantraege` mit Status `abgelehnt`, letzte Änderung bzw. Entscheidung älter als 6 Monate.
- **Push: Post-Benachrichtigungen bei Rollenwechsel aus** – Action-Hook auf `directus_users` (`items.update`):
  ändern sich `role` oder `status`, setzt er `push_abos.post` der Person auf `false`. Wer (wieder) im Vorstand ist,
  schaltet unter „Mein Profil“ neu ein bzw. öffnet die Seite – dann trägt der Server `post` wieder ein.

### Website-Anbindung

- **Lesen:** `server/utils/<typ>.ts` über `directusServer()` (`server/utils/directus.ts`), filtert
  selbst auf `published`. Fehler von Directus → 502 mit freundlicher Meldung, Details im Log.
- **Formulare:** Rate-Limit → Honeypot → Validierung → Turnstile → Directus → Mail.
  - Anmeldung: `anmeldungen` + Bestätigungsmail · Mitbringen: `beitraege`
  - Leserbrief / Idee: sofort sichtbar · Vorschlag: + Hinweis an den Verein
  - Mitgliedsantrag: + Eingangsbestätigung (Beitrag, IBAN, Verwendungszweck) + Hinweis an den Verein
  - Gastbeitrag: Foto → Ordner `gastbeitraege`, Eintrag, Link verbraucht (außer `mehrfach`), Hinweis
  - Plenum-Erinnerung: Double-Opt-in mit signierten Links (`NUXT_LINK_SECRET`),
    `/api/plenum-erinnerung/bestaetigen|abmelden` → zurück auf `/mitmachen?plenum=…`
- **Ohne Schlüssel** (lokal, Deploy-Preview): Mails nur im Log (`NUXT_BREVO_API_KEY`), keine
  Bot-Prüfung (`NUXT_TURNSTILE_SECRET_KEY` / `NUXT_PUBLIC_TURNSTILE_SITE_KEY`), keine Plenum-Links.
- **Bilder:** `<NuxtImg :src="datei-id" :provider="bildAnbieter(src)">` → `/bilder/:id?width=…`.
- **Achtung:** Directus prüft „Pflichtfeld“ (`required`) bei API-Anlagen nicht zuverlässig – die
  Website validiert selbst, das Vereinsheim muss es auch tun.

### Vereinsheim (technisch)

- Nur im Browser (`routeRules`: `ssr: false`, `X-Robots-Tag: noindex`). Route-Middleware `vereinsheim`
  schickt ohne Anmeldung zur Tür (`/vereinsheim/tuer`); `/vereinsheim/mitglieder` nur mit `vorstand`.
- **Login** `POST /api/vereinsheim/login`: Benutzername → E-Mail (Server-Token), dann `/auth/login`.
  Access-/Refresh-Token in httpOnly-Cookies `vh_at`/`vh_rt` (`server/utils/vereinsheim.ts`, Muster DPAT).
  Server-Middleware erneuert abgelaufene Tokens und lehnt Schreibzugriffe fremder Herkunft ab.
- **Daten:** `/api/vereinsheim/d/<pfad>` reicht an Directus durch – mit dem Token der Person, nur
  für die Collections des Vereins, `files`, `folders`, `users` (Positivliste). Rechte = Policies.
  Im Browser: `vh.liste/eins/anlegen/aendern/loeschen/hochladen` (`app/composables/useVereinsheim.ts`).
- **Sonderrouten** (mehrere Schritte oder Mails): Rundmail, Gastbeitrag annehmen/ablehnen,
  „Dein Beitrag ist erschienen“ (`artikel/:id/erschienen`, einmalig über `gastbeitraege.erschienen_mail_am`),
  Mitgliedsantrag annehmen/ablehnen, Passwort, Konto,
  Markdown-Vorschau, Bilder
  (`/api/vereinsheim/bild/:id` – zeigt auch Gastbeitrags-Fotos und eigene Belege).
- **Plenum-Erinnerung automatisch:** Netlify Scheduled Function `netlify/functions/plenum-erinnerung.mjs`
  (täglich 7 Uhr UTC, nur auf dem Produktions-Deploy) ruft `POST /api/plenum-erinnerung/automatisch` mit
  `Authorization: Bearer <NUXT_LINK_SECRET>`. Ist das nächste Plenum (Termin mit Adresse `plenum…`,
  regelmäßig erlaubt) höchstens 3 Tage entfernt, bekommen alle Bestätigten eine Mail (`server/utils/plenum.ts`),
  jede*r einmal pro Treffen (`zuletzt_erinnert_am`); „nur das nächste“ wird danach abgemeldet. Server-Policy
  darf dafür `plenum_erinnerungen` lesen und `zuletzt_erinnert_am` setzen. Im Vereinsheim stehen die Abos in der
  Anmeldeliste des Plenums, aber **nur bei dem Treffen, vor dem sie sich eingetragen haben** (jedes Plenum hat
  eine neue Liste, es ist für neue Leute); „jedes Plenum“-Abos aus früheren Runden erscheinen nur als Zahl
  („Bestand“) und werden weiter erinnert. Die Rundmail erreicht die Abos der gewählten Runde (`erinnerungIds`, mit Abmelde-Link).
- **Vorstand?** = darf `mitglieder` lesen (Policy `Vorstand`).
- **Push-Benachrichtigungen** (Web Push, keine App im Store): Das Vereinsheim ist eine installierbare Web-App
  (`public/app/manifest.webmanifest`, Icons `public/app/` (KRZ-Schild ohne Pfosten auf Lila, Vorlage `schild.svg`), `public/sw.js` nur für Push, kein Offline-Speicher).
  „Mein Profil“ → Benachrichtigungen (`useVereinsheimPush()`): `POST/DELETE /api/vereinsheim/push`, „Probe schicken“
  `POST /api/vereinsheim/push/probe`; je Gerät ein Eintrag in `push_abos` (`server/utils/push.ts`, Bibliothek `web-push`).
  iPhone/iPad: nur als App vom Home-Bildschirm (iOS 16.4+). Der Vorstand bekommt `post = true`.
  **Neue Post ohne Nachschauen:** IONOS leitet von jeder Mail im Kontakt-Postfach eine Kopie an
  `NUXT_EINGANG_ADRESSE` (z.B. `post-<zufall>@eingang.koenigsdorf-rueckt-zusammen.de`; DNS bei IONOS:
  `eingang` MX 10 `inbound1.sendinblue.com`, MX 20 `inbound2.sendinblue.com`, kein Postfach). Brevo (Inbound Parsing)
  ruft `POST /api/eingang/brevo?schluessel=<NUXT_EINGANG_SCHLUESSEL>` auf (Webhook anlegen: `scripts/brevo-eingang.mjs`);
  die Route nimmt nur Kopien an genau diese Adresse (keinen Spam ab Score 6) und schickt „Neue Mail von … / Betreff“ an alle
  Abos mit `post`. Antippen öffnet `/vereinsheim/post?mail=<Message-ID>` (holt frisch und öffnet die Mail). Kostet keine
  Netlify-Rechenzeit, solange keine Mail kommt.
- **Post** (`/vereinsheim/post`, nur Vorstand): kleines Mailprogramm fürs Kontakt-Postfach
  (`server/utils/postfach.ts`). Lesen per IMAP (`imapflow` + `mailparser`, PEEK – nichts wird als gelesen
  markiert, keine Kopie in Directus). Tempo: die IMAP-Verbindung bleibt 30 s offen (vor Wiederverwendung NOOP-Prüfung),
  Liste 30 s und geöffnete Mails 10 min im Server-Speicher (`?frisch=1` umgeht ihn), Vorstands-Prüfung mit nur einer
  Directus-Anfrage. Im Browser (`useVereinsheimPost()`) bleiben Liste und Mails gemerkt (Dashboard und Post-Seite teilen
  sie), Mails werden beim Drüberfahren vorgeladen, und solange die Seite sichtbar ist, wird jede Minute nachgeschaut. Antworten/Neue Mail: Versand über das
  Postfach selbst (IONOS-SMTP, Port 465, dieselben Zugangsdaten; Absender `NUXT_MAIL_VON` – muss als
  Alias des Postfachs eingerichtet sein), Antworten mit `In-Reply-To`/`References`. Lehnt IONOS ab,
  geht die Mail über Brevo raus (ohne Thread-Bezug). Danach Kopie in „Gesendete Objekte“, Original
  wird als beantwortet markiert.
  Variablen: `NUXT_IMAP_HOST` (IONOS: `imap.ionos.de`), `NUXT_IMAP_BENUTZER`, `NUXT_IMAP_PASSWORT`
  (auf Netlify als Secret), optional `NUXT_IMAP_PORT` (993), `NUXT_SMTP_HOST` (`smtp.ionos.de`),
  `NUXT_WEBMAIL_URL`. Ohne sie zeigt die Seite einen Hinweis.
- Lokal testen: `vh_at`-Cookie auf einen statischen Token setzen.

- **Vereinsdaten** (`verein`): Website liest sie über `/api/verein` (`useVerein()`, 5 Min. Cache),
  Mails über `ladeVerein()`; Ersatzwerte in `shared/utils/kontakt.ts`. Bearbeiten: Vereinsheim →
  Mitglieder → Vereinsdaten (Vorstand).
- **Newsletter** (Double-Opt-in): `POST /api/newsletter` → signierter Link →
  `/api/newsletter/bestaetigen` → Brevo-Liste `NUXT_BREVO_NEWSLETTER_LISTE`. Ohne Key/Liste nur Log.
- **Rundbrief** (Vereinsheim → Post → „+ Neuer Rundbrief“, nur Vorstand): `POST /api/vereinsheim/rundbrief`
  legt eine Brevo-Kampagne an die Newsletter-Liste an (Name „Rundbrief …“ – Tags erlaubt der Gratis-Tarif nicht, Abmelde-Link `{{ unsubscribe }}`,
  Antwort an die Kontakt-Adresse) und schickt sie sofort; `test: true` schickt nur an die eigene Adresse.
  `GET /api/vereinsheim/rundbrief` liefert Abonnent*innen-Zahl und die letzten Rundbriefe (aus Brevo).
  Der API-Schlüssel braucht in Brevo die Rechte für Kampagnen und Kontakte; der Absender muss verifiziert sein.
- **Anmeldung anpassen/austragen:** Bestätigungsmail enthält einen persönlichen Link
  `GET /api/termine/austragen?id=…&sig=…` (signiert mit `NUXT_LINK_SECRET`, `anpassenLink()` in
  `server/utils/anmeldungAnpassen.ts`) → eigene Seite `/meine-anmeldung?id=…&sig=…` (Layout `schlicht`, `noindex`, `no-referrer`):
  Personenzahl ändern (mehr nur, solange Anmeldung offen, Termin nicht vorbei und Plätze frei; bei regelmäßigen
  Terminen nur Anmeldungen der aktuellen Runde) oder ganz austragen (`POST /api/termine/anpassen`, Stand über
  `GET /api/termine/anpassen/stand`). Server-Policy darf `anmeldungen.status` nur auf `abgemeldet` setzen und
  `personen` (1–10) ändern. In der **Rundmail** an Angemeldete wird `{link}` je Person zu diesem Link
  (z.B. `[Anmeldung anpassen]({link})`; ohne Anmeldung, etwa Plenum-Erinnerung: Terminseite).
  **Doppelte Anmeldung** (gleiche Adresse, aktiv, bei regelmäßigen Terminen gleiche Runde): 409 `schon_angemeldet`
  „Stattdessen Personenzahl anpassen?“ → Knopf schickt den Link per Mail (`POST /api/termine/:slug/anpassen-link`,
  antwortet immer ok). Dafür darf der Server `anmeldungen.email` lesen (nur zum Filtern).
  Kreuzt man „Rundbrief (Newsletter)“ an, steht der
  Newsletter-Bestätigungsknopf gleich mit in der Mail.
- **Rundbriefe** (`rundbriefe`: `status` entwurf/verschickt, `betreff`, `text`, `verschickt_am`, `empfaenger_anzahl`,
  `brevo_kampagne`): Entwürfe speichert das Vereinsheim direkt (nur Vorstand), nach dem Versand schreibt die Route
  den Eintrag fort. Die Liste zeigt den Brevo-Status je Kampagne – „angehalten“ heißt: im Brevo-Konto nachsehen.
- **Post-Markierungen** (`post_markierungen`: `message_id`, `ordner`, `uid`, `betreff`, `von`, `datum`, `fuer` → User,
  `notiz`, `erledigt`; wer markiert hat = `user_created`): im Vereinsheim → Post eine Mail „für“ eine Person markieren
  (Auswahl: aktive Konten mit Rolle Vorstand/Administrator – dafür liest der Vorstand `directus_users.role` und
  `directus_roles`). Zugeordnet wird über die Message-ID (bleibt beim Verschieben gleich), geöffnet über `ordner` + `uid`.
  Die Person sieht die Mail hervorgehoben und im Reiter „Für mich“; „erledigt ✓“ setzt `erledigt`. Nur Vorstand.
- **Rundbrief-Bilder:** Upload im Vereinsheim in den Ordner `rundbrief`; die Server-Policy darf ihn lesen,
  in der Mail als `/bilder/<id>?width=1200&format=jpg`.
- **Mail-Design:** alle Mails (außer den persönlichen aus „Post“) kommen als schlichtes HTML (weiß, Logo klein oben links, Systemschrift)
  (`shared/utils/mailHtml.ts`, Logo `public/mail/logo.png` von `siteUrl`); dieselbe Funktion zeigt die
  Vorschau im Vereinsheim (Rundmail, Rundbrief).

## Startinhalte

**Importiert am 18.10.2026** mit `scripts/directus-seed.mjs` (12 Bilder, 6 Ressorts, 4 Ausgaben,
6 Termine, 7 Artikel, 4 Kleinanzeigen, 4 FAQ, 4 Stimmen, `verein`).

`scripts/directus-seed/inhalte.json` enthält alle Inhalte, die die Website heute als
Platzhalter zeigt – schon im Schema oben (Ressorts, Ausgaben, Termine, Artikel inkl.
Porträt-Feldern, Kleinanzeigen, FAQ, Stimmen, Singleton `verein`).

- **Dateien:** Felder der Form `{"datei": "public/fotos/…"}` beim Import aus dem Repo hochladen
  und durch die Datei-ID ersetzen; Bilder im Markdown (`/fotos/…`) ebenso, dort die URL ersetzen.
- **Relationen:** `ressort` = Slug, `ausgabe` = Nummer, beim Import in IDs auflösen.
- **Entwürfe:** `status: draft` = unbestätigt (FAQ-Entwürfe, fehlende Zitate, Adventscafé).
- **Nicht enthalten:** Beispiel-Leserbriefe und Beispiel-Ideen.
- Neu erzeugen (Dev-Server muss laufen): Inhalte aus `/api/*` exportieren und umformen – siehe
  Commit-Historie; einfacher ist es, die Datei direkt anzupassen.

## Umstellung der Website (Reihenfolge)

1. ✅ Collections + Policies anlegen (`scripts/directus-setup.mjs`, nach DPAT-Muster).
2. ✅ Startinhalte aus `scripts/directus-seed/inhalte.json` importieren (siehe oben).
3. ✅ `server/utils/*.ts` von `server/data` auf Directus umstellen – Routen, Composables und
   Seiten bleiben unverändert (außer den beiden markierten Code-Anpassungen).
4. ✅ POST-Routen speichern statt loggen, Turnstile + Brevo anbinden.
5. ✅ Vereinsheim bauen.
