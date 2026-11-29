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

Einmalig vorher: `python einrichten.py` (TAN-Verfahren wählen, Gerät freigeben), siehe README.md.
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
from sepaxml import SepaTransfer

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logging.getLogger("fints").setLevel(logging.WARNING)
log = logging.getLogger("bank")

# ---------- Einstellungen (hetzner/.env) ----------
DIRECTUS = os.environ.get("BANK_DIRECTUS_URL", "http://directus:8055").rstrip("/")
TOKEN = os.environ.get("BANK_DIRECTUS_TOKEN", "")
BLZ = os.environ.get("BANK_BLZ", "")
NUTZER = os.environ.get("BANK_NUTZER", "")  # Anmeldename / Legitimations-ID im Online-Banking
PIN = os.environ.get("BANK_PIN", "")
FINTS_URL = os.environ.get("BANK_FINTS_URL", "")
IBAN = re.sub(r"\s+", "", os.environ.get("BANK_IBAN", "")).upper()
KONTOINHABER = os.environ.get("BANK_KONTOINHABER", "Koenigsdorf rueckt zusammen e.V.")
PRODUKT = os.environ.get("BANK_PRODUKT_ID", "")  # FinTS-Produktregistrierungsnummer
ZUSTAND = os.environ.get("BANK_ZUSTAND", "/data/fints.bin")
ABRUF_STUNDEN = float(os.environ.get("BANK_ABRUF_STUNDEN", "6"))
TAGE_ZURUECK = int(os.environ.get("BANK_TAGE_ZURUECK", "35"))
TAN_WARTEN = int(os.environ.get("BANK_TAN_WARTEN_SEKUNDEN", "300"))
TAKT = 10

laeuft = True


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
def zustand_laden():
    try:
        with open(ZUSTAND, "rb") as f:
            return f.read()
    except FileNotFoundError:
        return None


def zustand_speichern(client):
    tmp = ZUSTAND + ".neu"
    with open(tmp, "wb") as f:
        f.write(client.deconstruct(including_private=True))
    os.replace(tmp, ZUSTAND)


def neuer_client():
    zustand = zustand_laden()
    if not zustand:
        raise RuntimeError("Noch nicht eingerichtet – einmal `python einrichten.py` ausführen (README).")
    return FinTS3PinTanClient(BLZ, NUTZER, PIN, FINTS_URL, product_id=PRODUKT, from_data=zustand)


class FreigabeNoetig(Exception):
    """Die Bank will eine pushTAN, aber es wartet niemand darauf (automatischer Abruf)."""


def freigeben(client, antwort, auftrag_id=None, text="Bitte in der S-pushTAN-App freigeben."):
    """NeedTANResponse abarbeiten: bei pushTAN warten, bis in der App bestätigt wurde."""
    start = time.monotonic()
    gemeldet = False
    while isinstance(antwort, NeedTANResponse):
        if auftrag_id is None:
            raise FreigabeNoetig()
        if not antwort.decoupled:
            raise RuntimeError("Die Bank verlangt eine TAN zum Eintippen – bitte in der Einrichtung pushTAN (Decoupled) wählen.")
        if not gemeldet:
            hinweis = (antwort.challenge or "").strip()
            auftrag_setzen(auftrag_id, status="tan", meldung=f"{text} {hinweis}".strip()[:1000])
            gemeldet = True
        if time.monotonic() - start > TAN_WARTEN:
            raise RuntimeError("Keine Freigabe in der S-pushTAN-App bekommen – bitte nochmal versuchen.")
        time.sleep(3)
        antwort = client.send_tan(antwort, "")
    if gemeldet:
        auftrag_setzen(auftrag_id, status="laeuft", meldung="Freigegeben, läuft …")
    return antwort


def konto_finden(client, auftrag_id):
    konten = freigeben(client, client.get_sepa_accounts(), auftrag_id)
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


def abrufen(auftrag_id=None):
    """Kontostand und Umsätze der letzten Wochen holen. Ohne auftrag_id = automatisch (ohne TAN)."""
    client = neuer_client()
    with client:
        freigeben(client, client.init_tan_response, auftrag_id, "Anmeldung: bitte in der S-pushTAN-App freigeben.")
        konto = konto_finden(client, auftrag_id)
        saldo = freigeben(client, client.get_balance(konto), auftrag_id)
        start = dt.date.today() - dt.timedelta(days=TAGE_ZURUECK)
        transaktionen = freigeben(client, client.get_transactions(konto, start, dt.date.today()), auftrag_id, "Umsätze: bitte in der S-pushTAN-App freigeben.")
    zustand_speichern(client)
    neu = umsaetze_speichern(transaktionen or [])
    stand = betrag_von(saldo.amount) if saldo is not None else None
    kasse_setzen(kontostand=str(stand) if stand is not None else None, kontostand_am=jetzt_iso(), bank_status="ok", bank_meldung=None)
    log.info("Abruf: Kontostand %s, %d neue Umsätze", stand, neu)
    return f"Kontostand {stand} €, {neu} neue Umsätze."


def ueberweisen(auftrag):
    posten = auftrag.get("posten") or []
    if not posten:
        raise RuntimeError("Der Auftrag enthält keine Überweisungen.")
    sepa = SepaTransfer({"name": KONTOINHABER[:70], "IBAN": IBAN, "batch": len(posten) > 1, "currency": "EUR", "domestic": True}, clean=True)
    summe = Decimal("0")
    for i, p in enumerate(posten):
        cent = int((Decimal(str(p["betrag"])) * 100).quantize(Decimal("1")))
        if cent <= 0:
            raise RuntimeError("Ungültiger Betrag im Auftrag.")
        summe += Decimal(cent) / 100
        sepa.add_payment({
            "name": str(p["name"])[:70],
            "IBAN": re.sub(r"\s+", "", str(p["iban"])).upper(),
            "amount": cent,
            "execution_date": dt.date.today(),
            "description": str(p["zweck"])[:140],
            "endtoend_id": f"VH{auftrag['id']}X{i}"[:35],
        })
    if auftrag.get("summe") is not None and abs(Decimal(str(auftrag["summe"])) - summe) > Decimal("0.005"):
        raise RuntimeError("Summe passt nicht zu den Posten – Auftrag nicht ausgeführt.")
    xml = sepa.export(validate=True).decode()

    client = neuer_client()
    with client:
        freigeben(client, client.init_tan_response, auftrag["id"], "Anmeldung: bitte in der S-pushTAN-App freigeben.")
        konto = konto_finden(client, auftrag["id"])
        antwort = client.sepa_transfer(konto, xml, multiple=len(posten) > 1, control_sum=summe if len(posten) > 1 else None)
        if isinstance(antwort, NeedVOPResponse):
            # Empfängerüberprüfung: Name passt nicht (genau) zur IBAN → nicht blind bestätigen
            ergebnis = getattr(antwort.vop_result, "vop_single_result", None)
            art = getattr(ergebnis, "result", "") if ergebnis else ""
            name = getattr(ergebnis, "close_match_name", None) if ergebnis else None
            text = {"RVMC": f"Der Name passt nur ungefähr (Bank kennt: „{name}“).", "RVNM": "Der Name passt nicht zur IBAN.", "RVNA": "Die Bank konnte den Namen nicht prüfen."}.get(art, "Die Empfängerprüfung hat nicht bestätigt.")
            raise RuntimeError(f"{text} Nicht überwiesen – bitte Name/IBAN prüfen oder per GiroCode in der Banking-App überweisen.")
        antwort = freigeben(client, antwort, auftrag["id"], f"Überweisung {summe} €: bitte in der S-pushTAN-App freigeben.")
    zustand_speichern(client)
    if not isinstance(antwort, TransactionResponse):
        raise RuntimeError(f"Unerwartete Antwort der Bank: {antwort!r}"[:500])
    meldungen = "; ".join(f"{r.code} {r.text}" for r in antwort.responses)
    if str(antwort.status).endswith("ERROR"):
        raise RuntimeError(f"Bank hat abgelehnt: {meldungen}"[:1000])
    log.info("Überweisung %s: %s € (%s)", auftrag["id"], summe, meldungen)
    return f"Überwiesen: {summe} €. {meldungen}"[:1000]


# ---------- Schleife ----------
def naechster_auftrag():
    liste = directus("GET", "/items/bank_auftraege", query={"fields": "id,art,posten,summe", "filter": {"status": {"_eq": "offen"}}, "sort": "id", "limit": 1})
    return liste[0] if liste else None


def bearbeiten(auftrag):
    auftrag_setzen(auftrag["id"], status="laeuft", meldung="Verbinde mit der Bank …")
    try:
        meldung = ueberweisen(auftrag) if auftrag["art"] == "ueberweisung" else abrufen(auftrag["id"])
        auftrag_setzen(auftrag["id"], status="erledigt", meldung=meldung, erledigt_am=jetzt_iso())
    except FinTSClientPINError:
        log.error("PIN falsch")
        auftrag_setzen(auftrag["id"], status="fehler", meldung="Die Bank hat die PIN abgelehnt. Bitte BANK_PIN prüfen – nach mehreren Fehlversuchen sperrt die Sparkasse den Zugang!")
        kasse_setzen(bank_status="fehler", bank_meldung="PIN abgelehnt – Bank-Dienst angehalten, bis er neu gestartet wird.")
        raise SystemExit(1)  # nicht weiter probieren, sonst sperrt die Bank
    except (FinTSClientError, RuntimeError, ValueError, KeyError) as e:
        log.error("Auftrag %s: %s", auftrag["id"], e)
        auftrag_setzen(auftrag["id"], status="fehler", meldung=str(e)[:1000])
    except Exception as e:  # noqa: BLE001
        log.exception("Auftrag %s", auftrag["id"])
        auftrag_setzen(auftrag["id"], status="fehler", meldung=f"Unerwarteter Fehler: {e}"[:1000])


def automatisch():
    try:
        abrufen()
    except FreigabeNoetig:
        kasse_setzen(bank_status="tan_noetig", bank_meldung="Die Sparkasse möchte eine neue Freigabe. Im Vereinsheim „Kontostand + Umsätze jetzt abrufen“ und in der S-pushTAN-App bestätigen.")
    except FinTSClientPINError:
        kasse_setzen(bank_status="fehler", bank_meldung="PIN abgelehnt – Bank-Dienst angehalten.")
        raise SystemExit(1)
    except Exception as e:  # noqa: BLE001
        log.error("Automatischer Abruf: %s", e)
        kasse_setzen(bank_status="fehler", bank_meldung=f"Automatischer Abruf fehlgeschlagen: {e}"[:1000])


def main():
    fehlt = [n for n, w in {"BANK_DIRECTUS_TOKEN": TOKEN, "BANK_BLZ": BLZ, "BANK_NUTZER": NUTZER, "BANK_PIN": PIN, "BANK_FINTS_URL": FINTS_URL, "BANK_IBAN": IBAN, "BANK_PRODUKT_ID": PRODUKT}.items() if not w]
    if fehlt:
        log.error("Es fehlen Einstellungen in hetzner/.env: %s – Dienst wartet.", ", ".join(fehlt))
        while laeuft:
            time.sleep(60)
        return
    if not zustand_laden():
        kasse_setzen(bank_status="fehler", bank_meldung="Bank-Dienst läuft, ist aber noch nicht eingerichtet (einrichten.py).")
    log.info("Bank-Dienst läuft (Konto %s…, Abruf alle %s h)", IBAN[:8], ABRUF_STUNDEN)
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
            if ABRUF_STUNDEN > 0 and time.monotonic() >= naechster_abruf and zustand_laden():
                stand = directus("GET", "/items/kasse", query={"fields": "bank_status"}) or {}
                if stand.get("bank_status") != "tan_noetig":
                    automatisch()
                naechster_abruf = time.monotonic() + ABRUF_STUNDEN * 3600
        except SystemExit:
            raise
        except Exception as e:  # noqa: BLE001 – Directus kurz weg o.ä.: weiter versuchen
            log.error("Schleife: %s", e)
            time.sleep(30)
        time.sleep(TAKT)


if __name__ == "__main__":
    try:
        main()
    except SystemExit as e:
        # bei PIN-Fehler: nicht sofort neu starten (Docker restart) → lange warten
        if e.code:
            log.error("Angehalten. Nach dem Korrigieren: docker compose restart bank")
            while laeuft:
                time.sleep(3600)
        sys.exit(0)
