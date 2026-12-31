# IbabsLos2

Dashboard met lokale data over Zaanstad.

## Mappen
- `index.html`: de pagina
- `css/`: opmaak
- `js/`: de code van de pagina, per onderwerp. De volgorde van de `<script>`-regels in `index.html` niet zomaar wijzigen.
- `scrapers/`: Python-scripts die data ophalen
- `weekartikel/`: maakt het weekartikel (eerst `feiten`, dan `schrijf`)
- `data/`: JSON-bestanden, automatisch bijgewerkt door de workflows

Start Python-scripts vanuit de hoofdmap, bijvoorbeeld `python scrapers/scrape_ebs.py`.

## Workflows (`.github/workflows/`)
| Workflow | Draait |
|---|---|
| `scrape.yml` | Tweede Kamer-scout, moties, vergaderingen, stemmingen, collegeberichten, NOS, aanbestedingen, besluiten |
| `scrape_ebs.yml` | besluiten, EBS |
| `scout_tweedekamer.yml` | Tweede Kamer-scout |
| `weekartikel.yml` | weekartikel |
| `static.yml` | publiceert de site |

`scrapers/scrape_tenderned.py` wordt door geen workflow gestart.
