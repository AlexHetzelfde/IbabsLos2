"""Houdt dubbele en valse regels uit de data. Gebruikt door de scrapers."""
import re


def moties(lijst):
    # iBabs zet dezelfde motie onder meerdere agendapunten, elk met een eigen id.
    uniek = {}
    for m in lijst:
        code = re.search(r"\d{2}[AM]\d+", m.get("titel") or "")
        sleutel = (code.group() if code else m.get("id"), m.get("datum"), m.get("indiener"))
        score = (m.get("voor_pct") is not None, m.get("status") in ("aangenomen", "verworpen"), bool(m.get("status")))
        if sleutel not in uniek or score > uniek[sleutel][0]:
            uniek[sleutel] = (score, m)
    return [m for _, m in uniek.values()]


def vergaderingen(lijst):
    uniek = {}
    for v in lijst:
        titel = v.get("titel") or ""
        if "TEST" in titel or "Niet benodigd" in titel:
            continue
        sleutel = (v.get("datum"), titel)
        if sleutel not in uniek or len(v.get("agendapunten") or []) > len(uniek[sleutel].get("agendapunten") or []):
            uniek[sleutel] = v
    return list(uniek.values())


def woningsluitingen(lijst):
    # Alleen koppen die echt over een sluiting gaan.
    return [w for w in lijst if re.search(r"woningsluiting|gesloten|dicht\b|op slot", w.get("titel") or "", re.I)]
