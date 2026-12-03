"""Bank-Dienst für „Königsdorf rückt zusammen“ (Kasse im Vereinsheim).

Läuft als Container neben Directus (hetzner/docker-compose.yml) und spricht nur mit Directus im
internen Docker-Netz. Von außen ist er nicht erreichbar – das Vereinsheim legt Aufträge in der
Directus-Collection `bank_auftraege` an, dieser Dienst holt sie alle paar Sekunden ab:

  • art=abruf          Kontostand → `kasse.kontostand`, Umsätze → `bank_umsaetze`
  • art=ueberweisung   Überweisung (bei mehreren Posten: Sammelüberweisung, eine pushTAN)

Freigaben laufen über pushTAN (Decoupled): Der Dienst wartet, bis jemand in der S-pushTAN-App
bestätigt, und schreibt solange „bitte freigeben“ in den Auftrag. Zusätzlich ruft er alle
BANK_ABRUF_STUNDEN selbst ab; verlangt die Bank dabei eine Freigabe, setzt er nur
`kasse.bank_status = tan_noetig` und wartet auf einen Abruf aus dem Vereinsheim.

Mehrere Online-Banking-Zugänge (z.B. Bruno und Schatzmeister*in, jede*r mit eigener
S-pushTAN-App): BANK_ZUGAENGE=bruno,joachim und je Zugang BANK_BRUNO_NUTZER/_PIN/_VEREINSHEIM.
Den Namen zeigt das Vereinsheim aus dem Profil der zugeordneten Person; hier heißt der Zugang wie sein Kürzel.
_VEREINSHEIM = Benutzername oder E-Mail im Vereinsheim: Wer dort angemeldet einen Abruf oder eine
Überweisung startet, gibt automatisch über den eigenen Zugang frei (Feld `zugang` am Auftrag).
Ohne BANK_ZUGAENGE gilt ein einzelner Zugang aus BANK_NUTZER/BANK_PIN (+ BANK_VEREINSHEIM).

Einmalig vorher je Zugang: `python einrichten.py <zugang>` (TAN-Verfahren wählen, Gerät
freigeben), siehe README.md.
"""

import datetime as dt
import hashlib
import json
import logging
import os
import re
import signal
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from decimal import Decimal

from fints.client import FinTS3PinTanClient, NeedTANResponse, NeedVOPResponse, TransactionResponse
from fints.exceptions import FinTSClientPINError, FinTSClientError

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logging.getLogger("fints").setLevel(logging.WARNING)
log = logging.getLogger("bank")

# ---------- Einstellungen (bank.env auf dem Server, Vorlage hetzner/bank.env.example) ----------
DIRECTUS = os.environ.get("BANK_DIRECTUS_URL", "http://directus:8055").rstrip("/")
TOKEN = os.environ.get("BANK_DIRECTUS_TOKEN", "")
BLZ = os.environ.get("BANK_BLZ", "")
FINTS_URL = os.environ.get("BANK_FINTS_URL", "")
IBAN = re.sub(r"\s+", "", os.environ.get("BANK_IBAN", "")).upper()
KONTOINHABER = os.environ.get("BANK_KONTOINHABER", "Koenigsdorf rueckt zusammen e.V.")
PRODUKT = os.environ.get("BANK_PRODUKT_ID", "")  # FinTS-Produktregistrierungsnummer
DATEN = os.environ.get("BANK_DATEN", "/data")
ABRUF_STUNDEN = float(os.environ.get("BANK_ABRUF_STUNDEN", "6"))
TAGE_ZURUECK = int(os.environ.get("BANK_TAGE_ZURUECK", "35"))
TAN_WARTEN = int(os.environ.get("BANK_TAN_WARTEN_SEKUNDEN", "300"))
TAKT = 10

laeuft = True


class Zugang:
    """Ein Online-Banking-Zugang (Anmeldename + PIN) mit eigener S-pushTAN-App."""

    def __init__(self, schluessel, nutzer, pin, name, vereinsheim=""):
        self.schluessel = schluessel
        # Vereinsheim-Logins (Benutzername oder E-Mail, mehrere mit Komma), denen dieser Zugang gehört
        self.vereinsheim = [v.strip().lower() for v in vereinsheim.split(",") if v.strip()]
        self.nutzer = nutzer  # Anmeldename / Legitimations-ID im Online-Banking
        self.pin = pin
        self.name = name  # für Meldungen/Logs: das Kürzel, z.B. „Bruno“ (im Vereinsheim steht der Profilname)
        self.gesperrt = False  # PIN abgelehnt → nicht mehr probieren (sonst sperrt die Bank)
        self.vollstaendig = bool(nutzer and pin)  # ohne Anmeldename/PIN wird der Zugang übersprungen
        # Einzelzugang behält den alten Dateinamen
        self.zustand = os.path.join(DATEN, "fints.bin" if schluessel == "standard" else f"fints-{schluessel}.bin")


def zugaenge_lesen():
    liste = [z.strip().lower() for z in os.environ.get("BANK_ZUGAENGE", "").split(",") if z.strip()]
    if not liste:
        return [Zugang("standard", os.environ.get("BANK_NUTZER", ""), os.environ.get("BANK_PIN", ""), "Online-Banking", os.environ.get("BANK_VEREINSHEIM", ""))]
    ergebnis = []
    for z in liste:
        if not re.fullmatch(r"[a-z0-9]{1,20}", z):
            raise SystemExit(f"BANK_ZUGAENGE: „{z}“ – nur a–z und 0–9")
        gross = z.upper()
        ergebnis.append(Zugang(z, os.environ.get(f"BANK_{gross}_NUTZER", ""), os.environ.get(f"BANK_{gross}_PIN", ""), z.capitalize(), os.environ.get(f"BANK_{gross}_VEREINSHEIM", "")))
    return ergebnis


ZUGAENGE = zugaenge_lesen()
# für den automatischen Abruf und Aufträge ohne eigenen Zugang: der erste vollständige
STANDARD = next((z for z in ZUGAENGE if z.vollstaendig), ZUGAENGE[0])


def zugang_fuer(schluessel):
    return next((z for z in ZUGAENGE if z.schluessel == schluessel and z.vollstaendig), STANDARD)


def beenden(*_):
    global laeuft
    laeuft = False


signal.signal(signal.SIGTERM, beenden)
signal.signal(signal.SIGINT, beenden)


# ---------- Directus ----------
def directus(methode, pfad, daten=None, query=None):
    url = f"{DIRECTUS}{pfad}"
    if query:
        url += "?" + urllib.parse.urlencode({k: json.dumps(v) if isinstance(v, (dict, list)) else v for k, v in query.items()})
    body = json.dumps(daten).encode() if daten is not None else None
    anfrage = urllib.request.Request(url, data=body, method=methode, headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(anfrage, timeout=30) as antwort:
            inhalt = antwort.read()
            return json.loads(inhalt).get("data") if inhalt else None
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Directus {methode} {pfad} → {e.code}: {e.read()[:300]!r}") from None


def kasse_setzen(**felder):
    try:
        directus("PATCH", "/items/kasse", felder)
    except Exception as e:  # noqa: BLE001 – Statusmeldung darf den Dienst nicht stoppen
        log.error("kasse aktualisieren: %s", e)


def auftrag_setzen(auftrag_id, **felder):
    directus("PATCH", f"/items/bank_auftraege/{auftrag_id}", felder)


def jetzt_iso():
    return dt.datetime.now(dt.timezone.utc).isoformat()


# ---------- FinTS ----------
def zustand_laden(zugang):
    try:
        with open(zugang.zustand, "rb") as f:
            return f.read()
    except FileNotFoundError:
        return None


def zustand_speichern(zugang, client):
    tmp = zugang.zustand + ".neu"
    with open(tmp, "wb") as f:
        f.write(client.deconstruct(including_private=True))
    os.replace(tmp, zugang.zustand)


def neuer_client(zugang):
    if not zugang.vollstaendig:
        raise RuntimeError(f"Für den Zugang „{zugang.name}“ fehlen Anmeldename oder PIN in bank.env.")
    if zugang.gesperrt:
        raise RuntimeError(f"Der Zugang „{zugang.name}“ ist angehalten (PIN wurde abgelehnt). Nach dem Korrigieren: docker compose restart bank")
    zustand = zustand_laden(zugang)
    if not zustand:
        raise RuntimeError(f"Der Zugang „{zugang.name}“ ist noch nicht eingerichtet – einmal `python einrichten.py {zugang.schluessel}` ausführen (README).")
    return FinTS3PinTanClient(BLZ, zugang.nutzer, zugang.pin, FINTS_URL, product_id=PRODUKT, from_data=zustand)


def zugaenge_melden():
    """Dem Vereinsheim sagen, welche Zugänge es gibt und wem sie gehören (keine PINs, keine Anmeldenamen)."""
    kasse_setzen(bank_zugaenge=[{"schluessel": z.schluessel, "name": z.name, "eingerichtet": z.vollstaendig and bool(zustand_laden(z)) and not z.gesperrt, "vereinsheim": z.vereinsheim} for z in ZUGAENGE])


class FreigabeNoetig(Exception):
    """Die Bank will eine pushTAN, aber es wartet niemand darauf (automatischer Abruf)."""


def abfrage_takt(client):
    """Wartezeiten und Höchstzahl der Statusabfragen bei pushTAN, wie die Bank sie vorgibt (BPD)."""
    try:
        p = client.get_tan_mechanisms()[client.get_current_tan_mechanism()]
    except Exception:  # noqa: BLE001
        p = None
    erste = getattr(p, "wait_before_first_poll", None) or 5
    naechste = getattr(p, "wait_before_next_poll", None) or 3
    hoechstens = getattr(p, "decoupled_max_poll_number", None) or 0
    automatisch = getattr(p, "automated_polling_allowed", None)
    return max(int(erste), 2), max(int(naechste), 2), int(hoechstens), automatisch


def freigeben(client, antwort, auftrag_id=None, text="Bitte in der S-pushTAN-App freigeben.", wer=None):
    """NeedTANResponse abarbeiten: bei pushTAN warten, bis in der App bestätigt wurde.
    Fragt im Takt der Bank nach (Wartezeit vor der ersten/nächsten Abfrage, Höchstzahl)."""
    start = time.monotonic()
    gemeldet = False
    abfragen = 0
    erste, naechste, hoechstens, automatisch = abfrage_takt(client)
    while isinstance(antwort, NeedTANResponse):
        if auftrag_id is None:
            raise FreigabeNoetig()
        if not antwort.decoupled:
            raise RuntimeError("Die Bank verlangt eine TAN zum Eintippen – bitte in der Einrichtung pushTAN (Decoupled) wählen.")
        if not gemeldet:
            hinweis = (antwort.challenge or "").strip()
            if wer:
                text = text.replace("in der S-pushTAN-App", f"in der S-pushTAN-App ({wer})")
            auftrag_setzen(auftrag_id, status="tan", meldung=f"{text} {hinweis}".strip()[:1000])
            gemeldet = True
            log.info("pushTAN: erste Abfrage nach %ss, dann alle %ss, höchstens %s, automatisch erlaubt: %s", erste, naechste, hoechstens or "∞", automatisch)
        if time.monotonic() - start > TAN_WARTEN:
            raise RuntimeError("Keine Freigabe in der S-pushTAN-App bekommen – bitte nochmal versuchen.")
        if hoechstens and abfragen >= hoechstens:
            raise RuntimeError("Die Freigabe kam nicht rechtzeitig (Höchstzahl der Nachfragen bei der Bank erreicht) – bitte nochmal versuchen und zügig in der App freigeben.")
        time.sleep(erste if abfragen == 0 else naechste)
        abfragen += 1
        # Die Empfängerprüfung ist an dieser Stelle schon erledigt (3091 „VOP-Ausführungsauftrag nicht
        # benötigt“). python-fints würde bei jeder Nachfrage erneut einen VoP-Ausführungsauftrag (HKVPA)
        # mitschicken – das lehnt die Sparkasse nach der Freigabe mit 9050/9010 ab.
        antwort.vop_result = None
        antwort = client.send_tan(antwort, "")
    if gemeldet:
        auftrag_setzen(auftrag_id, status="laeuft", meldung="Freigegeben, läuft …")
    return antwort


def konto_finden(client, auftrag_id, wer=None):
    konten = freigeben(client, client.get_sepa_accounts(), auftrag_id, wer=wer)
    for k in konten:
        if not IBAN or k.iban == IBAN:
            return k
    raise RuntimeError(f"Konto {IBAN} nicht im Online-Banking-Zugang gefunden.")


def betrag_von(wert):
    return Decimal(str(getattr(wert, "amount", wert)))


def datum_von(wert):
    if isinstance(wert, dt.datetime):
        return wert.date()
    if isinstance(wert, dt.date):
        return wert
    return dt.date.fromisoformat(str(wert)[:10])


def umsatz_roh(datum, betrag, iban, zweck, n):
    """Gleiche Formel wie umsatzRoh() in shared/utils/kasse.ts – sonst gibt es Doppelte."""
    zweck = re.sub(r"\s+", " ", zweck or "").strip().lower()
    cent = int((betrag * 100).quantize(Decimal("1"), rounding="ROUND_HALF_UP"))
    iban = re.sub(r"\s+", "", iban or "").upper()
    return f"{datum.isoformat()}|{cent}|{iban}|{zweck}|{n}"


def umsaetze_speichern(transaktionen):
    neu = []
    gesehen = {}
    for t in transaktionen:
        d = t.data
        datum = datum_von(d.get("date") or d.get("entry_date"))
        betrag = betrag_von(d.get("amount"))
        if betrag == 0:
            continue
        iban = (d.get("applicant_iban") or "").replace(" ", "").upper()
        zweck = re.sub(r"\s+", " ", d.get("purpose") or "").strip()
        basis = umsatz_roh(datum, betrag, iban, zweck, 0)
        n = gesehen.get(basis, 0)
        gesehen[basis] = n + 1
        neu.append({
            "schluessel": hashlib.sha1(umsatz_roh(datum, betrag, iban, zweck, n).encode()).hexdigest(),
            "datum": datum.isoformat(),
            "betrag": str(betrag),
            "gegenpartei": (d.get("applicant_name") or "")[:200] or None,
            "gegen_iban": iban[:40] or None,
            "verwendungszweck": zweck[:2000] or None,
            "buchungstext": (d.get("posting_text") or "")[:120] or None,
            "quelle": "bank",
        })
    if not neu:
        return 0
    vorhanden = set()
    for i in range(0, len(neu), 100):
        teil = [u["schluessel"] for u in neu[i:i + 100]]
        for u in directus("GET", "/items/bank_umsaetze", query={"fields": "schluessel", "filter": {"schluessel": {"_in": teil}}, "limit": -1}) or []:
            vorhanden.add(u["schluessel"])
    anlegen = [u for u in neu if u["schluessel"] not in vorhanden]
    for i in range(0, len(anlegen), 100):
        directus("POST", "/items/bank_umsaetze", anlegen[i:i + 100])
    return len(anlegen)


def abrufen(zugang, auftrag_id=None):
    """Kontostand und Umsätze der letzten Wochen holen. Ohne auftrag_id = automatisch (ohne TAN)."""
    client = neuer_client(zugang)
    wer = zugang.name
    with client:
        freigeben(client, client.init_tan_response, auftrag_id, "Anmeldung: bitte in der S-pushTAN-App freigeben.", wer)
        konto = konto_finden(client, auftrag_id, wer)
        saldo = freigeben(client, client.get_balance(konto), auftrag_id, wer=wer)
        start = dt.date.today() - dt.timedelta(days=TAGE_ZURUECK)
        transaktionen = freigeben(client, client.get_transactions(konto, start, dt.date.today()), auftrag_id, "Umsätze: bitte in der S-pushTAN-App freigeben.", wer)
    zustand_speichern(zugang, client)
    neu = umsaetze_speichern(transaktionen or [])
    stand = betrag_von(saldo.amount) if saldo is not None else None
    kasse_setzen(kontostand=str(stand) if stand is not None else None, kontostand_am=jetzt_iso(), bank_status="ok", bank_meldung=None)
    log.info("Abruf: Kontostand %s, %d neue Umsätze", stand, neu)
    return f"Kontostand {stand} €, {neu} neue Umsätze."


# Antwortcodes der Bank, die heißen: NICHT ausgeführt (auch wenn kein „Fehler“ gemeldet wird)
#   3040 Auftrag nur teilweise ausgeführt · 3093 Namensabgleich noch in Bearbeitung
#   3945 Freigabe kann nicht erteilt werden · 3956 Freigabe steht noch aus · 9xxx Fehler
NICHT_AUSGEFUEHRT = {"3040", "3093", "3945", "3956"}


def ausgefuehrt(antwort):
    """Nur als erledigt werten, wenn die Bank ausdrücklich „ausgeführt/entgegengenommen“ meldet."""
    codes = [r.code for r in antwort.responses]
    if any(c.startswith("9") or c in NICHT_AUSGEFUEHRT for c in codes):
        return False
    return any(c in ("0010", "0020") for c in codes)


def ueberweisen(zugang, auftrag):
    """EINE Überweisung je Auftrag. Mehrere Posten (Auslagen derselben Person) gehen über den
    Gesamtbetrag an dieselbe IBAN, alle Auslagen im Verwendungszweck. Keine SEPA-Sammelüberweisung –
    die bleibt bei der Sparkasse an der Empfängerprüfung hängen (3093/3945)."""
    posten = auftrag.get("posten") or []
    if not posten:
        raise RuntimeError("Der Auftrag enthält keine Überweisung.")
    ibans = {re.sub(r"\s+", "", str(x["iban"])).upper() for x in posten}
    if len(ibans) != 1:
        raise RuntimeError("Ein Auftrag darf nur an eine IBAN gehen – nichts überwiesen.")
    p = posten[0]
    cent = 0
    for x in posten:
        c = int((Decimal(str(x["betrag"])) * 100).quantize(Decimal("1")))
        if c <= 0:
            raise RuntimeError("Ungültiger Betrag im Auftrag.")
        cent += c
    summe = Decimal(cent) / 100
    if len(posten) > 1:
        titel = ", ".join(re.sub(r"^Erstattung Auslage\s*", "", str(x["zweck"])) for x in posten)
        zweck = f"Erstattung Auslagen: {titel}"
    else:
        zweck = str(p["zweck"])
    if auftrag.get("summe") is not None and abs(Decimal(str(auftrag["summe"])) - summe) > Decimal("0.005"):
        raise RuntimeError("Summe passt nicht zu den Posten – Auftrag nicht ausgeführt.")
    client = neuer_client(zugang)
    wer = zugang.name
    with client:
        freigeben(client, client.init_tan_response, auftrag["id"], "Anmeldung: bitte in der S-pushTAN-App freigeben.", wer)
        konto = konto_finden(client, auftrag["id"], wer)
        # Weg der Bibliothek: SEPA-Format, das die Bank anbietet (pain.001.001.09 vor .03 – .03 ist
        # seit 11/2025 abgekündigt), Ausführungsdatum 1999-01-01 = „sofort“ (DK-Konvention)
        hispas = client.bpd.find_segment_first("HISPAS")
        log.info("SEPA-Formate der Bank: %s", list(hispas.parameter.supported_sepa_formats) if hispas else "?")
        antwort = client.simple_sepa_transfer(
            konto, re.sub(r"\s+", "", str(p["iban"])).upper(), None, str(p["name"])[:70], summe,
            KONTOINHABER[:70], zweck[:140], endtoend_id=f"VH{auftrag['id']}"[:35],
        )
        if isinstance(antwort, NeedVOPResponse):
            ergebnis = getattr(antwort.vop_result, "vop_single_result", None)
            art = getattr(ergebnis, "result", "") if ergebnis else ""
            if art == "RCVC":
                # Name passt genau, die Bank will die Prüfung nur noch bestätigt haben → weiter zur pushTAN
                antwort = client.approve_vop_response(antwort)
            else:
                # Name passt nicht (genau) zur IBAN → nicht blind bestätigen
                name = getattr(ergebnis, "close_match_name", None) if ergebnis else None
                text = {"RVMC": f"Der Name passt nur ungefähr (Bank kennt: „{name}“).", "RVNM": "Der Name passt nicht zur IBAN.", "RVNA": "Die Bank konnte den Namen nicht prüfen.", "PDNG": "Die Namensprüfung der Bank ist noch nicht fertig."}.get(art, "Die Empfängerprüfung hat nicht bestätigt.")
                raise RuntimeError(f"{text} Nicht überwiesen – bitte Name/IBAN prüfen oder per GiroCode in der Banking-App überweisen.")
        antwort = freigeben(client, antwort, auftrag["id"], f"Überweisung {summe} € an {str(p['name'])[:40]}: bitte in der S-pushTAN-App freigeben.", wer)
    zustand_speichern(zugang, client)
    if not isinstance(antwort, TransactionResponse):
        raise RuntimeError(f"Unerwartete Antwort der Bank – nichts als erledigt gewertet: {antwort!r}"[:500])
    meldungen = "; ".join(f"{r.code} {r.text}" for r in antwort.responses)
    if not ausgefuehrt(antwort):
        raise RuntimeError(f"Nicht ausgeführt laut Bank: {meldungen}"[:1000])
    log.info("Überweisung %s: %s € (%s)", auftrag["id"], summe, meldungen)
    return f"Überwiesen: {summe} €. {meldungen}"[:1000]


# ---------- Schleife ----------
def naechster_auftrag():
    liste = directus("GET", "/items/bank_auftraege", query={"fields": "id,art,posten,summe,zugang", "filter": {"status": {"_eq": "offen"}}, "sort": "id", "limit": 1})
    return liste[0] if liste else None


def pin_abgelehnt(zugang):
    """Diesen Zugang nicht mehr benutzen – nach wenigen Fehlversuchen sperrt die Sparkasse ihn."""
    log.error("PIN für Zugang %s abgelehnt – Zugang angehalten", zugang.schluessel)
    zugang.gesperrt = True
    zugaenge_melden()
    kasse_setzen(bank_status="fehler", bank_meldung=f"PIN von „{zugang.name}“ abgelehnt – dieser Zugang ist angehalten. In bank.env korrigieren, dann: docker compose up -d bank")


def bearbeiten(auftrag):
    zugang = zugang_fuer(auftrag.get("zugang"))
    auftrag_setzen(auftrag["id"], status="laeuft", meldung=f"Verbinde mit der Bank ({zugang.name}) …")
    try:
        meldung = ueberweisen(zugang, auftrag) if auftrag["art"] == "ueberweisung" else abrufen(zugang, auftrag["id"])
        auftrag_setzen(auftrag["id"], status="erledigt", meldung=meldung, erledigt_am=jetzt_iso())
    except FinTSClientPINError:
        auftrag_setzen(auftrag["id"], status="fehler", meldung=f"Die Bank hat die PIN von „{zugang.name}“ abgelehnt. Bitte prüfen – nach mehreren Fehlversuchen sperrt die Sparkasse den Zugang!")
        pin_abgelehnt(zugang)
    except (FinTSClientError, RuntimeError, ValueError, KeyError) as e:
        log.error("Auftrag %s: %s", auftrag["id"], e)
        auftrag_setzen(auftrag["id"], status="fehler", meldung=str(e)[:1000])
    except Exception as e:  # noqa: BLE001
        log.exception("Auftrag %s", auftrag["id"])
        auftrag_setzen(auftrag["id"], status="fehler", meldung=f"Unerwarteter Fehler: {e}"[:1000])


def automatisch():
    # über den ersten eingerichteten Zugang (STANDARD zuerst)
    zugang = next((z for z in [STANDARD, *ZUGAENGE] if z.vollstaendig and zustand_laden(z) and not z.gesperrt), None)
    if not zugang:
        return
    try:
        abrufen(zugang)
    except FreigabeNoetig:
        kasse_setzen(bank_status="tan_noetig", bank_meldung=f"Die Sparkasse möchte eine neue Freigabe. Im Vereinsheim „Kontostand + Umsätze jetzt abrufen“ (über {zugang.name}) und in der S-pushTAN-App bestätigen.")
    except FinTSClientPINError:
        pin_abgelehnt(zugang)
    except Exception as e:  # noqa: BLE001
        log.error("Automatischer Abruf: %s", e)
        kasse_setzen(bank_status="fehler", bank_meldung=f"Automatischer Abruf fehlgeschlagen: {e}"[:1000])


def main():
    pflicht = {"BANK_DIRECTUS_TOKEN": TOKEN, "BANK_BLZ": BLZ, "BANK_FINTS_URL": FINTS_URL, "BANK_IBAN": IBAN, "BANK_PRODUKT_ID": PRODUKT}
    fehlt = [n for n, w in pflicht.items() if not w]
    # Zugänge ohne Anmeldename/PIN (z.B. noch nicht ausgefüllt) überspringen statt alles anzuhalten
    for z in ZUGAENGE:
        if not z.vollstaendig:
            vorsilbe = "BANK" if z.schluessel == "standard" else f"BANK_{z.schluessel.upper()}"
            log.warning("Zugang „%s“ übersprungen: %s_NUTZER oder %s_PIN fehlt in bank.env", z.name, vorsilbe, vorsilbe)
    if not any(z.vollstaendig for z in ZUGAENGE):
        fehlt.append("mindestens ein Zugang mit …_NUTZER und …_PIN")
    if fehlt:
        log.error("Es fehlen Einstellungen in bank.env: %s – Dienst wartet.", ", ".join(fehlt))
        while laeuft:
            time.sleep(60)
        return
    zugaenge_melden()
    if not any(z.vollstaendig and zustand_laden(z) for z in ZUGAENGE):
        kasse_setzen(bank_status="fehler", bank_meldung="Bank-Dienst läuft, ist aber noch nicht eingerichtet (einrichten.py).")
    log.info("Bank-Dienst läuft (Konto %s…, Zugänge: %s, Abruf alle %s h)", IBAN[:8], ", ".join(z.name for z in ZUGAENGE if z.vollstaendig), ABRUF_STUNDEN)
    naechster_abruf = 0.0
    lebenszeichen = 0.0
    while laeuft:
        try:
            if time.monotonic() - lebenszeichen > 300:
                kasse_setzen(bank_lebenszeichen=jetzt_iso())
                lebenszeichen = time.monotonic()
            auftrag = naechster_auftrag()
            if auftrag:
                bearbeiten(auftrag)
                if auftrag["art"] == "abruf":
                    naechster_abruf = time.monotonic() + ABRUF_STUNDEN * 3600
                continue
            if ABRUF_STUNDEN > 0 and time.monotonic() >= naechster_abruf:
                stand = directus("GET", "/items/kasse", query={"fields": "bank_status"}) or {}
                if stand.get("bank_status") != "tan_noetig":
                    automatisch()
                naechster_abruf = time.monotonic() + ABRUF_STUNDEN * 3600
        except Exception as e:  # noqa: BLE001 – Directus kurz weg o.ä.: weiter versuchen
            log.error("Schleife: %s", e)
            time.sleep(30)
        time.sleep(TAKT)


if __name__ == "__main__":
    main()
    sys.exit(0)
