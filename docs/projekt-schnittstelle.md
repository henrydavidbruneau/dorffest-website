# Projekt-Schnittstelle: Auslagen aus einem Projekt an die Vereinskasse

Für Projekte in Trägerschaft von **Königsdorf rückt zusammen e.V.** – zuerst **Don't Post About
This (DPAT)**. Das System des Projekts (z.B. das DPAT-„Hinterzimmer“) reicht Auslagen bei der
Vereinskasse ein und fragt ihren Stand ab. Genehmigt und ausgezahlt wird im Vereinsheim vom
Vorstand.

```
DPAT-Hinterzimmer (Server!)                         Vereinsheim (Königsdorf)
  Mitglied reicht Auslage ein (+ Beleg)
  Projektverantwortliche geben frei      ──POST──►  /api/projekte/auslagen  → Kasse: Auslage „eingereicht“
                                                    Vorstand genehmigt, überweist (GiroCode/Bank)
  Status anzeigen / Person benachrichtigen ◄─Ping── webhook_url (nur Kennungen)
                                         ──GET───►  /api/projekte/auslagen?extern_id=…
```

## Rechtlicher Rahmen (warum es so gebaut ist)

- DPAT ist ein **Projekt des Vereins** (Vorstandsbeschluss nach Satzung § 8 Nr. 8). Ausgaben sind
  Ausgaben des Vereins; der Verein ist Veranstalter. Belege möglichst auf den Verein ausstellen
  lassen („Königsdorf rückt zusammen e.V.“).
- Ausgaben müssen zu den Satzungszwecken passen (Kunst und Kultur, Bildung, bürgerschaftliches
  Engagement). Überschüsse bleiben beim Verein.
- Die **inhaltliche Freigabe** (passt das zum Projekt, ist es im Budget?) machen die
  Projektverantwortlichen im Hinterzimmer – das Feld `freigegeben_von` dokumentiert das. Geld
  bewegt nur der Vorstand.

## Zugang

- Basis-URL: `https://königsdorf-rückt-zusammen.de` (Punycode `https://xn--knigsdorf-rckt-zusammen-7kc4n.de`)
- Header: `Authorization: Bearer rz_dpat_…` – den **Projektschlüssel** erzeugt der Vorstand im
  Vereinsheim (Kasse → Projekte). Er wird nur einmal angezeigt.
- **Nur serverseitig verwenden** (Umgebungsvariable, z.B. `RZ_PROJEKT_SCHLUESSEL`), nie im Browser.
  Wer den Schlüssel hat, kann im Namen des Projekts Auslagen einreichen und ihren Stand lesen.

## Auslage einreichen

`POST /api/projekte/auslagen` als `multipart/form-data`:

- Feld **`daten`**: JSON (siehe unten)
- Felder **`beleg`** (0–6 Dateien): JPG, PNG, WebP oder PDF, **zusammen höchstens ca. 4 MB**
  (Fotos vorher auf ~2000 px verkleinern)

| `daten`-Feld | Pflicht | Inhalt |
|---|---|---|
| `extern_id` | ja | eindeutige Kennung im Hinterzimmer (1–64 Zeichen `a–z 0–9 . _ : -`). Gleiche ID nochmal = **keine** zweite Auslage (sicher bei Wiederholungen) |
| `titel` | ja | wofür, z.B. „Snacks Picknick Tempelhof“ (max. 160) |
| `betrag` | ja | Euro, z.B. `23.40` (0,01–10.000) |
| `datum` | ja | Datum der Ausgabe `JJJJ-MM-TT` |
| `name` | ja | wer es ausgelegt hat |
| `email` | nein | für Rückfragen des Vorstands |
| `kontoinhaber_in` | nein | Standard: `name` |
| `iban` | ja, außer bei Spende | wird geprüft (Prüfsumme) |
| `als_spende` | nein | `true` = Aufwandsspende: keine Erstattung, Spendenquittung |
| `spende_betrag` | nein | Teilspende in Euro (größer 0, kleiner `betrag`): erstattet wird nur der Rest, der Teil wird als Aufwandsspende gebucht. Status am Ende `ausgezahlt` |
| `notiz` | nein | z.B. Anlass/Termin, „Kassenzettel verloren, Eigenbeleg anbei“ |
| `freigegeben_von` | empfohlen | wer im Projekt inhaltlich freigegeben hat |

Antwort `201`:

```json
{ "ok": true, "id": 123, "status": "eingereicht", "schonDa": false }
```

Fehler: `4xx` mit `{ "statusMessage": "…" }` (z.B. IBAN falsch, Datei zu groß, Schlüssel ungültig).

Beispiel (Node/Nuxt-Server, z.B. in einer Server-Route des Hinterzimmers):

```ts
const form = new FormData()
form.append('daten', JSON.stringify({
  extern_id: `auslage-${auslage.id}`,
  titel: auslage.titel,
  betrag: auslage.betrag,
  datum: auslage.datum,
  name: auslage.name,
  email: auslage.email,
  iban: auslage.iban,
  notiz: auslage.notiz,
  freigegeben_von: freigabe.name,
}))
for (const beleg of belege) form.append('beleg', new Blob([beleg.daten], { type: beleg.typ }), beleg.name)

const r = await $fetch('https://xn--knigsdorf-rckt-zusammen-7kc4n.de/api/projekte/auslagen', {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.RZ_PROJEKT_SCHLUESSEL}` },
  body: form,
})
```

## Stand abfragen

`GET /api/projekte/auslagen?extern_id=auslage-1,auslage-2` (bis 100) oder `?seit=2026-11-01T00:00:00Z`
oder ohne Parameter (die letzten 100).

```json
{
  "projekt": "dpat",
  "auslagen": [
    { "id": 123, "extern_id": "auslage-1", "status": "ausgezahlt", "titel": "…", "betrag": 23.4, "grund": null, "ausgezahlt_am": "2026-12-02" }
  ]
}
```

`status`: `eingereicht` → `genehmigt` → `ausgezahlt` (bzw. `gespendet` bei Aufwandsspende) oder
`abgelehnt` (Begründung in `grund`).

## Benachrichtigung (optional)

Trägt der Vorstand beim Projekt eine **Webhook-Adresse** (`https://…`) ein, schickt das
Vereinsheim bei jedem Statuswechsel:

```
POST <webhook_url>
{ "art": "auslage", "id": 123, "extern_id": "auslage-1", "status": "ausgezahlt" }
```

Der Ping ist **nicht signiert** und nur ein Anstoß: Daraufhin den Stand per `GET` (mit Schlüssel)
holen und erst dann z.B. die Person benachrichtigen. Ein gefälschter Ping richtet so nichts an.
Ohne Webhook: Stand z.B. beim Öffnen des Hinterzimmers oder einmal täglich abfragen.

## Was das Hinterzimmer dafür braucht

1. Formular „Auslage einreichen“ (Titel, Betrag, Datum, Beleg per Kamera/Datei, IBAN, Spende ja/nein).
2. Freigabe durch Projektverantwortliche – erst dann `POST` an die Vereinskasse.
3. Anzeige des Status (eingereicht / genehmigt / ausgezahlt / abgelehnt + Grund).
4. Den Projektschlüssel als Server-Umgebungsvariable; optional eine Webhook-Route.
5. Datenschutz: In der Datenschutzerklärung von DPAT erwähnen, dass Auslagen (Name, IBAN, Belege)
   an den Trägerverein zur Abrechnung gehen.
