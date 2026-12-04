# Umzug in den Vereins-Workspace (Stand 04.12.2026)

Bisher wurde das Projekt in Brunos **privatem** Claude-Account betreut. Diese Notiz sagt, was
für die Arbeit im **Vereins-Workspace** wichtig ist und was dort nicht automatisch ankommt.

Für die Arbeit am Code zuerst `CLAUDE.md` und `DIRECTUS.md` lesen. `docs/uebergabe.md` beschreibt
den Stand vom 19.10.2026. Neuer ist vor allem die **Kasse** (Belege, Genehmigen/Auszahlen,
Projekt-Töpfe z.B. für DPAT, Kontoumsätze, Bank-Dienst unter `hetzner/bank/`) und die
**Projekt-Schnittstelle** (`docs/projekt-schnittstelle.md`). Die Git-History ab Ende Oktober
gibt den genauen Verlauf.

## Was im Repo liegt und damit mitkommt

- **`relaunch`**: die neue Seite (Nuxt 4, Netlify, Directus, Vereinsheim). Alles Aktuelle liegt hier.
- **`main`** + **`gh-pages`**: die alte Dorffest-Seite (Vue CLI). Sie läuft noch unter der Domain,
  bis auf `relaunch` umgestellt wird. Nicht anfassen.
- Die vielen **`claude/*`-Branches** sind Arbeitsstände alter Sessions. Sie sind alle vollständig
  in `relaunch` enthalten und können gelöscht werden.

## Was NICHT im Repo liegt (von Hand umziehen)

### Claude (privater Account → Vereins-Workspace)

- [ ] **GitHub im Vereins-Workspace verbinden** und der Claude-GitHub-App Zugriff auf dieses Repo geben.
- [ ] **Sheet „Vereine Frechen-Königsdorf – Kontakte“**: als CSV/Excel exportieren und im
      Vereins-Workspace neu anlegen. Der Verteiler im Vereinsheim (Diverses → Verteiler) liegt
      in Directus und ist davon unabhängig; das Sheet war die Sammelliste dafür.
- [ ] **Skill „dont-post-about-this-design“** (DPAT-Design/Ton) ist nur im privaten Account.
      Nur nötig, wenn im Vereins-Workspace auch an DPAT gearbeitet wird.
- [ ] **Chatverläufe** ziehen nicht mit. Alles Dauerhafte steht in `CLAUDE.md`, `DIRECTUS.md`
      und `docs/`. Neue Erkenntnisse künftig dort festhalten, nicht nur im Chat.

### Pfade auf Brunos Mac (in `CLAUDE.md` erwähnt)

- DPAT-Repo als Vorbild: `/Users/brunobalscheit/Documents/Projects/WirSindRaus/dont-post-about-this`.
  Eine Cloud-Session im Vereins-Workspace sieht das nicht. Sie braucht das DPAT-Repo auf GitHub
  mit Lesezugriff oder muss ohne Vorbild arbeiten.
- Roh-Assets unter `../Assets/` und die Figma-Datei: Wer im Verein soll darauf zugreifen können?

### Dienste und Zugänge

Die Secrets stehen nie im Repo (`.env.example` und `hetzner/*.env.example` zeigen nur die Namen).
Für jeden Dienst klären: **Wem gehört das Konto, und hat mindestens eine zweite Person aus dem
Vorstand Zugang?**

| Dienst | Wofür | Inhaber*in / zweiter Zugang |
| --- | --- | --- |
| GitHub `henrydavidbruneau/dorffest-website` | Code (öffentlich). Ggf. an eine Vereins-Organisation übertragen (Settings → Transfer); danach Netlify-Verknüpfung und GitHub Pages prüfen | |
| Netlify | baut `relaunch`, hält die Umgebungsvariablen (Directus-Token, Brevo, Turnstile, IMAP, VAPID, Link-Secret …) | |
| Hetzner (Projekt „Königsdorf“) | Directus + Postgres + Caddy, Bank-Dienst; Server-`.env` mit Directus-Secrets und Lizenzschlüssel; Backups | |
| SSH-Schlüssel für den Hetzner-Server | bisher auf Brunos Mac. Zweiten Schlüssel hinterlegen | |
| Directus | Admin-Zugang (Studio), Server-User `website-server`, `bank-dienst` | |
| IONOS | Domain(s) `königsdorf-rückt-zusammen.de` / `koenigsdorf-rueckt-zusammen.de`, Postfach `kontakt@…`, Weiterleitung | |
| Brevo | Mails, Newsletter-Liste, Rundbrief-Kampagnen, Eingang (Inbound Parsing) | |
| Cloudflare | Turnstile (Bot-Schutz) | |
| Bank | Vereinskonto, Zugang des Bank-Dienstes | |
| Plausible, Tally, PayPal | nur die alte Seite auf `main` | |
| Figma | Design | |

## Offene Punkte rund um den Umzug

- Die alte Seite auf `main` zeigt im Spendenbereich noch ein **privates Konto** und Bruno als
  Kontoinhaber. Mit der Umstellung auf `relaunch` erledigt sich das. Bis dahin entscheiden, ob
  es so bleiben soll.
- Impressum: Verantwortliche*r nach § 18 MStV ist vorerst Bruno (siehe `docs/uebergabe.md`).
- Die übrigen offenen Punkte aus `docs/uebergabe.md` → „Offen / als Nächstes“ gelten weiter.
