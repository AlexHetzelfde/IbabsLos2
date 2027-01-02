#!/usr/bin/env python3
"""
Haalt moties en amendementen op uit iBabs Zaanstad,
haalt per motie de uitslag + stemresultaten op via de detailpagina,
en voegt ze toe aan data/moties.json

Gebruik:
    python3 scrape_moties.py
"""

import ontdubbel
import json
import re
import time
import sys
import os
import urllib.request
import urllib.parse
import http.cookiejar
from datetime import datetime, timedelta

BASE_URL = "https://zaanstad.bestuurlijkeinformatie.nl"
MOTIES_PAGE_URL = f"{BASE_URL}/Reports/Details/4b5dcb7b-adc3-4253-bad3-7bfd16341021"
MOTIES_DATA_URL = f"{BASE_URL}/Reports/GetReportData/4b5dcb7b-adc3-4253-bad3-7bfd16341021"
PAGE_SIZE = 100
OUTPUT = "data/moties.json"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/148.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/javascript, */*; q=0.01",
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "X-Requested-With": "XMLHttpRequest",
    "Origin": BASE_URL,
}

MOTIES_COLUMNS = [
    ("typeselectie", False),
    ("title", False),
    ("datummotie", True),
    ("raadsledenselectie", True),
    ("fractieselectie", True),
    ("medeondertekenaarsselectie", True),
    ("registrationdate", True),
]

# Statussen die DEFINITIEF zijn — een motie met zo'n status verandert niet
# meer, dus die mag overgeslagen worden bij een volgende run. Let op: als
# "aangehouden" bij Zaanstad een tussentijdse status kan zijn die later
# alsnog in stemming komt (en dus verandert naar aangenomen/verworpen),
# hoort die NIET in deze set — check dit tegen je eigen moties.json.
DEFINITIEVE_STATUSSEN = {"aangenomen", "verworpen", "ingetrokken"}


# ── RETRY-HELPER ──────────────────────────────────────────────────────────────

def open_met_retry(opener, req, timeout=30, retries=3, wachttijden=(2, 5, 10)):
    """
    Voert opener.open(req) uit met retries bij tijdelijke netwerkfouten
    (timeouts, 5xx-serverfouten, connectieproblemen). Geeft de response
    terug bij succes, of raised de laatste fout na alle pogingen.
    """
    laatste_fout = None
    for poging in range(1, retries + 1):
        try:
            return opener.open(req, timeout=timeout)
        except Exception as e:
            laatste_fout = e
            if poging < retries:
                wacht = wachttijden[min(poging - 1, len(wachttijden) - 1)]
                print(f"(poging {poging}/{retries} mislukt: {e} — {wacht}s wachten)", end=" ", flush=True)
                time.sleep(wacht)
    raise laatste_fout


def build_moties_body(start, draw):
    params = [("draw", str(draw))]
    for i, (name, has_pipe) in enumerate(MOTIES_COLUMNS):
        params += [
            (f"columns[{i}][data]", name),
            (f"columns[{i}][name]", name),
            (f"columns[{i}][searchable]", "true"),
            (f"columns[{i}][orderable]", "true"),
            (f"columns[{i}][search][value]", "|" if has_pipe else ""),
            (f"columns[{i}][search][regex]", "false"),
        ]
    params += [
        ("order[0][column]", "6"),
        ("order[0][dir]", "desc"),
        ("order[0][name]", "registrationdate"),
        ("start", str(start)),
        ("length", str(PAGE_SIZE)),
        ("search[value]", ""),
        ("search[regex]", "false"),
    ]
    return urllib.parse.urlencode(params).encode("utf-8")


def fetch_stemming_detail(opener, motie_id):
    """
    Haalt uitslag, voor/tegen percentages en fractielijsten op
    via de motie-detailpagina: /Reports/Item/{motie_id}
    De DT_RowId van de motie IS de UUID van de detailpagina —
    geen aparte stemmingen-koppeling nodig.
    """
    url = f"{BASE_URL}/Reports/Item/{motie_id}"
    req = urllib.request.Request(url, headers={**HEADERS, "Accept": "text/html"})
    try:
        with open_met_retry(opener, req, timeout=20) as resp:
            html = resp.read().decode("utf-8")
    except Exception as e:
        print(f"(detailpagina mislukt na retries: {e})", end=" ")
        return {}

    result = {}

    # Uitslag / status
    # HTML: <dt class="col-sm-3">Uitslag</dt><dd class="col-sm-9">Aangenomen</dd>
    # NIEUW: de waarde in <dd> kan ook in een geneste tag staan (bv. een
    # gekleurde <span>Aangenomen</span> voor styling) — de oude regex
    # ([^<]+) eiste platte tekst en miste dat dan volledig, ook al stond de
    # uitslag er wel degelijk. Nu pakken we alles tot </dd> en strippen
    # eventuele tags zelf, zodat beide vormen werken.
    m = re.search(
        r'<dt[^>]*>\s*Uitslag\s*</dt>\s*<dd[^>]*>(.*?)</dd>',
        html, re.DOTALL
    )
    if m:
        tekst = re.sub(r'<[^>]+>', ' ', m.group(1))
        tekst = re.sub(r'\s+', ' ', tekst).strip()
        if tekst:
            result["status"] = tekst.lower()

    # Voor-percentage: class="vote-summary-bar-in-favour w-59 d-flex"
    m = re.search(r'vote-summary-bar-in-favour\s+w-(\d+)', html)
    if m:
        result["voor_pct"] = int(m.group(1))
        result["tegen_pct"] = 100 - int(m.group(1))

    # NIEUW: fallback als de Uitslag-tekst hierboven onverhoopt nog steeds
    # niet gevonden werd (bv. door een verdere wijziging in de pagina) maar
    # het stempercentage wel bekend is — dan is de uitslag zelf ondubbelzinnig
    # af te leiden. Bij precies 50/50 (gestaakte stemmen) blijft status
    # bewust leeg: dat is geen eenduidige aangenomen/verworpen-uitslag.
    if "status" not in result and result.get("voor_pct") is not None:
        if result["voor_pct"] > 50:
            result["status"] = "aangenomen"
        elif result["voor_pct"] < 50:
            result["status"] = "verworpen"

    # Fracties voor: <div class="vote-summary-legend-in-favour ..."><div class="text">...</div>
    m = re.search(
        r'vote-summary-legend-in-favour[^>]*>.*?<div class="text">\s*([^<]+?)\s*</div>',
        html, re.DOTALL
    )
    if m:
        result["fracties_voor"] = m.group(1).strip()

    # Fracties tegen: <div class="vote-summary-legend-against ..."><div class="text">...</div>
    m = re.search(
        r'vote-summary-legend-against[^>]*>.*?<div class="text">\s*([^<]+?)\s*</div>',
        html, re.DOTALL
    )
    if m:
        result["fracties_tegen"] = m.group(1).strip()

    return result


def parse_datum(s):
    if not s:
        return None
    try:
        d, m, y = s.strip().split("-")
        return f"{y}-{m}-{d}"
    except Exception:
        return None


def parse_motie(row):
    # FIX: row.get(key, "") geeft alleen "" terug als de key ONTBREEKT.
    # Staat de key er wel maar is de waarde expliciet None (dit gebeurde bij
    # "typeselectie" en kan in theorie ook bij "title"), dan geeft .get()
    # gewoon None terug en crasht de daaropvolgende .strip() met een
    # AttributeError. Vandaar nu overal "(row.get(key) or '').strip()" —
    # hetzelfde patroon dat verderop al bij "indiener" en "agendapunt"
    # gebruikt werd.
    titel = (row.get("title") or "").strip()
    type_raw = (row.get("typeselectie") or "").strip()
    if not type_raw:
        type_raw = "Amendement" if ("26A" in titel or "Amendement" in titel) else "Motie"

    fracties_raw = row.get("fractieselectie", "") or ""
    fracties = [f.strip() for f in fracties_raw.split("\r\n") if f.strip()]

    mede_raw = row.get("medeondertekenaarsselectie", "") or ""

    return {
        "id": row.get("DT_RowId"),
        "titel": titel,
        "type": type_raw,
        "partij": fracties[0] if fracties else None,
        "fracties": fracties,
        "indiener": (row.get("raadsledenselectie") or "").strip() or None,
        "medeondertekenaars": [m.strip() for m in mede_raw.split("\r\n") if m.strip()],
        "datum": parse_datum(row.get("datummotie")),
        "agendapunt": (row.get("registrationdate") or "").strip(),
        "status": None,
        "voor_pct": None,
        "tegen_pct": None,
        "fracties_voor": None,
        "fracties_tegen": None,
    }


def load_existing():
    if not os.path.exists(OUTPUT):
        return {}
    with open(OUTPUT, encoding="utf-8") as f:
        data = json.load(f)
    return {m["id"]: m for m in data}


def main():
    # Datumbereik: via env var SCRAPE_VANAF of standaard afgelopen 7 dagen
    vandaag = datetime.now()
    vanaf_env = os.environ.get("SCRAPE_VANAF", "").strip()
    grens_datum = vanaf_env if vanaf_env else (vandaag - timedelta(days=7)).strftime("%Y-%m-%d")
    print(f"Alleen moties vanaf: {grens_datum}")

    # Sessie
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    try:
        open_met_retry(
            opener,
            urllib.request.Request(MOTIES_PAGE_URL, headers={"User-Agent": HEADERS["User-Agent"]}),
            timeout=15,
        )
    except Exception:
        pass

    # Moties ophalen
    moties_headers = {**HEADERS, "Referer": MOTIES_PAGE_URL}
    print("Moties ophalen...", end=" ", flush=True)
    try:
        req = urllib.request.Request(
            MOTIES_DATA_URL, data=build_moties_body(0, 1), headers=moties_headers
        )
        with open_met_retry(opener, req, timeout=30) as resp:
            first = json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        print(f"\nFout: {e}")
        sys.exit(1)

    total = first.get("recordsTotal", 0)
    all_rows = list(first.get("data", []))
    print(f"OK — {total} totaal")

    # Resterende pagina's — met early-stop: de lijst komt aflopend gesorteerd
    # binnen op registrationdate (zie order[0]), dus zodra een hele pagina
    # ouder is dan grens_datum hoeven we niet verder te pagineren.
    draw, start = 2, PAGE_SIZE
    while start < total:
        req = urllib.request.Request(
            MOTIES_DATA_URL, data=build_moties_body(start, draw), headers=moties_headers
        )
        try:
            with open_met_retry(opener, req, timeout=30) as resp:
                page = json.loads(resp.read().decode("utf-8"))
        except Exception as e:
            print(f"\nFout bij ophalen pagina (start={start}): {e} — stoppen met pagineren")
            break

        rows = page.get("data", [])
        all_rows.extend(rows)

        if rows and all(
            (parse_datum(r.get("registrationdate")) or "9999-99-99") < grens_datum
            for r in rows
        ):
            print(f" (pagina bij start={start} volledig ouder dan {grens_datum} — paginering gestopt)")
            break

        draw += 1; start += PAGE_SIZE
        time.sleep(0.3)

    # Filteren op datum
    recente_rows = [
        r for r in all_rows
        if (parse_datum(r.get("datummotie")) or "") >= grens_datum
    ]
    print(f"{len(recente_rows)} moties vanaf {grens_datum}")

    # Bestaande data inladen
    bestaand = load_existing()
    print(f"Bestaande JSON: {len(bestaand)} moties")

    # NIEUW: moties die al in de JSON staan, nog GEEN definitieve uitslag
    # hebben, maar buiten dit scrape-venster vallen (grens_datum schuift
    # elke succesvolle run op) alsnog meenemen. Zonder dit raakt een motie
    # die wél al gepubliceerd is maar pas later een uitslag krijgt na een
    # paar runs blijvend buiten beeld: hij valt uit recente_rows zodra
    # grens_datum voorbij zijn datummotie schuift, en wordt dan nooit meer
    # opnieuw gecontroleerd op een inmiddels binnengekomen uitslag.
    recente_ids = {r.get("DT_RowId") for r in recente_rows}
    open_buiten_venster = [
        mid for mid, m in bestaand.items()
        if mid not in recente_ids and (m.get("status") or "") not in DEFINITIEVE_STATUSSEN
    ]
    if open_buiten_venster:
        print(f"{len(open_buiten_venster)} nog openstaande moties van buiten het venster opnieuw gecontroleerd")

    totaal_te_verwerken = len(recente_rows) + len(open_buiten_venster)

    # Per motie detailpagina ophalen voor uitslag + stemresultaten
    print("Detailpagina's ophalen...")
    overgeslagen = 0
    mislukt = 0
    for i, row in enumerate(recente_rows):
        # FIX: een kapotte rij (parse-fout, onverwachte None-waarde, een
        # timeout die door alle retries heen breekt, etc.) mag niet de hele
        # run laten crashen. Zonder deze try/except gaat namelijk ALLE winst
        # van deze run verloren: er wordt pas aan het einde van main() naar
        # data/moties.json geschreven, dus een onafgevangen exception op
        # bijvoorbeeld rij 5 van de 18 gooit ook de al verwerkte rijen 1 t/m 4
        # weg — precies wat er in de vorige run gebeurde.
        try:
            m = parse_motie(row)

            # FIX: sla moties over die al een DEFINITIEVE uitslag hebben — die
            # verandert niet meer. Voorkomt dat elke run opnieuw de detailpagina
            # van allang afgehandelde moties wordt gefetched. Zelfde patroon als
            # scrape_stemmingen.py, maar hier expliciet beperkt tot definitieve
            # statussen (zie DEFINITIEVE_STATUSSEN hierboven) — een motie die nog
            # "in behandeling" is of geen status heeft, wordt gewoon opnieuw
            # gecontroleerd.
            bestaande_motie = bestaand.get(m["id"])
            al_verwerkt = (
                bestaande_motie is not None
                and (bestaande_motie.get("status") or "") in DEFINITIEVE_STATUSSEN
            )
            if al_verwerkt:
                print(f"  [{i+1}/{totaal_te_verwerken}] {m['datum']} {m['titel'][:50]} → al definitief verwerkt, overgeslagen")
                overgeslagen += 1
                continue

            print(f"  [{i+1}/{totaal_te_verwerken}] {m['datum']} {m['titel'][:50]}", end=" ", flush=True)
            detail = fetch_stemming_detail(opener, m["id"])
            m.update(detail)
            status_label = m.get("status") or "geen uitslag"
            print(f"→ {status_label}")

            bestaand[m["id"]] = m
            time.sleep(0.35)
        except Exception as e:
            mislukt += 1
            print(f"  [{i+1}/{totaal_te_verwerken}] FOUT bij verwerken rij, overgeslagen: {e}")
            continue

    # NIEUW: openstaande moties van buiten het venster herchecken op een
    # inmiddels binnengekomen uitslag. Deze staan al compleet geparsed in
    # bestaand — er hoeft alleen de detailpagina opnieuw opgehaald te worden.
    for j, mid in enumerate(open_buiten_venster):
        i = len(recente_rows) + j
        try:
            m = bestaand[mid]
            print(f"  [{i+1}/{totaal_te_verwerken}] {m.get('datum')} {(m.get('titel') or '')[:50]} (buiten venster)", end=" ", flush=True)
            detail = fetch_stemming_detail(opener, mid)
            m.update(detail)
            status_label = m.get("status") or "geen uitslag"
            print(f"→ {status_label}")
            time.sleep(0.35)
        except Exception as e:
            mislukt += 1
            print(f"  [{i+1}/{totaal_te_verwerken}] FOUT bij herchecken buiten venster, overgeslagen: {e}")
            continue

    # Opslaan: nieuwste eerst
    resultaat = sorted(
        bestaand.values(),
        key=lambda x: x.get("datum") or "",
        reverse=True,
    )
    resultaat = ontdubbel.moties(resultaat)
    os.makedirs("data", exist_ok=True)
    with open(OUTPUT, "w", encoding="utf-8") as f:
        json.dump(resultaat, f, ensure_ascii=False, indent=2)

    print(f"\n✓ Weggeschreven naar {OUTPUT}")
    print(f"  {len(recente_rows)} moties bekeken, {overgeslagen} overgeslagen (al definitief)")
    if mislukt:
        print(f"  {mislukt} rijen mislukt en overgeslagen (zie foutmeldingen hierboven)")
    print(f"  {len(resultaat)} totaal in JSON")
    met_status = sum(1 for m in resultaat if m.get("status"))
    print(f"  {met_status}/{len(resultaat)} met stemuitslag")


if __name__ == "__main__":
    main()
