"""Bank-Dienst einmalig einrichten (im Terminal auf dem Server, siehe README.md):

    docker compose run --rm bank python einrichten.py            (einziger Zugang)
    docker compose run --rm bank python einrichten.py kasse      (Zugang „kasse“ aus BANK_ZUGAENGE)

Fragt die Bank nach den TAN-Verfahren, lässt pushTAN wählen, meldet dieses „Gerät“ an (einmal in
der S-pushTAN-App freigeben), zeigt die Konten und einen Probe-Kontostand. Der Zustand (System-ID,
TAN-Verfahren, Bankparameter – keine PIN) landet in data/bank/fints[-<zugang>].bin, damit der Dienst später ohne
Rückfragen läuft. Kann jederzeit wiederholt werden (z.B. neues Handy für pushTAN).
"""

import sys
import time

from fints.client import NeedTANResponse

import bank


def warten(client, antwort):
    while isinstance(antwort, NeedTANResponse):
        if not antwort.decoupled:
            tan = input(f"TAN eingeben ({antwort.challenge}): ").strip()
            antwort = client.send_tan(antwort, tan)
            continue
        print("→ Bitte in der S-pushTAN-App auf dem Handy dieses Zugangs freigeben … (wartet)")
        time.sleep(4)
        antwort = client.send_tan(antwort, "")
    return antwort


def main():
    if len(sys.argv) > 1:
        zugang = next((z for z in bank.ZUGAENGE if z.schluessel == sys.argv[1].lower()), None)
        if not zugang:
            raise SystemExit(f"Zugang „{sys.argv[1]}“ gibt es nicht. Vorhanden: {', '.join(z.schluessel for z in bank.ZUGAENGE)}")
    elif len(bank.ZUGAENGE) == 1:
        zugang = bank.ZUGAENGE[0]
    else:
        raise SystemExit(f"Welcher Zugang? python einrichten.py <{'|'.join(z.schluessel for z in bank.ZUGAENGE)}>")
    vorsilbe = "BANK" if zugang.schluessel == "standard" else f"BANK_{zugang.schluessel.upper()}"
    fehlt = [n for n, w in {"BANK_BLZ": bank.BLZ, "BANK_FINTS_URL": bank.FINTS_URL, "BANK_PRODUKT_ID": bank.PRODUKT, f"{vorsilbe}_NUTZER": zugang.nutzer, f"{vorsilbe}_PIN": zugang.pin}.items() if not w]
    if fehlt:
        raise SystemExit(f"Erst in hetzner/.env eintragen: {', '.join(fehlt)}")
    print(f"Richte Zugang „{zugang.name}“ ein (Anmeldename {zugang.nutzer[:3]}…).")
    zustand = bank.zustand_laden(zugang)
    client = bank.FinTS3PinTanClient(bank.BLZ, zugang.nutzer, zugang.pin, bank.FINTS_URL, product_id=bank.PRODUKT, from_data=zustand)

    # TAN-Verfahren: pushTAN (Decoupled) wird gebraucht, damit der Dienst ohne Eintippen auskommt
    if not client.get_current_tan_mechanism() or input("TAN-Verfahren neu wählen? [j/N] ").strip().lower() == "j":
        client.fetch_tan_mechanisms()
        verfahren = list(client.get_tan_mechanisms().items())
        print("\nTAN-Verfahren der Bank:")
        for i, (nr, p) in enumerate(verfahren):
            print(f"  {i}: {nr} {p.name}")
        vorschlag = next((i for i, (_, p) in enumerate(verfahren) if "push" in (p.name or "").lower()), 0)
        wahl = input(f"Welches? (pushTAN empfohlen) [{vorschlag}] ").strip()
        client.set_tan_mechanism(verfahren[int(wahl) if wahl else vorschlag][0])

    if client.selected_tan_medium is None and client.is_tan_media_required():
        medien = client.get_tan_media()[1]
        if not medien:
            client.selected_tan_medium = ""
        elif len(medien) == 1:
            client.set_tan_medium(medien[0])
        else:
            for i, m in enumerate(medien):
                print(f"  {i}: {m.tan_medium_name}")
            client.set_tan_medium(medien[int(input("Welches Gerät? ").strip() or 0)])

    with client:
        warten(client, client.init_tan_response)
        konten = warten(client, client.get_sepa_accounts())
        print("\nKonten in diesem Zugang:")
        for k in konten:
            print(f"  {k.iban}{'   ← BANK_IBAN' if k.iban == bank.IBAN else ''}")
        konto = next((k for k in konten if k.iban == bank.IBAN), None)
        if konto:
            saldo = warten(client, client.get_balance(konto))
            print(f"\nKontostand: {saldo.amount if saldo else '?'}")
        else:
            print(f"\n⚠ BANK_IBAN ({bank.IBAN or 'leer'}) ist nicht dabei – bitte in hetzner/.env korrigieren.")
    bank.zustand_speichern(zugang, client)
    print(f"\nGespeichert in {zugang.zustand}. Jetzt: docker compose up -d bank (bzw. restart)")
    bank.zugaenge_melden()
    bank.kasse_setzen(bank_status="ok", bank_meldung=None)


if __name__ == "__main__":
    main()
