# Bank-Dienst (Kontostand, Umsätze, Überweisungen)

Kleiner Container neben Directus auf dem Hetzner-Server. Er verbindet die **Kasse im Vereinsheim**
über **FinTS** (wie StarMoney oder MoneyMoney) mit dem Vereinskonto bei der Kreissparkasse:

- **Kontostand und Umsätze** holen: automatisch alle 6 Stunden und auf Knopfdruck im Vereinsheim
  (Kasse → Übersicht → „Kontostand + Umsätze jetzt abrufen“). Neue Umsätze erscheinen unter
  „Kontoumsätze“ und werden dort gebucht.
- **Überweisungen** genehmigter Auslagen (Kasse → Auslagen → ankreuzen → „Über die Bank
  überweisen“). Jede Überweisung muss in der **S-pushTAN-App** freigegeben werden. Mehrere auf
  einmal = Sammelüberweisung mit einer Freigabe.

**Ohne den Dienst** funktioniert die Kasse trotzdem: Kontoauszug als CSV hochladen, Auslagen per
GiroCode überweisen.

## Sicherheit

- Der Dienst hat **keine offenen Ports**. Er spricht nur mit Directus im internen Docker-Netz und
  holt dort Aufträge ab (`bank_auftraege`). Das Vereinsheim (Netlify) erreicht ihn nie direkt.
- Sein Directus-Token (User `bank-dienst`, Policy `Bank`) darf **nur** Aufträge lesen/abschließen,
  Kontoumsätze anlegen und den Kontostand in `kasse` schreiben – keine Mitglieder, keine Buchungen.
- Die **Online-Banking-PIN** steht in `/opt/directus/.env` auf dem Server (nur root kann sie lesen).
  Geld kann damit trotzdem niemand bewegen: Jede Überweisung braucht die Freigabe in der
  S-pushTAN-App. Mit der PIN allein lassen sich aber Kontostand und Umsätze lesen.
  ➜ Vorher im Vorstand beschließen, dass der Verein das so will, und bei der Sparkasse fragen, ob
  es für das Vereinskonto einen **eigenen Online-Banking-Zugang** (am besten mit Überweisungslimit)
  für den Bank-Dienst gibt.
- Lehnt die Bank die PIN ab, hält der Dienst sofort an (sonst sperrt die Sparkasse den Zugang nach
  wenigen Fehlversuchen).
- Passt bei einer Überweisung der Name nicht zur IBAN (Empfängerüberprüfung), wird **nicht**
  überwiesen – dann Name/IBAN prüfen oder per GiroCode in der Banking-App überweisen.

## Was du brauchst

1. **FinTS-Produktregistrierungsnummer** – kostenlos, Formular an `registrierung@hbci-zka.de`
   (Produktkategorie „Web-Server“). Kommt nach ein paar Wochen per Mail.
2. **Online-Banking-Zugang** des Vereinskontos mit **pushTAN** (S-pushTAN-App auf dem Handy der
   Person, die Überweisungen freigibt).
3. **FinTS-Adresse und BLZ** der Kreissparkasse – steht in der FinTS-Bankenliste (kommt mit der
   Registrierung, wenn du dem Verteiler zustimmst) oder bei der Sparkasse erfragen. Kreissparkasse
   Köln: BLZ `37050299` (bitte gegenprüfen).

## Einrichten (einmalig, ca. 15 Minuten)

### 1. Directus-User für den Dienst

In Directus (Admin) unter **Benutzerverzeichnis → Neu**:

- Vorname: `bank-dienst`, keine Rolle, Status aktiv
- unten **Token** erzeugen, kopieren, speichern

Dann im Projektordner einmal das Setup laufen lassen – es hängt die Policy `Bank` an diesen User
und legt die Kassen-Collections an, falls noch nicht geschehen:

```bash
DIRECTUS_URL=https://api.xn--knigsdorf-rckt-zusammen-7kc4n.de DIRECTUS_ADMIN_TOKEN=… node scripts/directus-setup.mjs
```

### 2. Werte auf dem Server eintragen

```bash
ssh root@<server>
```

```bash
cd /opt/directus && nano .env
```

Die Zeilen `BANK_…` aus `.env.example` ergänzen und ausfüllen (Token aus Schritt 1, Produkt-ID,
BLZ, FinTS-Adresse, Anmeldename, PIN, IBAN des Vereinskontos). Außerdem:

```
COMPOSE_PROFILES=bank
```

Damit startet der Bank-Dienst künftig bei jedem `docker compose up -d` mit.

Ordner für den gespeicherten Zustand anlegen (der Container läuft als User 10001):

```bash
mkdir -p data/bank && chown 10001 data/bank
```

Den Ordner `bank/` aus dem Repo nach `/opt/directus/bank/` kopieren (wie `docker-compose.yml`).

### 3. Mit der Bank verbinden

```bash
docker compose build bank
```

```bash
docker compose run --rm bank python einrichten.py
```

Das Skript fragt nach dem TAN-Verfahren (pushTAN wählen), schickt eine Freigabe an die
S-pushTAN-App, zeigt die Konten und den Kontostand und speichert alles in `data/bank/fints.bin`.

### 4. Starten

```bash
docker compose up -d bank
```

```bash
docker compose logs -f bank
```

Im Vereinsheim steht unter Kasse → Übersicht jetzt „Bankanbindung: Verbunden“.

## Im Alltag

- **„Freigabe nötig“** in der Übersicht: Die Sparkasse möchte alle paar Monate eine neue
  Bestätigung. Einmal „Kontostand + Umsätze jetzt abrufen“ und in der App bestätigen.
- **Neues Handy für pushTAN**: `docker compose run --rm bank python einrichten.py` wiederholen.
- **PIN geändert**: in `.env` anpassen, dann `docker compose up -d bank`.
- **Updates** der FinTS-Bibliothek: Version in `requirements.txt` erhöhen, `docker compose build bank`.

## Wie es funktioniert

```
Vereinsheim ──► Directus `bank_auftraege` (offen) ──► Bank-Dienst holt ab (alle 10 s)
                                                     │  FinTS ──► Sparkasse ──► pushTAN aufs Handy
Vereinsheim ◄── Directus (Status, Kontostand, ◄──────┘
                 bank_umsaetze)
```

Erledigte Überweisungen bucht das Vereinsheim beim nächsten Öffnen der Kasse automatisch ins
Kassenbuch (Auslage → „ausgezahlt“, Push an die Person). Kontoumsätze bekommen einen Schlüssel
(gleiche Formel wie beim CSV-Import), damit nichts doppelt ankommt.

**Nicht getestet gegen eine echte Bank** – beim ersten Einrichten die Logs im Blick behalten
(`docker compose logs -f bank`) und die erste Überweisung mit einem kleinen Betrag machen.
