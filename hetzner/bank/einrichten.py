"""Bank-Dienst einmalig einrichten (im Terminal auf dem Server, siehe README.md):

    docker compose run --rm bank python einrichten.py

Fragt die Bank nach den TAN-Verfahren, lässt pushTAN wählen, meldet dieses „Gerät“ an (einmal in
der S-pushTAN-App freigeben), zeigt die Konten und einen Probe-Kontostand. Der Zustand (System-ID,
TAN-Verfahren, Bankparameter – keine PIN) landet in BANK_ZUSTAND, damit der Dienst später ohne
Rückfragen läuft. Kann jederzeit wiederholt werden (z.B. neues Handy für pushTAN).
"""

import time

from fints.client import NeedTANResponse

import bank


def warten(client, antwort):
    while isinstance(antwort, NeedTANResponse):
        if not antwort.decoupled:
            tan = input(f"TAN eingeben ({antwort.challenge}): ").strip()
            antwort = client.send_tan(antwort, tan)
            continue
        print("→ Bitte in der S-pushTAN-App freigeben … (wartet)")
        time.sleep(4)
        antwort = client.send_tan(antwort, "")
    return antwort


def main():
    fehlt = [n for n in ("BLZ", "NUTZER", "PIN", "FINTS_URL", "PRODUKT") if not getattr(bank, n)]
    if fehlt:
        raise SystemExit(f"Erst in hetzner/.env eintragen: {', '.join('BANK_' + ('PRODUKT_ID' if n == 'PRODUKT' else n) for n in fehlt)}")
    zustand = bank.zustand_laden()
    client = bank.FinTS3PinTanClient(bank.BLZ, bank.NUTZER, bank.PIN, bank.FINTS_URL, product_id=bank.PRODUKT, from_data=zustand)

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
    bank.zustand_speichern(client)
    print(f"\nGespeichert in {bank.ZUSTAND}. Jetzt: docker compose up -d bank")
    bank.kasse_setzen(bank_status="ok", bank_meldung=None)


if __name__ == "__main__":
    main()
