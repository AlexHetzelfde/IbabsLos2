"""Houdt dubbele en valse regels uit de data. Gebruikt door de scrapers."""
import re
from datetime import date, timedelta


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


def aanbestedingen(lijst):
    # Dezelfde publicatie staat soms meerdere keren binnen één procedure.
    for a in lijst:
        a["publicaties"] = list({p.get("publicatienummer") or str(p): p for p in a.get("publicaties") or []}.values())
    return lijst


def cameras(lijst, vandaag):
    """Voegt regels van dezelfde plek samen als de besluiten op elkaar aansluiten.
    Geeft (actief, geschiedenis) terug. Een echte onderbreking blijft twee regels."""
    def straat(c):
        return re.sub(r"\s+(in|te)\s+\S+$", "", c.get("camera") or "").strip().lower()

    plaatsen = {}
    for c in lijst:
        if c.get("plaats"):
            plaatsen.setdefault(straat(c), set()).add(c["plaats"])

    def plek(c):
        bekend = plaatsen.get(straat(c), set())
        return (straat(c), c.get("plaats") or (next(iter(bekend)) if len(bekend) == 1 else ""))

    samen = []
    for c in sorted(lijst, key=lambda c: (plek(c), c.get("start") or "")):
        vorige = samen[-1] if samen else None
        if vorige and plek(vorige) == plek(c) and date.fromisoformat(c["start"]) <= date.fromisoformat(vorige["eind"]) + timedelta(days=1):
            vorige["eind"] = max(vorige["eind"], c["eind"])
            vorige["plaats"] = vorige.get("plaats") or c.get("plaats")
            vorige["camera"] = max(vorige["camera"], c["camera"], key=len)
            vorige["periodes"] += c.get("periodes") or []
            labels = set(vorige.get("labels") or []) | set(c.get("labels") or [])
            if labels:
                vorige["labels"] = sorted(labels)
        else:
            samen.append({**c, "periodes": list(c.get("periodes") or [])})
    for c in samen:
        uniek = {p.get("link") or str(p): p for p in c["periodes"]}
        c["periodes"] = sorted(uniek.values(), key=lambda p: p.get("start") or "")
        c["keer_verlengd"] = sum("verlenging" in (p.get("titel") or "").lower() for p in c["periodes"])
    samen.sort(key=lambda c: c["eind"], reverse=True)
    return [c for c in samen if c["eind"] >= vandaag], [c for c in samen if c["eind"] < vandaag]
