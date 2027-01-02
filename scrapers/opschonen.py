"""Schoont de opgeslagen data op. Draait in de workflows na de scrapers."""
import json
from datetime import datetime
from zoneinfo import ZoneInfo

import ontdubbel


def lees(naam):
    with open(f"data/{naam}.json", encoding="utf-8") as f:
        return json.load(f)


def bewaar(naam, data, oud):
    if data == oud:
        return
    with open(f"data/{naam}.json", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"opgeschoond: {naam} {len(oud)} -> {len(data)}")


for naam in ("moties", "vergaderingen", "woningsluitingen", "aanbestedingen"):
    bewaar(naam, getattr(ontdubbel, naam)(lees(naam)), lees(naam))

oud_actief, oud_geschiedenis = lees("cameras_actief"), lees("cameras_geschiedenis")
vandaag = datetime.now(ZoneInfo("Europe/Amsterdam")).date().isoformat()
actief, geschiedenis = ontdubbel.cameras(lees("cameras_actief") + lees("cameras_geschiedenis"), vandaag)
bewaar("cameras_actief", actief, oud_actief)
bewaar("cameras_geschiedenis", geschiedenis, oud_geschiedenis)
