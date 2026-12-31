// ── POLITIEKE VERHOUDINGEN ────────────────────────────────────────────────────
const COALITIE_FRACTIES = new Set(['Lokaal Zaans', 'POV', 'VVD', 'D66', 'DENK', 'CDA']);
const ZETEL_MAP = {
  'Lokaal Zaans': 7, 'POV': 3, 'VVD': 3, 'D66': 3, 'DENK': 2, 'CDA': 1,
  'GROENLINKS – PvdA': 6, 'PVV': 3, 'Forum voor Democratie': 3,
  'Democratisch Zaanstad': 2, 'ROSA': 2, 'Partij voor de Dieren': 1,
  'SP': 1, 'ChristenUnie': 1
};

function parseFractieString(str) {
  if (!str) return [];
  return [...str.matchAll(/([^,(]+?)\s*\(\d+\)/g)].map(m => m[1].trim()).filter(Boolean);
}

function getStemSets(s) {
  return {
    voor: new Set(parseFractieString(s.fracties_voor)),
    tegen: new Set(parseFractieString(s.fracties_tegen)),
    onth: new Set(parseFractieString(s.fracties_onthouding)),
  };
}

function getAllFracties() {
  const all = new Set();
  stemmingen.forEach(s => {
    parseFractieString(s.fracties_voor).forEach(f => all.add(f));
    parseFractieString(s.fracties_tegen).forEach(f => all.add(f));
    parseFractieString(s.fracties_onthouding).forEach(f => all.add(f));
  });
  return [...all].sort((a, b) => {
    const aC = COALITIE_FRACTIES.has(a), bC = COALITIE_FRACTIES.has(b);
    if (aC !== bC) return aC ? -1 : 1;
    return (ZETEL_MAP[b] || 0) - (ZETEL_MAP[a] || 0);
  });
}

// ── STATE ─────────────────────────────────────────────────────────────────────
let vergaderingen = [], moties = [], camerasActief = [], camerasGeschiedenis = [], woningsluitingen = [], collegebrieven = [], stemmingen = [], uitval = [], nosLokaal = [], aanbestedingen = [], ebsMeldingen = [];
let _uvDagPeriodeDagen = 7; // default: laatste 7 dagen, tegen de wall-of-bars
let _uvDekkingsFilter = 'compleet'; // 'compleet' = alleen dagen met volledige dekking, 'alles' = hele geschiedenis incl. deelperiodes
let _uvMaandFilter = ''; // '' = geen maandfilter, anders 'YYYY-MM' — toont dan alléén die maand, ongeacht _uvDekkingsFilter
let _uvDagAangepastStart = null; // ISO-datum, of null als er geen eigen periode (slider) actief is voor de dag-grafieken
let _uvDagAangepastEind  = null;
let huidigeClaims = [];
let _chartFractie = null;
let totaalTeller = {};
let percentageHistorie = {};

// ── INIT ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  const savedKey = localStorage.getItem('zr_gemini_key');
  if (savedKey) document.getElementById('geminiKey').value = savedKey;
  await Promise.all([loadVerg(), loadMoties(), loadCamerasEnSluitingen(), loadCollegebrieven(), loadStemmingen(), loadUitval(), loadNosLokaal(), loadAanbestedingen(), loadEbsMeldingen(), loadWeekartikelen()]);
  updateStats();
  renderOpgeslagenClaims();
  // NIEUW: cross-dataset visualisaties — pas renderen als alle bronnen binnen zijn
  renderActiviteitHeatmap();
  document.getElementById('headerMeta').textContent =
    vergaderingen[0]?.bijgewerkt ? 'bijgewerkt ' + vergaderingen[0].bijgewerkt : '';
});

// ── TABS ──────────────────────────────────────────────────────────────────────
function switchTab(el) {
  const name = el.dataset.tab;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.toggle('active', c.id === 'tab-' + name));
}

// ── LOAD DATA ─────────────────────────────────────────────────────────────────
async function loadVerg() {
  try {
    const r = await fetch('./data/vergaderingen.json');
    if (!r.ok) throw new Error(r.status);
    vergaderingen = await r.json();
    renderVerg(); renderOvVerg();
    // NIEUW #2 + #6
    renderVergDuurChart();
    renderSpreektijdRanglijst();
  } catch (e) {
    document.getElementById('vergList').innerHTML =
      e.message === '404'
        ? '<div class="empty">Nog geen vergaderingen — draai eerst de scraper.</div>'
        : `<div class="error-msg">Kon vergaderingen.json niet laden: ${e.message}</div>`;
  }
}

async function loadMoties() {
  try {
    const r = await fetch('./data/moties.json');
    if (!r.ok) throw new Error(r.status);
    moties = await r.json();
    renderMoties(); renderMotiesVisuals(); populatePartijFilter(); renderOvMot();
    // NIEUW #12
    renderMotieAmendementViz();
    // NIEUW: samenwerkingsnetwerk raadsleden, samen-vs-solo, type-volume, raadslid-vs-fractiegemiddelde
    renderRaadslidSamenwerkingChart();
    renderSamenVsSoloViz();
    renderTypeVolumeChart();
    renderRaadslidVsFractieChart();
  } catch (e) {
    document.getElementById('motiesTable').innerHTML =
      `<tr><td colspan="5" class="${e.message === '404' ? 'empty' : 'error-msg'}">
        ${e.message === '404' ? 'Nog geen moties — draai eerst de scraper.' : 'Fout: ' + e.message}
      </td></tr>`;
  }
}

async function loadCamerasEnSluitingen() {
  try {
    const r = await fetch('./data/cameras_actief.json');
    if (!r.ok) throw new Error(r.status);
    camerasActief = await r.json();
  } catch (e) {
    camerasActief = [];
    document.getElementById('camActiefList').innerHTML =
      e.message === '404'
        ? '<div class="empty">Nog geen camera-data — draai eerst scrape_besluiten.py.</div>'
        : `<div class="error-msg">Fout bij laden cameras_actief.json: ${e.message}</div>`;
  }
  try {
    const r = await fetch('./data/cameras_geschiedenis.json');
    if (!r.ok) throw new Error(r.status);
    camerasGeschiedenis = await r.json();
  } catch (e) {
    camerasGeschiedenis = [];
  }
  try {
    const r = await fetch('./data/woningsluitingen.json');
    if (!r.ok) throw new Error(r.status);
    woningsluitingen = await r.json();
  } catch (e) {
    woningsluitingen = [];
    document.getElementById('bkList').innerHTML =
      e.message === '404'
        ? '<div class="empty">Nog geen woningsluitingen — draai eerst scrape_besluiten.py.</div>'
        : `<div class="error-msg">Fout: ${e.message}</div>`;
  }
  renderBekendmakingenDashboard();
  renderOvBk();
  renderBekendmakingenLijst();
  renderCamGeschiedenisLijst();
  renderCamStraatTabel();
  renderWoningsluitingDuurChart();
  renderCamPlaatsChart();
  renderCamRedenChart();
  renderWoningRedenChart();
  renderOverlapLijst();
  renderCamPerWeekChart();
  renderWoningNuGeslotenLijst();
}

async function loadRaadsvragen() {
  try {
    const r = await fetch('./data/raadsvragen.json');
    if (!r.ok) throw new Error(r.status);
    raadsvragen = await r.json();
    renderRaadsvragen(); populateRvFilter();
  } catch (e) {
    document.getElementById('rvList').innerHTML =
      e.message === '404'
        ? '<div class="empty">Nog geen raadsvragen — draai eerst de scraper.</div>'
        : `<div class="error-msg">Fout: ${e.message}</div>`;
  }
}

async function loadStemmingen() {
  try {
    const r = await fetch('./data/stemmingen.json');
    if (!r.ok) throw new Error(r.status);
    stemmingen = await r.json();
    renderStemmingen();
    renderStemStats();
    renderOvStem();
    // NIEUW #10 + #11
    renderCoalitieTijdChart();
  } catch (e) {
    document.getElementById('stemList').innerHTML =
      e.message === '404'
        ? '<div class="empty">Nog geen stemmingen — draai eerst de scraper.</div>'
        : `<div class="error-msg">Fout: ${e.message}</div>`;
  }
}

async function loadUitval() {
  // 1. Teller + percentage-historie laden — renderUitval() heeft dit nodig
  try {
    const r = await fetch('./data/ebs_totaal_teller.json');
    if (r.ok) totaalTeller = await r.json();
  } catch (e) {
    totaalTeller = {};
  }
  try {
    const r = await fetch('./data/ebs_percentage_historie.json');
    if (r.ok) percentageHistorie = await r.json();
  } catch (e) {
    percentageHistorie = {};
  }

  // 2. Dan pas de uitvaldata laden, dedupliceren en renderen
  try {
    const r = await fetch('./data/ebs_uitval.json');
    if (!r.ok) throw new Error(r.status);
    const ruw = await r.json();
    // FIX: vangnet tegen historische duplicaten (ontstaan door overlappende
    // workflow-runs vóór de concurrency-fix in scrape_ebs.yml). Zelfde "id",
    // ander "bijgewerkt" — hou per id alleen de laatst bijgewerkte versie aan.
    const laatsteVersie = {};
    ruw.forEach(rit => {
      const bestaand = laatsteVersie[rit.id];
      if (!bestaand || rit.bijgewerkt > bestaand.bijgewerkt) laatsteVersie[rit.id] = rit;
    });
    uitval = Object.values(laatsteVersie);
    renderUitval();
  } catch (e) {
    document.getElementById('uvLijst').innerHTML =
      e.message === '404'
        ? '<div class="empty">Nog geen uitvaldata — draai eerst scrape_ebs.py.</div>'
        : `<div class="error-msg">Fout: ${e.message}</div>`;
  }
}

const UV_DAG_PERIODES = [
  { label: '24u',   dagen: 1 },
  { label: '3d',    dagen: 3 },
  { label: '7d',    dagen: 7 },
  { label: '2w',    dagen: 14 },
  { label: '1m',    dagen: 30 },
  { label: '3m',    dagen: 90 },
  { label: '6m',    dagen: 180 },
  { label: '1jaar', dagen: 365 },
  { label: 'Alles', dagen: null },
];

function renderUvDagPeriodeButtons() {
  const el = document.getElementById('uvDagPeriodeButtons');
  if (!el) return;
  el.innerHTML = UV_DAG_PERIODES.map(p => `
    <button type="button"
      class="filter-select"
      style="cursor:pointer;${_uvDagPeriodeDagen === p.dagen ? 'background:var(--teal);color:white;font-weight:700;' : ''}"
      onclick="setUvDagPeriode(${p.dagen})">${p.label}</button>
  `).join('');
}

function setUvDagPeriode(dagen) {
  _uvDagPeriodeDagen = dagen;
  _uvDagAangepastStart = null;
  _uvDagAangepastEind  = null;
  renderUvDagPeriodeButtons();
  syncUvDagSliderMetPeriode();
  renderUvDagChart();
  renderUvDagPctChart();
}

// NIEUW: gedeeld periodefilter voor de twee dag-grafieken. Een zelf
// gekozen bereik (via de slider) heeft voorrang op de 24u/3d/.../Alles
// knoppen; is er geen eigen bereik gezet, dan geldt de knoppen-selectie.
function dagLijstPeriodeFilter(dagLijst) {
  if (_uvDagAangepastStart && _uvDagAangepastEind) {
    return dagLijst.filter(([datum]) => datum >= _uvDagAangepastStart && datum <= _uvDagAangepastEind);
  }
  if (_uvDagPeriodeDagen != null) {
    const grens = new Date();
    grens.setDate(grens.getDate() - (_uvDagPeriodeDagen - 1));
    const grensStr = grens.toISOString().slice(0, 10);
    return dagLijst.filter(([datum]) => datum >= grensStr);
  }
  return dagLijst;
}

// NIEUW: dubbele slider voor een zelf gekozen periode (deelt hetzelfde
// bereik als de knoppen, in dagen sinds de eerste dag met data).
// De ondergrens van de slider moet meebewegen met de compleet/alles-knoppen
// hierboven: in "compleet"-modus is alles vóór 13 augustus toch al
// weggefilterd door actievePercentageHistorie(), dus de slider mag daar niet
// een bereik lijken aan te bieden dat altijd op "geen data" uitkomt.
let _uvDagSliderVorigeStartDatum = null;

function uvDagSliderStartDatum() {
  if (_uvDekkingsFilter === 'alles') return eersteDatumMetVeld('totaal');
  return volledigeDekkingVanaf() || eersteDatumMetVeld('totaal');
}

function syncUvDagSliderBounds() {
  const startEl = document.getElementById('uvDagSliderStart');
  const eindEl  = document.getElementById('uvDagSliderEind');
  if (!startEl || !eindEl) return;
  const referentieDatum = uvDagSliderStartDatum();
  if (!referentieDatum) return;
  const dagenTotaal = Math.round((new Date() - new Date(referentieDatum + 'T00:00:00')) / 86400000);
  const eerderMax = parseInt(startEl.max, 10);
  const referentieVerschoven = _uvDagSliderVorigeStartDatum !== null && _uvDagSliderVorigeStartDatum !== referentieDatum;
  startEl.min = eindEl.min = '0';
  startEl.max = eindEl.max = String(dagenTotaal);
  if (!Number.isFinite(eerderMax) || eerderMax === 0 || referentieVerschoven) {
    // Eerste keer, of de referentiedatum is verschoven (compleet <-> alles):
    // hele beschikbare periode selecteren, oude dag-offsets zijn niet meer geldig.
    startEl.value = '0';
    eindEl.value = String(dagenTotaal);
  } else if (parseInt(eindEl.value, 10) === eerderMax) {
    // Eindknop stond op "vandaag" — laat 'm meegroeien met een nieuwe dag
    eindEl.value = String(dagenTotaal);
  }
  _uvDagSliderVorigeStartDatum = referentieDatum;
  renderUvDagSliderVisueel();
}

function syncUvDagSliderMetPeriode() {
  const startEl = document.getElementById('uvDagSliderStart');
  const eindEl  = document.getElementById('uvDagSliderEind');
  if (!startEl || !eindEl) return;
  const max = parseInt(startEl.max, 10) || 0;
  eindEl.value = String(max);
  startEl.value = String(_uvDagPeriodeDagen == null ? 0 : Math.max(0, max - (_uvDagPeriodeDagen - 1)));
  renderUvDagSliderVisueel();
}

function renderUvDagSliderVisueel() {
  const startEl = document.getElementById('uvDagSliderStart');
  const eindEl  = document.getElementById('uvDagSliderEind');
  const rangeEl = document.getElementById('uvDagSliderRange');
  const labelEl = document.getElementById('uvDagSliderLabel');
  const referentieDatum = uvDagSliderStartDatum();
  if (!startEl || !eindEl || !rangeEl || !labelEl || !referentieDatum) return;
  const max = parseInt(startEl.max, 10) || 1;
  let a = parseInt(startEl.value, 10), b = parseInt(eindEl.value, 10);
  if (a > b) { [a, b] = [b, a]; }
  rangeEl.style.left  = (a / max * 100) + '%';
  rangeEl.style.right = (100 - b / max * 100) + '%';
  const naarLabel = (offset) => {
    const d = new Date(referentieDatum + 'T00:00:00');
    d.setDate(d.getDate() + offset);
    return d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  labelEl.textContent = `${naarLabel(a)} — ${naarLabel(b)}`;
}

function setUvDagAangepastBereik() {
  const startEl = document.getElementById('uvDagSliderStart');
  const eindEl  = document.getElementById('uvDagSliderEind');
  const referentieDatum = uvDagSliderStartDatum();
  if (!startEl || !eindEl || !referentieDatum) return;
  let a = parseInt(startEl.value, 10), b = parseInt(eindEl.value, 10);
  if (a > b) { [a, b] = [b, a]; }
  const naarDatumStr = (offset) => {
    const d = new Date(referentieDatum + 'T00:00:00');
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  _uvDagAangepastStart = naarDatumStr(a);
  _uvDagAangepastEind  = naarDatumStr(b);
  _uvDagPeriodeDagen = null; // eigen periode overschrijft de knoppen
  renderUvDagPeriodeButtons(); // geen knop moet nu nog "actief" ogen
  renderUvDagSliderVisueel();
  renderUvDagChart();
  renderUvDagPctChart();
}

// NIEUW: geeft aan of "vandaag" (nog niet gearchiveerd in percentageHistorie)
// mag meetellen bij de huidige weergave. Zonder maandfilter altijd ja; met
// een maandfilter alleen als de gekozen maand ook de huidige maand is —
// anders zou een oude maand ten onrechte vandaag se cijfers erbij krijgen.
function vandaagTeltMeeInMaandFilter() {
  if (!_uvMaandFilter) return true;
  return _uvMaandFilter === new Date().toISOString().slice(0, 7);
}

function renderUvDagChart() {
  const dagEl = document.getElementById('uvDagChart');
  if (!dagEl) return;

  const dagMap = {};
  Object.entries(actievePercentageHistorie()).forEach(([datum, d]) => {
    dagMap[datum] = { totaal: d.totaal || 0, cancelled: d.cancelled || 0 };
  });
  const vandaagKey = Object.keys(totaalTeller)[0];
  if (vandaagKey && vandaagTeltMeeInMaandFilter()) {
    dagMap[vandaagKey] = {
      totaal: totaalTeller[vandaagKey]?.totaal || 0,
      cancelled: uitval.filter(r => r.status === 'cancelled').length,
    };
  }

  let dagLijst = Object.entries(dagMap).sort((a,b) => a[0].localeCompare(b[0]));
  dagLijst = dagLijstPeriodeFilter(dagLijst);

  if (dagLijst.length < 1) {
    dagEl.innerHTML = '<div class="viz-empty">Onvoldoende data voor deze periode</div>';
    return;
  }

  const W = 680, H = 180;
  const PAD = { t: 10, r: 16, b: 36, l: 36 };
  const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;
  const maxC = Math.max(...dagLijst.map(([,d]) => d.cancelled), 1);
  const slot = pW / dagLijst.length;
  const barW = Math.max(3, Math.floor(slot * 0.6));
  const labelStap = Math.max(1, Math.ceil(dagLijst.length / 20));

  const bars = dagLijst.map(([datum, d], i) => {
    const x    = PAD.l + i * slot + (slot - barW) / 2;
    const yB   = PAD.t + pH;
    const hCan = Math.round((d.cancelled / maxC) * pH);
    const dd   = datum.slice(5);
    const label = (i % labelStap === 0)
      ? `<text x="${x+barW/2}" y="${H-4}" text-anchor="middle" font-size="9" fill="var(--muted)">${dd}</text>`
      : '';
    return `
      <rect x="${x}" y="${yB - hCan}" width="${barW}" height="${hCan}" fill="var(--stop)" opacity="0.82" rx="1">
        <title>${datum}: ${d.cancelled} cancelled</title></rect>
      ${label}`;
  }).join('');

  const yTicks = [0, Math.ceil(maxC/2), maxC].map(v => {
    const y = PAD.t + pH - (v/maxC)*pH;
    return `<line x1="${PAD.l}" y1="${y}" x2="${PAD.l+pW}" y2="${y}" stroke="var(--rule)" stroke-width="0.5"/>
            <text x="${PAD.l-4}" y="${y+3}" text-anchor="end" font-size="9" fill="var(--muted)">${v}</text>`;
  }).join('');

  dagEl.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:${H}px;">
      ${yTicks}
      <line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
      <line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
      ${bars}
    </svg>
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:4px 0 12px;font-size:10px;color:var(--muted);">
      <span style="display:flex;align-items:center;gap:4px;"><span style="width:8px;height:8px;background:var(--stop);opacity:.82;display:inline-block;"></span>Cancelled</span>
      <span>${labelSindsDatum(eersteDatumMetVeld('totaal'))}</span>
    </div>`;
}

// NIEUW: uitvalpercentage per dag — zelfde databron en periodefilter als
// renderUvDagChart() hierboven, maar dan als percentage (cancelled/totaal)
// i.p.v. absoluut aantal. Het totaal aantal ritten per dag zit al in
// percentageHistorie, dus dit vereist geen nieuwe berekening in de scraper.
function renderUvDagPctChart() {
  const pctEl = document.getElementById('uvDagPctChart');
  if (!pctEl) return;

  const dagMap = {};
  Object.entries(actievePercentageHistorie()).forEach(([datum, d]) => {
    dagMap[datum] = { totaal: d.totaal || 0, cancelled: d.cancelled || 0 };
  });
  const vandaagKey = Object.keys(totaalTeller)[0];
  if (vandaagKey && vandaagTeltMeeInMaandFilter()) {
    dagMap[vandaagKey] = {
      totaal: totaalTeller[vandaagKey]?.totaal || 0,
      cancelled: uitval.filter(r => r.status === 'cancelled').length,
    };
  }

  let dagLijst = Object.entries(dagMap).sort((a,b) => a[0].localeCompare(b[0]));
  dagLijst = dagLijstPeriodeFilter(dagLijst);

  // Dagen zonder ritten geven geen zinvol percentage — overslaan
  dagLijst = dagLijst.filter(([, d]) => d.totaal > 0);

  if (dagLijst.length < 1) {
    pctEl.innerHTML = '<div class="viz-empty">Onvoldoende data voor deze periode</div>';
    return;
  }

  const W = 680, H = 180;
  const PAD = { t: 10, r: 16, b: 36, l: 36 };
  const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;
  const pcts = dagLijst.map(([, d]) => (d.cancelled / d.totaal) * 100);
  const maxP = Math.max(...pcts, 1);
  const slot = pW / dagLijst.length;
  const barW = Math.max(3, Math.floor(slot * 0.6));
  const labelStap = Math.max(1, Math.ceil(dagLijst.length / 20));

  const bars = dagLijst.map(([datum, d], i) => {
    const pct  = (d.cancelled / d.totaal) * 100;
    const x    = PAD.l + i * slot + (slot - barW) / 2;
    const yB   = PAD.t + pH;
    const hPct = Math.round((pct / maxP) * pH);
    const dd   = datum.slice(5);
    const label = (i % labelStap === 0)
      ? `<text x="${x+barW/2}" y="${H-4}" text-anchor="middle" font-size="9" fill="var(--muted)">${dd}</text>`
      : '';
    return `
      <rect x="${x}" y="${yB - hPct}" width="${barW}" height="${hPct}" fill="var(--teal)" opacity="0.82" rx="1">
        <title>${datum}: ${pct.toFixed(1)}% (${d.cancelled} van ${d.totaal})</title></rect>
      ${label}`;
  }).join('');

  const yTicks = [0, maxP/2, maxP].map(v => {
    const y = PAD.t + pH - (v/maxP)*pH;
    return `<line x1="${PAD.l}" y1="${y}" x2="${PAD.l+pW}" y2="${y}" stroke="var(--rule)" stroke-width="0.5"/>
            <text x="${PAD.l-4}" y="${y+3}" text-anchor="end" font-size="9" fill="var(--muted)">${v.toFixed(0)}%</text>`;
  }).join('');

  pctEl.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:${H}px;">
      ${yTicks}
      <line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
      <line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
      ${bars}
    </svg>
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:4px 0 12px;font-size:10px;color:var(--muted);">
      <span style="display:flex;align-items:center;gap:4px;"><span style="width:8px;height:8px;background:var(--teal);opacity:.82;display:inline-block;"></span>Uitvalpercentage</span>
      <span>${labelSindsDatum(eersteDatumMetVeld('totaal'))}</span>
    </div>`;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — UITVAL PER MAAND (aantal + percentage)
// Aggregeert de al bestaande percentageHistorie (per dag) naar maandtotalen.
// Werkt met alle bestaande data, geen scraper-wijziging nodig.
// ══════════════════════════════════════════════════════════════════════════
const MAAND_NAMEN_KORT_UV = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];

// NIEUW: welke gebieden een EBS-lijn aandoet, voor het gebiedsfilter bij
// "Uitval per lijn". Gebaseerd op de officiële routes (OV in Nederland wiki,
// concessie Zaanstreek-Waterland, geraadpleegd sep 2026) — geen aanname,
// per lijn nagetrokken. Een lijn die twee gebieden verbindt (bv. 800 tussen
// Amsterdam en Zaanstad) staat bewust onder beide, zodat 'ie bij allebei de
// filters verschijnt.
const EBS_LIJN_GEBIEDEN = {
  '63':  ['Zaanstad'],
  '64':  ['Zaanstad'],
  '65':  ['Zaanstad', 'Overig'],                              // Beverwijk
  '67':  ['Zaanstad', 'Purmerend'],
  '69':  ['Zaanstad'],
  '100': ['Amsterdam', 'Waterland', 'Purmerend'],
  '101': ['Purmerend'],
  '102': ['Purmerend'],
  '103': ['Amsterdam', 'Waterland', 'Purmerend'],
  '104': ['Amsterdam', 'Waterland', 'Purmerend'],
  '110': ['Amsterdam', 'Waterland', 'Edam-Volendam', 'Purmerend'],
  '111': ['Zaanstad', 'Amsterdam', 'Waterland'],
  '112': ['Amsterdam', 'Waterland', 'Edam-Volendam'],
  '119': ['Amsterdam', 'Waterland'],
  '272': ['Purmerend', 'Waterland', 'Amsterdam'],
  '273': ['Edam-Volendam', 'Waterland', 'Amsterdam'],
  '305': ['Amsterdam', 'Waterland', 'Purmerend'],
  '306': ['Amsterdam', 'Waterland', 'Purmerend'],
  '307': ['Amsterdam', 'Waterland', 'Purmerend'],
  '308': ['Amsterdam', 'Waterland', 'Purmerend'],
  '314': ['Amsterdam', 'Waterland', 'Edam-Volendam', 'Overig'], // Hoorn
  '315': ['Amsterdam', 'Waterland'],
  '316': ['Amsterdam', 'Waterland', 'Edam-Volendam'],
  '370': ['Purmerend', 'Waterland', 'Amsterdam'],
  '391': ['Amsterdam', 'Zaanstad'],
  '394': ['Amsterdam', 'Zaanstad'],
  '395': ['Amsterdam', 'Zaanstad'],
  '413': ['Purmerend'],
  '414': ['Zaanstad'],
  '416': ['Purmerend'],
  '419': ['Waterland'],
  '456': ['Zaanstad'],
  '610': ['Waterland', 'Edam-Volendam'],
  '614': ['Edam-Volendam', 'Overig'],                          // Hoorn
  '800': ['Amsterdam', 'Zaanstad'],
  '801': ['Zaanstad', 'Purmerend', 'Edam-Volendam'],
  'N06': ['Amsterdam', 'Waterland', 'Purmerend'],
  'N07': ['Amsterdam', 'Waterland', 'Purmerend'],
  'N11': ['Amsterdam', 'Waterland'],
  'N14': ['Amsterdam', 'Waterland', 'Edam-Volendam', 'Overig'], // Hoorn
  'N19': ['Amsterdam', 'Zaanstad'],
  'N94': ['Amsterdam', 'Zaanstad'],
};
const EBS_GEBIEDEN = ['Zaanstad', 'Amsterdam', 'Purmerend', 'Waterland', 'Edam-Volendam', 'Overig'];
let _uvLijnGebied = ''; // '' = alle lijnen, anders één van EBS_GEBIEDEN

function renderUvLijnGebiedButtons() {
  const el = document.getElementById('uvLijnGebiedButtons');
  if (!el) return;
  const knop = (waarde, label) => `<button type="button" class="filter-select"
    style="cursor:pointer;${_uvLijnGebied === waarde ? 'background:var(--teal);color:white;font-weight:700;' : ''}"
    onclick="setUvLijnGebied('${waarde}')">${label}</button>`;
  el.innerHTML = knop('', 'Alle lijnen') + EBS_GEBIEDEN.map(g => knop(g, g)).join('');
}

function setUvLijnGebied(gebied) {
  _uvLijnGebied = gebied;
  renderUitval();
}

function bouwUitvalPerMaand() {
  const perMaand = {};
  Object.entries(actievePercentageHistorie()).forEach(([datum, d]) => {
    const maand = datum.slice(0, 7);
    if (!perMaand[maand]) perMaand[maand] = { totaal: 0, cancelled: 0 };
    perMaand[maand].totaal    += d.totaal || 0;
    perMaand[maand].cancelled += d.cancelled || 0;
  });
  // Vandaag (nog niet gearchiveerd in percentageHistorie) apart meetellen —
  // maar alleen als vandaag ook binnen het gekozen maandfilter valt.
  const vandaagKey = Object.keys(totaalTeller)[0];
  if (vandaagKey && vandaagTeltMeeInMaandFilter()) {
    const maand = vandaagKey.slice(0, 7);
    if (!perMaand[maand]) perMaand[maand] = { totaal: 0, cancelled: 0 };
    perMaand[maand].totaal    += totaalTeller[vandaagKey]?.totaal || 0;
    perMaand[maand].cancelled += uitval.filter(r => r.status === 'cancelled').length;
  }
  return Object.entries(perMaand).sort((a, b) => a[0].localeCompare(b[0]));
}

function renderUitvalPerMaandCharts() {
  const maandLijst = bouwUitvalPerMaand();

  const aantalEl = document.getElementById('uvAantalPerMaandChart');
  const pctEl    = document.getElementById('uvPctPerMaandChart');
  if (!aantalEl && !pctEl) return;

  if (!maandLijst.length) {
    if (aantalEl) aantalEl.innerHTML = '<div class="viz-empty">Onvoldoende data</div>';
    if (pctEl)    pctEl.innerHTML    = '<div class="viz-empty">Onvoldoende data</div>';
    return;
  }

  const labelVoor = (maand) => {
    const mn = parseInt(maand.split('-')[1]);
    const jr = maand.split('-')[0].slice(2);
    return `${MAAND_NAMEN_KORT_UV[mn - 1]} '${jr}`;
  };
  const sindsLabel = labelSindsDatum(eersteDatumMetVeld('totaal'));

  if (aantalEl) {
    const maxV = Math.max(...maandLijst.map(([, d]) => d.cancelled), 1);
    aantalEl.innerHTML = maandLijst.map(([maand, d]) => {
      const n = d.cancelled;
      return `<div class="viz-bar-row">
        <div class="viz-bar-label" style="width:80px;">${labelVoor(maand)}</div>
        <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(n/maxV*100)}%;background:var(--stop);"></div></div>
        <div class="viz-bar-pct">${n}</div>
      </div>`;
    }).join('') + `<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">${sindsLabel}</div>`;
  }

  if (pctEl) {
    const pctPerMaand = maandLijst.map(([maand, d]) => [maand, d.totaal ? d.cancelled / d.totaal * 100 : 0]);
    const maxPct = Math.max(...pctPerMaand.map(([, p]) => p), 1);
    pctEl.innerHTML = pctPerMaand.map(([maand, pct]) => {
      const pctAfgerond = Math.round(pct * 10) / 10;
      return `<div class="viz-bar-row">
        <div class="viz-bar-label" style="width:80px;">${labelVoor(maand)}</div>
        <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(pct/maxPct*100)}%;background:var(--hold);"></div></div>
        <div class="viz-bar-pct">${pctAfgerond}%</div>
      </div>`;
    }).join('') + `<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">${sindsLabel}</div>`;
  }
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — UITVALPERCENTAGE PER LIJN
// Vereist totaal_per_lijn uit scrape_ebs.py (noemer). Dagen van vóór die
// scraper-update hebben dat veld niet en worden overgeslagen — deze chart
// vult zich dus geleidelijk vanaf de dag van de scraper-fix, niet met
// terugwerkende kracht. Lijnen met minder dan 10 ritten in de gemeten
// periode worden weggelaten: bij te weinig ritten is een percentage
// statistisch niet betekenisvol (één toevallige uitval al goed voor
// tientallen procenten).
// ══════════════════════════════════════════════════════════════════════════
function renderUitvalPctPerLijnChart() {
  const el = document.getElementById('uvPctPerLijnChart');
  if (!el) return;

  const cancelledPerLijn = {};
  const totaalPerLijn = {};
  let dagenMetData = 0;

  Object.values(actievePercentageHistorie()).forEach(d => {
    if (!d.totaal_per_lijn) return; // dag van vóór de scraper-fix
    dagenMetData++;
    Object.entries(d.totaal_per_lijn).forEach(([lijn, n]) => { totaalPerLijn[lijn] = (totaalPerLijn[lijn] || 0) + n; });
    Object.entries(d.per_lijn || {}).forEach(([lijn, n]) => { cancelledPerLijn[lijn] = (cancelledPerLijn[lijn] || 0) + n; });
  });

  const vandaagKey = Object.keys(totaalTeller)[0];
  if (vandaagKey && totaalTeller[vandaagKey]?.totaal_per_lijn) {
    dagenMetData++;
    Object.entries(totaalTeller[vandaagKey].totaal_per_lijn).forEach(([lijn, n]) => { totaalPerLijn[lijn] = (totaalPerLijn[lijn] || 0) + n; });
    uitval.filter(r => r.status === 'cancelled').forEach(r => {
      if (r.lijn) cancelledPerLijn[r.lijn] = (cancelledPerLijn[r.lijn] || 0) + 1;
    });
  }

  if (!dagenMetData) {
    el.innerHTML = '<div class="viz-empty">Nog geen data — deze chart vult zich vanaf de eerste dag met totaal_per_lijn (na de scraper-update)</div>';
    return;
  }

  const rijen = Object.keys(totaalPerLijn)
    .map(lijn => {
      const totaal = totaalPerLijn[lijn];
      const cancelled = cancelledPerLijn[lijn] || 0;
      return { lijn, totaal, cancelled, pct: totaal ? Math.round(cancelled / totaal * 1000) / 10 : 0 };
    })
    .filter(r => r.totaal >= 10)
    .sort((a, b) => b.pct - a.pct);

  if (!rijen.length) { el.innerHTML = '<div class="viz-empty">Onvoldoende ritten per lijn voor een betrouwbaar percentage</div>'; return; }

  const maxPct = Math.max(...rijen.map(r => r.pct), 1);
  const sindsDatum = labelSindsDatum(eersteDatumMetVeld('totaal_per_lijn'));
  el.innerHTML = rijen.map(r => `<div class="viz-bar-row">
    <div class="viz-bar-label" style="width:80px;">Lijn ${esc(r.lijn)}</div>
    <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(r.pct/maxPct*100)}%;background:var(--stop);"></div></div>
    <div style="font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--muted);width:75px;text-align:right;flex-shrink:0;">${r.pct}% (${r.cancelled}/${r.totaal})</div>
  </div>`).join('')
    + `<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">Gebaseerd op ${dagenMetData} dag(en) met totaal_per_lijn-data · lijnen met &lt;10 ritten weggelaten. ${sindsDatum}</div>`;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — UITVAL PER LIJN PER MAAND (interactieve vergelijking)
// Combineert percentageHistorie (historie, per dag per lijn) met de live
// uitval van vandaag. Werkt alleen voor dagen waar per_lijn bekend is (dagen
// van vóór de scraper-fix hebben dat veld niet) — die dagen tellen niet mee
// als "0", maar als ontbrekende dekking, zichtbaar gemaakt in de UI i.p.v.
// stilzwijgend een vlakke lijn op 0 te tekenen.
// ══════════════════════════════════════════════════════════════════════════
const UV_VGL_KLEUREN = ['#006B7B', '#B92B27', '#B86A00', '#177A3C', '#5B3A9E', '#C2185B', '#0D1B2A', '#5FA8B3'];
const MAAND_NAMEN_LANG_UV = ['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];

function bouwUvVglDagData() {
  const map = {};
  Object.entries(actievePercentageHistorie()).forEach(([datum, d]) => {
    if (!d.per_lijn) return; // dag van vóór de scraper-fix — geen dekking
    map[datum] = d.per_lijn;
  });
  const vandaagKey = Object.keys(totaalTeller)[0];
  if (vandaagKey) {
    const perLijnVandaag = {};
    uitval.filter(r => r.status === 'cancelled').forEach(r => {
      if (r.lijn) perLijnVandaag[r.lijn] = (perLijnVandaag[r.lijn] || 0) + 1;
    });
    map[vandaagKey] = perLijnVandaag;
  }
  return map;
}

function labelMaandUvVgl(m) {
  const [jr, mn] = m.split('-');
  return `${MAAND_NAMEN_LANG_UV[parseInt(mn) - 1]} ${jr}`;
}

function vulUvVglOpties(dagData) {
  const lijnSel  = document.getElementById('uvVglLijnen');
  const maandSel = document.getElementById('uvVglMaand');
  if (!lijnSel || !maandSel) return;

  const alleLijnen  = new Set();
  const alleMaanden = new Set();
  const totaalPerLijn = {};
  Object.entries(dagData).forEach(([datum, perLijn]) => {
    alleMaanden.add(datum.slice(0, 7));
    Object.entries(perLijn).forEach(([l, n]) => {
      alleLijnen.add(l);
      totaalPerLijn[l] = (totaalPerLijn[l] || 0) + n;
    });
  });

  if (!lijnSel.dataset.gevuld) {
    const lijnenGesorteerd = [...alleLijnen].sort((a, b) => {
      const na = parseInt(a), nb = parseInt(b);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return a.localeCompare(b);
    });
    lijnSel.innerHTML = lijnenGesorteerd.map(l => `<option value="${esc(l)}">Lijn ${esc(l)}</option>`).join('');
    lijnSel.dataset.gevuld = '1';
    const topLijn = Object.entries(totaalPerLijn).sort((a, b) => b[1] - a[1])[0]?.[0];
    const topOptie = [...lijnSel.options].find(o => o.value === topLijn);
    if (topOptie) topOptie.selected = true;
  }

  if (!maandSel.dataset.gevuld) {
    const maandenGesorteerd = [...alleMaanden].sort().reverse();
    maandSel.innerHTML = maandenGesorteerd.map(m => `<option value="${m}">${labelMaandUvVgl(m)}</option>`).join('');
    maandSel.dataset.gevuld = '1';
  }
}

function renderUitvalVergelijking() {
  const chartEl = document.getElementById('uvVglChart');
  const totEl   = document.getElementById('uvVglTotalen');
  if (!chartEl || !totEl) return;

  const dagData = bouwUvVglDagData();
  vulUvVglOpties(dagData);

  const lijnSel  = document.getElementById('uvVglLijnen');
  const maandSel = document.getElementById('uvVglMaand');
  const gekozenLijnen = [...lijnSel.selectedOptions].map(o => o.value);
  const maand = maandSel.value;

  if (!gekozenLijnen.length || !maand) {
    chartEl.innerHTML = '<div class="viz-empty">Kies minimaal 1 buslijn en een maand</div>';
    totEl.innerHTML = '';
    return;
  }

  const [jr, mn] = maand.split('-').map(Number);
  const dagenInMaand = new Date(jr, mn, 0).getDate();

  const reeksen = gekozenLijnen.map((lijn, i) => {
    const punten = [];
    let dekkingDagen = 0;
    for (let dag = 1; dag <= dagenInMaand; dag++) {
      const datum = `${maand}-${String(dag).padStart(2, '0')}`;
      const heeftDekking = Object.prototype.hasOwnProperty.call(dagData, datum);
      if (heeftDekking) dekkingDagen++;
      const count = heeftDekking ? (dagData[datum][lijn] || 0) : null; // null = geen dekking die dag
      punten.push({ dag, datum, count });
    }
    const totaal = punten.reduce((s, p) => s + (p.count || 0), 0);
    return { lijn, kleur: UV_VGL_KLEUREN[i % UV_VGL_KLEUREN.length], punten, totaal, dekkingDagen };
  });

  totEl.innerHTML = reeksen.map(r => `
    <div style="display:flex;align-items:center;gap:6px;padding:5px 10px;background:var(--paper);border-left:3px solid ${r.kleur};font-size:12px;">
      <strong>Lijn ${esc(r.lijn)}</strong>
      <span style="color:var(--muted);">${r.totaal} uitgevallen</span>
      ${r.dekkingDagen < dagenInMaand ? `<span style="font-size:10px;color:var(--hold);">(${r.dekkingDagen}/${dagenInMaand} dagen dekking)</span>` : ''}
    </div>`).join('')
    + `<div style="padding:6px 10px 0;font-size:10px;color:var(--muted);">${labelSindsDatum(eersteDatumMetVeld('per_lijn'))}</div>`;

  const heeftData = reeksen.some(r => r.punten.some(p => p.count !== null));
  if (!heeftData) {
    chartEl.innerHTML = '<div class="viz-empty">Geen dekking voor deze maand — per-lijn data is pas beschikbaar vanaf de scraper-update</div>';
    return;
  }

  const W = 700, H = 240, PAD = { t: 16, r: 16, b: 30, l: 34 };
  const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;
  const maxC = Math.max(1, ...reeksen.flatMap(r => r.punten.map(p => p.count || 0)));
  const xVoorDag   = dag => PAD.l + ((dag - 1) / (dagenInMaand - 1 || 1)) * pW;
  const yVoorCount = c   => PAD.t + pH - (c / maxC) * pH;

  const lijnenSVG = reeksen.map(r => {
    const segmenten = [];
    let huidig = [];
    r.punten.forEach(p => {
      if (p.count === null) { if (huidig.length > 1) segmenten.push(huidig); huidig = []; return; }
      huidig.push(p);
    });
    if (huidig.length > 1) segmenten.push(huidig);

    const polylines = segmenten.map(seg =>
      `<polyline points="${seg.map(p => `${xVoorDag(p.dag)},${yVoorCount(p.count)}`).join(' ')}" fill="none" stroke="${r.kleur}" stroke-width="2.25" stroke-linejoin="round"/>`
    ).join('');
    const dots = r.punten.filter(p => p.count !== null).map(p =>
      `<circle cx="${xVoorDag(p.dag)}" cy="${yVoorCount(p.count)}" r="2.5" fill="${r.kleur}"><title>Lijn ${esc(r.lijn)} — ${p.datum}: ${p.count} uitgevallen</title></circle>`
    ).join('');
    return polylines + dots;
  }).join('');

  const yTicks = [0, Math.ceil(maxC / 2), maxC].map(v => {
    const y = yVoorCount(v);
    return `<line x1="${PAD.l}" y1="${y}" x2="${PAD.l+pW}" y2="${y}" stroke="var(--rule)" stroke-width="0.5"/>
            <text x="${PAD.l-6}" y="${y+3}" text-anchor="end" font-size="9" fill="var(--muted)">${v}</text>`;
  }).join('');

  const labelStap = Math.max(1, Math.ceil(dagenInMaand / 15));
  const xLabels = Array.from({ length: dagenInMaand }, (_, i) => i + 1)
    .filter(dag => (dag - 1) % labelStap === 0)
    .map(dag => `<text x="${xVoorDag(dag)}" y="${H-8}" text-anchor="middle" font-size="9" fill="var(--muted)">${dag}</text>`)
    .join('');

  chartEl.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:${H}px;">
      ${yTicks}
      <line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
      <line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
      ${lijnenSVG}${xLabels}
    </svg>
    <div class="svg-chart-legend">
      ${reeksen.map(r => `<span><span class="dot" style="background:${r.kleur};"></span>Lijn ${esc(r.lijn)}</span>`).join('')}
    </div>`;
}

// ── EBS UITVAL ────────────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════
// ZICHTBAARHEID KAARTEN IN 'ALLES'-MODUS
// In "Alles (incl. deelperiodes)" tonen we alleen grafieken/tabellen die
// betrouwbaar zijn sinds de LAUNCH van de scraper (3 juli): dat is puur
// totaal/cancelled/pct per dag (en dus ook per maand, dat is dezelfde data
// anders gegroepeerd). Alle grafieken die op per_lijn/per_oorzaak/per_halte/
// per_dagdeel (pas sinds 27 juli) of totaal_per_lijn (pas sinds 3 augustus,
// en tot 12 augustus zelfs fout) leunen, zijn voor een groot deel van de
// "Alles"-periode niet gedekt of onbetrouwbaar — die verbergen we dus in
// deze modus i.p.v. onvolledige/foutieve cijfers te tonen. In "Vanaf
// volledige dekking" zijn ze weer gewoon zichtbaar.
// ══════════════════════════════════════════════════════════════════════════
function pasUvKaartZichtbaarheidAan() {
  const isAlles = _uvDekkingsFilter === 'alles';
  const zet = (id, toon) => { const el = document.getElementById(id); if (el) el.style.display = toon ? '' : 'none'; };

  zet('uvVglCard', !isAlles);
  zet('uvDagdeelCard', !isAlles);
  zet('uvPctPerLijnCard', !isAlles);
  zet('uvLijnHalteRow', !isAlles);
  zet('uvOorzaakCard', !isAlles);
  zet('uvTopLijnStat', !isAlles);
  zet('uvTopOorzaakStat', !isAlles);

  // Idem voor de stats-rij: van 4 naar 2 kolommen als 2 stat-boxen weg zijn.
  const statsRow = document.getElementById('uitvalStats');
  if (statsRow) statsRow.style.gridTemplateColumns = isAlles ? 'repeat(2,1fr)' : 'repeat(4,1fr)';
}

function renderUitval() {
  const uitgevallen = uitval.filter(r => r.status === 'cancelled');

  // ── CUMULATIEVE TELLERS (historie + vandaag) ──────────────────────────────
  const lijnTeller = {}, oorzaakTeller = {}, halteTeller = {}, dagdeelTeller = {};
  let totaalCumulatief = 0, cancelledCumulatief = 0;

  const optellenIn = (doel, bron) => {
    if (!bron) return; // oude historie-regels (vóór deze wijziging) hebben deze velden niet
    Object.entries(bron).forEach(([k, v]) => { doel[k] = (doel[k] || 0) + v; });
  };

  const actieveHistorie = actievePercentageHistorie();
  const alleDatums = Object.keys(actieveHistorie).sort();
  alleDatums.forEach(d => {
    const dag = actieveHistorie[d];
    totaalCumulatief    += dag.totaal || 0;
    cancelledCumulatief += dag.cancelled || 0;
    optellenIn(lijnTeller,    dag.per_lijn);
    optellenIn(oorzaakTeller, dag.per_oorzaak);
    optellenIn(halteTeller,   dag.per_halte);
    optellenIn(dagdeelTeller, dag.per_dagdeel);
  });

  // Vandaag is nog niet gearchiveerd in percentageHistorie — apart optellen,
  // maar alleen als vandaag ook binnen het gekozen maandfilter valt. Anders
  // zou een oude, afgesloten maand ten onrechte de cijfers van vandaag erbij
  // krijgen.
  const vandaagKey = Object.keys(totaalTeller)[0];
  const vandaagTeltMee = vandaagTeltMeeInMaandFilter();
  const lijnKleurMap = {}; // kleur is niet opgeslagen in de historie, alleen bekend uit vandaag
  if (vandaagTeltMee) {
    if (vandaagKey) totaalCumulatief += totaalTeller[vandaagKey].totaal || 0;
    cancelledCumulatief += uitgevallen.length;
    uitgevallen.forEach(r => {
      lijnTeller[r.lijn] = (lijnTeller[r.lijn] || 0) + 1;
      if (r.lijn && r.lijnkleur) lijnKleurMap[r.lijn] = r.lijnkleur;
      (r.oorzaak_categorieen || []).forEach(o => { oorzaakTeller[o] = (oorzaakTeller[o] || 0) + 1; });
      const eersteHalte = (r.haltes || [])[0];
      if (eersteHalte) halteTeller[eersteHalte.halte_naam] = (halteTeller[eersteHalte.halte_naam] || 0) + 1;
      dagdeelTeller[r.dagdeel] = (dagdeelTeller[r.dagdeel] || 0) + 1;
    });
  }

  // ── STATS ─────────────────────────────────────────────────────────────────
  document.getElementById('uvTotaal').textContent = cancelledCumulatief;
  document.getElementById('uvTotaalRitten').textContent = 'van ' + totaalCumulatief.toLocaleString('nl-NL') + ' ritten totaal';
  const pct = totaalCumulatief ? Math.round(cancelledCumulatief / totaalCumulatief * 100) : 0;
  document.getElementById('uvPct').textContent = pct + '%';
  const periodeEinde = vandaagTeltMee ? 'vandaag' : (alleDatums[alleDatums.length - 1] || '');
  document.getElementById('uvPeriode').textContent =
    alleDatums.length ? `${alleDatums[0]} t/m ${periodeEinde}` : (vandaagKey && vandaagTeltMee ? vandaagKey + ' t/m vandaag' : 'geen data');

  if (_uvDekkingsFilter !== 'alles') {
    const topLijnEntry = Object.entries(lijnTeller).sort((a,b) => b[1]-a[1])[0];
    if (topLijnEntry) {
      document.getElementById('uvTopLijn').textContent = topLijnEntry[0];
      document.getElementById('uvTopLijnSub').textContent = topLijnEntry[1] + ' uitvallen (cumulatief)';
    }

    const topOorzaakEntry = Object.entries(oorzaakTeller).sort((a,b) => b[1]-a[1])[0];
    if (topOorzaakEntry) {
      document.getElementById('uvTopOorzaak').textContent = topOorzaakEntry[0];
      document.getElementById('uvTopOorzaakSub').textContent = topOorzaakEntry[1] + 'x geregistreerd (cumulatief)';
    }
  }

  // ── KAARTEN TONEN/VERBERGEN VOOR HET GEKOZEN DEKKINGSFILTER ────────────────
  pasUvKaartZichtbaarheidAan();

  // ── WEKELIJKSE 2%-NORM (los van de periodefilters hieronder) ──────────────
  renderUvWekelijkseNorm();

  // ── UITVAL PER DAG (SVG) ──────────────────────────────────────────────────
  renderUvDekkingsFilterButtons();
  renderUvDagPeriodeButtons();
  syncUvDagSliderBounds();
  renderUvDagChart();
  renderUvDagPctChart();

  // NIEUW: per maand (totaal/cancelled — betrouwbaar sinds launch, altijd tonen)
  renderUitvalPerMaandCharts();

  // Per-lijn percentage en lijn/maand-vergelijking leunen op totaal_per_lijn
  // resp. per_lijn — niet betrouwbaar/gedekt sinds launch, dus overslaan
  // (en container leegmaken) in "Alles"-modus.
  if (_uvDekkingsFilter !== 'alles') {
    renderUitvalPctPerLijnChart();
    renderUitvalVergelijking();
  } else {
    const pctLijnEl = document.getElementById('uvPctPerLijnChart'); if (pctLijnEl) pctLijnEl.innerHTML = '';
    const vglChartEl = document.getElementById('uvVglChart'); if (vglChartEl) vglChartEl.innerHTML = '';
    const vglTotEl = document.getElementById('uvVglTotalen'); if (vglTotEl) vglTotEl.innerHTML = '';
  }

  // ── UITVAL PER DAGDEEL (cumulatief) ─────────────────────────────────────
  // per_dagdeel bestaat pas sinds 27 juli — niet sinds launch, dus overslaan
  // in "Alles"-modus (kaart is dan sowieso verborgen, zie hierboven).
  if (_uvDekkingsFilter !== 'alles') {
  const dagdeelVolgorde = ['ochtendspits','dal','avondspits','avond','nacht','onbekend'];
  const dagdeelLabels   = { ochtendspits:'Ochtendspits (7–9)', dal:'Dal (9–16)', avondspits:'Avondspits (16–19)', avond:'Avond (19–24)', nacht:'Nacht (0–7)', onbekend:'Onbekend' };
  const maxDd = Math.max(...Object.values(dagdeelTeller), 1);
  const sindsPerLijnVeld = labelSindsDatum(eersteDatumMetVeld('per_lijn'));
  // NIEUW: percentage van het totaal aantal uitgevallen ritten in deze
  // weergave, tussen haakjes naast het aantal — zelfde referentiepunt
  // (cancelledCumulatief) voor alle vier de grafieken hieronder.
  const metPct = (n) => `${n} (${cancelledCumulatief ? (Math.round(n / cancelledCumulatief * 1000) / 10) : 0}%)`;
  document.getElementById('uvDagdeelChart').innerHTML = (dagdeelVolgorde
    .filter(d => dagdeelTeller[d] > 0)
    .map(d => `<div class="viz-bar-row">
      <div class="viz-bar-label" style="width:160px;">${dagdeelLabels[d]}</div>
      <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(dagdeelTeller[d]/maxDd*100)}%;background:var(--stop);"></div></div>
      <div class="viz-bar-pct">${metPct(dagdeelTeller[d])}</div>
    </div>`).join('') || '<div class="viz-empty">Geen data</div>')
    + `<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">${sindsPerLijnVeld}</div>`;

  // ── UITVAL PER LIJN (cumulatief) ──────────────────────────────────────────
  renderUvLijnGebiedButtons();
  let lijnLijst = Object.entries(lijnTeller).sort((a,b) => b[1]-a[1]);
  if (_uvLijnGebied) {
    lijnLijst = lijnLijst.filter(([lijn]) => (EBS_LIJN_GEBIEDEN[lijn] || []).includes(_uvLijnGebied));
  }
  const maxLijn = Math.max(...lijnLijst.map(([,n]) => n), 1);
  document.getElementById('uvLijnChart').innerHTML = (lijnLijst
    .map(([lijn, n]) => {
      const kleur = lijnKleurMap[lijn] || 'var(--navy)';
      return `<div class="viz-bar-row">
        <div style="width:52px;flex-shrink:0;display:flex;align-items:center;">
          <span class="badge" style="background:${kleur};color:#fff;font-size:11px;font-weight:700;">${esc(lijn)}</span>
        </div>
        <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(n/maxLijn*100)}%;background:var(--stop);"></div></div>
        <div class="viz-bar-pct">${metPct(n)}</div>
      </div>`;
    }).join('') || `<div class="viz-empty">${_uvLijnGebied ? 'Geen uitval op lijnen richting ' + esc(_uvLijnGebied) + ' in deze periode' : 'Geen data'}</div>`)
    + `<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">${sindsPerLijnVeld} · lijnen buiten Zaandam-centrum pas volledig sinds de uitbreiding naar 12 haltes (12 aug).</div>`;

  // ── UITVAL PER HALTE (cumulatief) ─────────────────────────────────────────
  const maxHalte = Math.max(...Object.values(halteTeller), 1);
  document.getElementById('uvHalteChart').innerHTML = (Object.entries(halteTeller)
    .sort((a,b) => b[1]-a[1])
    .map(([naam, n]) => `<div class="viz-bar-row">
      <div class="viz-bar-label" style="width:200px;" title="${esc(naam)}">${esc(naam)}</div>
      <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(n/maxHalte*100)}%;background:var(--teal);"></div></div>
      <div class="viz-bar-pct">${metPct(n)}</div>
    </div>`).join('') || '<div class="viz-empty">Geen data</div>')
    + `<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">${sindsPerLijnVeld} · 9 van de 12 haltes worden pas sinds 12 augustus gevolgd. Percentages tellen niet op tot 100%: één uitgevallen rit raakt vaak meerdere haltes.</div>`;

  // ── UITVAL PER OORZAAK ────────────────────────────────────────────────────
  const maxOorzaak = Math.max(...Object.values(oorzaakTeller), 1);
  document.getElementById('uvOorzaakChart').innerHTML = (Object.entries(oorzaakTeller)
    .sort((a,b) => b[1]-a[1])
    .map(([oorzaak, n]) => `<div class="viz-bar-row">
      <div class="viz-bar-label" style="width:200px;">${esc(oorzaak)}</div>
      <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(n/maxOorzaak*100)}%;background:var(--hold);"></div></div>
      <div class="viz-bar-pct">${metPct(n)}</div>
    </div>`).join('') || '<div class="viz-empty">Geen data</div>')
    + `<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">${sindsPerLijnVeld} · een rit kan meerdere oorzaakcategorieën hebben, percentages tellen daarom niet op tot 100%.</div>`;
  } else {
    // "Alles"-modus: kaarten zijn verborgen (zie pasUvKaartZichtbaarheidAan),
    // containers leegmaken zodat er geen oude/stale content in blijft staan
    // als iemand heen-en-weer schakelt tussen de twee filters.
    ['uvDagdeelChart', 'uvLijnChart', 'uvHalteChart', 'uvOorzaakChart'].forEach(id => {
      const el = document.getElementById(id); if (el) el.innerHTML = '';
    });
  }

  // ── FILTER-OPTIES VULLEN ──────────────────────────────────────────────────
  const selLijn = document.getElementById('filterUvLijn');
  selLijn.innerHTML = '<option value="">Alle lijnen</option>';
  [...new Set(uitgevallen.map(r => r.lijn).filter(Boolean))].sort((a,b)=>parseInt(a)-parseInt(b))
    .forEach(l => { const o = document.createElement('option'); o.value = l; o.textContent = 'Lijn ' + l; selLijn.appendChild(o); });

  renderUitvalLijst();
  renderOvEbs();
}

function renderUitvalLijst() {
  const lijnF    = document.getElementById('filterUvLijn').value;
  const dagdeelF = document.getElementById('filterUvDagdeel').value;

  let f = uitval.filter(r => r.status === 'cancelled');
  if (lijnF)    f = f.filter(r => r.lijn === lijnF);
  if (dagdeelF) f = f.filter(r => r.dagdeel === dagdeelF);

  document.getElementById('uvLijstCount').textContent = f.length + ' uitgevallen ritten';

  document.getElementById('uvLijst').innerHTML = f.length === 0
    ? '<div class="empty">Geen uitgevallen ritten gevonden.</div>'
    : f.map(r => {
        const eersteHalte  = (r.haltes || [])[0];
        const statusKleur  = 'var(--stop)';
        const statusLabel  = '✗ Cancelled';
        const oorzaakStr   = (r.oorzaak_categorieen || []).join(', ') || '—';
        return `<div class="bk-item">
          <div class="bk-top">
            <div style="flex:1;">
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:5px;flex-wrap:wrap;">
                <span style="font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:600;color:var(--muted);">${esc(r.datum)} ${esc(r.eerste_tijd || '')}</span>
                <span class="badge" style="background:${r.lijnkleur||'var(--navy)'};color:#fff;font-size:11px;font-weight:700;">${esc(r.lijn || '?')}</span>
                <span style="font-size:13px;font-weight:600;">${esc(eersteHalte?.bestemming || '—')}</span>
                <span style="font-size:12px;font-weight:700;color:${statusKleur};">${statusLabel}</span>
                <span class="badge badge-teal" style="font-size:10px;">${esc(r.dagdeel)}</span>
              </div>
              <div class="bk-meta" style="flex-wrap:wrap;gap:6px;">
                ${(r.haltes || []).map(h => `<span style="font-size:11px;color:var(--muted);">
                  ${esc(h.halte_naam)} ${esc(h.geplande_tijd)}${h.platform ? ' · '+esc(h.platform) : ''}
                </span>`).join('<span style="color:var(--rule)">·</span>')}
              </div>
              ${r.oorzaak_categorieen?.length ? `<div style="margin-top:4px;font-size:11px;color:var(--hold);">Oorzaak: ${esc(oorzaakStr)}</div>` : ''}
              ${r.terminus_alert ? `<div style="margin-top:3px;font-size:11px;color:var(--stop);">${esc(r.terminus_alert)}</div>` : ''}
              ${r.advies ? `<div style="margin-top:3px;font-size:11px;color:var(--muted);">${esc(r.advies)}</div>` : ''}
            </div>
          </div>
        </div>`;
      }).join('');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — ACTUELE MELDINGEN (Uitval-tab)
// De storingsmeldingen die EBS bovenaan de departureboard toont (bv. "Door
// technische storingen kunnen ritten op lijn 67 uitvallen", geldig 4-22 aug)
// zijn tot nu toe nooit opgeslagen — de scraper sloeg alleen de losse
// vertrekregels op. Dit haalt data/ebs_meldingen.json op, geschreven door de
// nieuwe parse_meldingen()-functie in scrape_ebs.py.
// mogelijk_lijnen is best-effort tekstherkenning (regex op "lijn(en)"/"bus(sen)"
// gevolgd door cijfers) — geen gegarandeerd correcte lijst, dus expliciet zo
// gelabeld i.p.v. als harde data gepresenteerd.
// ══════════════════════════════════════════════════════════════════════════
async function loadEbsMeldingen() {
  try {
    const r = await fetch('./data/ebs_meldingen.json');
    if (!r.ok) throw new Error(r.status);
    ebsMeldingen = await r.json();
    renderEbsMeldingen();
  } catch (e) {
    ebsMeldingen = [];
    const el = document.getElementById('ebsMeldingenLijst');
    if (el) {
      el.innerHTML = e.message === '404'
        ? '<div class="empty">Nog geen meldingendata — draai eerst de bijgewerkte scrape_ebs.py.</div>'
        : `<div class="error-msg">Fout bij laden ebs_meldingen.json: ${e.message}</div>`;
    }
  }
}

function renderEbsMeldingen() {
  const el = document.getElementById('ebsMeldingenLijst');
  if (!el) return;
  if (!ebsMeldingen.length) { el.innerHTML = '<div class="empty">Geen actuele meldingen.</div>'; return; }

  const nu = new Date().toISOString();
  const gesorteerd = [...ebsMeldingen].sort((a, b) => (b.starttijd || '').localeCompare(a.starttijd || ''));

  el.innerHTML = gesorteerd.map(m => {
    const isActief = m.eindtijd && m.eindtijd >= nu;
    const periodeStr = [m.starttijd, m.eindtijd].filter(Boolean).map(t => t.replace('T', ' ').slice(0, 16)).join(' t/m ');
    const lijnenHtml = (m.mogelijk_lijnen || []).length
      ? `<div style="margin-top:4px;font-size:11px;color:var(--muted);">Mogelijk betrokken lijnen (automatisch herkend, controleer handmatig): ${
          m.mogelijk_lijnen.map(l => `<span class="badge badge-teal" style="font-size:10px;">${esc(l)}</span>`).join(' ')
        }</div>`
      : '';
    return `<div class="bk-item">
      <div class="bk-top"><div style="flex:1;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
          <span class="badge ${isActief ? 'badge-hold' : 'badge-teal'}" style="font-size:10px;">${isActief ? 'Actief' : 'Verlopen'}</span>
          ${periodeStr ? `<span style="font-family:'JetBrains Mono',monospace;font-size:11px;color:var(--muted);">${esc(periodeStr)}</span>` : ''}
        </div>
        <div style="font-size:13px;font-weight:600;">${esc(m.titel || m.bericht || '')}</div>
        ${m.bericht && m.bericht !== m.titel ? `<div class="bk-desc">${esc(m.bericht)}</div>` : ''}
        ${lijnenHtml}
        ${(m.haltes_gezien || []).length ? `<div style="margin-top:3px;font-size:10px;color:var(--muted);">Gezien op: ${m.haltes_gezien.map(esc).join(', ')}</div>` : ''}
      </div></div>
    </div>`;
  }).join('');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — NOS LOKAAL (nieuwe tab)
// Landelijk NOS-nieuws met een keyword-filter + Gemini-beoordeling of het
// een concrete Zaanstad-invalshoek heeft. heeft_lokale_hoek kan true/false/
// null zijn — null betekent "niet gecheckt" (viel buiten de keyword-
// voorselectie of geen API-key beschikbaar tijdens scrapen), niet "geen
// invalshoek". Dat onderscheid tonen we expliciet, anders lijkt het net of
// elk artikel is beoordeeld.
// ══════════════════════════════════════════════════════════════════════════
async function loadNosLokaal() {
  try {
    const r = await fetch('./data/nos_lokaal.json');
    if (!r.ok) throw new Error(r.status);
    nosLokaal = await r.json();
    renderNosLokaalStats();
    renderNosLokaalLijst();
  } catch (e) {
    nosLokaal = [];
    const lijstEl = document.getElementById('nosLijst');
    if (lijstEl) {
      lijstEl.innerHTML = e.message === '404'
        ? '<div class="empty">Nog geen NOS-data — draai eerst scrape_nos.py.</div>'
        : `<div class="error-msg">Fout: ${e.message}</div>`;
    }
  }
}

function renderNosLokaalStats() {
  const totaalEl = document.getElementById('nosTotaal');
  const metHoekEl = document.getElementById('nosMetHoek');
  const gechecktSubEl = document.getElementById('nosGechecktSub');
  if (!totaalEl) return;
  const metHoek = nosLokaal.filter(a => a.heeft_lokale_hoek === true).length;
  const gechecktDoorAi = nosLokaal.filter(a => a.ai_gecheckt).length;
  totaalEl.textContent = nosLokaal.length;
  metHoekEl.textContent = metHoek;
  gechecktSubEl.textContent = gechecktDoorAi + ' door AI beoordeeld · ' + (nosLokaal.length - gechecktDoorAi) + ' niet gecheckt';
}

function renderNosLokaalLijst() {
  const lijstEl = document.getElementById('nosLijst');
  if (!lijstEl) return;
  const filter = document.getElementById('filterNosHoek')?.value || '';
  let f = [...nosLokaal];
  if (filter === 'ja')           f = f.filter(a => a.heeft_lokale_hoek === true);
  if (filter === 'nee')          f = f.filter(a => a.heeft_lokale_hoek === false);
  if (filter === 'nietgecheckt') f = f.filter(a => a.heeft_lokale_hoek === null || a.heeft_lokale_hoek === undefined);

  const countEl = document.getElementById('nosCount');
  if (countEl) countEl.textContent = f.length + ' artikelen';

  if (!f.length) { lijstEl.innerHTML = '<div class="empty">Geen artikelen gevonden.</div>'; return; }

  lijstEl.innerHTML = f.map(a => {
    const hoekBadge = a.heeft_lokale_hoek === true
      ? '<span class="badge badge-go">Lokale hoek ✓</span>'
      : a.heeft_lokale_hoek === false
        ? '<span class="badge badge-teal">Geen lokale hoek</span>'
        : '<span class="badge badge-hold">Niet gecheckt</span>';
    return `<div class="bk-item">
      <div class="bk-top"><div>
        <a class="bk-title-link" href="${esc(a.link)}" target="_blank">${esc(a.titel)}</a>
        <div class="bk-meta">
          ${hoekBadge}
          <span class="bk-date">${esc(a.datum || '')}</span>
        </div>
        ${a.lokale_hoek_toelichting ? `<div class="bk-desc" style="color:var(--go);">💡 ${esc(a.lokale_hoek_toelichting)}</div>` : ''}
        ${a.excerpt ? `<div class="bk-desc">${esc(a.excerpt)}</div>` : ''}
      </div></div>
    </div>`;
  }).join('');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — AANBESTEDINGEN (nieuwe tab)
// Eén record per aanbesteding (gegroepeerd via procedure_id door
// scrape_aanbestedingen.py), met een lijst "publicaties" (Mededinging,
// Resultaat, eventueel Vooraankondiging) en een afgeleide status.
// ══════════════════════════════════════════════════════════════════════════
async function loadAanbestedingen() {
  try {
    const r = await fetch('./data/aanbestedingen.json');
    if (!r.ok) throw new Error(r.status);
    aanbestedingen = await r.json();
    renderAanbestedingenStats();
    renderAanbestedingenStatusChart();
    renderAanbestedingenLijst();
  } catch (e) {
    aanbestedingen = [];
    const lijstEl = document.getElementById('aanbLijst');
    if (lijstEl) {
      lijstEl.innerHTML = e.message === '404'
        ? '<div class="empty">Nog geen aanbestedingsdata — draai eerst scrape_aanbestedingen.py.</div>'
        : `<div class="error-msg">Fout: ${e.message}</div>`;
    }
  }
}

function renderAanbestedingenStats() {
  const totaalEl = document.getElementById('aanbTotaal');
  if (!totaalEl) return;
  const actief = aanbestedingen.filter(a => a.status === 'actief lopend').length;
  const ingetrokken = aanbestedingen.filter(a => a.status === 'ingetrokken').length;
  totaalEl.textContent = aanbestedingen.length;
  document.getElementById('aanbActief').textContent = actief;
  document.getElementById('aanbIngetrokken').textContent = ingetrokken;
}

function renderAanbestedingenStatusChart() {
  const el = document.getElementById('aanbStatusChart');
  if (!el) return;
  const teller = {};
  aanbestedingen.forEach(a => { const s = a.status || 'onbekend'; teller[s] = (teller[s] || 0) + 1; });
  const entries = Object.entries(teller).sort((a, b) => b[1] - a[1]);
  if (!entries.length) { el.innerHTML = '<div class="viz-empty">Geen data</div>'; return; }
  const maxV = entries[0][1];
  const kleurVoor = s => s === 'gegund' ? 'var(--go)' : s === 'ingetrokken' ? 'var(--stop)' : s === 'actief lopend' ? 'var(--teal)' : 'var(--hold)';
  el.innerHTML = entries.map(([status, n]) => `<div class="viz-bar-row">
    <div class="viz-bar-label" style="width:140px;">${esc(status)}</div>
    <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(n/maxV*100)}%;background:${kleurVoor(status)};"></div></div>
    <div class="viz-bar-pct">${n}</div>
  </div>`).join('');
}

function fmtBedrag(v) {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^\d.,-]/g, '').replace(',', '.'));
  if (isNaN(n)) return String(v);
  if (n >= 1_000_000) return '€' + (n / 1_000_000).toFixed(1).replace('.', ',') + ' mln';
  return '€' + Math.round(n).toLocaleString('nl-NL');
}

function renderAanbestedingenLijst() {
  const lijstEl = document.getElementById('aanbLijst');
  if (!lijstEl) return;
  const filter = document.getElementById('filterAanbStatus')?.value || '';
  let f = [...aanbestedingen];
  if (filter) f = f.filter(a => (a.status || 'onbekend') === filter);
  f.sort((a, b) => (b.laatste_update || '').localeCompare(a.laatste_update || ''));

  const countEl = document.getElementById('aanbCount');
  if (countEl) countEl.textContent = f.length + ' aanbestedingen';

  if (!f.length) { lijstEl.innerHTML = '<div class="empty">Geen aanbestedingen gevonden.</div>'; return; }

  const statusBadgeAanb = (status) => {
    const map = {
      'gegund':        ['badge-go', 'Gegund'],
      'ingetrokken':   ['badge-stop', 'Ingetrokken'],
      'actief lopend': ['badge-teal', 'Actief lopend'],
    };
    const [cls, label] = map[status] || ['badge-hold', 'Onbekend'];
    return `<span class="badge ${cls}">${label}</span>`;
  };

  lijstEl.innerHTML = f.map(a => {
    const waarde = fmtBedrag(a.gegunde_waarde) || fmtBedrag(a.geraamde_waarde);
    const waardeLabel = a.gegunde_waarde ? 'gegund: ' : a.geraamde_waarde ? 'geraamd: ' : '';
    const publicatiesHtml = (a.publicaties || []).map(p => `
      <div style="font-size:11px;color:var(--muted);padding:3px 0;">
        <span style="font-family:'JetBrains Mono',monospace;">${esc(p.datum_bekendmaking || '?')}</span>
        · ${esc(p.type_aankondiging || '?')}
        ${p.link ? ` · <a href="${esc(p.link)}" target="_blank" style="color:var(--teal);">bekijk →</a>` : ''}
      </div>`).join('');

    return `<div class="bk-item">
      <div class="bk-top"><div style="flex:1;">
        <div class="bk-title-link" style="cursor:default;">${esc(a.titel || '(geen titel)')}</div>
        <div class="bk-meta">
          ${statusBadgeAanb(a.status)}
          ${a.cpv_code ? `<span class="badge badge-teal">${esc(a.cpv_code)}</span>` : ''}
          ${waarde ? `<span class="bk-date">${waardeLabel}${waarde}</span>` : ''}
          ${a.winnaar ? `<span class="bk-date">winnaar: ${esc(a.winnaar)}</span>` : ''}
          ${a.sluitingsdatum ? `<span class="bk-date">sluiting: ${esc(a.sluitingsdatum)}</span>` : ''}
        </div>
        <div style="margin-top:6px;">${publicatiesHtml}</div>
      </div></div>
    </div>`;
  }).join('');
}

async function loadCollegebrieven() {
  try {
    const r = await fetch('./data/collegeberichten.json');
    if (!r.ok) throw new Error(r.status);
    collegebrieven = await r.json();
    renderCollegebrieven(); populateCbFilters(); renderOvCb(); renderCbStats();
    // NIEUW #16 + #17
    renderPortefeuillehouderDashboard();
    renderGeldChart();
  } catch (e) {
    document.getElementById('cbList').innerHTML =
      e.message === '404'
        ? '<div class="empty">Nog geen collegebrieven — draai eerst de scraper.</div>'
        : `<div class="error-msg">Fout: ${e.message}</div>`;
    document.getElementById('ovCb').innerHTML = '<div class="empty">Geen data</div>';
  }
}

// ── STATS ─────────────────────────────────────────────────────────────────────
function updateStats() {
  document.getElementById('statV').textContent = vergaderingen.length;
  const raadCount = vergaderingen.filter(v => v.type === 'Raadsvergadering').length;
  const commCount = vergaderingen.filter(v => v.type === 'Commissievergadering').length;
  document.getElementById('statVsub').textContent = raadCount + ' raad · ' + commCount + ' commissie';

  document.getElementById('statM').textContent = moties.length;
  const aang = moties.filter(m => m.status === 'aangenomen').length;
  const verw  = moties.filter(m => m.status === 'verworpen').length;
  // NIEUW: aparte teller voor moties waarvan de vergadering al geweest is
  // maar waarvoor geen uitslag is gevonden — het openstaande-moties-signaal.
  const openstaand = moties.filter(m => effectieveMotieStatus(m) === 'geen_uitslag').length;
  document.getElementById('statMsub').textContent = aang + ' aangenomen · ' + verw + ' verworpen'
    + (openstaand ? ' · ' + openstaand + ' zonder uitslag' : '');

  // NIEUW: teller in de tabkop zelf, zodat 'm zichtbaar is zonder eerst naar
  // de moties-tab te navigeren.
  const motieTab = document.querySelector('.tab[data-tab="moties"]');
  if (motieTab) motieTab.textContent = openstaand ? `Moties (${openstaand} open)` : 'Moties';

  const cameraNamenOoit = new Set([...camerasActief, ...camerasGeschiedenis].map(c => c.camera));
  document.getElementById('statB').textContent = camerasActief.length + woningsluitingen.length;
  document.getElementById('statBsub').textContent = camerasActief.length + ' camera actief (' + cameraNamenOoit.size + ' ooit) · ' + woningsluitingen.length + ' sluiting';

  document.getElementById('statC').textContent = collegebrieven.length;
  const totalClaims = collegebrieven.reduce((s, b) => s + (b.claims?.length || 0), 0);
  document.getElementById('statCsub').textContent = totalClaims + ' claims geïdentificeerd';

  if (vergaderingen.length > 0) {
    const v = vergaderingen[0];
    const d = new Date(v.datum);
    document.getElementById('statL').textContent = d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
    document.getElementById('statLsub').textContent = v.type || '';
  }
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW #1 — ACTIVITEITSHEATMAP (Overzicht-tab)
// GitHub-stijl dag-blokjes over de laatste ~53 weken, kleur = som van
// vergaderingen + moties + collegebrieven + stemmingen op die dag.
// ══════════════════════════════════════════════════════════════════════════
function renderActiviteitHeatmap() {
  const el = document.getElementById('activiteitHeatmap');
  if (!el) return;

  const telling = {};
  const tel = (datum) => { if (!datum) return; const d = datum.slice(0, 10); telling[d] = (telling[d] || 0) + 1; };
  vergaderingen.forEach(v => tel(v.datum));
  moties.forEach(m => tel(m.datum));
  collegebrieven.forEach(b => tel(b.datum));
  stemmingen.forEach(s => tel(s.datum));

  if (!Object.keys(telling).length) { el.innerHTML = '<div class="viz-empty">Nog geen data om activiteit te tonen</div>'; return; }

  const vandaag = new Date();
  const start = new Date(vandaag);
  start.setDate(start.getDate() - 370);
  // Uitlijnen op maandag zodat elke week-kolom netjes 7 dagen bevat
  const startDagIndex = (start.getDay() + 6) % 7; // 0 = maandag
  start.setDate(start.getDate() - startDagIndex);

  const dagen = [];
  for (let d = new Date(start); d <= vandaag; d.setDate(d.getDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    dagen.push({ datum: iso, count: telling[iso] || 0 });
  }

  const maxC = Math.max(...dagen.map(d => d.count), 1);
  const kleur = c => {
    if (!c) return 'var(--rule)';
    const r = c / maxC;
    if (r > 0.75) return 'var(--navy)';
    if (r > 0.5)  return 'var(--teal)';
    if (r > 0.25) return '#5FA8B3';
    return '#BFE0E5';
  };

  const weken = [];
  for (let i = 0; i < dagen.length; i += 7) weken.push(dagen.slice(i, i + 7));

  const maandNamenKort = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
  let vorigeMaand = -1;
  const maandLabelsHtml = weken.map(week => {
    const maand = new Date(week[0].datum + 'T00:00:00').getMonth();
    let label = '';
    if (maand !== vorigeMaand) { label = maandNamenKort[maand]; vorigeMaand = maand; }
    return `<div style="width:13px;font-size:9px;">${label}</div>`;
  }).join('');

  const flatCells = weken.map(week => week.map(dag =>
    `<div class="heatmap-cell" style="background:${kleur(dag.count)};" title="${dag.datum}: ${dag.count} activiteit${dag.count === 1 ? '' : 'en'}"></div>`
  ).join('')).join('');

  el.innerHTML = `
    <div class="heatmap-wrap">
      <div class="heatmap-month-labels">${maandLabelsHtml}</div>
      <div class="heatmap-grid">${flatCells}</div>
      <div class="heatmap-legend">minder
        <div class="heatmap-cell" style="background:var(--rule);"></div>
        <div class="heatmap-cell" style="background:#BFE0E5;"></div>
        <div class="heatmap-cell" style="background:#5FA8B3;"></div>
        <div class="heatmap-cell" style="background:var(--teal);"></div>
        <div class="heatmap-cell" style="background:var(--navy);"></div>
      meer</div>
    </div>`;
}

// ══════════════════════════════════════════════════════════════════════════
// Overzicht-tab: "laatste activiteiten"-kaarten per databron. Vervangt de
// oude onderwerpenranglijst (keyword-telling) door een concreet overzicht:
// wat is er recent gebeurd, en wat staat er nog aan te komen.
// ══════════════════════════════════════════════════════════════════════════

// ── VERGADERINGEN ─────────────────────────────────────────────────────────────
function renderVerg() {
  const typeFilter = document.getElementById('filterVergType')?.value || '';
  const filtered   = typeFilter ? vergaderingen.filter(v => v.type === typeFilter) : vergaderingen;
  document.getElementById('vergCount').textContent = filtered.length + ' vergaderingen';
  if (!filtered.length) {
    document.getElementById('vergList').innerHTML = '<div class="empty">Geen vergaderingen gevonden.</div>';
    return;
  }
  document.getElementById('vergList').innerHTML = filtered.map(v => `
    <div class="meeting">
      <div class="meeting-row" onclick="toggleMeeting('${v.id}')">
        <div class="meeting-date-tag">${fmtDate(v.datum, 'short')}</div>
        <div class="meeting-info">
          <div class="meeting-title-text">${esc(v.titel)}</div>
          <div class="meeting-type-text">${esc(v.type || '')}</div>
        </div>
        <div class="meeting-badges">
          ${v.agendapunten?.length ? `<span class="badge badge-teal">${v.agendapunten.length} punten</span>` : ''}
          ${v.heeft_video ? '<span class="badge badge-go">Video</span>' : ''}
          ${v.datum > new Date().toISOString().slice(0,10) ? '<span class="badge badge-hold">Gepland</span>' : ''}
        </div>
        <div class="meeting-chevron" id="ch-${v.id}">›</div>
      </div>
      <div class="meeting-details" id="det-${v.id}">
        ${v.heeft_video ? `
          <div class="video-section">
            <div class="video-label">⬇ Video beschikbaar</div>
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
              <button class="btn-primary" style="width:auto;padding:8px 16px;"
                onclick="toggleVideoInstructie('${v.id}', event)">
                Toon download-instructie
              </button>
              <a href="${esc(v.url)}" target="_blank"
                style="font-size:12px;color:var(--teal);text-decoration:none;font-weight:500;">
                Open in iBabs →
              </a>
            </div>
            <div id="vinstr-${v.id}" style="display:none;">
              <div class="vinstr">
                <div class="vinstr-step"><div class="vinstr-nr">1</div><div class="vinstr-tekst">Open de vergaderpagina via de knop hierboven. Start de video zodat hij begint te spelen.</div></div>
                <div class="vinstr-step"><div class="vinstr-nr">2</div><div class="vinstr-tekst">Open <strong>DevTools</strong> met <strong>F12</strong> of <strong>⌥⌘J</strong>. Ga naar het tabblad <strong>Netwerk</strong>.</div></div>
                <div class="vinstr-step"><div class="vinstr-nr">3</div><div class="vinstr-tekst">Typ in het filterveld: <strong>m3u8</strong><br>Je ziet nu één of twee verzoeken. Negeer de kleine (~3 kB). Klik op de grote (<strong>~100–120 kB</strong>).</div></div>
                <div class="vinstr-step"><div class="vinstr-nr">4</div><div class="vinstr-tekst">Ga naar <strong>Headers</strong> → scroll naar <strong>Request URL</strong> → rechtsklik → <strong>Copy link address</strong>.</div></div>
                <div class="vinstr-step">
                  <div class="vinstr-nr">5</div>
                  <div class="vinstr-tekst">
                    Plak de gekopieerde URL hieronder — het yt-dlp commando verschijnt automatisch:
                    <div class="vinstr-url-wrap">
                      <input type="text" class="vinstr-url-input" id="vhls-${v.id}"
                        placeholder="https://...sdk-ssl.m3u8?Signature=..."
                        oninput="updateYtdlpCmd('${v.id}')">
                    </div>
                    <div id="vcmd-wrap-${v.id}" style="display:none;margin-top:6px;">
                      <div style="display:flex;align-items:center;gap:8px;">
                        <div class="vinstr-cmd" id="vcmd-${v.id}" style="flex:1;"></div>
                        <button class="btn-copy" onclick="copyCmd('${v.id}',event)">Kopieer</button>
                      </div>
                      <div class="vinstr-tip">⚠ Deze link verloopt na ~2 uur. Herhaal stap 3–4 als je een 403-fout krijgt.</div>
                    </div>
                  </div>
                </div>
                <div class="vinstr-step"><div class="vinstr-nr">6</div><div class="vinstr-tekst">Voer het commando uit in Terminal. Je krijgt een <strong>.ts bestand</strong> van honderden MB.<br>Sleep het audiogedeelte daarna naar de <strong>✦ Factcheck-tab</strong> om te transcriberen.</div></div>
              </div>
            </div>
          </div>
        ` : ''}
        ${(v.agendapunten || []).map(ap => `
          <div class="agenda-item">
            <span class="agenda-nr">${esc(ap.nummer || '')}</span>
            <span class="agenda-title-text">${esc(ap.titel || '')}</span>
            ${(ap.sprekers || []).length ? `
              <div class="speakers">
                ${ap.sprekers.map(s => `
                  <span class="speaker-tag">
                    ${s.tijd ? `<span class="speaker-time">${esc(s.tijd)}</span> ` : ''}${esc(s.naam)}
                  </span>`).join('')}
              </div>` : ''}
          </div>
        `).join('') || '<div class="agenda-item" style="color:var(--muted);font-size:12px;">Geen agendapunten beschikbaar</div>'}
      </div>
    </div>
  `).join('');
}

function toggleMeeting(id) {
  const det = document.getElementById('det-' + id);
  const ch  = document.getElementById('ch-'  + id);
  if (!det) return;
  const open = det.classList.toggle('open');
  ch.classList.toggle('open', open);
}

function toggleVideoInstructie(id, e) {
  e.stopPropagation();
  const el  = document.getElementById('vinstr-' + id);
  const btn = e.target;
  const open = el.style.display === 'none';
  el.style.display = open ? 'block' : 'none';
  btn.textContent  = open ? 'Verberg instructie' : 'Toon download-instructie';
}

function updateYtdlpCmd(id) {
  const url  = document.getElementById('vhls-' + id).value.trim();
  const wrap = document.getElementById('vcmd-wrap-' + id);
  const cmd  = document.getElementById('vcmd-' + id);
  if (url) {
    cmd.textContent = `yt-dlp "${url}" -o vergadering_${id}.ts`;
    wrap.style.display = 'block';
  } else {
    wrap.style.display = 'none';
  }
}

function copyCmd(id, e) {
  const tekst = document.getElementById('vcmd-' + id).textContent;
  navigator.clipboard.writeText(tekst)
    .then(() => { e.target.textContent = '✓'; setTimeout(() => e.target.textContent = 'Kopieer', 2000); });
}

function renderOvVerg() {
  const vandaag = new Date().toISOString().slice(0, 10);
  const gesorteerd = [...vergaderingen].sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
  const recent    = gesorteerd.filter(v => (v.datum || '') <= vandaag).slice(0, 4);
  const aankomend = gesorteerd.filter(v => (v.datum || '') > vandaag)
    .sort((a, b) => (a.datum || '').localeCompare(b.datum || '')).slice(0, 3);

  const item = v => `
      <div class="mini-item">
        <div class="mini-date">${fmtDate(v.datum, 'short')}</div>
        <div>
          <div class="mini-title">${esc(v.titel)}</div>
          <div class="mini-type">${esc(v.type || '')}</div>
        </div>
      </div>`;

  let html = '';
  if (aankomend.length) {
    html += `<div style="font-size:10px;color:var(--muted);font-weight:700;text-transform:uppercase;padding:2px 0 4px;">Aankomend</div>`
      + aankomend.map(item).join('')
      + `<div style="font-size:10px;color:var(--muted);font-weight:700;text-transform:uppercase;padding:10px 0 4px;">Recent</div>`;
  }
  html += recent.map(item).join('') || '<div class="empty">Geen data</div>';
  document.getElementById('ovVerg').innerHTML = html;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW #2 — VERGADERDUUR DOOR DE TIJD (Vergaderingen-tab)
// eind − start per vergadering, kleur = type.
// ══════════════════════════════════════════════════════════════════════════
function renderVergDuurChart() {
  const el = document.getElementById('vergDuurChart');
  if (!el) return;

  const data = vergaderingen
    .filter(v => v.start && v.eind)
    .map(v => {
      const start = new Date(v.start), eind = new Date(v.eind);
      const minuten = Math.round((eind - start) / 60000);
      return { datum: v.datum, minuten, type: v.type };
    })
    .filter(d => d.minuten > 0 && d.minuten < 720) // sanity check: max 12 uur
    .sort((a, b) => a.datum.localeCompare(b.datum));

  if (data.length < 2) { el.innerHTML = '<div class="viz-empty">Onvoldoende data — start/eind ontbreken bij te veel vergaderingen</div>'; return; }

  const W = 680, H = 220, PAD = { t: 14, r: 16, b: 34, l: 40 };
  const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;
  const maxMin = Math.max(...data.map(d => d.minuten)) * 1.1;
  const slot = pW / data.length;
  const barW = Math.max(4, Math.min(22, slot * 0.6));

  const bars = data.map((d, i) => {
    const x = PAD.l + i * slot + (slot - barW) / 2;
    const h = Math.round((d.minuten / maxMin) * pH);
    const y = PAD.t + pH - h;
    const kleur = d.type === 'Raadsvergadering' ? 'var(--navy)' : d.type === 'Commissievergadering' ? 'var(--teal)' : 'var(--hold)';
    return `<rect x="${x}" y="${y}" width="${barW}" height="${h}" fill="${kleur}" opacity="0.85" rx="1">
      <title>${d.datum}: ${Math.floor(d.minuten/60)}u${String(d.minuten%60).padStart(2,'0')} — ${esc(d.type||'')}</title></rect>`;
  }).join('');

  const yTicks = [0, Math.round(maxMin/2), Math.round(maxMin)].map(v => {
    const y = PAD.t + pH - (v/maxMin)*pH;
    return `<line x1="${PAD.l}" y1="${y}" x2="${PAD.l+pW}" y2="${y}" stroke="var(--rule)" stroke-width="0.5"/>
            <text x="${PAD.l-6}" y="${y+3}" text-anchor="end" font-size="9" fill="var(--muted)">${Math.round(v/60)}u</text>`;
  }).join('');

  const stapX = Math.max(1, Math.ceil(data.length / 8));
  const xLabels = data.map((d, i) => {
    if (i % stapX !== 0) return '';
    const x = PAD.l + i * slot + slot / 2;
    return `<text x="${x}" y="${H-8}" text-anchor="middle" font-size="9" fill="var(--muted)">${fmtDate(d.datum,'short')}</text>`;
  }).join('');

  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:${H}px;">
    ${yTicks}
    <line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
    <line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
    ${bars}${xLabels}
  </svg>
  <div class="svg-chart-legend">
    <span><span class="dot" style="background:var(--navy);"></span>Raadsvergadering</span>
    <span><span class="dot" style="background:var(--teal);"></span>Commissievergadering</span>
    <span><span class="dot" style="background:var(--hold);"></span>Overig</span>
  </div>`;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW #6 — SPREEKTIJD-RANGLIJST (Vergaderingen-tab)
// LET OP: "tijd" in agendapunten[].sprekers[] kan een tijdstip zijn (bv.
// "20:14", moment waarop iemand begon) of een duur. We detecteren dit
// automatisch: bij een uur-waarde ≥6 gaan we uit van een tijdstip en
// berekenen we de duur als het verschil met de volgende spreker in
// hetzelfde agendapunt. Kan dat niet betrouwbaar (bv. alleen 1 spreker,
// of geen "tijd"-veld), dan vallen we terug op "aantal keer aan het
// woord" — dat wordt dan duidelijk in de UI vermeld.
// Koppeling raadslid → fractie gebeurt via de raadsleden-lijsten in
// stemmingen.json (beste-poging matching op achternaam, want de exacte
// schrijfwijze in agendapunten kan afwijken).
// ══════════════════════════════════════════════════════════════════════════
function bouwRaadslidFractieLookup() {
  const map = {};
  stemmingen.forEach(s => {
    [...(s.raadsleden_voor || []), ...(s.raadsleden_tegen || []), ...(s.raadsleden_onthouding || [])].forEach(r => {
      const achternaam = (r.naam.split(',')[0] || r.naam).trim().toLowerCase();
      if (achternaam) map[achternaam] = r.fractie;
    });
  });
  return map;
}

function zoekFractieVoorSpreker(naam, lookup) {
  if (!naam) return null;
  const naamLower = naam.toLowerCase().replace(/[.,]/g, '');
  const woorden = naamLower.split(/\s+/).filter(Boolean);
  for (const w of woorden) { if (lookup[w]) return lookup[w]; }
  for (const [achternaam, fractie] of Object.entries(lookup)) {
    if (achternaam && naamLower.includes(achternaam)) return fractie;
  }
  return null;
}

function parseSpreektijdWaarde(tijdStr) {
  if (!tijdStr) return null;
  const m = String(tijdStr).match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const a = parseInt(m[1]), b = parseInt(m[2]);
  if (a > 23 || b > 59) return null;
  if (a >= 6) return { type: 'tijdstip', seconden: a * 3600 + b * 60 };
  return { type: 'duur', seconden: a * 60 + b };
}

function renderSpreektijdRanglijst() {
  const el = document.getElementById('spreektijdChart');
  if (!el) return;
  const groepering = document.getElementById('toggleSpreektijdGroepering')?.value || 'fractie';
  const lookup = bouwRaadslidFractieLookup();

  let voorbeeld = null;
  vergaderingen.forEach(v => (v.agendapunten || []).forEach(ap => (ap.sprekers || []).forEach(s => {
    if (voorbeeld === null) { const p = parseSpreektijdWaarde(s.tijd); if (p) voorbeeld = p.type; }
  })));

  if (voorbeeld === null) { el.innerHTML = '<div class="viz-empty">Geen sprekersdata beschikbaar in de agendapunten</div>'; return; }

  const teller = {};
  let eenheid;

  if (voorbeeld === 'tijdstip') {
    eenheid = 'sec';
    vergaderingen.forEach(v => (v.agendapunten || []).forEach(ap => {
      const sprekers = (ap.sprekers || [])
        .map(s => ({ naam: s.naam, parsed: parseSpreektijdWaarde(s.tijd) }))
        .filter(s => s.parsed);
      for (let i = 0; i < sprekers.length; i++) {
        const huidig = sprekers[i], volgende = sprekers[i + 1];
        let duur = volgende ? volgende.parsed.seconden - huidig.parsed.seconden : NaN;
        if (!(duur > 0 && duur <= 1800)) duur = 90; // fallback bij ontbrekende/onlogische volgende timestamp
        const fractie = zoekFractieVoorSpreker(huidig.naam, lookup);
        const key = groepering === 'fractie' ? (fractie || 'Onbekend') : huidig.naam;
        teller[key] = (teller[key] || 0) + duur;
      }
    }));
  } else {
    eenheid = 'keer';
    vergaderingen.forEach(v => (v.agendapunten || []).forEach(ap => (ap.sprekers || []).forEach(s => {
      const fractie = zoekFractieVoorSpreker(s.naam, lookup);
      const key = groepering === 'fractie' ? (fractie || 'Onbekend') : s.naam;
      teller[key] = (teller[key] || 0) + 1;
    })));
  }

  const rijen = Object.entries(teller).sort((a, b) => b[1] - a[1]).slice(0, 15);
  if (!rijen.length) { el.innerHTML = '<div class="viz-empty">Geen sprekersdata te koppelen aan fracties</div>'; return; }
  const maxV = rijen[0][1];
  el.innerHTML = rijen.map(([naam, v]) => {
    const label = eenheid === 'sec' ? `${Math.floor(v/60)}m ${v%60}s` : `${v}x`;
    return `<div class="viz-bar-row">
      <div class="viz-bar-label" style="width:180px;" title="${esc(naam)}">${esc(naam)}</div>
      <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(v/maxV*100)}%;background:var(--teal);"></div></div>
      <div style="font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--muted);width:60px;text-align:right;flex-shrink:0;">${label}</div>
    </div>`;
  }).join('') + (eenheid === 'keer'
    ? '<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">⚠ Het "tijd"-veld leek geen spreekduur te zijn — geteld op aantal keer aan het woord in plaats van spreektijd.</div>'
    : '');
}

// ── MOTIES ────────────────────────────────────────────────────────────────────
function populatePartijFilter() {
  const sel = document.getElementById('filterPartij');
  const partijen = [...new Set(moties.map(m => m.partij).filter(Boolean))].sort();
  partijen.forEach(p => { const o = document.createElement('option'); o.value = p; o.textContent = p; sel.appendChild(o); });
}

// NIEUW: als de scraper geen "Uitslag"-tekst kon vinden maar het
// stempercentage wel bekend is, leiden we de uitslag hier ook af — dezelfde
// logica als de fallback in scrape_moties.py. Zo blijven moties die al vóór
// die fix zijn opgehaald (met status:null maar wel voor_pct) niet ten
// onrechte verborgen totdat er een nieuwe scrape draait.
//
// GEWIJZIGD: geeft niet meer null terug zodra er geen uitslag bekend is.
// Voorheen verdween zo'n motie stilzwijgend uit renderMoties() (zie het
// filter daar) — precies de openstaande moties die journalistiek het
// interessantst zijn, waren daardoor onzichtbaar. Nu een expliciete
// tussenstatus: 'nog_te_behandelen' als de motiedatum nog in de toekomst
// ligt (de vergadering moet nog plaatsvinden), anders 'geen_uitslag' — de
// vergadering is al geweest maar er is geen Uitslag-veld gevonden.
function effectieveMotieStatus(m) {
  if (m.status) return m.status;
  if (m.voor_pct != null) {
    if (m.voor_pct > 50) return 'aangenomen';
    if (m.voor_pct < 50) return 'verworpen';
  }
  if (!m.datum) return null; // echt niets om op te varen
  return dagenSinds(m.datum) < 0 ? 'nog_te_behandelen' : 'geen_uitslag';
}

// NIEUW: dagen sinds datumStr (YYYY-MM-DD), negatief als datumStr in de
// toekomst ligt. null bij een onbruikbare datum.
function dagenSinds(datumStr) {
  if (!datumStr) return null;
  const d = new Date(datumStr + 'T00:00:00');
  if (isNaN(d)) return null;
  const nu = new Date();
  nu.setHours(0, 0, 0, 0);
  return Math.round((nu - d) / 86400000);
}

// NIEUW: eigen badge voor moties (i.p.v. de gedeelde statusBadge(), die ook
// door renderRaadsvragen() wordt gebruikt en dus niet de motie-specifieke
// 'geen_uitslag'-dagenteller hoort te kennen).
function motieStatusBadge(m) {
  const s = effectieveMotieStatus(m);
  if (s === 'nog_te_behandelen') {
    return `<span class="badge badge-teal">Nog te behandelen</span>`;
  }
  if (s === 'geen_uitslag') {
    const dagen = dagenSinds(m.datum);
    const label = dagen != null ? `Geen uitslag · ${dagen}d` : 'Geen uitslag';
    const titel = `Geen Uitslag-veld gevonden sinds de vergadering van ${fmtDate(m.datum, 'full')}`;
    return `<span class="badge badge-hold" title="${esc(titel)}">${esc(label)}</span>`;
  }
  return statusBadge(s);
}

function renderMoties() {
  const partij = document.getElementById('filterPartij').value;
  const status = document.getElementById('filterStatus').value;
  const type   = document.getElementById('filterType').value;
  // effectieveMotieStatus() geeft nu alleen nog null terug bij een motie
  // zonder bruikbare datum — 'geen_uitslag' en 'nog_te_behandelen' tellen
  // hier terecht mee, zodat openstaande moties niet meer verdwijnen.
  let f = moties.filter(m => effectieveMotieStatus(m) != null);
  if (partij) f = f.filter(m => m.partij === partij);
  if (status) f = f.filter(m => effectieveMotieStatus(m) === status);
  if (type)   f = f.filter(m => m.type === type);
  document.getElementById('motiesTable').innerHTML = f.length === 0
    ? '<tr><td colspan="5" class="empty">Geen moties gevonden.</td></tr>'
    : f.map(m => `
        <tr>
          <td><div class="motie-title">${esc(m.titel)}</div>${m.type ? `<div class="motie-desc">${esc(m.type)}</div>` : ''}</td>
          <td><span class="badge badge-teal">${esc(m.partij || '—')}</span></td>
          <td style="font-family:'JetBrains Mono',monospace;font-size:11px;white-space:nowrap;">${fmtDate(m.datum,'full')}</td>
          <td>${motieStatusBadge(m)}</td>
          <td>${stemmingBar(m)}</td>
        </tr>`).join('');
}

function statusBadge(s) {
  const map = { aangenomen:['badge-go','Aangenomen ✓'], verworpen:['badge-stop','Verworpen ✗'], ingetrokken:['badge-hold','Ingetrokken'], aangehouden:['badge-hold','Aangehouden'] };
  const [cls, label] = map[s] || ['badge-teal', s || '—'];
  return `<span class="badge ${cls}">${label}</span>`;
}

function stemmingBar(m) {
  if (m.voor_pct == null && m.tegen_pct == null) return '<span style="color:var(--muted);font-size:11px;">—</span>';
  return `<div style="min-width:80px;">
    <div style="display:flex;height:6px;border-radius:2px;overflow:hidden;margin-bottom:3px;">
      <div style="width:${m.voor_pct}%;background:var(--go);"></div>
      <div style="width:${m.tegen_pct}%;background:var(--stop);"></div>
    </div>
    <div style="font-size:10px;font-family:'JetBrains Mono',monospace;color:var(--muted);">${m.voor_pct}% voor · ${m.tegen_pct}% tegen</div>
  </div>`;
}

// NIEUW #13: scatter herbouwd als losstaande, herbruikbare functie zodat we
//'m kunnen filteren op type (Motie/Amendement) zonder renderMotiesVisuals
// opnieuw te draaien.
const PARTIJ_KORT_GLOBAL = {
  'GROENLINKS – PvdA': 'GL-PvdA', 'Groenlinks/PvdA': 'GL-PvdA',
  'Democratisch Zaanstad': 'DZ', 'Forum voor Democratie': 'FvD',
  'Forum voor democratie': 'FvD', 'Partij voor de Dieren': 'PvdD',
  'ChristenUnie': 'CU', 'Lokaal Zaans': 'LZ', 'Groep de Boer': 'GdB',
};
function kortGlobal(naam) { return PARTIJ_KORT_GLOBAL[naam] || naam; }

function berekenPartijStatsVoorType(typeFilter) {
  const stats = {};
  moties.forEach(m => {
    if (!m.partij) return;
    if (typeFilter && m.type !== typeFilter) return;
    if (!stats[m.partij]) stats[m.partij] = { totaal: 0, aangenomen: 0, verworpen: 0 };
    const s = stats[m.partij];
    s.totaal++;
    const eff = effectieveMotieStatus(m);
    if (eff === 'aangenomen') s.aangenomen++;
    if (eff === 'verworpen')  s.verworpen++;
  });
  return Object.entries(stats).map(([naam, s]) => {
    const ms = s.aangenomen + s.verworpen;
    return { naam, ...s, pct: ms > 0 ? Math.round(s.aangenomen / ms * 100) : null };
  });
}

function bouwScatterSVG(typeFilter) {
  const scatter = berekenPartijStatsVoorType(typeFilter).filter(p => p.pct !== null && p.totaal >= 2);
  if (scatter.length < 3) return '<div class="viz-empty">Onvoldoende data voor deze weergave</div>';

  const W = 680, H = 320;
  const PAD = { t:28, r:24, b:44, l:40 };
  const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;
  const maxX = Math.max(...scatter.map(p => p.totaal)) * 1.12;
  const maxTot = Math.max(...scatter.map(p => p.totaal));
  const midX = PAD.l + pW / 2;
  const midY = PAD.t + pH / 2;
  const maxR = 17, minR = 5;

  const qBg = `
    <rect x="${PAD.l}" y="${PAD.t}" width="${pW/2}" height="${pH/2}" fill="#E6F4EC" opacity="0.25"/>
    <rect x="${midX}" y="${PAD.t}" width="${pW/2}" height="${pH/2}" fill="#E6F4EC" opacity="0.42"/>
    <rect x="${PAD.l}" y="${midY}" width="${pW/2}" height="${pH/2}" fill="#FAE9E9" opacity="0.15"/>
    <rect x="${midX}" y="${midY}" width="${pW/2}" height="${pH/2}" fill="#FAE9E9" opacity="0.25"/>
    <line x1="${midX}" y1="${PAD.t}" x2="${midX}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1" stroke-dasharray="4,3"/>
    <line x1="${PAD.l}" y1="${midY}" x2="${PAD.l+pW}" y2="${midY}" stroke="var(--rule)" stroke-width="1" stroke-dasharray="4,3"/>
    <text x="${PAD.l+6}" y="${PAD.t+13}" font-size="9" fill="var(--go)" font-weight="700" opacity="0.6">SELECTIEF · RAAK</text>
    <text x="${midX+6}" y="${PAD.t+13}" font-size="9" fill="var(--go)" font-weight="700" opacity="0.85">ACTIEF · EFFECTIEF</text>
    <text x="${PAD.l+6}" y="${PAD.t+pH-5}" font-size="9" fill="var(--stop)" font-weight="700" opacity="0.45">WEINIG · LAAG SUCCES</text>
    <text x="${midX+6}" y="${PAD.t+pH-5}" font-size="9" fill="var(--stop)" font-weight="700" opacity="0.6">VEEL · LAAG SUCCES</text>`;

  const yTicks = [0, 25, 50, 75, 100].map(v => {
    const y = PAD.t + pH - (v / 100) * pH;
    return `<line x1="${PAD.l}" y1="${y}" x2="${PAD.l+pW}" y2="${y}" stroke="var(--rule)" stroke-width="0.5"/>
            <text x="${PAD.l-5}" y="${y+3}" text-anchor="end" font-size="9" fill="var(--muted)">${v}%</text>`;
  }).join('');

  const xStep = Math.max(1, Math.ceil(maxX / 5 / 5) * 5);
  const xTicks = Array.from({length: 7}, (_, i) => i * xStep)
    .filter(v => v <= maxX)
    .map(v => {
      const x = PAD.l + (v / maxX) * pW;
      return `<line x1="${x}" y1="${PAD.t+pH}" x2="${x}" y2="${PAD.t+pH+4}" stroke="var(--rule)" stroke-width="1"/>
              <text x="${x}" y="${PAD.t+pH+14}" text-anchor="middle" font-size="9" fill="var(--muted)">${v}</text>`;
    }).join('');

  const axisLabels = `
    <text x="${PAD.l+pW/2}" y="${H-2}" text-anchor="middle" font-size="10" fill="var(--muted)">Aantal ingediend →</text>
    <text x="10" y="${PAD.t+pH/2}" text-anchor="middle" font-size="10" fill="var(--muted)" transform="rotate(-90,10,${PAD.t+pH/2})">Slagings% →</text>`;

  const sorted = [...scatter].sort((a, b) => b.totaal - a.totaal);
  const dotData = sorted.map(p => {
    const x = Math.round(PAD.l + (p.totaal / maxX) * pW);
    const y = Math.round(PAD.t + pH - (p.pct / 100) * pH);
    const r = Math.round(minR + (p.totaal / maxTot) * (maxR - minR));
    const k = kortGlobal(p.naam);
    const useLeft = x + r + 4 + k.length * 6.5 > W - 10;
    const lx = useLeft ? x - r - 4 : x + r + 4;
    const anchor = useLeft ? 'end' : 'start';
    return { p, x, y, r, k, lx, ly: y, anchor };
  });

  const geplaatst = [];
  dotData.forEach(d => {
    const lw = d.k.length * 6.5 + 8;
    const lh = 24;
    let ly = d.y;
    for (let poging = 0; poging < 16; poging++) {
      const botst = geplaatst.some(g => Math.abs(d.lx - g.lx) < lw && Math.abs(ly - g.ly) < lh);
      if (!botst) break;
      ly = d.y + (poging % 2 === 0 ? -1 : 1) * Math.ceil((poging + 1) / 2) * lh;
    }
    d.ly = ly;
    geplaatst.push({ lx: d.lx, ly });
  });

  const dots = dotData.map(({ p, x, y, r, k, lx, ly, anchor }) => {
    const isC  = COALITIE_FRACTIES.has(p.naam);
    const fill = isC ? '#006B7B' : '#0D1B2A';
    const op   = isC ? 0.82 : 0.62;
    const heeftLijn = Math.abs(ly - y) > 6;
    return `<g>
      <circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" fill-opacity="${op}" stroke="${fill}" stroke-width="1.5" stroke-opacity="0.3">
        <title>${p.naam}: ${p.totaal} ingediend — ${p.pct}% aangenomen (${p.aangenomen} van ${p.aangenomen+p.verworpen} met uitslag)</title>
      </circle>
      ${heeftLijn ? `<line x1="${lx}" y1="${y}" x2="${lx}" y2="${ly}" stroke="var(--rule)" stroke-width="0.8" stroke-dasharray="2,2"/>` : ''}
      <text x="${lx}" y="${ly+3}" text-anchor="${anchor}" font-size="10" fill="var(--text)" font-weight="600">${esc(k)}</text>
      <text x="${lx}" y="${ly+13}" text-anchor="${anchor}" font-size="9" fill="var(--muted)">${p.pct}%</text>
    </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:${H}px;overflow:visible;">
    ${qBg}
    <line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1.5"/>
    <line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1.5"/>
    ${yTicks}${xTicks}${axisLabels}${dots}
  </svg>
  <div class="svg-chart-legend">
    <span><span class="dot" style="background:#006B7B;opacity:.82;border-radius:50%;"></span>Coalitie</span>
    <span><span class="dot" style="background:#0D1B2A;opacity:.62;border-radius:50%;"></span>Oppositie</span>
    <span>· cirkelgrootte = aantal ingediend</span>
  </div>`;
}

function switchScatterType(val) {
  const container = document.getElementById('scatterContainer');
  if (container) container.innerHTML = bouwScatterSVG(val || null);
}

// ── MOTIES VISUALISATIES ──────────────────────────────────────────────────────
function renderMotiesVisuals() {
  const el = document.getElementById('motiesViz');
  if (!el || !moties.length) return;

  const maandNamen = ['Jan','Feb','Mrt','Apr','Mei','Jun','Jul','Aug','Sep','Okt','Nov','Dec'];

  const partijStats = {};
  moties.forEach(m => {
    if (!m.partij) return;
    if (!partijStats[m.partij]) partijStats[m.partij] = { totaal:0, aangenomen:0, verworpen:0, ingetrokken:0, aangehouden:0 };
    const s = partijStats[m.partij];
    s.totaal++;
    if (m.status === 'aangenomen')  s.aangenomen++;
    if (m.status === 'verworpen')   s.verworpen++;
    if (m.status === 'ingetrokken') s.ingetrokken++;
    if (m.status === 'aangehouden') s.aangehouden++;
  });
  const partijLijst = Object.entries(partijStats).map(([naam, s]) => {
    const ms = s.aangenomen + s.verworpen;
    return { naam, ...s, pct: ms > 0 ? Math.round(s.aangenomen / ms * 100) : null };
  });

  const indienerStats = {};
  moties.forEach(m => {
    if (!m.indiener) return;
    if (!indienerStats[m.indiener]) indienerStats[m.indiener] = { totaal:0, aangenomen:0, verworpen:0, partij: m.partij };
    indienerStats[m.indiener].totaal++;
    if (m.status === 'aangenomen') indienerStats[m.indiener].aangenomen++;
    if (m.status === 'verworpen')  indienerStats[m.indiener].verworpen++;
  });
  const topIndieners = Object.entries(indienerStats)
    .sort((a, b) => b[1].totaal - a[1].totaal).slice(0, 8)
    .map(([naam, s]) => {
      const ms = s.aangenomen + s.verworpen;
      return { naam, ...s, pct: ms > 0 ? Math.round(s.aangenomen / ms * 100) : null };
    });

  const nauwste = moties
    .filter(m => m.voor_pct != null && m.tegen_pct != null &&
                 (m.status === 'aangenomen' || m.status === 'verworpen'))
    .map(m => ({ ...m, marge: Math.abs(m.voor_pct - m.tegen_pct) }))
    .sort((a, b) => a.marge - b.marge)
    .slice(0, 8);

  const maandTrend = {};
  moties.forEach(m => {
    if (!m.datum) return;
    const k = m.datum.slice(0, 7);
    if (!maandTrend[k]) maandTrend[k] = { totaal:0, aangenomen:0, verworpen:0 };
    maandTrend[k].totaal++;
    if (m.status === 'aangenomen') maandTrend[k].aangenomen++;
    if (m.status === 'verworpen')  maandTrend[k].verworpen++;
  });
  const maandLijst = Object.entries(maandTrend).sort((a, b) => a[0].localeCompare(b[0]));

  const coSign = {};
  moties.forEach(m => {
    const fracties = (m.fracties || []).filter(Boolean);
    if (fracties.length < 2) return;
    for (let i = 0; i < fracties.length; i++)
      for (let j = i + 1; j < fracties.length; j++) {
        const key = [fracties[i], fracties[j]].sort().join('||');
        coSign[key] = (coSign[key] || 0) + 1;
      }
  });
  const topCoSign = Object.entries(coSign).sort((a, b) => b[1] - a[1]).slice(0, 8);

  const totaal      = moties.length;
  const aangenomen  = moties.filter(m => m.status === 'aangenomen').length;
  const metStatus   = moties.filter(m => m.status === 'aangenomen' || m.status === 'verworpen').length;
  const pctGlobaal  = metStatus ? Math.round(aangenomen / metStatus * 100) : 0;
  const meestActief = partijLijst.reduce((a, b) => b.totaal > a.totaal ? b : a, partijLijst[0] || { naam:'—', totaal:0 });

  // ── TREND SVG ─────────────────────────────────────────────────────────────
  function trendSVG() {
    if (maandLijst.length < 2) return '<div class="viz-empty">Onvoldoende data</div>';
    const W = 700, H = 160;
    const PAD = { t:12, r:16, b:28, l:36 };
    const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;
    const maxC = Math.max(...maandLijst.map(([,d]) => d.totaal), 1);
    const slot = pW / maandLijst.length;
    const barW = Math.max(8, Math.floor(slot * 0.65));

    const bars = maandLijst.map(([maand, d], i) => {
      const x   = PAD.l + i * slot + (slot - barW) / 2;
      const mn  = parseInt(maand.split('-')[1]);
      const yr  = maand.split('-')[0].slice(2);
      const yBase = PAD.t + pH;
      const hAng  = Math.round((d.aangenomen / maxC) * pH);
      const hVer  = Math.round((d.verworpen  / maxC) * pH);
      const hRest = Math.round((d.totaal     / maxC) * pH) - hAng - hVer;
      return `
        <rect x="${x}" y="${yBase - hAng}" width="${barW}" height="${hAng}" fill="var(--go)" opacity="0.82" rx="1">
          <title>${d.aangenomen} aangenomen</title></rect>
        <rect x="${x}" y="${yBase - hAng - hVer}" width="${barW}" height="${hVer}" fill="var(--stop)" opacity="0.75">
          <title>${d.verworpen} verworpen</title></rect>
        <rect x="${x}" y="${yBase - hAng - hVer - hRest}" width="${barW}" height="${hRest}" fill="var(--rule)" opacity="0.9">
          <title>${d.totaal - d.aangenomen - d.verworpen} aangehouden/ingetrokken</title></rect>
        <text x="${x+barW/2}" y="${H-4}" text-anchor="middle" font-size="9" fill="var(--muted)">${maandNamen[mn-1]}'${yr}</text>`;
    }).join('');

    const yTicks = [0, Math.ceil(maxC/2), maxC].map(v => {
      const y = PAD.t + pH - (v/maxC)*pH;
      return `<line x1="${PAD.l}" y1="${y}" x2="${PAD.l+pW}" y2="${y}" stroke="var(--rule)" stroke-width="0.5"/>
              <text x="${PAD.l-4}" y="${y+3}" text-anchor="end" font-size="9" fill="var(--muted)">${v}</text>`;
    }).join('');

    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:${H}px;">
      ${yTicks}
      <line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
      <line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
      ${bars}
    </svg>
    <div style="display:flex;gap:16px;padding:0 0 8px;font-size:10px;color:var(--muted);">
      <span style="display:flex;align-items:center;gap:4px;"><span style="width:8px;height:8px;background:var(--go);opacity:.82;display:inline-block;"></span>Aangenomen</span>
      <span style="display:flex;align-items:center;gap:4px;"><span style="width:8px;height:8px;background:var(--stop);opacity:.75;display:inline-block;"></span>Verworpen</span>
      <span style="display:flex;align-items:center;gap:4px;"><span style="width:8px;height:8px;background:var(--rule);display:inline-block;"></span>Aangehouden / ingetrokken</span>
    </div>`;
  }

  // ── DIVERGENDE BALK ───────────────────────────────────────────────────────
  function divergingHTML() {
    if (!nauwste.length) return '<div class="viz-empty">Geen stemmingsdata — voor_pct ontbreekt in moties.json</div>';

    const rows = nauwste.map(m => {
      const tp = m.tegen_pct || 0;
      const vp = m.voor_pct  || 0;
      const isAan  = m.status === 'aangenomen';
      const sKleur = isAan ? 'var(--go)' : 'var(--stop)';
      const sLabel = isAan ? '✓ Aangenomen' : '✗ Verworpen';
      const titel  = m.titel.replace(/^[A-Z0-9]+(?:\s+\([^)]+\))?\s+/i, '');
      return `
        <div style="display:flex;align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid var(--rule);">
          <div style="width:200px;flex-shrink:0;">
            <div style="font-size:11px;font-weight:600;line-height:1.35;color:var(--text);">${esc(titel)}</div>
            <div style="font-size:10px;color:var(--muted);margin-top:2px;">${fmtDate(m.datum,'short')} · marge ${m.marge}%</div>
          </div>
          <div style="flex:1;display:flex;align-items:center;height:22px;">
            <div style="flex:1;display:flex;justify-content:flex-end;height:100%;">
              <div style="width:${tp}%;height:100%;background:var(--stop);opacity:0.78;border-radius:2px 0 0 2px;display:flex;align-items:center;justify-content:flex-end;padding-right:3px;">
                ${tp > 18 ? `<span style="font-size:9px;color:white;font-weight:700;">${tp}%</span>` : ''}
              </div>
            </div>
            <div style="width:2px;height:26px;background:var(--ink2);flex-shrink:0;"></div>
            <div style="flex:1;height:100%;">
              <div style="width:${vp}%;height:100%;background:var(--go);opacity:0.82;border-radius:0 2px 2px 0;display:flex;align-items:center;padding-left:3px;">
                ${vp > 18 ? `<span style="font-size:9px;color:white;font-weight:700;">${vp}%</span>` : ''}
              </div>
            </div>
          </div>
          <div style="width:96px;flex-shrink:0;font-size:11px;font-weight:700;color:${sKleur};">${sLabel}</div>
        </div>`;
    }).join('');

    return `<div style="padding:0 20px 12px;">
      <div style="display:flex;gap:12px;padding-bottom:8px;border-bottom:2px solid var(--rule);margin-bottom:2px;">
        <div style="width:200px;flex-shrink:0;"></div>
        <div style="flex:1;display:flex;">
          <div style="flex:1;text-align:center;font-size:10px;font-weight:700;color:var(--stop);letter-spacing:.5px;">← TEGEN</div>
          <div style="flex:1;text-align:center;font-size:10px;font-weight:700;color:var(--go);letter-spacing:.5px;">VOOR →</div>
        </div>
        <div style="width:96px;flex-shrink:0;"></div>
      </div>
      ${rows}
    </div>`;
  }

  // ── HTML ──────────────────────────────────────────────────────────────────
  const maxInd = topIndieners[0]?.totaal || 1;
  const maxCS  = topCoSign[0]?.[1] || 1;

  el.innerHTML = `
    <div class="viz-stat-row" style="margin-bottom:16px;">
      <div class="viz-stat">
        <div class="viz-stat-label">Totaal ingediend</div>
        <div class="viz-stat-value">${totaal}</div>
        <div class="viz-stat-sub">moties &amp; amendementen</div>
      </div>
      <div class="viz-stat">
        <div class="viz-stat-label">Slagingspercentage</div>
        <div class="viz-stat-value" style="color:var(--go)">${pctGlobaal}%</div>
        <div class="viz-stat-sub">van ${metStatus} met uitslag</div>
      </div>
      <div class="viz-stat">
        <div class="viz-stat-label">Meest actief</div>
        <div class="viz-stat-value" style="font-size:22px;padding-top:6px;">${esc(meestActief.naam)}</div>
        <div class="viz-stat-sub">${meestActief.totaal} ingediend</div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <span class="card-title">Effectiviteit × Volume</span>
        <div style="display:flex;align-items:center;gap:10px;">
          <span style="font-size:11px;color:var(--muted);">wie dient veel in én haalt het door de raad?</span>
          <select class="filter-select" style="font-size:11px;padding:4px 8px;" onchange="switchScatterType(this.value)">
            <option value="">Alle typen</option>
            <option value="Motie">Alleen moties</option>
            <option value="Amendement">Alleen amendementen</option>
          </select>
        </div>
      </div>
      <div style="padding:12px 20px 0;" id="scatterContainer">${bouwScatterSVG(null)}</div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header"><span class="card-title">Moties &amp; amendementen per maand</span></div>
      <div style="padding:12px 20px 0;">${trendSVG()}</div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <span class="card-title">Nauwste stemmingen</span>
        <span style="font-size:11px;color:var(--muted);">gesorteerd op kleinste marge</span>
      </div>
      <div>${divergingHTML()}</div>
    </div>

    <div class="viz-row">
      <div class="card">
        <div class="card-header">
          <span class="card-title">Meest actieve indieners</span>
          <span style="font-size:11px;color:var(--muted);">balk = volume · kleur = slagings%</span>
        </div>
        <div class="viz-bar-list">
          ${topIndieners.map(p => {
            const kleur = p.pct === null ? 'var(--rule)' : p.pct >= 60 ? 'var(--go)' : p.pct >= 35 ? 'var(--hold)' : 'var(--stop)';
            return `<div class="viz-bar-row">
              <div class="viz-bar-label" style="width:180px;" title="${esc(p.naam)}">${esc(p.naam)}</div>
              <div class="viz-bar-track">
                <div class="viz-bar-fill" style="width:${Math.round(p.totaal/maxInd*100)}%;background:${kleur};"></div>
              </div>
              <div style="font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--muted);width:58px;text-align:right;flex-shrink:0;">${p.totaal} · ${p.pct !== null ? p.pct+'%' : '—'}</div>
            </div>`;
          }).join('')}
        </div>
      </div>
      <div class="card">
        <div class="card-header">
          <span class="card-title">Politieke samenwerking</span>
          <span style="font-size:11px;color:var(--muted);">meest voorkomende combinaties</span>
        </div>
        <div class="viz-bar-list">
          ${topCoSign.length === 0
            ? '<div class="viz-empty">Geen medeondertekenaardata — controleer het fracties-veld</div>'
            : topCoSign.map(([combo, count]) => {
                const [a, b] = combo.split('||');
                return `<div class="viz-bar-row">
                  <div style="width:158px;flex-shrink:0;display:flex;align-items:center;gap:4px;overflow:hidden;">
                    <span class="badge badge-teal" style="max-width:66px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(a)}">${esc(a)}</span>
                    <span style="color:var(--muted);font-size:9px;flex-shrink:0;">+</span>
                    <span class="badge badge-navy" style="max-width:66px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(b||'')}">${esc(b||'')}</span>
                  </div>
                  <div class="viz-bar-track">
                    <div class="viz-bar-fill" style="width:${Math.round(count/maxCS*100)}%;background:var(--navy);"></div>
                  </div>
                  <div class="viz-bar-pct">${count}x</div>
                </div>`;
              }).join('')
          }
        </div>
      </div>
    </div>`;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW #12 — MOTIE VS AMENDEMENT SLAGINGSPERCENTAGE (Moties-tab)
// ══════════════════════════════════════════════════════════════════════════
function renderMotieAmendementViz() {
  const el = document.getElementById('motieAmendementViz');
  if (!el) return;
  if (!moties.length) { el.innerHTML = '<div class="viz-empty">Geen motiedata</div>'; return; }

  function slagingspercentage(type) {
    const subset = moties.filter(m => m.type === type && (m.status === 'aangenomen' || m.status === 'verworpen'));
    const aangenomen = subset.filter(m => m.status === 'aangenomen').length;
    return { totaal: subset.length, aangenomen, pct: subset.length ? Math.round(aangenomen/subset.length*100) : null };
  }
  const motieStat = slagingspercentage('Motie');
  const amendStat = slagingspercentage('Amendement');

  const totaalHtml = `<div class="type-compare-row">
    <div class="type-compare-card">
      <div class="type-compare-label">Moties</div>
      <div class="type-compare-value" style="color:var(--go);">${motieStat.pct ?? '—'}${motieStat.pct != null ? '%' : ''}</div>
      <div class="type-compare-sub">${motieStat.aangenomen} van ${motieStat.totaal} aangenomen</div>
    </div>
    <div class="type-compare-card">
      <div class="type-compare-label">Amendementen</div>
      <div class="type-compare-value" style="color:var(--teal);">${amendStat.pct ?? '—'}${amendStat.pct != null ? '%' : ''}</div>
      <div class="type-compare-sub">${amendStat.aangenomen} van ${amendStat.totaal} aangenomen</div>
    </div>
  </div>`;

  const fracties = [...new Set(moties.map(m => m.partij).filter(Boolean))];
  const perFractieRows = fracties.map(f => {
    const berekenPct = (type) => {
      const s = moties.filter(m => m.partij === f && m.type === type && (m.status === 'aangenomen' || m.status === 'verworpen'));
      const a = s.filter(m => m.status === 'aangenomen').length;
      return s.length ? Math.round(a / s.length * 100) : null;
    };
    return { f, mPct: berekenPct('Motie'), aPct: berekenPct('Amendement') };
  }).filter(r => r.mPct !== null || r.aPct !== null)
    .sort((a, b) => (b.mPct ?? -1) - (a.mPct ?? -1));

  const fractieHtml = perFractieRows.length ? `<div style="padding:0 20px 16px;overflow-x:auto;">
    <table style="width:100%;border-collapse:collapse;font-size:12px;">
      <thead><tr>
        <th style="text-align:left;padding:8px 0;">Fractie</th>
        <th style="text-align:right;">Motie %</th>
        <th style="text-align:right;">Amendement %</th>
      </tr></thead>
      <tbody>${perFractieRows.map(r => `<tr>
        <td style="padding:6px 0;border-bottom:1px solid var(--rule);">${esc(r.f)}</td>
        <td style="text-align:right;border-bottom:1px solid var(--rule);color:var(--go);">${r.mPct != null ? r.mPct+'%' : '—'}</td>
        <td style="text-align:right;border-bottom:1px solid var(--rule);color:var(--teal);">${r.aPct != null ? r.aPct+'%' : '—'}</td>
      </tr>`).join('')}</tbody>
    </table>
  </div>` : '';

  el.innerHTML = totaalHtml + fractieHtml;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — SAMENWERKING TUSSEN RAADSLEDEN (individueel, dwars door fracties heen)
// De bestaande "Politieke samenwerking"-grafiek werkt op fractie-niveau
// (fracties[]). Dit is hetzelfde idee maar op raadslid-niveau, via indiener +
// medeondertekenaars — een veld dat tot nu toe nergens werd gebruikt.
// ══════════════════════════════════════════════════════════════════════════
function renderRaadslidSamenwerkingChart() {
  const el = document.getElementById('raadslidSamenwerkingChart');
  if (!el) return;
  if (!moties.length) { el.innerHTML = '<div class="viz-empty">Geen motiedata</div>'; return; }

  const coSign = {};
  moties.forEach(m => {
    const deelnemers = [...new Set([m.indiener, ...(m.medeondertekenaars || [])].filter(Boolean))];
    if (deelnemers.length < 2) return;
    for (let i = 0; i < deelnemers.length; i++)
      for (let j = i + 1; j < deelnemers.length; j++) {
        const key = [deelnemers[i], deelnemers[j]].sort().join('||');
        coSign[key] = (coSign[key] || 0) + 1;
      }
  });

  const top = Object.entries(coSign).sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (!top.length) {
    el.innerHTML = '<div class="viz-empty">Geen medeondertekenaars-data — controleer het medeondertekenaars-veld in moties.json</div>';
    return;
  }
  const maxV = top[0][1];
  el.innerHTML = top.map(([combo, count]) => {
    const [a, b] = combo.split('||');
    return `<div class="viz-bar-row">
      <div style="width:220px;flex-shrink:0;display:flex;align-items:center;gap:4px;overflow:hidden;">
        <span class="badge badge-teal" style="max-width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(a)}">${esc(a)}</span>
        <span style="color:var(--muted);font-size:9px;flex-shrink:0;">+</span>
        <span class="badge badge-navy" style="max-width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(b)}">${esc(b)}</span>
      </div>
      <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(count/maxV*100)}%;background:var(--navy);"></div></div>
      <div class="viz-bar-pct">${count}x</div>
    </div>`;
  }).join('') + '<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">Raadsleden die samen indiener/medeondertekenaar waren — dwars door fracties heen, in tegenstelling tot de fractie-samenwerking hierboven.</div>';
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — SAMEN INDIENEN VS. SOLO: SLAAGT DAT VAKER?
// fracties.length > 1 betekent dat meerdere fracties een motie gezamenlijk
// indienden. Vergelijkt het slagingspercentage van gezamenlijk vs. solo
// ingediende moties/amendementen — puur een nieuwe invalshoek op velden die
// al bestaan (fracties + status), geen nieuwe scraping nodig.
// ══════════════════════════════════════════════════════════════════════════
function renderSamenVsSoloViz() {
  const el = document.getElementById('samenVsSoloViz');
  if (!el) return;
  if (!moties.length) { el.innerHTML = '<div class="viz-empty">Geen motiedata</div>'; return; }

  const metUitslag = moties.filter(m => m.status === 'aangenomen' || m.status === 'verworpen');
  const solo  = metUitslag.filter(m => (m.fracties || []).length <= 1);
  const samen = metUitslag.filter(m => (m.fracties || []).length > 1);

  const stat = (arr) => {
    const aangenomen = arr.filter(m => m.status === 'aangenomen').length;
    return { totaal: arr.length, aangenomen, pct: arr.length ? Math.round(aangenomen / arr.length * 100) : null };
  };
  const sSolo = stat(solo), sSamen = stat(samen);

  el.innerHTML = `<div class="type-compare-row">
    <div class="type-compare-card">
      <div class="type-compare-label">Solo ingediend (1 fractie)</div>
      <div class="type-compare-value" style="color:var(--teal);">${sSolo.pct ?? '—'}${sSolo.pct != null ? '%' : ''}</div>
      <div class="type-compare-sub">${sSolo.aangenomen} van ${sSolo.totaal} aangenomen</div>
    </div>
    <div class="type-compare-card">
      <div class="type-compare-label">Samen ingediend (2+ fracties)</div>
      <div class="type-compare-value" style="color:var(--go);">${sSamen.pct ?? '—'}${sSamen.pct != null ? '%' : ''}</div>
      <div class="type-compare-sub">${sSamen.aangenomen} van ${sSamen.totaal} aangenomen</div>
    </div>
  </div>`;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — MOTIE- VS. AMENDEMENT-VOLUME DOOR DE TIJD
// De bestaande #12-visualisatie toont alleen het slagingspercentage per
// type; dit toont het AANTAL per maand, gestapeld — verschuift de
// verhouding motie/amendement door de tijd?
// ══════════════════════════════════════════════════════════════════════════
function renderTypeVolumeChart() {
  const el = document.getElementById('typeVolumeChart');
  if (!el) return;
  if (!moties.length) { el.innerHTML = '<div class="viz-empty">Geen motiedata</div>'; return; }

  const maandNamenKort = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
  const perMaand = {};
  moties.forEach(m => {
    if (!m.datum) return;
    const maand = m.datum.slice(0, 7);
    if (!perMaand[maand]) perMaand[maand] = { Motie: 0, Amendement: 0 };
    const type = m.type === 'Amendement' ? 'Amendement' : 'Motie';
    perMaand[maand][type]++;
  });
  const maandLijst = Object.entries(perMaand).sort((a, b) => a[0].localeCompare(b[0]));
  if (maandLijst.length < 1) { el.innerHTML = '<div class="viz-empty">Onvoldoende data</div>'; return; }

  const maxV = Math.max(...maandLijst.map(([, d]) => d.Motie + d.Amendement), 1);
  const labelVoor = (maand) => {
    const mn = parseInt(maand.split('-')[1]);
    const jr = maand.split('-')[0].slice(2);
    return `${maandNamenKort[mn - 1]} '${jr}`;
  };

  el.innerHTML = maandLijst.map(([maand, d]) => {
    const totaal = d.Motie + d.Amendement;
    const pctMotie = totaal ? d.Motie / totaal * 100 : 0;
    const pctAmend = totaal ? d.Amendement / totaal * 100 : 0;
    const breedte = Math.round(totaal / maxV * 100);
    return `<div class="viz-bar-row">
      <div class="viz-bar-label" style="width:70px;">${labelVoor(maand)}</div>
      <div class="viz-bar-track" style="overflow:hidden;">
        <div style="width:${breedte}%;height:100%;display:flex;">
          <div style="width:${pctMotie}%;background:var(--navy);"></div>
          <div style="width:${pctAmend}%;background:var(--teal);"></div>
        </div>
      </div>
      <div class="viz-bar-pct">${d.Motie}m / ${d.Amendement}a</div>
    </div>`;
  }).join('') + `<div class="svg-chart-legend" style="padding:8px 20px 0;">
    <span><span class="dot" style="background:var(--navy);"></span>Motie</span>
    <span><span class="dot" style="background:var(--teal);"></span>Amendement</span>
  </div>`;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — RAADSLID T.O.V. EIGEN FRACTIEGEMIDDELDE
// Bestaat al: slagingspercentage per indiener (top-indieners-lijst). Nieuw:
// vergelijking met het gemiddelde van de EIGEN fractie — doet dit raadslid
// het beter of slechter dan de rest van de fractie? Minimaal 3 moties per
// raadslid om ruis van eenmalige uitschieters te beperken.
// ══════════════════════════════════════════════════════════════════════════
function renderRaadslidVsFractieChart() {
  const el = document.getElementById('raadslidVsFractieChart');
  if (!el) return;
  if (!moties.length) { el.innerHTML = '<div class="viz-empty">Geen motiedata</div>'; return; }

  const metUitslag = moties.filter(m => m.status === 'aangenomen' || m.status === 'verworpen');

  const fractieStats = {};
  metUitslag.forEach(m => {
    if (!m.partij) return;
    if (!fractieStats[m.partij]) fractieStats[m.partij] = { aangenomen: 0, totaal: 0 };
    fractieStats[m.partij].totaal++;
    if (m.status === 'aangenomen') fractieStats[m.partij].aangenomen++;
  });
  const fractiePct = {};
  Object.entries(fractieStats).forEach(([f, s]) => { fractiePct[f] = s.totaal ? s.aangenomen / s.totaal * 100 : null; });

  const indienerStats = {};
  metUitslag.forEach(m => {
    if (!m.indiener) return;
    if (!indienerStats[m.indiener]) indienerStats[m.indiener] = { aangenomen: 0, totaal: 0, partij: m.partij };
    indienerStats[m.indiener].totaal++;
    if (m.status === 'aangenomen') indienerStats[m.indiener].aangenomen++;
  });

  const rijen = Object.entries(indienerStats)
    .filter(([, s]) => s.totaal >= 3)
    .map(([naam, s]) => {
      const pct = Math.round(s.aangenomen / s.totaal * 100);
      const fractieGemRaw = s.partij ? fractiePct[s.partij] : null;
      if (fractieGemRaw == null) return null;
      const fractieGem = Math.round(fractieGemRaw);
      return { naam, partij: s.partij, totaal: s.totaal, pct, fractieGem, verschil: pct - fractieGem };
    })
    .filter(Boolean)
    .sort((a, b) => b.verschil - a.verschil);

  if (!rijen.length) {
    el.innerHTML = '<div class="viz-empty">Onvoldoende data (minimaal 3 moties met uitslag per raadslid nodig)</div>';
    return;
  }

  const maxAbs = Math.max(...rijen.map(r => Math.abs(r.verschil)), 1);
  el.innerHTML = rijen.map(r => {
    const isPositief = r.verschil >= 0;
    const kleur = isPositief ? 'var(--go)' : 'var(--stop)';
    const breedte = Math.round(Math.abs(r.verschil) / maxAbs * 50); // max 50% van de helft
    return `<div style="display:flex;align-items:center;gap:8px;padding:5px 20px;">
      <div style="width:190px;flex-shrink:0;font-size:12px;" title="${esc(r.naam)}">${esc(r.naam)} <span style="color:var(--muted);font-size:10px;">(${esc(r.partij || '—')})</span></div>
      <div style="flex:1;display:flex;align-items:center;height:16px;">
        <div style="flex:1;display:flex;justify-content:flex-end;">
          ${!isPositief ? `<div style="width:${breedte}%;height:100%;background:${kleur};opacity:0.82;border-radius:2px 0 0 2px;"></div>` : ''}
        </div>
        <div style="width:1px;height:20px;background:var(--ink2);flex-shrink:0;"></div>
        <div style="flex:1;">
          ${isPositief ? `<div style="width:${breedte}%;height:100%;background:${kleur};opacity:0.82;border-radius:0 2px 2px 0;"></div>` : ''}
        </div>
      </div>
      <div style="width:110px;flex-shrink:0;font-size:11px;font-family:'JetBrains Mono',monospace;color:${kleur};text-align:right;">${isPositief ? '+' : ''}${r.verschil}%pt <span style="color:var(--muted);">(${r.pct}% vs ${r.fractieGem}%)</span></div>
    </div>`;
  }).join('') + '<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">Verschil t.o.v. het slagingspercentage van de eigen fractie · groen = beter dan fractiegemiddelde, rood = slechter.</div>';
}

// ── CAMERA'S & WONINGSLUITINGEN ────────────────────────────────────────────────
function getWijkUitAdres(adres) {
  // LEGACY FALLBACK: pakt het eerste woord van het adres (meestal gewoon de
  // straatnaam, geen echte wijk). Blijft alleen bestaan voor records die
  // gescraped zijn vóór de scraper een los "plaats"-veld ging invullen.
  // Voor nieuwe data wordt dit niet meer gebruikt — zie telPerPlaats().
  if (!adres) return null;
  return adres.split(' ')[0] || adres;
}
function telPerPlaats(items) {
  // Groepeert op het "plaats"-veld (Zaandam/Wormerveer/Assendelft/...) dat
  // de scraper nu invult. Voor oudere records zonder dat veld valt dit
  // terug op de kapotte adres-fallback hierboven, zodat oude data niet
  // stilzwijgend verdwijnt uit de chart — het wordt dan gewoon minder
  // precies gegroepeerd, net als voorheen.
  const map = {};
  items.forEach(b => {
    const plaats = b.plaats || getWijkUitAdres(b.adres) || 'Onbekend';
    map[plaats] = (map[plaats] || 0) + 1;
  });
  return map;
}

function dagenTussen(start, eind) {
  if (!start || !eind) return 0;
  const a = new Date(start), b = new Date(eind);
  if (isNaN(a) || isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86400000));
}

function renderBekendmakingenDashboard() {
  const vandaag = new Date().toISOString().slice(0, 10);

  const cameraNamenOoit = new Set([...camerasActief, ...camerasGeschiedenis].map(c => c.camera));
  document.getElementById('bkCamActiefTotaal').textContent  = camerasActief.length;
  document.getElementById('bkCamTotaalOoit').textContent    = cameraNamenOoit.size;
  document.getElementById('bkWoningTotaal').textContent     = woningsluitingen.length;

  const actiefLijst = [...camerasActief].sort((a, b) => a.eind.localeCompare(b.eind));
  document.getElementById('camActiefList').innerHTML = actiefLijst.length === 0
    ? '<div class="empty">Geen camera\'s op dit moment actief.</div>'
    : actiefLijst.map(c => {
        const dagenResterend = dagenTussen(vandaag, c.eind);
        const bijnaVerlopen = dagenResterend <= 14;
        return `<div class="bk-item">
          <div class="bk-top">
            <div>
              <div class="bk-title-link" style="cursor:default;">📷 ${esc(c.camera)}</div>
              <div class="bk-meta">
                <span class="bk-date">${fmtDate(c.start,'full')} t/m ${fmtDate(c.eind,'full')}</span>
                <span class="badge ${bijnaVerlopen ? 'badge-hold' : 'badge-go'}">${dagenResterend} dagen resterend</span>
                ${c.keer_verlengd > 0 ? `<span class="badge badge-teal">${c.keer_verlengd}× verlengd</span>` : ''}
              </div>
            </div>
          </div>
        </div>`;
      }).join('');

  // Woningsluitingen per dag i.p.v. per maand — met ~1 maand aan data (vanaf
  // 1 juli) is maand-granulariteit te grof om iets af te lezen.
  renderWoningPerDagChart();
  tekenHorizontaleBalken('bkWoningWijkChart', telPerPlaats(woningsluitingen));
}

function tekenLijnGrafiek(containerId, data, label) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (!data || data.length < 2) { container.innerHTML = '<div class="viz-empty">Onvoldoende data</div>'; return; }
  const W = 500, H = 200, PAD = { t: 10, r: 16, b: 30, l: 40 };
  const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;
  const maxC = Math.max(...data.map(d => d.count), 1);
  const pts = data.map((d, i) => [PAD.l + (i / (data.length - 1)) * pW, PAD.t + (1 - d.count / maxC) * pH]);
  const line = pts.map(([x,y]) => `${x},${y}`).join(' ');
  const area = [`${PAD.l},${PAD.t+pH}`, ...pts.map(([x,y]) => `${x},${y}`), `${PAD.l+pW},${PAD.t+pH}`].join(' ');
  const maandNamen = ['Jan','Feb','Mrt','Apr','Mei','Jun','Jul','Aug','Sep','Okt','Nov','Dec'];
  const labels = data.map((d, i) => { const x = PAD.l + (i / (data.length - 1)) * pW; const m = parseInt(d.maand.split('-')[1]); return `<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#6B7280">${maandNamen[m-1]}</text>`; }).join('');
  const yTicks = [0, Math.ceil(maxC/2), maxC];
  const yLabels = yTicks.map(v => { const y = PAD.t + (1 - v / maxC) * pH; return `<text x="${PAD.l - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#6B7280">${v}</text>`; }).join('');
  const dots = pts.map(([x,y], i) => `<circle cx="${x}" cy="${y}" r="3" fill="white" stroke="#006B7B" stroke-width="2"><title>${data[i].count} in ${data[i].maand}</title></circle>`).join('');
  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;"><line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="#D8D5CE" stroke-width="1"/><line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="#D8D5CE" stroke-width="1"/>${yLabels}<polygon points="${area}" fill="#006B7B" fill-opacity="0.06"/><polyline points="${line}" fill="none" stroke="#006B7B" stroke-width="2.5" stroke-linejoin="round"/>${dots}${labels}</svg>`;
}
function tekenHorizontaleBalken(containerId, data, eenheid) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const entries = Object.entries(data).sort((a,b) => b[1]-a[1]);
  if (entries.length === 0) { container.innerHTML = '<div class="viz-empty">geen data</div>'; return; }
  const maxVal = entries[0][1];
  container.innerHTML = entries.map(([label, count]) => `<div class="bk-bar-row"><div class="bk-bar-label" title="${esc(label)}">${esc(label)}</div><div class="bk-bar-track"><div class="bk-bar-fill" style="width:${Math.round(count/maxVal*100)}%"></div></div><div class="bk-bar-count">${count}${eenheid ? '' : ''}</div></div>`).join('');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — WONINGSLUITINGEN PER DAG (i.p.v. per maand)
// Met ~1 maand aan data (bijgehouden vanaf 1 juli) is maand-granulariteit
// nauwelijks informatief — één blokje per maand. Per dag, als staafdiagram,
// is op deze schaal veel bruikbaarder. Zelfde SVG-stijl als de EBS-uitval-
// per-dag-chart.
// ══════════════════════════════════════════════════════════════════════════
function renderWoningPerDagChart() {
  const container = document.getElementById('bkWoningChart');
  if (!container) return;
  const perDag = {};
  woningsluitingen.forEach(w => { if (w.datum) perDag[w.datum] = (perDag[w.datum] || 0) + 1; });
  const dagLijst = Object.entries(perDag).sort((a, b) => a[0].localeCompare(b[0]));
  if (dagLijst.length < 1) { container.innerHTML = '<div class="viz-empty">Onvoldoende data</div>'; return; }

  const W = 500, H = 200, PAD = { t: 10, r: 16, b: 30, l: 36 };
  const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;
  const maxC = Math.max(...dagLijst.map(([, n]) => n), 1);
  const slot = pW / dagLijst.length;
  const barW = Math.max(4, Math.floor(slot * 0.6));
  const labelStap = Math.max(1, Math.ceil(dagLijst.length / 12));

  const bars = dagLijst.map(([datum, n], i) => {
    const x = PAD.l + i * slot + (slot - barW) / 2;
    const h = Math.round((n / maxC) * pH);
    const y = PAD.t + pH - h;
    const label = (i % labelStap === 0)
      ? `<text x="${x + barW / 2}" y="${H - 8}" text-anchor="middle" font-size="9" fill="#6B7280">${datum.slice(5)}</text>`
      : '';
    return `<rect x="${x}" y="${y}" width="${barW}" height="${h}" fill="#006B7B" opacity="0.82" rx="1"><title>${datum}: ${n}</title></rect>${label}`;
  }).join('');

  const yTicks = [0, Math.ceil(maxC / 2), maxC].map(v => {
    const y = PAD.t + pH - (v / maxC) * pH;
    return `<text x="${PAD.l - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#6B7280">${v}</text>`;
  }).join('');

  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;">
    <line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="#D8D5CE" stroke-width="1"/>
    <line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="#D8D5CE" stroke-width="1"/>
    ${yTicks}${bars}
  </svg>`;
}

function renderOvBk() {
  const camActiefItems = camerasActief.map(c => ({
    datum: c.start, titel: `Cameratoezicht ${c.camera} — actief`, link: (c.periodes?.[0]?.link) || '#', type: 'Camera',
  }));
  // NIEUW: camerasGeschiedenis toont nu de eind-datum (wanneer de camera weer
  // is uitgeschakeld) i.p.v. de start-datum — dat is immers de "sluiting"
  // waar dit kaartje naar genoemd is.
  const camGeschiedenisItems = camerasGeschiedenis.map(c => ({
    datum: c.eind || c.start, titel: `Cameratoezicht ${c.camera} — beëindigd`, link: (c.periodes?.[0]?.link) || '#', type: 'Camerasluiting',
  }));
  const woningItems = woningsluitingen.map(w => ({
    datum: w.datum, titel: w.titel, link: w.link || '#', type: 'Woningsluiting',
  }));
  const combined = [...camActiefItems, ...camGeschiedenisItems, ...woningItems]
    .filter(x => x.datum)
    .sort((a, b) => b.datum.localeCompare(a.datum))
    .slice(0, 5);

  document.getElementById('ovBk').innerHTML = combined.map(x => `
    <div class="mini-item">
      <div class="mini-date">${fmtDate(x.datum, 'short')}</div>
      <div>
        <div class="mini-title"><a href="${x.link}" target="_blank" style="color:inherit;text-decoration:none;">${esc(x.titel)}</a></div>
        <div class="mini-type">${esc(x.type)}</div>
      </div>
    </div>`).join('') || '<div class="empty">Geen data</div>';
}

// NIEUW: laatste stemmingen + hoe ze verliepen (Overzicht-tab)
function renderOvStem() {
  const el = document.getElementById('ovStem');
  if (!el) return;
  const gesorteerd = [...stemmingen].sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
  el.innerHTML = gesorteerd.slice(0, 5).map(s => {
    const uitslag = s.uitslag_tekst || s.uitslag || 'nog geen uitslag';
    const kleur = /aangenomen/i.test(uitslag) ? 'var(--go)' : /verworpen/i.test(uitslag) ? 'var(--stop)' : 'var(--muted)';
    return `
      <div class="mini-item">
        <div class="mini-date">${fmtDate(s.datum, 'short')}</div>
        <div>
          <div class="mini-title">${esc(s.titel)}</div>
          <div class="mini-type" style="color:${kleur};">${esc(uitslag)}</div>
        </div>
      </div>`;
  }).join('') || '<div class="empty">Geen data</div>';
}

// NIEUW: laatste moties (Overzicht-tab)
function renderOvMot() {
  const el = document.getElementById('ovMot');
  if (!el) return;
  const statusMap = { aangenomen:['badge-go','Aangenomen'], verworpen:['badge-stop','Verworpen'], ingetrokken:['badge-hold','Ingetrokken'], aangehouden:['badge-hold','Aangehouden'] };
  const gesorteerd = [...moties].sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
  el.innerHTML = gesorteerd.slice(0, 5).map(m => {
    const [cls, label] = statusMap[effectieveMotieStatus(m)] || ['badge-hold', 'In behandeling'];
    return `
      <div class="mini-item">
        <div class="mini-date">${fmtDate(m.datum, 'short')}</div>
        <div>
          <div class="mini-title">${esc(m.titel)}</div>
          <div class="mini-type"><span class="badge ${cls}">${label}</span> ${esc(m.partij || '')}</div>
        </div>
      </div>`;
  }).join('') || '<div class="empty">Geen data</div>';
}

// NIEUW: laatste EBS-cijfers (Overzicht-tab) — hergebruikt de cumulatieve
// stats die renderUitval() al berekent, om dubbele logica te voorkomen.
function renderOvEbs() {
  const el = document.getElementById('ovEbs');
  if (!el) return;
  const totaal       = document.getElementById('uvTotaal')?.textContent || '—';
  const totaalRitten = document.getElementById('uvTotaalRitten')?.textContent || '';
  const pct          = document.getElementById('uvPct')?.textContent || '—';
  const periode      = document.getElementById('uvPeriode')?.textContent || '';
  const topLijn      = document.getElementById('uvTopLijn')?.textContent || '—';
  const topLijnSub   = document.getElementById('uvTopLijnSub')?.textContent || '';
  el.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:20px;padding:4px 0 8px;">
      <div>
        <div style="font-size:11px;color:var(--muted);">Uitgevallen ritten</div>
        <div style="font-size:24px;font-weight:700;">${totaal}</div>
        <div style="font-size:11px;color:var(--muted);">${totaalRitten}</div>
      </div>
      <div>
        <div style="font-size:11px;color:var(--muted);">Uitvalpercentage</div>
        <div style="font-size:24px;font-weight:700;color:var(--stop);">${pct}</div>
      </div>
      <div>
        <div style="font-size:11px;color:var(--muted);">Meest getroffen lijn</div>
        <div style="font-size:24px;font-weight:700;">${topLijn}</div>
        <div style="font-size:11px;color:var(--muted);">${topLijnSub}</div>
      </div>
    </div>
    <div style="font-size:10px;color:var(--muted);">${periode}</div>`;
}

function renderBekendmakingenLijst() {
  document.getElementById('bkCount').textContent = woningsluitingen.length + ' woningsluitingen';
  const lijst = document.getElementById('bkList');
  if (!woningsluitingen.length) { lijst.innerHTML = '<div class="empty">Geen woningsluitingen gevonden.</div>'; return; }
  lijst.innerHTML = woningsluitingen.map(w => `
    <div class="bk-item">
      <div class="bk-top"><div>
        <a class="bk-title-link" href="${w.link || '#'}" target="_blank">${esc(w.titel)}</a>
        <div class="bk-meta">
          <span class="badge badge-teal">Woningsluiting</span>
          <span class="bk-date">${fmtDate(w.datum,'full')}</span>
          ${w.adres ? `<span class="bk-date">📍 ${esc(w.adres)}</span>` : ''}
          ${w.eind_datum ? `<span class="bk-date">tot ${fmtDate(w.eind_datum,'full')} (${w.eind_datum_type === 'geschat_uit_artikeltekst' ? 'geschat' : 'officieel'})</span>` : ''}
        </div>
        ${w.excerpt ? `<div class="bk-desc">${esc(w.excerpt)}</div>` : ''}
      </div></div>
    </div>`).join('');
}

function renderCamGeschiedenisLijst() {
  const container = document.getElementById('camGeschiedenisLijst');
  const teller     = document.getElementById('camGeschiedenisCount');
  if (!container) return;
  teller.textContent = camerasGeschiedenis.length + ' verlopen camera-locaties';
  if (!camerasGeschiedenis.length) { container.innerHTML = '<div class="empty">Nog geen verlopen camera\'s.</div>'; return; }
  container.innerHTML = [...camerasGeschiedenis].sort((a,b) => b.eind.localeCompare(a.eind)).map(c => `
    <div class="bk-item">
      <div class="bk-top"><div>
        <div class="bk-title-link" style="cursor:default;">📷 ${esc(c.camera)}</div>
        <div class="bk-meta">
          <span class="badge badge-hold">Verlopen</span>
          <span class="bk-date">${fmtDate(c.start,'full')} t/m ${fmtDate(c.eind,'full')}</span>
          ${c.keer_verlengd > 0 ? `<span class="badge badge-teal">${c.keer_verlengd}× verlengd</span>` : ''}
        </div>
        ${(c.periodes || []).length > 1 ? `<div class="bk-desc">${c.periodes.length} periodes: ${c.periodes.map(p => `${p.start}–${p.eind}`).join(', ')}</div>` : ''}
      </div></div>
    </div>`).join('');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW #22 — CAMERA-VERLENGINGSRANGLIJST (Camera's & Sluitingen-tab)
// "Tijdelijk" wordt structureel: welke locaties worden het vaakst verlengd.
// ══════════════════════════════════════════════════════════════════════════
// Telt per straat/plek alle aanwijzingsbesluiten (periodes), niet keer_verlengd:
// een verlenging van een al verlopen camera staat als nieuwe regel in de data.
// Besluiten voor twee plekken tegelijk: hieronder splitsen. Nieuwe combinaties
// moet je zelf aan deze lijst toevoegen.
const GECOMBINEERDE_LOCATIES = [
  { patroon: /poelenburg en peldersveld/i, plekken: [['Poelenburg', 'Zaandam'], ['Peldersveld', 'Zaandam']] },
  { patroon: /drielse wetering en eemmeer/i, plekken: [['Drielse Wetering', 'Zaandam'], ['Eemmeer', 'Zaandam']] },
  { patroon: /kaaikhof.*rosariumpark/i, plekken: [['Kaaikhof', 'Assendelft'], ['Rosariumpark', 'Krommenie']] },
];

function plekkenVanCamera(c) {
  const combi = GECOMBINEERDE_LOCATIES.find(g => g.patroon.test(c.camera || ''));
  if (combi) return combi.plekken;
  const delen = (c.camera || '').trim().split(/\s+(?:in|te)\s+/i);
  return [[delen[0], c.plaats || delen[1] || '']];
}

function telCamerasPerStraat(cameras) {
  const regels = cameras.flatMap(c => plekkenVanCamera(c).map(([naam, plaats]) => ({ naam, plaats, periodes: c.periodes || [] })));
  const straten = {};
  regels.forEach(r => {
    // Ontbreekt de plaats, neem die dan over als de straatnaam maar in één plaats voorkomt.
    const bekend = [...new Set(regels.filter(x => x.naam.toLowerCase() === r.naam.toLowerCase() && x.plaats).map(x => x.plaats))];
    const plaats = r.plaats || (bekend.length === 1 ? bekend[0] : '');
    const sleutel = `${r.naam}|${plaats}`.toLowerCase();
    if (!straten[sleutel]) straten[sleutel] = { naam: r.naam, plaats, besluiten: new Map() };
    r.periodes.forEach(p => straten[sleutel].besluiten.set(p.link || `${p.start}|${p.titel}`, p));
  });
  return Object.values(straten).map(s => {
    const titels = [...s.besluiten.values()].map(p => (p.titel || '').toLowerCase());
    const verlengd = titels.filter(t => t.includes('verlenging')).length;
    const extra = titels.filter(t => t.includes('extra') && !t.includes('verlenging')).length;
    return { naam: s.naam, plaats: s.plaats, opgehangen: titels.length - verlengd - extra, verlengd, extra, totaal: titels.length };
  }).sort((a, b) => b.totaal - a.totaal || b.verlengd - a.verlengd || a.naam.localeCompare(b.naam, 'nl'));
}

function renderCamStraatTabel() {
  const el = document.getElementById('camStraatTabel');
  if (!el) return;
  const rijen = telCamerasPerStraat([...camerasActief, ...camerasGeschiedenis]);
  if (!rijen.length) { el.innerHTML = '<div class="viz-empty">Geen camera-data</div>'; return; }
  el.innerHTML = `<div style="overflow-x:auto;"><table>
    <thead><tr><th>Straat/plek</th><th>Opgehangen</th><th>Verlengd</th><th>Extra camera</th><th>Totaal besluiten</th></tr></thead>
    <tbody>${rijen.map(r => `<tr>
      <td>${esc(r.naam)}${r.plaats ? `, ${esc(r.plaats)}` : ''}</td>
      <td>${r.opgehangen}</td><td>${r.verlengd}</td><td>${r.extra}</td><td><strong>${r.totaal}</strong></td>
    </tr>`).join('')}</tbody>
  </table></div>
  <div style="padding:10px 16px;font-size:11px;color:var(--muted);">Geteld zijn gepubliceerde aanwijzingsbesluiten sinds 1 juli 2026, niet gecontroleerde camera's op straat. Een besluit voor twee plekken telt bij allebei.</div>`;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — CAMERA'S PER PLAATS
// Hergebruikt telPerPlaats(), dezelfde functie als de wijk-fix hierboven.
// ══════════════════════════════════════════════════════════════════════════
function renderCamPlaatsChart() {
  const el = document.getElementById('camPlaatsChart');
  if (!el) return;
  tekenHorizontaleBalken('camPlaatsChart', telPerPlaats([...camerasActief, ...camerasGeschiedenis]));
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — AANTAL CAMERA'S PER WEEK
// Niet-cumulatief: hoeveel camera's waren daadwerkelijk actief in week X.
// Kan stijgen én dalen — dat is precies het punt, in tegenstelling tot een
// cumulatieve som die alleen maar kan groeien en niks zegt over het huidige
// moment.
// ══════════════════════════════════════════════════════════════════════════
function renderCamPerWeekChart() {
  const el = document.getElementById('camPerWeekChart');
  if (!el) return;
  const alle = [...camerasActief, ...camerasGeschiedenis];
  const alleStarts = alle.flatMap(c => (c.periodes || []).map(p => p.start)).filter(Boolean);
  if (!alleStarts.length) { el.innerHTML = '<div class="viz-empty">Geen camera-data</div>'; return; }

  const vroegste = alleStarts.sort()[0];
  const start = new Date(vroegste + 'T00:00:00');
  const vandaag = new Date();
  const weken = [];
  for (let d = new Date(start); d <= vandaag; d.setDate(d.getDate() + 7)) {
    weken.push(d.toISOString().slice(0, 10));
  }
  if (weken.length < 2) { el.innerHTML = '<div class="viz-empty">Onvoldoende data — minder dan 2 weken sinds eerste camera</div>'; return; }

  const data = weken.map(weekStart => {
    const aantalActief = alle.filter(c => (c.periodes || []).some(p => p.start <= weekStart && (p.eind || p.start) >= weekStart)).length;
    return { maand: weekStart, count: aantalActief };
  });
  tekenLijnGrafiek('camPerWeekChart', data, 'Camera\'s actief');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — REDEN VOOR CAMERATOEZICHT
// Aggregeert reden_categorieen die scrape_besluiten.py per periode opslaat
// (geclassificeerd uit de "Overwegende dat"-tekst van het besluit). Ontbreekt
// bij besluiten die vóór deze scraper-update zijn gescraped.
// ══════════════════════════════════════════════════════════════════════════
function renderCamRedenChart() {
  const el = document.getElementById('camRedenChart');
  if (!el) return;
  const teller = {};
  [...camerasActief, ...camerasGeschiedenis].forEach(c => {
    (c.periodes || []).forEach(p => {
      (p.reden_categorieen || []).forEach(cat => { teller[cat] = (teller[cat] || 0) + 1; });
    });
  });
  const entries = Object.entries(teller).sort((a, b) => b[1] - a[1]);
  if (!entries.length) { el.innerHTML = '<div class="viz-empty">Geen reden-classificatie beschikbaar (alleen besluiten gescraped na de scraper-update hebben dit veld)</div>'; return; }
  const maxV = entries[0][1];
  el.innerHTML = entries.map(([cat, n]) => `<div class="viz-bar-row">
    <div class="viz-bar-label" style="width:170px;">${esc(cat)}</div>
    <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(n/maxV*100)}%;background:var(--stop);"></div></div>
    <div class="viz-bar-pct">${n}</div>
  </div>`).join('');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — REDEN VOOR WONINGSLUITING
// Zelfde keyword-classificatie-stijl als voorheen bij de onderwerpenranglijst,
// toegepast op het bestaande excerpt-veld — geen scraper-wijziging nodig, data lag er al.
// ══════════════════════════════════════════════════════════════════════════
const WONING_REDEN_KEYWORDS = {
  'Drugs':                ['drugs', 'verdovende middelen', 'hennep', 'cocaïne', 'harddrugs'],
  'Wapens/schietincident': ['vuurwapen', 'wapen', 'wapens', 'beschoten', 'schietincident'],
  'Steekincident':         ['steekincident', 'gestoken', 'mes'],
  'Overlast':              ['overlast', 'wanordelijkheden'],
  'Geweld/bedreiging':     ['geweld', 'bedreiging', 'mishandeling'],
};
function renderWoningRedenChart() {
  const el = document.getElementById('woningRedenChart');
  if (!el) return;
  const teller = {};
  woningsluitingen.forEach(w => {
    const tekst = ((w.titel || '') + ' ' + (w.excerpt || '')).toLowerCase();
    Object.entries(WONING_REDEN_KEYWORDS).forEach(([cat, kws]) => {
      if (kws.some(kw => tekst.includes(kw))) teller[cat] = (teller[cat] || 0) + 1;
    });
  });
  const entries = Object.entries(teller).sort((a, b) => b[1] - a[1]);
  if (!entries.length) { el.innerHTML = '<div class="viz-empty">Geen reden herkend in artikel-excerpts</div>'; return; }
  const maxV = entries[0][1];
  el.innerHTML = entries.map(([cat, n]) => `<div class="viz-bar-row">
    <div class="viz-bar-label" style="width:170px;">${esc(cat)}</div>
    <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(n/maxV*100)}%;background:var(--hold);"></div></div>
    <div class="viz-bar-pct">${n}</div>
  </div>`).join('');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — STRATEN MET ZOWEL CAMERATOEZICHT ALS WONINGSLUITING
// Matcht op de kernstraatnaam van het camera-label tegen het adres-veld van
// woningsluitingen. Zuiver stringmatch — geen garantie op 100% precisie,
// maar met straatnamen die specifiek genoeg zijn (min. 4 tekens) is de kans
// op valse positieven laag.
// ══════════════════════════════════════════════════════════════════════════
function kernStraatVanCamera(cameraLabel) {
  return (cameraLabel || '').split(/\s+(in|te)\s+/i)[0].trim();
}
function renderOverlapLijst() {
  const el = document.getElementById('overlapLijst');
  if (!el) return;
  const alleCameras = [...camerasActief, ...camerasGeschiedenis];
  const matches = [];
  alleCameras.forEach(c => {
    const kern = kernStraatVanCamera(c.camera).toLowerCase();
    if (kern.length < 4) return;
    woningsluitingen.forEach(w => {
      if (w.adres && w.adres.toLowerCase().includes(kern)) matches.push({ camera: c.camera, woning: w });
    });
  });
  if (!matches.length) { el.innerHTML = '<div class="empty">Geen overlap gevonden tussen camera- en woningsluitingslocaties.</div>'; return; }
  el.innerHTML = matches.map(m => `<div class="bk-item">
    <div class="bk-top"><div>
      <div class="bk-title-link" style="cursor:default;">📷 ${esc(m.camera)} ↔ 🏠 ${esc(m.woning.adres)}</div>
      <div class="bk-meta">
        <span class="bk-date">${fmtDate(m.woning.datum, 'full')}</span>
        <a href="${m.woning.link || '#'}" target="_blank" style="font-size:11px;color:var(--teal);">Artikel →</a>
      </div>
      ${m.woning.excerpt ? `<div class="bk-desc">${esc(m.woning.excerpt)}</div>` : ''}
    </div></div>
  </div>`).join('');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — WONINGSLUITINGEN DIE NU NOG GESLOTEN ZIJN
// Spiegelbeeld van "camera's — nu actief": alleen sluitingen met een
// (bekende of geschatte) einddatum die nog niet gepasseerd is. Sluitingen
// zonder einddatum kunnen we niet met zekerheid als "nog gesloten" of
// "waarschijnlijk voorbij" classificeren — die tonen we apart, expliciet
// gelabeld als onbekend, in plaats van ze stilzwijgend mee of niet mee te
// tellen.
// ══════════════════════════════════════════════════════════════════════════
function renderWoningNuGeslotenLijst() {
  const el = document.getElementById('woningNuGeslotenLijst');
  if (!el) return;
  const vandaag = new Date().toISOString().slice(0, 10);

  const nogGesloten = woningsluitingen
    .filter(w => w.eind_datum && w.eind_datum >= vandaag)
    .sort((a, b) => a.eind_datum.localeCompare(b.eind_datum));
  const onbekendeStatus = woningsluitingen.filter(w => !w.eind_datum);

  const rijenHtml = nogGesloten.map(w => {
    const dagenResterend = dagenTussen(vandaag, w.eind_datum);
    const bijnaVerlopen = dagenResterend <= 14;
    return `<div class="bk-item">
      <div class="bk-top"><div>
        <div class="bk-title-link" style="cursor:default;">🏠 ${esc(w.adres || w.titel)}</div>
        <div class="bk-meta">
          <span class="bk-date">gesloten sinds ${fmtDate(w.datum, 'full')}</span>
          <span class="badge ${bijnaVerlopen ? 'badge-hold' : 'badge-go'}">${dagenResterend} dagen resterend</span>
          <span class="badge badge-teal">${w.eind_datum_type === 'geschat_uit_artikeltekst' ? 'geschatte einddatum' : 'officiële einddatum'}</span>
        </div>
      </div></div>
    </div>`;
  }).join('');

  const onbekendHtml = onbekendeStatus.length
    ? `<div style="padding:10px 20px;font-size:11px;color:var(--muted);">+ ${onbekendeStatus.length} woningsluiting${onbekendeStatus.length === 1 ? '' : 'en'} zonder bekende einddatum — status onbekend, niet in bovenstaande telling meegenomen.</div>`
    : '';

  el.innerHTML = (nogGesloten.length ? rijenHtml : '<div class="empty">Geen woningsluitingen op dit moment nog actief (met bekende einddatum).</div>') + onbekendHtml;
}

// ══════════════════════════════════════════════════════════════════════════
// DUUR PER WONINGSLUITING — TABEL
// Vervangt het eerdere histogram: elke rij is één specifieke woningsluiting,
// zodat direct duidelijk is óm welke sluiting het gaat, niet alleen hoeveel
// er in een duur-bucket vallen.
// ══════════════════════════════════════════════════════════════════════════
function renderWoningsluitingDuurChart() {
  const el = document.getElementById('woningsluitingDuurChart');
  if (!el) return;
  if (!woningsluitingen.length) { el.innerHTML = '<div class="empty">Geen woningsluitingen beschikbaar</div>'; return; }

  const rijen = [...woningsluitingen]
    .sort((a, b) => (b.datum || '').localeCompare(a.datum || ''))
    .map(w => {
      const dagen = w.eind_datum ? dagenTussen(w.datum, w.eind_datum) : null;
      const duurLabel = dagen != null
        ? `${dagen} dagen${w.eind_datum_type === 'geschat_uit_artikeltekst' ? ' (geschat)' : ' (officieel)'}`
        : 'onbekend';
      return `<tr>
        <td style="padding:6px 8px;border-bottom:1px solid var(--rule);">${esc(w.adres || w.titel)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid var(--rule);font-family:'JetBrains Mono',monospace;font-size:11px;white-space:nowrap;">${fmtDate(w.datum, 'short')}</td>
        <td style="padding:6px 8px;border-bottom:1px solid var(--rule);white-space:nowrap;">${duurLabel}</td>
        <td style="padding:6px 8px;border-bottom:1px solid var(--rule);">${w.eind_datum ? fmtDate(w.eind_datum, 'short') : '—'}</td>
        <td style="padding:6px 8px;border-bottom:1px solid var(--rule);"><a href="${w.link || '#'}" target="_blank" style="color:var(--teal);font-size:11px;">artikel →</a></td>
      </tr>`;
    }).join('');

  el.innerHTML = `<div style="overflow-x:auto;padding:0 4px;">
    <table style="width:100%;border-collapse:collapse;font-size:12px;">
      <thead><tr>
        <th style="text-align:left;padding:6px 8px;">Adres</th>
        <th style="text-align:left;padding:6px 8px;">Startdatum</th>
        <th style="text-align:left;padding:6px 8px;">Duur</th>
        <th style="text-align:left;padding:6px 8px;">Einddatum</th>
        <th style="text-align:left;padding:6px 8px;"></th>
      </tr></thead>
      <tbody>${rijen}</tbody>
    </table>
  </div>`;
}

// ── RAADSVRAGEN ───────────────────────────────────────────────────────────────
function populateRvFilter() {
  const sel = document.getElementById('filterRvPartij');
  const fracties = [...new Set(raadsvragen.map(r => r.fractie).filter(Boolean))].sort();
  fracties.forEach(f => { const o = document.createElement('option'); o.value = f; o.textContent = f; sel.appendChild(o); });
  document.getElementById('rvCount').textContent = raadsvragen.length + ' raadsvragen';
}
function renderRaadsvragen() {
  const partijF = document.getElementById('filterRvPartij').value;
  const statusF = document.getElementById('filterRvStatus').value;
  let f = [...raadsvragen];
  if (partijF) f = f.filter(r => r.fractie === partijF);
  if (statusF) f = f.filter(r => r.status === statusF);
  document.getElementById('rvList').innerHTML = f.length === 0
    ? '<div class="empty">Geen raadsvragen gevonden.</div>'
    : f.map(r => `
        <div class="rv-item">
          <div class="rv-title">${esc(r.titel)}</div>
          <div class="rv-meta">
            ${r.fractie ? `<span class="badge badge-teal">${esc(r.fractie)}</span>` : ''}
            ${r.vraagsteller ? `<span style="font-size:11px;color:var(--teal);font-weight:600;">${esc(r.vraagsteller)}</span>` : ''}
            <span class="rv-date">${fmtDate(r.datum_ingediend, 'full')}</span>
            ${statusBadge(r.status)}
          </div>
          ${r.omschrijving ? `<div class="bk-desc" style="margin-top:6px;">${esc(r.omschrijving)}</div>` : ''}
        </div>`).join('');
}

// ── STEMMINGEN ────────────────────────────────────────────────────────────────
function renderStemStats() {
  const totaal   = stemmingen.length;
  const unaniem  = stemmingen.filter(s => s.voor_pct === 100).length;
  const verdeeld = stemmingen.filter(s => (s.tegen_pct || 0) > 0 || (s.onthouding_pct || 0) > 0).length;
  document.getElementById('stemTotaal').textContent   = totaal;
  document.getElementById('stemUnaniem').textContent  = unaniem;
  document.getElementById('stemVerdeeld').textContent = verdeeld;

  const metData = stemmingen.filter(s => s.fracties_voor || s.fracties_tegen);
  let coalitieBlokt = 0, coalitieWint = 0, coalitieSplitst = 0;

  metData.forEach(s => {
    const { voor, tegen } = getStemSets(s);
    const actief  = [...COALITIE_FRACTIES].filter(f => voor.has(f) || tegen.has(f));
    if (!actief.length) return;
    const cVoor  = actief.filter(f => voor.has(f)).length;
    const cTegen = actief.filter(f => tegen.has(f)).length;
    if (cVoor === actief.length || cTegen === actief.length) coalitieBlokt++;
    if (cVoor > cTegen) coalitieWint++;
    if (cVoor > 0 && cTegen > 0) coalitieSplitst++;
  });

  const pctBlokt = metData.length ? Math.round(coalitieBlokt / metData.length * 100) : 0;
  const pctWint  = metData.length ? Math.round(coalitieWint  / metData.length * 100) : 0;
  const coalitieZetels = [...COALITIE_FRACTIES].reduce((s, f) => s + (ZETEL_MAP[f] || 0), 0);
  const totaalZetels   = Object.values(ZETEL_MAP).reduce((s, v) => s + v, 0);
  const meerderheid    = coalitieZetels > totaalZetels / 2 ? 'meerderheid' : 'minderheid';

  document.getElementById('stemCoalitieStats').innerHTML = `
    <div class="coalitie-stat">
      <div class="coalitie-stat-label">Coalitie stemt als blok</div>
      <div class="coalitie-stat-value" style="color:var(--teal)">${pctBlokt}%</div>
      <div class="coalitie-stat-sub">${coalitieBlokt} van ${metData.length} stemmingen</div>
    </div>
    <div class="coalitie-stat">
      <div class="coalitie-stat-label">Coalitie aan winnende kant</div>
      <div class="coalitie-stat-value" style="color:var(--go)">${pctWint}%</div>
      <div class="coalitie-stat-sub">${coalitieWint} van ${metData.length} stemmingen</div>
    </div>
    <div class="coalitie-stat">
      <div class="coalitie-stat-label">Coalitie intern verdeeld</div>
      <div class="coalitie-stat-value" style="color:var(--stop)">${coalitieSplitst}</div>
      <div class="coalitie-stat-sub">stemmingen met scheuring</div>
    </div>
    <div class="coalitie-stat">
      <div class="coalitie-stat-label">Coalitie / Totaal</div>
      <div class="coalitie-stat-value" style="color:var(--navy)">${coalitieZetels}/${totaalZetels}</div>
      <div class="coalitie-stat-sub">${meerderheid}</div>
    </div>
  `;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW #10 + #11 — COALITIE VS. OPPOSITIE & POLARISATIE DOOR DE TIJD
// Per maand: % stemmingen waarin coalitie en oppositie aan dezelfde kant
// staan (i.p.v. tegenover elkaar), plus % unanieme stemmingen.
// ══════════════════════════════════════════════════════════════════════════
function renderCoalitieTijdChart() {
  const el = document.getElementById('coalitieTijdChart');
  if (!el) return;
  const metData = stemmingen.filter(s => s.fracties_voor || s.fracties_tegen);
  if (metData.length < 2) { el.innerHTML = '<div class="viz-empty">Onvoldoende stemmingsdata</div>'; return; }

  const alleFracties = getAllFracties();
  const maandMap = {};
  metData.forEach(s => {
    if (!s.datum) return;
    const maand = s.datum.slice(0, 7);
    if (!maandMap[maand]) maandMap[maand] = { totaal: 0, unaniem: 0, samen: 0, vergelijkbaar: 0 };
    const md = maandMap[maand];
    md.totaal++;
    if (s.voor_pct === 100) md.unaniem++;

    const { voor, tegen } = getStemSets(s);
    const cFracties = [...COALITIE_FRACTIES].filter(f => voor.has(f) || tegen.has(f));
    const oFracties = alleFracties.filter(f => !COALITIE_FRACTIES.has(f) && (voor.has(f) || tegen.has(f)));
    if (!cFracties.length || !oFracties.length) return;
    md.vergelijkbaar++;
    const cVoor = cFracties.filter(f => voor.has(f)).length;
    const oVoor = oFracties.filter(f => voor.has(f)).length;
    const cStandpunt = cVoor >= cFracties.length - cVoor ? 'voor' : 'tegen';
    const oStandpunt = oVoor >= oFracties.length - oVoor ? 'voor' : 'tegen';
    if (cStandpunt === oStandpunt) md.samen++;
  });

  const maandLijst = Object.entries(maandMap).sort((a, b) => a[0].localeCompare(b[0]));
  if (maandLijst.length < 2) { el.innerHTML = '<div class="viz-empty">Onvoldoende maanden met data</div>'; return; }

  const maandNamenKort = ['Jan','Feb','Mrt','Apr','Mei','Jun','Jul','Aug','Sep','Okt','Nov','Dec'];
  const W = 680, H = 220, PAD = { t: 16, r: 16, b: 30, l: 36 };
  const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;

  const puntenVoor = getter => maandLijst.map(([maand, d], i) => {
    const x = PAD.l + (i / (maandLijst.length - 1)) * pW;
    const noemer = getter === 'samen' ? d.vergelijkbaar : d.totaal;
    const pct = noemer ? (d[getter] / noemer) * 100 : 0;
    const y = PAD.t + pH - (pct / 100) * pH;
    return [x, y, Math.round(pct)];
  });
  const samenPts   = puntenVoor('samen');
  const unaniemPts = puntenVoor('unaniem');

  const lijn = (arr, kleur) =>
    `<polyline points="${arr.map(([x,y]) => `${x},${y}`).join(' ')}" fill="none" stroke="${kleur}" stroke-width="2.5" stroke-linejoin="round"/>` +
    arr.map(([x, y, pct], i) => `<circle cx="${x}" cy="${y}" r="3" fill="white" stroke="${kleur}" stroke-width="2"><title>${maandLijst[i][0]}: ${pct}%</title></circle>`).join('');

  const yTicks = [0, 25, 50, 75, 100].map(v => {
    const y = PAD.t + pH - (v/100)*pH;
    return `<line x1="${PAD.l}" y1="${y}" x2="${PAD.l+pW}" y2="${y}" stroke="var(--rule)" stroke-width="0.5"/>
            <text x="${PAD.l-5}" y="${y+3}" text-anchor="end" font-size="9" fill="var(--muted)">${v}%</text>`;
  }).join('');
  const xLabels = maandLijst.map(([maand], i) => {
    const x = PAD.l + (i / (maandLijst.length - 1)) * pW;
    const mn = parseInt(maand.split('-')[1]);
    return `<text x="${x}" y="${H-8}" text-anchor="middle" font-size="9" fill="var(--muted)">${maandNamenKort[mn-1]}</text>`;
  }).join('');

  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:${H}px;">
    ${yTicks}
    <line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
    <line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
    ${lijn(samenPts, 'var(--teal)')}
    ${lijn(unaniemPts, 'var(--go)')}
    ${xLabels}
  </svg>
  <div class="svg-chart-legend">
    <span><span class="dot" style="background:var(--teal);"></span>% coalitie &amp; oppositie stemmen samen (zelfde kant)</span>
    <span><span class="dot" style="background:var(--go);"></span>% unanieme stemmingen</span>
  </div>`;
}

function renderStemmingen() {
  document.getElementById('stemCount').textContent = stemmingen.length + ' stemmingen';

  const metData     = stemmingen.filter(s => s.fracties_voor || s.fracties_tegen);
  const allFracties = getAllFracties();

  // ── HEATMAP ──────────────────────────────────────────────────────────────
  const heatmapEl = document.getElementById('stemHeatmap');
  if (metData.length && allFracties.length) {
    const heatData = metData
      .filter(s => (s.tegen_pct || 0) > 0 || (s.onthouding_pct || 0) > 0)
      .slice(0, 25);

    if (!heatData.length) {
      heatmapEl.innerHTML = '<div class="viz-empty">Geen verdeelde stemmingen beschikbaar</div>';
    } else {
      const colHeaders = heatData.map((s, i) => {
        const kort = s.titel.replace(/^RV\s+|^OV\d+:\s*/i, '').slice(0, 24);
        return `<th style="padding:0;width:28px;min-width:28px;vertical-align:bottom;">
          <div onclick="heatmapDetail(${i})" title="${esc(s.titel)}"
            style="width:28px;height:110px;display:flex;align-items:flex-end;justify-content:center;padding-bottom:4px;cursor:pointer;">
            <div style="writing-mode:vertical-rl;transform:rotate(180deg);font-size:10px;color:var(--muted);
              white-space:nowrap;overflow:hidden;max-height:106px;text-overflow:ellipsis;">
              ${esc(kort)}
            </div>
          </div>
        </th>`;
      }).join('');

      const rows = allFracties.map(f => {
        const isC  = COALITIE_FRACTIES.has(f);
        const cells = heatData.map((s, i) => {
          const { voor, tegen, onth } = getStemSets(s);
          const kleur = voor.has(f) ? 'var(--go)' : tegen.has(f) ? 'var(--stop)' : onth.has(f) ? 'var(--hold)' : 'var(--rule)';
          const label = voor.has(f) ? 'voor' : tegen.has(f) ? 'tegen' : onth.has(f) ? 'onthouding' : 'geen data';
          return `<td onclick="heatmapDetail(${i})" title="${esc(f)}: ${label}"
            style="width:28px;height:28px;min-width:28px;background:${kleur};border:2px solid white;cursor:pointer;">
          </td>`;
        }).join('');
        return `<tr style="${isC ? 'background:var(--teal-bg);' : ''}">
          <td style="text-align:right;padding:2px 10px 2px 0;white-space:nowrap;font-size:11px;
            min-width:160px;${isC ? 'color:var(--teal);font-weight:700;' : 'color:var(--text);'}">
            ${isC ? '◆ ' : ''}${esc(f)}
          </td>
          ${cells}
        </tr>`;
      }).join('');

      heatmapEl.innerHTML = `
        <div style="overflow-x:auto;padding:12px 20px 0;">
          <table style="border-collapse:separate;border-spacing:0;">
            <thead><tr><th style="min-width:160px;"></th>${colHeaders}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div style="margin-top:8px;padding-bottom:10px;font-size:10px;color:var(--muted);">
            ◆ coalitie · alleen verdeelde stemmingen · klik op een cel of kolomlabel voor detail
          </div>
        </div>
        <div id="heatmapDetailPanel" style="display:none;border-top:1px solid var(--rule);padding:14px 20px;background:var(--paper);">
          <div id="heatmapDetailContent"></div>
        </div>
      `;

      window._heatData = heatData;
    }
  } else {
    heatmapEl.innerHTML = '<div class="viz-empty">Geen stemmingsdata beschikbaar</div>';
  }

  // ── LOYALITEIT ────────────────────────────────────────────────────────────
  renderStemLoyaliteit();

  // ── ALLIANTIES ────────────────────────────────────────────────────────────
  renderStemAllianties();

  // ── MEEST VERDEELD ────────────────────────────────────────────────────────
  renderMeestVerdeeld();

  // ── STEMMEN PER FRACTIE ───────────────────────────────────────────────────
  renderStemmenPerFractie();

  // ── AANWEZIGHEID PER STEMDAG ──────────────────────────────────────────────
  renderAanwezigheid();

  // ── FRACTIELOYALITEIT ──────────────────────────────────────────────────────
  renderFractieloyaliteit();

  // ── NIEUW #8: MEEST ONAFHANKELIJKE RAADSLEDEN ────────────────────────────
  renderOnafhankelijkeRaadsledenChart();

  // ── ALLE STEMMINGEN LIJST ─────────────────────────────────────────────────
  renderStemLijst();
}

function renderStemLoyaliteit() {
  const el = document.getElementById('stemLoyaliteit');
  if (!el) return;
  el.innerHTML = '';
  const metData = stemmingen.filter(s => s.fracties_voor || s.fracties_tegen);
  if (!metData.length) { el.innerHTML = '<div class="viz-empty">Geen stemmingsdata</div>'; return; }
  const fractieMap = {};
  const allFracties = getAllFracties();
  allFracties.forEach(f => { fractieMap[f] = { mee: 0, totaal: 0 }; });
  metData.forEach(s => {
    const { voor, tegen } = getStemSets(s);
    const winnaar = (s.voor_pct || 0) >= 50 ? 'voor' : 'tegen';
    allFracties.forEach(f => {
      if (voor.has(f) || tegen.has(f)) {
        fractieMap[f].totaal++;
        if ((winnaar === 'voor' && voor.has(f)) || (winnaar === 'tegen' && tegen.has(f))) fractieMap[f].mee++;
      }
    });
  });
  const rijen = Object.entries(fractieMap)
    .filter(([, v]) => v.totaal > 0)
    .sort((a, b) => (b[1].mee / b[1].totaal) - (a[1].mee / a[1].totaal));
  let html = `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;">
    <thead><tr><th style="text-align:left;">Fractie</th><th style="text-align:right;">Mee</th><th style="text-align:right;">Totaal</th><th style="text-align:right;">%</th></tr></thead><tbody>`;
  rijen.forEach(([fractie, v]) => {
    const pct = Math.round(v.mee / v.totaal * 100);
    html += `<tr><td>${esc(fractie)}</td><td style="text-align:right;">${v.mee}</td><td style="text-align:right;">${v.totaal}</td><td style="text-align:right;">${pct}%</td></tr>`;
  });
  html += '</tbody></table></div>';
  html += '<div style="margin-top:8px;font-size:10px;color:var(--muted);">Een fractie stemde "mee met de meerderheid" als ze vóór stemde bij een aangenomen voorstel, of tegen bij een verworpen voorstel.</div>';
  el.style.padding = '12px 16px';
  el.innerHTML = html;
}

function renderStemAllianties() {
  const el = document.getElementById('stemAllianties');
  if (!el) return;
  el.innerHTML = '';
  const metData = stemmingen.filter(s => s.fracties_voor || s.fracties_tegen);
  if (!metData.length) { el.innerHTML = '<div class="viz-empty">Geen stemmingsdata</div>'; return; }
  const allFracties = getAllFracties();
  const coVote = {}, coTotal = {};
  metData.forEach(s => {
    const { voor, tegen } = getStemSets(s);
    const deelnemers = [...new Set([...voor, ...tegen])];
    for (let i = 0; i < deelnemers.length; i++) {
      for (let j = i + 1; j < deelnemers.length; j++) {
        const a = deelnemers[i], b = deelnemers[j];
        const key = [a, b].sort().join('||');
        coTotal[key] = (coTotal[key] || 0) + 1;
        if ((voor.has(a) && voor.has(b)) || (tegen.has(a) && tegen.has(b))) coVote[key] = (coVote[key] || 0) + 1;
      }
    }
  });
  let html = '<div style="overflow-x:auto;"><table style="border-collapse:collapse;font-size:11px;"><tr><th style="min-width:120px;"></th>';
  allFracties.forEach(f => { html += `<th style="padding:4px;font-size:10px;max-height:100px;" title="${esc(f)}"><div style="writing-mode:vertical-rl;transform:rotate(180deg);overflow:hidden;max-height:96px;text-overflow:ellipsis;">${esc(f)}</div></th>`; });
  html += '</tr>';
  allFracties.forEach(fRij => {
    html += `<tr><td style="text-align:right;padding-right:8px;font-weight:600;white-space:nowrap;">${esc(fRij)}</td>`;
    allFracties.forEach(fKol => {
      if (fRij === fKol) { html += '<td style="background:#f0f0f0;"></td>'; return; }
      const key = [fRij, fKol].sort().join('||');
      const samen = coVote[key] || 0, tot = coTotal[key] || 0;
      const pct = tot ? Math.round(samen / tot * 100) : 0;
      const kleur = `hsl(200, ${Math.round(pct * 0.8)}%, ${70 - pct * 0.3}%)`;
      html += `<td style="text-align:center;padding:6px;background:${kleur};cursor:pointer;" onclick="toonAlliantieDetail('${esc(fRij)}','${esc(fKol)}')" title="${esc(fRij)} &amp; ${esc(fKol)}: ${samen}/${tot} (${pct}%)">${samen}<br><span style="font-size:9px;">${pct}%</span></td>`;
    });
    html += '</tr>';
  });
  html += '</table></div><div style="margin-top:8px;font-size:10px;color:var(--muted);">Klik op een cel om de bijbehorende stemmingen te zien.</div>';
  el.innerHTML = html;
  window._alliantieData = { coVote, coTotal, metData };
}

function renderMeestVerdeeld() {
  const verdeeld = stemmingen
    .filter(s => (s.tegen_pct || 0) > 0 || (s.onthouding_pct || 0) > 0)
    .map(s => ({ ...s, marge: Math.abs((s.voor_pct || 0) - (s.tegen_pct || 0)) }))
    .sort((a, b) => a.marge - b.marge)
    .slice(0, 6);

  document.getElementById('stemVerdeeldLijst').innerHTML = verdeeld.length === 0
    ? '<div class="viz-empty">Geen verdeelde stemmingen</div>'
    : `<div style="padding:14px 20px;">
        <div style="display:flex;font-size:10px;color:var(--muted);margin-bottom:10px;padding-left:148px;">
          <span style="flex:1;text-align:center;">← Tegen &nbsp;|&nbsp; Voor →</span>
        </div>` +
      verdeeld.map(s => {
        const vp = s.voor_pct || 0, tp = s.tegen_pct || 0;
        const kort = s.titel.replace(/^(RV|OV\d+):\s*/i,'').slice(0, 36);
        return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
          <div style="width:140px;font-size:11px;color:var(--muted);text-align:right;flex-shrink:0;line-height:1.3;overflow:hidden;" title="${esc(s.titel)}">${esc(kort)}</div>
          <div style="display:flex;align-items:center;width:200px;flex-shrink:0;">
            <div style="display:flex;justify-content:flex-end;width:100px;">
              <div style="width:${tp}px;height:20px;background:var(--stop);border-radius:3px 0 0 3px;display:flex;align-items:center;padding-left:4px;">
                ${tp > 14 ? `<span style="font-size:10px;color:white;font-family:'JetBrains Mono',monospace;">${tp}%</span>` : ''}
              </div>
            </div>
            <div style="width:2px;height:26px;background:var(--ink2);flex-shrink:0;"></div>
            <div style="width:100px;">
              <div style="width:${vp}px;height:20px;background:var(--go);border-radius:0 3px 3px 0;display:flex;align-items:center;justify-content:flex-end;padding-right:4px;">
                ${vp > 14 ? `<span style="font-size:10px;color:white;font-family:'JetBrains Mono',monospace;">${vp}%</span>` : ''}
              </div>
            </div>
          </div>
          <div style="font-size:10px;font-family:'JetBrains Mono',monospace;color:var(--muted);white-space:nowrap;">${fmtDate(s.datum,'short')} · ${s.marge}%</div>
        </div>`;
      }).join('') + '</div>';
}

function renderStemmenPerFractie() {
  const fractieTeller = {};
  const heeftRaadsleden = stemmingen.some(s => (s.raadsleden_voor || []).length > 0);
  if (heeftRaadsleden) {
    stemmingen.forEach(s => {
      (s.raadsleden_voor  || []).forEach(r => { if (!fractieTeller[r.fractie]) fractieTeller[r.fractie] = { voor: 0, tegen: 0 }; fractieTeller[r.fractie].voor++;  });
      (s.raadsleden_tegen || []).forEach(r => { if (!fractieTeller[r.fractie]) fractieTeller[r.fractie] = { voor: 0, tegen: 0 }; fractieTeller[r.fractie].tegen++; });
    });
  } else {
    stemmingen.forEach(s => {
      parseFractieString(s.fracties_voor ).forEach(f => { if (!fractieTeller[f]) fractieTeller[f] = { voor: 0, tegen: 0 }; fractieTeller[f].voor++;  });
      parseFractieString(s.fracties_tegen).forEach(f => { if (!fractieTeller[f]) fractieTeller[f] = { voor: 0, tegen: 0 }; fractieTeller[f].tegen++; });
    });
  }
  const sortedFracties = Object.entries(fractieTeller).sort((a, b) => (b[1].voor + b[1].tegen) - (a[1].voor + a[1].tegen));
  const fLabels    = sortedFracties.map(([naam]) => naam);
  const fVoorVals  = sortedFracties.map(([, v]) => v.voor);
  const fTegenVals = sortedFracties.map(([, v]) => v.tegen);
  const fBarH      = Math.max(300, fLabels.length * 40 + 60);
  const fractieLijstEl = document.getElementById('stemFractieLijst');
  fractieLijstEl.innerHTML = `
    <div style="position:relative;height:${fBarH}px;padding:8px 12px;">
      <canvas id="fractieCanvas" role="img" aria-label="Voor en tegen stemmen per fractie">Stemmen per fractie.</canvas>
    </div>
    <div style="display:flex;gap:16px;padding:4px 20px 12px;font-size:11px;color:var(--muted);">
      <span style="display:flex;align-items:center;gap:4px;"><span style="width:10px;height:10px;background:#177A3C;border-radius:2px;display:inline-block;"></span>Voor</span>
      <span style="display:flex;align-items:center;gap:4px;"><span style="width:10px;height:10px;background:#B92B27;border-radius:2px;display:inline-block;"></span>Tegen</span>
    </div>`;
  if (_chartFractie) { _chartFractie.destroy(); _chartFractie = null; }
  _chartFractie = new Chart(document.getElementById('fractieCanvas'), {
    type: 'bar',
    data: {
      labels: fLabels,
      datasets: [
        { label: 'Voor',  data: fVoorVals,  backgroundColor: '#177A3C', borderRadius: 3, barThickness: 10 },
        { label: 'Tegen', data: fTegenVals, backgroundColor: '#B92B27', borderRadius: 3, barThickness: 10 }
      ]
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: '#D8D5CE' }, ticks: { color: '#6B7280', font: { size: 10 } } },
        y: { grid: { display: false }, ticks: { color: '#374151', font: { size: 11 } } }
      }
    }
  });
}

async function renderAanwezigheid() {
  const container = document.getElementById('stemAanwezigheid');
  if (!container) return;
  try {
    const resp = await fetch('./data/raadsleden_presentie.json');
    if (!resp.ok) throw new Error('Bestand niet gevonden');
    const data = await resp.json();
    if (!data.length) { container.innerHTML = '<div class="viz-empty">Nog geen presentiedata.</div>'; return; }
    data.sort((a, b) => (b.afwezig - a.afwezig) || a.naam.localeCompare(b.naam));
    let html = `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;">
      <thead><tr><th style="text-align:left;">Raadslid</th><th style="text-align:left;">Fractie</th><th style="text-align:right;">Aanwezig</th><th style="text-align:right;">Afwezig</th><th style="text-align:right;">Totaal</th></tr></thead><tbody>`;
    data.forEach(r => {
      const totaal = r.aanwezig + r.afwezig;
      html += `<tr><td>${esc(r.naam)}</td><td>${esc(r.fractie || '')}</td><td style="text-align:right;">${r.aanwezig}</td><td style="text-align:right;">${r.afwezig}</td><td style="text-align:right;">${totaal}</td></tr>`;
    });
    html += '</tbody></table></div><div style="margin-top:6px;font-size:10px;color:var(--muted);">Aanwezigheid per stemdag (deelname aan stemmingen). ⚠ Dit is een momentopname over de hele periode — een tijdlijn per raadslid vergt een uitbreiding van de scraper (raadsleden_presentie.json bevat nu geen datums per stemdag).</div>';
    container.innerHTML = html;
    container.classList.remove('raadslid-placeholder');
  } catch (e) {
    container.innerHTML = '<div class="raadslid-placeholder"><strong>Presentiedata nog niet beschikbaar</strong>Zorg dat de scraper raadsleden_presentie.json genereert.</div>';
  }
}

// NIEUW: gedeelde berekening voor zowel de fractieloyaliteit-tabel als de
// "meest onafhankelijke raadsleden"-ranglijst (#8), zodat de logica maar
// op één plek staat.
function berekenFractieloyaliteitData() {
  if (!stemmingen.some(s => (s.raadsleden_voor || []).length > 0)) return [];
  const allFracties = getAllFracties();
  const ledenMap = {};
  stemmingen.forEach(s => {
    const { voor: fVoor, tegen: fTegen } = getStemSets(s);
    const fractieStandpunt = {};
    allFracties.forEach(f => {
      if (fVoor.has(f)) fractieStandpunt[f] = 'voor';
      else if (fTegen.has(f)) fractieStandpunt[f] = 'tegen';
    });
    const aanwezigen = new Set([
      ...(s.raadsleden_voor || []).map(r => r.naam),
      ...(s.raadsleden_tegen || []).map(r => r.naam),
      ...(s.raadsleden_onthouding || []).map(r => r.naam)
    ]);
    aanwezigen.forEach(naam => {
      const raadslid = (s.raadsleden_voor || []).find(r => r.naam === naam) ||
                       (s.raadsleden_tegen || []).find(r => r.naam === naam) ||
                       (s.raadsleden_onthouding || []).find(r => r.naam === naam);
      if (!raadslid) return;
      if (!ledenMap[naam]) ledenMap[naam] = { naam, fractie: raadslid.fractie, conform: 0, afwijkend: 0, details: [] };
      const fp = fractieStandpunt[raadslid.fractie];
      if (!fp) return;
      const isVoor  = (s.raadsleden_voor || []).find(r => r.naam === naam);
      const isTegen = (s.raadsleden_tegen || []).find(r => r.naam === naam);
      if (!isVoor && !isTegen) return; // onthouding overslaan voor loyaliteitsberekening
      const eigenStem = isVoor ? 'voor' : 'tegen';
      if (eigenStem === fp) ledenMap[naam].conform++;
      else { ledenMap[naam].afwijkend++; ledenMap[naam].details.push({ stemming: s.titel, datum: s.datum, eigen: eigenStem, fractie: fp }); }
    });
  });
  return Object.values(ledenMap).filter(l => (l.conform + l.afwijkend) > 0).sort((a, b) => {
    const pctA = a.conform / (a.conform + a.afwijkend);
    const pctB = b.conform / (b.conform + b.afwijkend);
    return pctA - pctB;
  });
}

function renderFractieloyaliteit() {
  const container = document.getElementById('stemLoyaliteitNieuw');
  if (!container) return;
  const lijst = berekenFractieloyaliteitData();
  if (!lijst.length) {
    container.innerHTML = '<div class="raadslid-placeholder"><strong>Geen raadsledendata</strong>Zorg dat de scraper raadsleden per stemming vastlegt.</div>';
    return;
  }
  let html = '<div style="padding:8px 16px 12px;">';
  lijst.forEach(l => {
    const totaal = l.conform + l.afwijkend;
    const pct = Math.round(l.conform / totaal * 100);
    const kleur = pct >= 90 ? '#177A3C' : pct >= 70 ? '#B86A00' : '#B92B27';
    html += `<div style="display:flex;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--rule);">
      <div style="flex:1;min-width:0;">
        <div style="font-size:13px;font-weight:600;">${esc(l.naam)} <span style="font-size:11px;color:var(--muted);">(${esc(l.fractie)})</span></div>
        <div style="font-size:11px;color:${kleur};margin-top:2px;">${l.conform}/${totaal} conform fractie (${pct}%)</div>
        ${l.afwijkend > 0 ? `<div style="font-size:11px;color:var(--muted);">${l.afwijkend}x afwijkend</div>` : ''}
      </div>
      <div style="width:120px;height:8px;background:var(--paper);border-radius:4px;overflow:hidden;flex-shrink:0;">
        <div style="width:${pct}%;height:100%;background:${kleur};border-radius:4px;"></div>
      </div>
      <details style="flex-shrink:0;font-size:11px;color:var(--teal);cursor:pointer;">
        <summary>details</summary>
        <ul style="margin:4px 0;padding-left:16px;">
          ${l.details.map(d => `<li>${d.datum}: ${d.stemming} – stemde <strong>${d.eigen}</strong>, fractie <strong>${d.fractie}</strong></li>`).join('')}
        </ul>
      </details>
    </div>`;
  });
  html += '</div>';
  container.innerHTML = html;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW #8 — MEEST ONAFHANKELIJKE RAADSLEDEN (Stemmingen-tab)
// Top-5 op afwijkingspercentage t.o.v. de eigen fractie, minimaal 3
// stemmingen om ruis van eenmalige uitschieters te voorkomen.
// ══════════════════════════════════════════════════════════════════════════
function renderOnafhankelijkeRaadsledenChart() {
  const el = document.getElementById('onafhankelijkeRaadsledenChart');
  if (!el) return;
  const lijst = berekenFractieloyaliteitData().filter(l => (l.conform + l.afwijkend) >= 3);
  if (!lijst.length) { el.innerHTML = '<div class="viz-empty">Onvoldoende data (minimaal 3 stemmingen per raadslid nodig)</div>'; return; }
  const top5 = lijst.slice(0, 5); // al oplopend gesorteerd op conform% → eerste = meest afwijkend
  el.innerHTML = top5.map((l, i) => {
    const totaal = l.conform + l.afwijkend;
    const afwijkPct = Math.round(l.afwijkend / totaal * 100);
    return `<div class="viz-bar-row">
      <div class="rank-badge ${i === 0 ? 'rank-1' : ''}">${i+1}</div>
      <div class="viz-bar-label" style="width:190px;">${esc(l.naam)} <span style="color:var(--muted);font-weight:400;">(${esc(l.fractie)})</span></div>
      <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${afwijkPct}%;background:var(--hold);"></div></div>
      <div class="viz-bar-pct">${afwijkPct}%</div>
    </div>`;
  }).join('');
}

function renderStemLijst() {
  document.getElementById('stemList').innerHTML = stemmingen.map(s => {
    const { voor, tegen } = getStemSets(s);
    const coVoor   = [...COALITIE_FRACTIES].filter(f => voor.has(f)).length;
    const coTegen  = [...COALITIE_FRACTIES].filter(f => tegen.has(f)).length;
    const coSplit  = coVoor > 0 && coTegen > 0;
    return `
      <div class="meeting">
        <div class="meeting-row" onclick="toggleStem('${s.id}')">
          <div class="meeting-date-tag">${fmtDate(s.datum, 'short')}</div>
          <div class="meeting-info">
            <div class="meeting-title-text">${esc(s.titel)}</div>
            <div class="meeting-type-text">${esc(s.uitslag_tekst || s.uitslag || '')}</div>
          </div>
          <div class="meeting-badges">
            ${s.voor_pct === 100 ? '<span class="badge badge-go">Unaniem</span>' : ''}
            ${(s.tegen_pct||0) > 0 ? `<span class="badge badge-stop">${s.tegen_pct}% tegen</span>` : ''}
            ${(s.onthouding_pct||0) > 0 ? `<span class="badge badge-hold">${s.onthouding_pct}% onth.</span>` : ''}
            ${coSplit ? '<span class="badge badge-hold">Coalitie split</span>' : ''}
          </div>
          <div class="meeting-chevron" id="stemch-${s.id}">›</div>
        </div>
        <div class="meeting-details" id="stemdet-${s.id}">
          <div style="padding:12px 20px;">
            ${s.voor_pct != null ? `
              <div style="display:flex;height:8px;border-radius:3px;overflow:hidden;margin-bottom:10px;">
                <div style="width:${s.voor_pct||0}%;background:var(--go);"></div>
                <div style="width:${s.tegen_pct||0}%;background:var(--stop);"></div>
                <div style="width:${s.onthouding_pct||0}%;background:var(--hold);"></div>
              </div>` : ''}
            ${s.fracties_voor       ? `<div style="font-size:11px;color:var(--go);margin-bottom:4px;"><strong>Voor:</strong> ${esc(s.fracties_voor)}</div>` : ''}
            ${s.fracties_tegen      ? `<div style="font-size:11px;color:var(--stop);margin-bottom:4px;"><strong>Tegen:</strong> ${esc(s.fracties_tegen)}</div>` : ''}
            ${s.fracties_onthouding ? `<div style="font-size:11px;color:var(--hold);margin-bottom:8px;"><strong>Onthouding:</strong> ${esc(s.fracties_onthouding)}</div>` : ''}
            ${coSplit ? `<div style="font-size:11px;background:var(--hold-bg);color:var(--hold);padding:5px 8px;margin-bottom:8px;">⚠ Coalitie intern verdeeld — ${coVoor} voor, ${coTegen} tegen</div>` : ''}
            ${(s.raadsleden_tegen||[]).length > 0 ? `
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:var(--stop);margin-bottom:6px;">Tegen gestemd</div>
              <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px;">
                ${(s.raadsleden_tegen||[]).map(r => `<span class="badge badge-stop">${esc(r.naam)} <span style="opacity:.7">${esc(r.fractie)}</span></span>`).join('')}
              </div>` : ''}
            ${(s.raadsleden_onthouding||[]).length > 0 ? `
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:var(--hold);margin-bottom:6px;">Onthouding</div>
              <div style="display:flex;flex-wrap:wrap;gap:5px;">
                ${(s.raadsleden_onthouding||[]).map(r => `<span class="badge badge-hold">${esc(r.naam)} <span style="opacity:.7">${esc(r.fractie)}</span></span>`).join('')}
              </div>` : ''}
            <a href="${esc(s.url)}" target="_blank" style="font-size:12px;color:var(--teal);text-decoration:none;font-weight:500;display:inline-block;margin-top:10px;">Open in iBabs →</a>
          </div>
        </div>
      </div>`;
  }).join('');
}

function toggleStem(id) {
  const det = document.getElementById('stemdet-' + id);
  const ch  = document.getElementById('stemch-'  + id);
  if (!det) return;
  const open = det.classList.toggle('open');
  ch.classList.toggle('open', open);
}

function heatmapDetail(i) {
  const s = (window._heatData || [])[i];
  if (!s) return;
  const panel   = document.getElementById('heatmapDetailPanel');
  const content = document.getElementById('heatmapDetailContent');
  if (!panel || !content) return;
  const { voor, tegen, onth } = getStemSets(s);
  content.innerHTML = `
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;">
      <div style="flex:1;min-width:200px;">
        <div style="font-size:13px;font-weight:700;margin-bottom:4px;">${esc(s.titel)}</div>
        <div style="font-size:11px;color:var(--muted);margin-bottom:10px;">${fmtDate(s.datum, 'full')}</div>
        ${s.voor_pct != null ? `
          <div style="display:flex;height:24px;border-radius:2px;overflow:hidden;margin-bottom:8px;max-width:360px;">
            <div style="width:${s.voor_pct||0}%;background:var(--go);"></div>
            <div style="width:${s.tegen_pct||0}%;background:var(--stop);"></div>
            <div style="width:${s.onthouding_pct||0}%;background:var(--hold);"></div>
          </div>` : ''}
        ${s.fracties_voor       ? `<div style="font-size:11px;color:var(--go);margin-bottom:3px;"><strong>Voor:</strong> ${esc(s.fracties_voor)}</div>` : ''}
        ${s.fracties_tegen      ? `<div style="font-size:11px;color:var(--stop);margin-bottom:3px;"><strong>Tegen:</strong> ${esc(s.fracties_tegen)}</div>` : ''}
        ${s.fracties_onthouding ? `<div style="font-size:11px;color:var(--hold);"><strong>Onthouding:</strong> ${esc(s.fracties_onthouding)}</div>` : ''}
      </div>
      <button onclick="document.getElementById('heatmapDetailPanel').style.display='none'"
        style="background:none;border:none;font-size:18px;color:var(--muted);cursor:pointer;flex-shrink:0;">✕</button>
    </div>
  `;
  panel.style.display = 'block';
}

function toonAlliantieDetail(fA, fB) {
  if (!window._alliantieData) return;
  const { metData } = window._alliantieData;
  const relevant = metData.filter(s => {
    const { voor, tegen } = getStemSets(s);
    return (voor.has(fA) || tegen.has(fA)) && (voor.has(fB) || tegen.has(fB));
  });
  let msg = `Stemmingen waarin ${fA} en ${fB} allebei aanwezig waren:\n\n`;
  relevant.forEach(s => {
    const { voor, tegen } = getStemSets(s);
    const gelijk = (voor.has(fA) && voor.has(fB)) || (tegen.has(fA) && tegen.has(fB));
    msg += `- ${s.datum}: ${s.titel} (${gelijk ? 'samen gestemd' : 'verschillend gestemd'})\n`;
  });
  alert(msg);
}

// ── COLLEGEBRIEVEN ────────────────────────────────────────────────────────────
function renderCbStats() {
  const totaalClaims = collegebrieven.reduce((s, b) => s + (b.claims?.length || 0), 0);
  const hoogClaims   = collegebrieven.reduce((s, b) => s + (b.claims || []).filter(c => c.prioriteit === 'HOOG').length, 0);
  document.getElementById('cbTotaal').textContent = collegebrieven.length;
  document.getElementById('cbClaims').textContent = totaalClaims;
  document.getElementById('cbHoog').textContent   = hoogClaims;
}

function populateCbFilters() {
  const selPh = document.getElementById('filterCbPh');
  const phLijst = [...new Set(collegebrieven.map(b => b.portefeuillehouder).filter(Boolean).flatMap(p => p.split(' | ')))].sort();
  phLijst.forEach(p => { const o = document.createElement('option'); o.value = p; o.textContent = p; selPh.appendChild(o); });
  document.getElementById('cbCount').textContent = collegebrieven.length + ' brieven';
}

// NIEUW: kleurklasse voor een kruischeck-tekst — zowel de niet-AI kruischeck
// (kruischeck_claim() in scrape_collegeberichten.py) als een eventuele
// toekomstige AI-kruischeck geven platte Nederlandse tekst terug, dus dit
// classificeert op de tekst zelf, niet op een apart veld.
function kruischeckKlasse(tekst) {
  if (!tekst) return '';
  const t = tekst.toLowerCase();
  if (t.startsWith('bevestigd')) return 'bevestigd';
  if (t.startsWith('afwijkend') || t.includes('tegenstrijdig') || t.includes('tegenspr')) return 'weersproken';
  return 'neutraal'; // bv. "Gerelateerd raadsbesluit/motie gevonden" — geen bevestiging of ontkrachting, wel relevant
}

function renderCollegebrieven() {
  const typeF   = document.getElementById('filterCbType').value;
  const phF     = document.getElementById('filterCbPh').value;
  const claimsF = document.getElementById('filterCbClaims').value;
  let f = [...collegebrieven];
  if (typeF)   f = f.filter(b => b.type === typeF);
  if (phF)     f = f.filter(b => (b.portefeuillehouder || '').includes(phF));
  if (claimsF === 'claims') f = f.filter(b => (b.claims?.length || 0) > 0);
  if (claimsF === 'hoog')   f = f.filter(b => (b.claims || []).some(c => c.prioriteit === 'HOOG'));
  document.getElementById('cbCount').textContent = f.length + ' brieven';
  if (!f.length) { document.getElementById('cbList').innerHTML = '<div class="empty">Geen collegebrieven gevonden.</div>'; return; }
  document.getElementById('cbList').innerHTML = f.map(b => {
    const claims = b.claims || [];
    const hoogAantal = claims.filter(c => c.prioriteit === 'HOOG').length;
    return `
      <div class="cb-item">
        <div class="cb-row" onclick="toggleCb('${b.id}')">
          <div class="cb-date-tag">${fmtDate(b.datum, 'short')}</div>
          <div class="cb-info">
            <div class="cb-title">${esc(b.titel)}</div>
            <div class="cb-meta">${esc(b.type || '')}${b.portefeuillehouder ? ' · ' + esc(b.portefeuillehouder) : ''}</div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            ${claims.length ? `<span class="badge badge-teal">${claims.length} claims</span>` : ''}
            ${hoogAantal    ? `<span class="badge badge-stop">${hoogAantal} HOOG</span>` : ''}
          </div>
          <div class="cb-chevron" id="cbch-${b.id}">›</div>
        </div>
        <div class="cb-details" id="cbdet-${b.id}">
          <div class="cb-links">
            <a href="${esc(b.url || '#')}" target="_blank" style="font-size:12px;color:var(--teal);text-decoration:none;font-weight:500;">Open in iBabs →</a>
            ${b.pdf_url ? `<a href="${esc(b.pdf_url)}" target="_blank" style="font-size:12px;color:var(--teal);text-decoration:none;font-weight:500;">PDF downloaden →</a>` : ''}
          </div>
          ${claims.length === 0
            ? `<div class="cb-geen-claims">Nog geen claims geïdentificeerd voor deze brief.</div>`
            : claims.map(c => {
                const prioClass = (c.prioriteit || 'LAAG').toLowerCase();
                return `
                  <div class="cb-claim-item">
                    <div class="cb-claim-header">
                      <span class="badge badge-${prioClass === 'hoog' ? 'stop' : prioClass === 'middel' ? 'hold' : 'teal'}">${c.prioriteit || 'LAAG'}</span>
                      ${c.score != null ? `<span class="cb-claim-score">${c.score}/100</span>` : ''}
                    </div>
                    <div class="cb-claim-text">"${esc(c.claim)}"</div>
                    <div class="cb-claim-verificatie">${esc(c.verificatie || '')}</div>
                    ${c.kruischeck ? `<div class="cb-claim-kruischeck ${kruischeckKlasse(c.kruischeck)}">${esc(c.kruischeck)}</div>` : ''}
                  </div>`;
              }).join('')
          }
        </div>
      </div>`;
  }).join('');
}

function toggleCb(id) {
  const det = document.getElementById('cbdet-' + id);
  const ch  = document.getElementById('cbch-'  + id);
  if (!det) return;
  const open = det.classList.toggle('open');
  ch.classList.toggle('open', open);
}

function renderOvCb() {
  const metClaims = collegebrieven.filter(b => (b.claims?.length || 0) > 0).slice(0, 5);
  if (!metClaims.length) { document.getElementById('ovCb').innerHTML = '<div class="empty">Geen brieven met claims beschikbaar.</div>'; return; }
  document.getElementById('ovCb').innerHTML = metClaims.map(b => {
    const topClaim = (b.claims || []).sort((a, b) => (b.score || 0) - (a.score || 0))[0];
    return `
      <div class="mini-item">
        <div class="mini-date">${fmtDate(b.datum, 'short')}</div>
        <div>
          <div class="mini-title">${esc(b.titel)}</div>
          ${topClaim ? `<div class="mini-type">"${esc(topClaim.claim.slice(0, 80))}${topClaim.claim.length > 80 ? '…' : ''}"</div>` : ''}
        </div>
      </div>`;
  }).join('');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW #16 — PORTEFEUILLEHOUDER-DASHBOARD (Collegebrieven-tab)
// ══════════════════════════════════════════════════════════════════════════
function renderPortefeuillehouderDashboard() {
  const el = document.getElementById('portefeuillehouderDashboard');
  if (!el) return;
  if (!collegebrieven.length) { el.innerHTML = '<div class="viz-empty">Geen collegebrieven</div>'; return; }

  const map = {};
  collegebrieven.forEach(b => {
    const namen = (b.portefeuillehouder || 'Onbekend').split(' | ').map(n => n.trim()).filter(Boolean);
    const lengte = (b.tekst || '').split(/\s+/).filter(Boolean).length;
    const hoogClaims = (b.claims || []).filter(c => c.prioriteit === 'HOOG').length;
    namen.forEach(naam => {
      if (!map[naam]) map[naam] = { brieven: 0, hoogTotaal: 0, lengteTotaal: 0 };
      map[naam].brieven++;
      map[naam].hoogTotaal += hoogClaims;
      map[naam].lengteTotaal += lengte;
    });
  });

  const rijen = Object.entries(map).sort((a, b) => b[1].brieven - a[1].brieven);
  el.innerHTML = `<div class="ph-dash-grid">` + rijen.map(([naam, d]) => `
    <div class="ph-dash-card">
      <div class="ph-dash-name">${esc(naam)}</div>
      <div class="ph-dash-row"><span>Brieven</span><strong>${d.brieven}</strong></div>
      <div class="ph-dash-row"><span>Gem. HOOG-claims</span><strong>${(d.hoogTotaal / d.brieven).toFixed(1)}</strong></div>
      <div class="ph-dash-row"><span>Gem. brieflengte</span><strong>${Math.round(d.lengteTotaal / d.brieven)} woorden</strong></div>
    </div>`).join('') + `</div>`;
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW #17 — GELD GENOEMD DOOR HET COLLEGE (Collegebrieven-tab)
// €-bedragen geëxtraheerd uit claims[].claim, per portefeuillehouder.
// ══════════════════════════════════════════════════════════════════════════
function parseEuroBedrag(str) {
  const m = String(str || '').match(/€\s?([\d.,]+)\s?(mln|miljoen|mld|miljard)?/i);
  if (!m) return null;
  let getal = m[1];
  const eenheid = (m[2] || '').toLowerCase();
  if (eenheid) {
    getal = parseFloat(getal.replace(/\./g, '').replace(',', '.'));
    getal *= eenheid.startsWith('mld') ? 1_000_000_000 : 1_000_000;
  } else {
    getal = parseFloat(getal.replace(/\./g, '').replace(',', '.'));
  }
  return isNaN(getal) ? null : getal;
}

function fmtEuroKort(v) {
  if (v >= 1_000_000) return '€' + (v / 1_000_000).toFixed(1).replace('.', ',') + ' mln';
  return '€' + Math.round(v).toLocaleString('nl-NL');
}

function renderGeldChart() {
  const el = document.getElementById('geldChart');
  if (!el) return;
  const perPh = {};
  collegebrieven.forEach(b => {
    const namen = (b.portefeuillehouder || 'Onbekend').split(' | ').map(n => n.trim()).filter(Boolean);
    (b.claims || []).forEach(c => {
      const bedrag = parseEuroBedrag(c.claim);
      if (bedrag == null) return;
      namen.forEach(naam => { perPh[naam] = (perPh[naam] || 0) + bedrag; });
    });
  });
  const rijen = Object.entries(perPh).sort((a, b) => b[1] - a[1]);
  if (!rijen.length) { el.innerHTML = '<div class="viz-empty">Geen €-bedragen herkend in claims</div>'; return; }
  const maxV = rijen[0][1];
  el.innerHTML = rijen.map(([naam, bedrag]) => `<div class="viz-bar-row">
    <div class="viz-bar-label" style="width:170px;">${esc(naam)}</div>
    <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${Math.round(bedrag/maxV*100)}%;background:var(--go);"></div></div>
    <div style="font-family:'JetBrains Mono',monospace;font-size:11px;color:var(--muted);width:80px;text-align:right;flex-shrink:0;">${fmtEuroKort(bedrag)}</div>
  </div>`).join('') + '<div style="padding:8px 20px 0;font-size:10px;color:var(--muted);">Bedragen automatisch herkend via regex op claim-teksten — controleer bij twijfel de brontekst.</div>';
}

// ── FACTCHECK ─────────────────────────────────────────────────────────────────
function audioBestandGekozen() {
  const file = document.getElementById('audioFile').files[0];
  const section = document.getElementById('audioSection');
  const btn = document.getElementById('transcribeBtn');
  const status = document.getElementById('audioStatusMsg');
  if (!file) return;
  if (file.size > 15 * 1024 * 1024) {
    status.textContent = '⚠ Bestand te groot (max 15 MB). Gebruik Google AI Studio voor grote bestanden.';
    status.style.display = 'block';
    section.classList.remove('has-file');
    btn.style.display = 'none';
    return;
  }
  section.classList.add('has-file');
  status.textContent = `✓ ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)`;
  status.style.display = 'block';
  btn.style.display = 'block';
}

async function transcribeerAudio() {
  const file   = document.getElementById('audioFile').files[0];
  const apiKey = document.getElementById('geminiKey').value.trim();
  const btn    = document.getElementById('transcribeBtn');
  const status = document.getElementById('audioStatusMsg');
  if (!apiKey) { alert('Voer eerst een Gemini API key in.'); return; }
  if (!file)   return;
  btn.disabled = true; btn.textContent = 'Transcriberen...';
  status.textContent = 'Audio wordt verwerkt door Gemini…';
  try {
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload  = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [
            { inline_data: { mime_type: file.type, data: base64 } },
            { text: 'Transcribeer deze audio volledig en nauwkeurig naar het Nederlands. Geef alleen de transcriptie terug, geen uitleg of samenvatting.' }
          ]}],
          generationConfig: { temperature: 0, maxOutputTokens: 8192 }
        })
      }
    );
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);
    document.getElementById('fcText').value = data.candidates[0].content.parts[0].text;
    status.textContent = '✓ Transcriptie klaar — controleer de tekst en klik op Analyseer';
    btn.textContent = '↻ Opnieuw transcriberen';
  } catch(e) {
    status.textContent = `Fout bij transcriberen: ${e.message}`;
    btn.textContent = 'Transcribeer audio →';
  }
  btn.disabled = false;
}

// NIEUW #28: bouwEigenDataContext uitgebreid met een apart, makkelijk te
// matchen blok met €-bedragen per portefeuillehouder (zelfde extractie als
// renderGeldChart), zodat Gemini exacte-bedrag-matches kan maken i.p.v.
// alleen losse tekstuele gelijkenis.
function bouwEigenDataContext() {
  const delen = [];
  if (moties.length) {
    const recent = moties.slice(0, 20).map(m => `- ${m.datum || '?'}: "${m.titel}" (${m.partij || '?'}, ${m.status || 'onbekend'})`).join('\n');
    delen.push(`RECENTE MOTIES & STEMMINGEN:\n${recent}`);
  }
  if (camerasActief.length || woningsluitingen.length) {
    const camLijst = camerasActief.slice(0, 10).map(c => `- cameratoezicht: ${c.camera} (${c.start} t/m ${c.eind})`).join('\n');
    const woningLijst = woningsluitingen.slice(0, 10).map(w => `- ${w.datum || '?'}: woningsluiting ${w.titel}`).join('\n');
    delen.push(`RECENTE CAMERA'S & WONINGSLUITINGEN:\n${camLijst}\n${woningLijst}`);
  }
  if (stemmingen.length) {
    const recent = stemmingen.slice(0, 10).map(s => {
      const uitslag = s.voor_pct != null ? `${s.voor_pct}% voor, ${s.tegen_pct || 0}% tegen` : (s.uitslag_tekst || s.uitslag || 'onbekend');
      return `- ${s.datum || '?'}: "${s.titel}" — ${uitslag}`;
    }).join('\n');
    delen.push(`RECENTE STEMMINGEN:\n${recent}`);
  }
  const cbClaims = collegebrieven.flatMap(b => (b.claims || []).map(c => `- ${b.datum}: "${c.claim}" (${b.titel}, ${b.portefeuillehouder || 'onbekend'})`)).slice(0, 15).join('\n');
  if (cbClaims) delen.push(`CLAIMS UIT COLLEGEBRIEVEN (met datum, brieftitel en portefeuillehouder):\n${cbClaims}`);

  // NIEUW: geldbedragen expliciet apart, zodat exacte-bedrag-matching makkelijker is
  const perPhBedrag = {};
  collegebrieven.forEach(b => {
    (b.claims || []).forEach(c => {
      const bedrag = parseEuroBedrag(c.claim);
      if (bedrag == null) return;
      const key = b.portefeuillehouder || 'Onbekend';
      perPhBedrag[key] = (perPhBedrag[key] || 0) + bedrag;
    });
  });
  const geldLijst = Object.entries(perPhBedrag).map(([ph, bedrag]) => `- ${ph}: ${fmtEuroKort(bedrag)}`).join('\n');
  if (geldLijst) delen.push(`EERDER GENOEMDE €-BEDRAGEN PER PORTEFEUILLEHOUDER:\n${geldLijst}`);

  const storedClaims = JSON.parse(localStorage.getItem('zr_claims') || '[]');
  if (storedClaims.length) {
    const recent = storedClaims.slice(0, 10).map(c => `- ${c.datum}: "${c.claim}" (bron: ${c.bron_titel || '?'})`).join('\n');
    delen.push(`EERDER GEÏDENTIFICEERDE CLAIMS:\n${recent}`);
  }
  return delen.join('\n\n');
}

async function analyseerFactcheck() {
  const apiKey  = document.getElementById('geminiKey').value.trim();
  const context = document.getElementById('fcContext').value.trim();
  const tekst   = document.getElementById('fcText').value.trim();
  const btn     = document.getElementById('fcBtn');
  const status  = document.getElementById('fcStatus');
  const lijst   = document.getElementById('claimsList');
  const saveBtn = document.getElementById('fcSaveBtn');
  if (!apiKey) { alert('Voer eerst een Gemini API key in.'); return; }
  if (tekst.length < 100) { alert('Voer minimaal 100 tekens transcriptie in.'); return; }
  btn.disabled = true; btn.textContent = 'Analyseren...';
  saveBtn.style.display = 'none';
  status.textContent = 'Gemini is aan het werk…';
  lijst.innerHTML = '<div class="factcheck-empty">Claims worden geïdentificeerd en gecheckt tegen eigen data...</div>';
  const eigenData = bouwEigenDataContext();
  // NIEUW #28: expliciete matching-criteria i.p.v. vage "vind je een relatie"-instructie
  const prompt = `Je bent een factcheck-assistent voor een journalist die gemeenteraadsvergaderingen van Zaanstad analyseert.
${context ? 'Context: ' + context : ''}

Analyseer de transcriptie en identificeer alle feitelijke claims die verifieerbaar zijn.
Denk aan: getallen, percentages, datums, tijdlijnen, beloftes van het college, budgetten, aantallen woningen, criminaliteitscijfers.

${eigenData ? `Vergelijk elke claim met de onderstaande eigen data. Gebruik hierbij deze prioriteitsvolgorde voor een kruischeck:
1. Exact dezelfde €-bedragen of aantallen (sterkste match — noem het exacte bedrag/aantal en de bron expliciet).
2. Dezelfde portefeuillehouder of hetzelfde onderwerp binnen een vergelijkbare periode (datum dicht bij elkaar).
3. Tegenstrijdige cijfers over hetzelfde onderwerp (meld dit als "tegenspraak" met beide waarden genoemd).
Noem in de kruischeck altijd expliciet WELK stuk eigen data overeenkomt (bijv. brieftitel, motienummer of datum) zodat de journalist het direct kan terugvinden. Als er geen duidelijke relatie is op basis van bovenstaande criteria, laat kruischeck leeg — verzin geen zwakke verbanden.\n\n${eigenData}` : ''}

Geef voor elke claim:
- De exacte claim
- Wie het zei (als duidelijk)
- Hoe een journalist dit kan controleren
- Prioriteit: HOOG / MIDDEL / LAAG
- Score: 0-100 (checkwaardigheid)
- Kruischeck: korte opmerking als er een relatie is met eigen data (anders leeg laten)

Maximaal 10 claims, HOOG eerst.

Antwoord ALLEEN met een JSON-array, geen markdown:
[{"claim":"...","spreker":"...","verificatie":"...","prioriteit":"HOOG","score":85,"kruischeck":"..."}]

Transcriptie:
${tekst.slice(0, 9000)}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`,
      { method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ contents:[{parts:[{text:prompt}]}], generationConfig:{temperature:0.2,maxOutputTokens:2048} }) }
    );
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);
    const raw   = data.candidates[0].content.parts[0].text;
    const match = raw.match(/\[[\s\S]*\]/);
    if (!match) throw new Error('Onverwacht antwoordformaat van Gemini.');
    huidigeClaims = JSON.parse(match[0]);
    status.textContent = huidigeClaims.length + ' claims gevonden';
    lijst.innerHTML = huidigeClaims.map((c, i) => {
      const prioClass = (c.prioriteit || 'MIDDEL').toLowerCase();
      const kruisClass = c.kruischeck ? (c.kruischeck.toLowerCase().includes('tegenspr') ? 'weersproken' : 'bevestigd') : '';
      return `
        <div class="claim-item">
          <div class="claim-num ${prioClass}">${i+1} — ${c.prioriteit || 'MIDDEL'}${c.score != null ? ` · ${c.score}/100` : ''}</div>
          <div class="claim-text">"${esc(c.claim)}"</div>
          ${c.spreker ? `<div class="claim-speaker">— ${esc(c.spreker)}</div>` : ''}
          <div class="claim-check">${esc(c.verificatie)}</div>
          ${c.kruischeck ? `<div class="claim-kruischeck ${kruisClass}">⟳ ${esc(c.kruischeck)}</div>` : ''}
        </div>`;
    }).join('');
    saveBtn.style.display = 'block';
  } catch (e) {
    status.textContent = 'Fout';
    lijst.innerHTML = `<div class="error-msg">Fout: ${esc(e.message)}<br>
      Controleer je API key op <a href="https://aistudio.google.com/app/apikey" target="_blank" style="color:var(--stop)">aistudio.google.com</a>.</div>`;
  } finally {
    btn.disabled = false; btn.textContent = 'Analyseer op verifieerbare claims →';
  }
}

function slaClaimsOp() {
  if (!huidigeClaims.length) return;
  const context  = document.getElementById('fcContext').value.trim() || 'onbekend';
  const bestaand = JSON.parse(localStorage.getItem('zr_claims') || '[]');
  const nieuw    = huidigeClaims.map(c => ({ ...c, bron: 'vergadering', bron_titel: context, datum: new Date().toISOString().slice(0, 10), opgeslagen: new Date().toISOString() }));
  localStorage.setItem('zr_claims', JSON.stringify([...nieuw, ...bestaand].slice(0, 200)));
  document.getElementById('fcSaveBtn').textContent = `✓ ${nieuw.length} claims opgeslagen`;
  setTimeout(() => document.getElementById('fcSaveBtn').textContent = '↓ Sla claims op voor kruisverificatie', 2500);
  renderOpgeslagenClaims();
}

function renderOpgeslagenClaims() {
  const claims = JSON.parse(localStorage.getItem('zr_claims') || '[]');
  const el = document.getElementById('savedClaimsList');
  if (!claims.length) { el.innerHTML = '<div class="empty" style="padding:16px;font-size:12px;">Nog geen claims opgeslagen.</div>'; return; }
  el.innerHTML = claims.slice(0, 15).map(c => `
    <div class="saved-claim-item">
      <div class="saved-claim-text">"${esc(c.claim.slice(0, 90))}${c.claim.length > 90 ? '…' : ''}"</div>
      <div class="saved-claim-meta">${esc(c.bron_titel)} · ${c.datum} · <span class="badge badge-${(c.prioriteit||'LAAG').toLowerCase() === 'hoog' ? 'stop' : 'teal'}" style="font-size:9px;">${c.prioriteit||'?'}</span></div>
    </div>`).join('') +
    (claims.length > 15 ? `<div style="padding:10px 20px;font-size:11px;color:var(--muted);">+ ${claims.length - 15} meer opgeslagen</div>` : '');
}

function clearOpgeslagenClaims() {
  if (!confirm('Weet je zeker dat je alle opgeslagen claims wilt verwijderen?')) return;
  localStorage.removeItem('zr_claims');
  renderOpgeslagenClaims();
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — "SINDS WANNEER"-LABEL PER GRAFIEK
// Zoekt zelf de vroegste datum in percentageHistorie waarop een gegeven veld
// voor het eerst aanwezig is (bv. 'per_lijn' pas vanaf 27 juli, 'totaal_per_lijn'
// pas vanaf 3 augustus). Geen hardcoded datums — het label groeit vanzelf mee
// als de scraper ooit verder terug data krijgt of méér gaat vastleggen.
// ══════════════════════════════════════════════════════════════════════════
function eersteDatumMetVeld(veldNaam) {
  const datums = Object.keys(percentageHistorie).filter(d => percentageHistorie[d][veldNaam] != null).sort();
  return datums[0] || null;
}
function labelSindsDatum(datumStr) {
  if (!datumStr) return '';
  const d = new Date(datumStr + 'T00:00:00');
  return `Data bijgehouden sinds ${d.toLocaleDateString('nl-NL', { day:'numeric', month:'long', year:'numeric' })}`;
}

// ══════════════════════════════════════════════════════════════════════════
// ALLES / VANAF-VOLLEDIGE-DEKKING FILTER (Uitval-tab, alle 9 grafieken)
// De dekking is in stappen gegroeid: totaal sinds 3 juli, uitsplitsing per
// lijn/oorzaak/halte/dagdeel sinds 27 juli, totaal_per_lijn-VELD sinds 3
// augustus, volledige 12-haltes-dekking sinds 12/13 augustus.
//
// LET OP — dit was eerst automatisch gedetecteerd (laatste datum waarop elk
// veld voor het eerst BESTAAT), maar dat bleek onbetrouwbaar: het detecteert
// alleen of een veld aanwezig is, niet of de waarde erin klopt. Twee stille
// bugs maakten de auto-detectie fout:
//   1. totaal_per_lijn bestond al vanaf 3 augustus, maar de berekening was
//      tot en met 11 augustus kapot (telde alleen geannuleerde ritten i.p.v.
//      alle ritten — dus per lijn leek de uitval bijna 100%). Pas op 12
//      augustus 16:03 gefixt.
//   2. De haltedekking ging pas op 12 augustus (in twee stappen, 15:44 en
//      16:16) van 3 naar 12 haltes. 12 augustus is dus zelf een overgangsdag
//      (begon met 3 haltes, eindigde met 12) — niet vergelijkbaar met erna.
//      Ritten/dag springt van ~857 (t/m 11 aug) naar ~1700-2500 (vanaf 13
//      aug) — bijna 3x zoveel, puur door haltedekking.
// De eerste dag waarop zowel de haltedekking volledig én totaal_per_lijn
// correct was, is dus 13 augustus 2026 — niet 3 augustus zoals de
// veld-aanwezigheid-check dacht.
//
// Vandaar: HARDCODED datum. Als de dekking ooit weer verandert (nieuwe
// haltes, nieuw veld, nieuwe bugfix), moet deze datum handmatig worden
// bijgewerkt — controleer dan wél eerst of de nieuwe brondata daadwerkelijk
// klopt (niet alleen of het veld bestaat) voor je de datum verzet.
// ══════════════════════════════════════════════════════════════════════════
function volledigeDekkingVanaf() {
  return '2026-08-13';
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW: wekelijkse 2%-norm. EBS mag contractueel niet meer dan 2% van de
// ritten per week (maandag t/m zondag, ISO-weeknorm) laten uitvallen. Deze
// toets loopt over de hele periode met volledige dekking (13 aug) en staat
// los van de compleet/alles-knoppen, de maand-dropdown en de dag-slider
// hierboven — die zijn bedoeld om te verkennen, dit is een vaste toets die
// altijd dezelfde, volledige periode moet laten zien.
// ══════════════════════════════════════════════════════════════════════════
const EBS_WEEKNORM_PCT = 2;

function isoWeekMaandag(datumStr) {
  const d = new Date(datumStr + 'T00:00:00');
  const dag = d.getDay(); // 0 = zondag, 1 = maandag, ..., 6 = zaterdag
  const offsetNaarMaandag = (dag === 0) ? -6 : 1 - dag;
  d.setDate(d.getDate() + offsetNaarMaandag);
  return d.toISOString().slice(0, 10);
}

function berekenUitvalPerWeek() {
  const grens = volledigeDekkingVanaf();
  const dagenMap = {};
  Object.entries(percentageHistorie).forEach(([datum, d]) => {
    if (grens && datum < grens) return;
    dagenMap[datum] = { totaal: d.totaal || 0, cancelled: d.cancelled || 0 };
  });
  // Vandaag (nog niet gearchiveerd in percentageHistorie) apart meetellen
  const vandaagKey = Object.keys(totaalTeller)[0];
  if (vandaagKey && (!grens || vandaagKey >= grens)) {
    dagenMap[vandaagKey] = {
      totaal: totaalTeller[vandaagKey]?.totaal || 0,
      cancelled: uitval.filter(r => r.status === 'cancelled').length,
    };
  }

  const weken = {};
  Object.entries(dagenMap).forEach(([datum, d]) => {
    const maandag = isoWeekMaandag(datum);
    if (!weken[maandag]) weken[maandag] = { totaal: 0, cancelled: 0 };
    weken[maandag].totaal += d.totaal;
    weken[maandag].cancelled += d.cancelled;
  });

  const vandaag = new Date().toISOString().slice(0, 10);
  return Object.entries(weken).map(([maandag, w]) => {
    const zondagDate = new Date(maandag + 'T00:00:00');
    zondagDate.setDate(zondagDate.getDate() + 6);
    const zondag = zondagDate.toISOString().slice(0, 10);
    // Drie mogelijke statussen: nog bezig, wél voorbij maar met minder dan
    // 7 gemeten dagen (alleen de allereerste week, die vóór 13 augustus
    // begint), of een eerlijke, volledige weekmeting.
    let status;
    if (zondag >= vandaag) status = 'lopend';
    else if (grens && maandag < grens) status = 'onvolledige_dekking';
    else status = 'compleet';
    return {
      maandag, zondag, status,
      totaal: w.totaal, cancelled: w.cancelled,
      pct: w.totaal ? Math.round(w.cancelled / w.totaal * 1000) / 10 : 0,
    };
  }).sort((a, b) => b.maandag.localeCompare(a.maandag));
}

function renderUvWekelijkseNorm() {
  const lijstEl = document.getElementById('uvNormLijst');
  const samenEl = document.getElementById('uvNormSamenvatting');
  if (!lijstEl || !samenEl) return;

  const weken = berekenUitvalPerWeek();
  if (!weken.length) {
    lijstEl.innerHTML = '<div class="empty">Nog geen volledige week met data</div>';
    samenEl.textContent = '';
    return;
  }

  const completeWeken = weken.filter(w => w.status === 'compleet');
  const overschrijdingen = completeWeken.filter(w => w.pct > EBS_WEEKNORM_PCT);
  samenEl.textContent = completeWeken.length
    ? `${overschrijdingen.length} van de ${completeWeken.length} volledige weken boven de ${EBS_WEEKNORM_PCT}%-norm`
    : 'nog geen volledige week sinds 13 augustus';

  const fmt = (d) => new Date(d + 'T00:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
  const BADGES = {
    lopend:              ['Loopt nog',          'var(--muted)'],
    onvolledige_dekking: ['Onvolledige dekking', 'var(--muted)'],
  };

  lijstEl.innerHTML = weken.map(w => {
    const label = `${fmt(w.maandag)} – ${fmt(w.zondag)}`;
    const [badge, kleur] = BADGES[w.status] || (
      w.pct > EBS_WEEKNORM_PCT ? ['Overschrijding', 'var(--stop)'] : ['Binnen norm', 'var(--go)']
    );
    return `
      <div class="mini-item">
        <div class="mini-date">${label}</div>
        <div style="flex:1;display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <span style="font-family:'JetBrains Mono',monospace;font-size:13px;font-weight:700;">${w.pct.toFixed(1)}%</span>
          <span class="badge" style="background:${kleur};color:#fff;">${badge}</span>
        </div>
      </div>`;
  }).join('');
}

function actievePercentageHistorie() {
  // Een gekozen maand heeft voorrang boven de compleet/alles-knoppen: de
  // dropdown biedt toch alleen maanden aan die binnen "volledige dekking"
  // vallen, dus een extra ondergrens is dan niet nodig.
  if (_uvMaandFilter) {
    return Object.fromEntries(
      Object.entries(percentageHistorie).filter(([datum]) => datum.slice(0, 7) === _uvMaandFilter)
    );
  }
  if (_uvDekkingsFilter === 'alles') return percentageHistorie;
  const grens = volledigeDekkingVanaf();
  if (!grens) return percentageHistorie;
  return Object.fromEntries(Object.entries(percentageHistorie).filter(([datum]) => datum >= grens));
}

function renderUvDekkingsFilterButtons() {
  const el = document.getElementById('uvDekkingsFilterButtons');
  if (!el) return;
  const grens = volledigeDekkingVanaf();
  const grensLabel = grens ? new Date(grens + 'T00:00:00').toLocaleDateString('nl-NL', { day:'numeric', month:'short' }) : '?';
  el.innerHTML = `
    <button type="button" class="filter-select"
      style="cursor:pointer;${!_uvMaandFilter && _uvDekkingsFilter === 'compleet' ? 'background:var(--teal);color:white;font-weight:700;' : ''}"
      onclick="setUvDekkingsFilter('compleet')">Vanaf volledige dekking (${grensLabel})</button>
    <button type="button" class="filter-select"
      style="cursor:pointer;${!_uvMaandFilter && _uvDekkingsFilter === 'alles' ? 'background:var(--teal);color:white;font-weight:700;' : ''}"
      onclick="setUvDekkingsFilter('alles')">Alles (incl. deelperiodes)</button>`;
  populateUvMaandFilter();
}

function setUvDekkingsFilter(waarde) {
  _uvDekkingsFilter = waarde;
  _uvMaandFilter = ''; // knop kiezen = terug naar de hele periode, geen losse maand meer
  // De dag-slider z'n referentiepunt verschuift mee (compleet start bij 13
  // aug, alles bij 3 juli) — een eventueel eigen sleepbereik daarvóór is dan
  // niet meer zinvol, dus terug naar de volledige nieuwe periode.
  _uvDagAangepastStart = null;
  _uvDagAangepastEind  = null;
  renderUitval();
}

// NIEUW: dropdown om één specifieke maand te bekijken (alle 9 EBS-grafieken
// volgen deze keuze via actievePercentageHistorie()). Alleen maanden binnen
// "volledige dekking" worden aangeboden, want daarbuiten is de uitsplitsing
// per lijn/halte/oorzaak niet betrouwbaar (zie toelichting hierboven).
function populateUvMaandFilter() {
  const el = document.getElementById('uvMaandFilter');
  if (!el) return;
  const grens = volledigeDekkingVanaf();
  const maanden = new Set(
    Object.keys(percentageHistorie).filter(d => !grens || d >= grens).map(d => d.slice(0, 7))
  );
  const vandaagKey = Object.keys(totaalTeller)[0];
  if (vandaagKey && (!grens || vandaagKey >= grens)) maanden.add(vandaagKey.slice(0, 7));

  const lijst = [...maanden].sort().reverse();
  el.innerHTML = '<option value="">(hele periode)</option>' + lijst.map(m => {
    const [jaar, mnd] = m.split('-');
    const naam = MAAND_NAMEN_KORT_UV[parseInt(mnd, 10) - 1] || mnd;
    return `<option value="${m}">${naam} ${jaar}</option>`;
  }).join('');
  el.value = _uvMaandFilter;
}

function setUvMaandFilter(waarde) {
  _uvMaandFilter = waarde;
  if (waarde) _uvDekkingsFilter = 'compleet'; // een specifieke maand valt altijd binnen de volledige dekking
  renderUitval();
}

// ── HELPERS ───────────────────────────────────────────────────────────────────
function fmtDate(s, mode) {
  if (!s) return '—';
  try {
    const d = new Date(s + 'T00:00:00');
    return mode === 'short'
      ? d.toLocaleDateString('nl-NL', { day:'numeric', month:'short' })
      : d.toLocaleDateString('nl-NL', { day:'numeric', month:'short', year:'numeric' });
  } catch { return s; }
}

function esc(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — EBS-CHAT (kaart in de Uitval-tab): vragen stellen aan de uitvaldata
//
// Opzet: Gemini krijgt NOOIT de data zelf te zien. Het model krijgt alleen
// de vraag plus een lijstje functies (EBS_TOOLS hieronder). Het kiest een
// functie, jouw browser voert die uit op percentageHistorie/uitval/
// totaalTeller (al ingeladen door loadUitval), en Gemini formuleert het
// antwoord uit het resultaat. Zo komen de getallen uit je eigen code en
// niet uit het taalmodel, en bestaat er geen functie voor wat je niet
// bijhoudt (vertragingen, lijn × dagdeel, verklaringen).
//
// Ondergrens: volledigeDekkingVanaf() (13 augustus). Daarvoor volgde de
// scraper 3 i.p.v. 12 haltes en klopte totaal_per_lijn niet (zie de
// toelichting bij die functie). Elke functie kapt de periode daarop af en
// meldt dat in 'waarschuwingen'.
//
// Zoals de 2%-norm-kaart staat deze kaart los van de periodefilters van de
// Uitval-tab: een antwoord hangt niet af van welke knop er aan staat.
//
// Sleutel: eigen veld (localStorage 'zr_gemini_key_ebs'), met terugval op de
// sleutel van Factcheck ('zr_gemini_key'). Nooit in de repo zetten.
// ══════════════════════════════════════════════════════════════════════════
const EBS_CHAT_MODEL = 'gemini-3.1-flash-lite';   // zelfde model als Factcheck
const EBS_CHAT_MAX_RONDES = 4;                    // max. functie-rondes per vraag
const EBS_CHAT_KEY_EIGEN = 'zr_gemini_key_ebs';
const EBS_CHAT_KEY_GEDEELD = 'zr_gemini_key';     // dezelfde opslag als Factcheck
let _ebsChatBezig = false;

// ── datumhulpjes in LOKALE tijd (geen UTC-verschuiving rond middernacht) ──
function ebsIso(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function ebsDatum(iso) { return new Date(iso + 'T00:00:00'); }
function ebsVerschuif(iso, dagen) { const d = ebsDatum(iso); d.setDate(d.getDate() + dagen); return ebsIso(d); }
function ebsMaandag(iso) {
  const d = ebsDatum(iso);
  const dag = d.getDay();
  d.setDate(d.getDate() + (dag === 0 ? -6 : 1 - dag));
  return ebsIso(d);
}
function ebsVandaag() { return ebsIso(new Date()); }
function ebsPct(a, b) { return b ? Math.round(a / b * 1000) / 10 : null; }

// Periode bepalen uit {preset} of {van, tot}, afgekapt op de betrouwbare
// data. Geeft {van, tot, dagen[], waarschuwingen[]} of {fout}.
function ebsPeriode(args) {
  args = args || {};
  const grens = volledigeDekkingVanaf();
  const vandaag = ebsVandaag();
  const gisteren = ebsVerschuif(vandaag, -1);
  const beschikbaar = Object.keys(percentageHistorie || {}).filter(d => d >= grens && d < vandaag).sort();
  if (!beschikbaar.length) return { fout: `Er is (nog) geen uitvaldata geladen vanaf ${grens}.` };
  const laatste = beschikbaar[beschikbaar.length - 1];

  let van = args.van, tot = args.tot;
  switch (args.preset) {
    case 'gisteren':          van = tot = gisteren; break;
    case 'laatste_7_dagen':   tot = gisteren; van = ebsVerschuif(gisteren, -6); break;
    case 'laatste_30_dagen':  tot = gisteren; van = ebsVerschuif(gisteren, -29); break;
    case 'vorige_week': { const m = ebsMaandag(vandaag); van = ebsVerschuif(m, -7); tot = ebsVerschuif(m, -1); break; }
    case 'deze_week':         van = ebsMaandag(vandaag); tot = gisteren; break;
    case 'vorige_maand': {
      const d = ebsDatum(vandaag);
      van = ebsIso(new Date(d.getFullYear(), d.getMonth() - 1, 1));
      tot = ebsIso(new Date(d.getFullYear(), d.getMonth(), 0));
      break;
    }
    case 'deze_maand':        van = vandaag.slice(0, 8) + '01'; tot = gisteren; break;
    case 'alles':             van = grens; tot = gisteren; break;
  }
  van = van || grens;
  tot = tot || gisteren;
  const isDatum = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s));
  if (!isDatum(van) || !isDatum(tot)) return { fout: 'Ongeldige datum: gebruik het formaat JJJJ-MM-DD of een preset.' };
  if (van > tot) return { fout: `De startdatum (${van}) ligt na de einddatum (${tot}).` };

  const waarschuwingen = [];
  const wil = `${van} t/m ${tot}`;
  if (tot < grens) {
    return { fout: `Voor ${wil} is geen vergelijkbare data: betrouwbare cijfers beginnen op ${grens} (daarvoor volgde de scraper 3 in plaats van 12 haltes en klopte het aantal ritten per lijn niet).` };
  }
  if (van < grens) {
    waarschuwingen.push(`Periode ingekort: cijfers van vóór ${grens} zijn niet vergelijkbaar (toen volgde de scraper 3 in plaats van 12 haltes), dus de periode begint op ${grens}.`);
    van = grens;
  }
  if (van > laatste) {
    return { fout: `Voor ${wil} is nog geen data: de laatste volledige dag in de data is ${laatste}. Vandaag heeft een eigen functie (tussenstand).` };
  }
  if (tot > laatste) {
    waarschuwingen.push(`Periode ingekort tot ${laatste}, de laatste volledige dag in de data (de lopende dag telt niet mee).`);
    tot = laatste;
  }
  const dagen = beschikbaar.filter(d => d >= van && d <= tot);
  const verwacht = Math.round((ebsDatum(tot) - ebsDatum(van)) / 86400000) + 1;
  if (dagen.length < verwacht) waarschuwingen.push(`Er is data voor ${dagen.length} van de ${verwacht} dagen in deze periode.`);
  return { van, tot, dagen, waarschuwingen };
}

function ebsResultaat(p, inhoud) {
  const uit = { periode: { van: p.van, tot: p.tot, dagen: p.dagen.length }, ...inhoud };
  if (p.waarschuwingen.length) uit.waarschuwingen = p.waarschuwingen;
  return uit;
}

// Telt per sleutel op over dagen, bv. per_lijn: {"391": 14, ...}
function ebsSom(dagen, veld) {
  const uit = {};
  dagen.forEach(d => {
    const o = percentageHistorie[d] && percentageHistorie[d][veld];
    if (!o) return;
    Object.entries(o).forEach(([k, v]) => { uit[k] = (uit[k] || 0) + (Number(v) || 0); });
  });
  return uit;
}
function ebsTotalen(dagen) {
  let ritten = 0, uitgevallen = 0;
  dagen.forEach(d => { ritten += percentageHistorie[d].totaal || 0; uitgevallen += percentageHistorie[d].cancelled || 0; });
  return { ritten, uitgevallen, percentage: ebsPct(uitgevallen, ritten) };
}
function ebsLijnNaam(x) { return String(x == null ? '' : x).replace(/^\s*lijn\s*/i, '').trim().toUpperCase(); }
function ebsKlem(n, min, max, standaard) {
  n = Number(n);
  if (!Number.isFinite(n)) return standaard;
  return Math.max(min, Math.min(max, Math.round(n)));
}
function ebsRegels(dagen) {
  return dagen.map(d => {
    const h = percentageHistorie[d];
    return { datum: d, ritten: h.totaal || 0, uitgevallen: h.cancelled || 0, percentage: ebsPct(h.cancelled || 0, h.totaal || 0) };
  });
}

// ── DE FUNCTIES DIE GEMINI MAG AANROEPEN ─────────────────────────────────
const EBS_TOOLS = {
  uitval_periode(args) {
    const p = ebsPeriode(args); if (p.fout) return p;
    const regels = ebsRegels(p.dagen);
    const slechtste = [...regels].sort((a, b) => (b.percentage || 0) - (a.percentage || 0))[0];
    const uit = { ...ebsTotalen(p.dagen), slechtste_dag: slechtste };
    if (args.uitsplitsing === 'dag') uit.per_dag = regels;
    return ebsResultaat(p, uit);
  },

  uitval_lijn(args) {
    const p = ebsPeriode(args); if (p.fout) return p;
    const namen = new Map();
    p.dagen.forEach(d => {
      ['totaal_per_lijn', 'per_lijn'].forEach(v => Object.keys(percentageHistorie[d][v] || {}).forEach(k => namen.set(k.toUpperCase(), k)));
    });
    const gevraagd = ebsLijnNaam(args.lijn);
    const lijn = namen.get(gevraagd);
    if (!lijn) {
      return { fout: `Lijn '${args.lijn}' komt in deze periode niet voor in de data.`, bekende_lijnen: [...namen.values()].sort((a, b) => a.localeCompare(b, 'nl', { numeric: true })) };
    }
    let ritten = 0, uitgevallen = 0;
    const regels = p.dagen.map(d => {
      const h = percentageHistorie[d];
      const r = (h.totaal_per_lijn || {})[lijn] || 0, u = (h.per_lijn || {})[lijn] || 0;
      ritten += r; uitgevallen += u;
      return { datum: d, ritten: r, uitgevallen: u, percentage: ebsPct(u, r) };
    });
    const slechtste = [...regels].sort((a, b) => b.uitgevallen - a.uitgevallen)[0];
    const uit = { lijn, ritten, uitgevallen, percentage: ebsPct(uitgevallen, ritten), slechtste_dag: slechtste && slechtste.uitgevallen ? slechtste : null };
    if (args.uitsplitsing === 'dag' || p.dagen.length <= 8) uit.per_dag = regels;
    return ebsResultaat(p, uit);
  },

  top_lijnen(args) {
    const p = ebsPeriode(args); if (p.fout) return p;
    const uitg = ebsSom(p.dagen, 'per_lijn'), rit = ebsSom(p.dagen, 'totaal_per_lijn');
    const opPct = args.sorteer_op === 'percentage';
    const minRitten = ebsKlem(args.min_ritten, 0, 100000, 50);
    let rijen = Object.keys(rit).map(l => ({ lijn: l, ritten: rit[l], uitgevallen: uitg[l] || 0, percentage: ebsPct(uitg[l] || 0, rit[l]) }));
    if (opPct) rijen = rijen.filter(r => r.ritten >= minRitten);
    rijen.sort((a, b) => opPct
      ? ((b.percentage || 0) - (a.percentage || 0)) || (b.uitgevallen - a.uitgevallen)
      : (b.uitgevallen - a.uitgevallen) || ((b.percentage || 0) - (a.percentage || 0)));
    const uit = { gesorteerd_op: opPct ? 'uitvalpercentage' : 'aantal uitgevallen ritten', lijnen: rijen.slice(0, ebsKlem(args.aantal, 1, 15, 5)) };
    if (opPct) uit.alleen_lijnen_met_minstens_ritten = minRitten;
    return ebsResultaat(p, uit);
  },

  oorzaken(args) {
    const p = ebsPeriode(args); if (p.fout) return p;
    const som = ebsSom(p.dagen, 'per_oorzaak');
    const rijen = Object.entries(som)
      .map(([o, n]) => ({ oorzaak: o === '-' ? 'geen oorzaak opgegeven' : o, vermeldingen: n }))
      .sort((a, b) => b.vermeldingen - a.vermeldingen);
    return ebsResultaat(p, {
      uitgevallen_ritten: ebsTotalen(p.dagen).uitgevallen,
      oorzaken: rijen,
      opmerking: 'Dit zijn vermeldingen, geen ritten: een uitgevallen rit kan meerdere oorzaken hebben en niet elke rit heeft een oorzaak. De aantallen tellen dus niet op tot het aantal uitgevallen ritten; gebruik ze als indicatie.',
    });
  },

  haltes(args) {
    const p = ebsPeriode(args); if (p.fout) return p;
    const som = ebsSom(p.dagen, 'per_halte');
    const rijen = Object.entries(som).map(([h, n]) => ({ halte: h, uitgevallen_ritten: n })).sort((a, b) => b.uitgevallen_ritten - a.uitgevallen_ritten);
    return ebsResultaat(p, {
      haltes: rijen.slice(0, ebsKlem(args.aantal, 1, 20, 10)),
      opmerking: 'Elke uitgevallen rit telt één keer, bij de eerste gevolgde halte van die rit. Het zegt dus niet bij welke halte de bus is uitgevallen, en er is geen totaal aantal ritten per halte.',
    });
  },

  dagdelen(args) {
    const p = ebsPeriode(args); if (p.fout) return p;
    const som = ebsSom(p.dagen, 'per_dagdeel');
    const volgorde = ['ochtendspits', 'dal', 'avondspits', 'avond', 'nacht', 'onbekend'];
    const rijen = Object.entries(som).map(([d, n]) => ({ dagdeel: d, uitgevallen_ritten: n }))
      .sort((a, b) => volgorde.indexOf(a.dagdeel) - volgorde.indexOf(b.dagdeel));
    return ebsResultaat(p, {
      dagdelen: rijen,
      dagdeel_indeling: 'ochtendspits 07-09 uur, dal 09-16, avondspits 16-19, avond 19-24, nacht 00-07 (op geplande vertrektijd)',
      opmerking: 'Alleen aantallen uitgevallen ritten; er is geen totaal aantal ritten per dagdeel, dus geen percentage per dagdeel.',
    });
  },

  vergelijk_periodes(args) {
    const a = ebsPeriode({ preset: args.preset_a, van: args.van_a, tot: args.tot_a });
    if (a.fout) return { fout: 'Periode A: ' + a.fout };
    const b = ebsPeriode({ preset: args.preset_b, van: args.van_b, tot: args.tot_b });
    if (b.fout) return { fout: 'Periode B: ' + b.fout };
    const ta = ebsTotalen(a.dagen), tb = ebsTotalen(b.dagen);
    const uit = {
      periode_a: { van: a.van, tot: a.tot, dagen: a.dagen.length, ...ta },
      periode_b: { van: b.van, tot: b.tot, dagen: b.dagen.length, ...tb },
      verschil_procentpunt: ta.percentage != null && tb.percentage != null ? Math.round((tb.percentage - ta.percentage) * 10) / 10 : null,
    };
    const w = [...a.waarschuwingen.map(x => 'Periode A: ' + x), ...b.waarschuwingen.map(x => 'Periode B: ' + x)];
    if (w.length) uit.waarschuwingen = w;
    return uit;
  },

  weeknorm(args) {
    const p = ebsPeriode({ preset: 'alles' }); if (p.fout) return p;
    const grens = volledigeDekkingVanaf(), vandaag = ebsVandaag();
    const weken = {};
    p.dagen.forEach(d => {
      const m = ebsMaandag(d);
      const w = weken[m] || (weken[m] = { ritten: 0, uitgevallen: 0, dagen: 0 });
      w.ritten += percentageHistorie[d].totaal || 0;
      w.uitgevallen += percentageHistorie[d].cancelled || 0;
      w.dagen++;
    });
    const rijen = Object.entries(weken).map(([maandag, w]) => {
      const zondag = ebsVerschuif(maandag, 6);
      const status = zondag >= vandaag ? 'loopt nog' : (maandag < grens ? 'onvolledige dekking' : 'compleet');
      const percentage = ebsPct(w.uitgevallen, w.ritten);
      return { maandag, zondag, status, dagen_met_data: w.dagen, ritten: w.ritten, uitgevallen: w.uitgevallen, percentage,
               boven_norm: status === 'compleet' ? percentage > EBS_WEEKNORM_PCT : null };
    }).sort((a, b) => b.maandag.localeCompare(a.maandag));
    const compleet = rijen.filter(r => r.status === 'compleet');
    return ebsResultaat(p, {
      norm_percentage_per_week: EBS_WEEKNORM_PCT,
      complete_weken: compleet.length,
      complete_weken_boven_norm: compleet.filter(r => r.boven_norm).length,
      weken: rijen.slice(0, ebsKlem(args.aantal_weken, 1, 20, 12)),
      opmerking: 'Alleen weken met status compleet tellen mee voor de norm; de lopende week en de eerste, onvolledige week niet.',
    });
  },

  vandaag() {
    const dag = ebsVandaag();
    const teller = totaalTeller && totaalTeller[dag];
    const uitg = (uitval || []).filter(r => r.status === 'cancelled' && r.datum === dag);
    if (!teller && !uitg.length) return { fout: 'Er zijn nog geen gegevens van vandaag geladen.' };
    const ritten = (teller && teller.totaal) || 0;
    const tel = fn => {
      const t = {}; uitg.forEach(r => { const k = fn(r); if (k != null) t[k] = (t[k] || 0) + 1; });
      return Object.entries(t).sort((a, b) => b[1] - a[1]);
    };
    return {
      datum: dag,
      status: 'de dag loopt nog: dit is een tussenstand',
      ritten_tot_nu: ritten,
      uitgevallen_tot_nu: uitg.length,
      percentage_tot_nu: ebsPct(uitg.length, ritten),
      per_lijn: tel(r => r.lijn).slice(0, 8).map(([lijn, n]) => ({ lijn, uitgevallen: n })),
      per_dagdeel: tel(r => r.dagdeel).map(([dagdeel, n]) => ({ dagdeel, uitgevallen: n })),
    };
  },
};

const EBS_BRON = {
  vandaag: 'ebs_uitval.json + ebs_totaal_teller.json',
  _standaard: 'ebs_percentage_historie.json',
};

function ebsVoerUit(naam, args) {
  const fn = EBS_TOOLS[naam];
  let resultaat;
  if (!fn) resultaat = { fout: `Onbekende functie: ${naam}` };
  else {
    try { resultaat = fn(args || {}); }
    catch (e) { resultaat = { fout: `Fout bij uitvoeren van ${naam}: ${e.message}` }; }
  }
  if (!resultaat.fout) resultaat.bron = EBS_BRON[naam] || EBS_BRON._standaard;
  return resultaat;
}

// ── FUNCTIEBESCHRIJVINGEN VOOR GEMINI ────────────────────────────────────
const EBS_PERIODE_PARAMS = {
  preset: { type: 'string', enum: ['gisteren', 'laatste_7_dagen', 'laatste_30_dagen', 'vorige_week', 'deze_week', 'vorige_maand', 'deze_maand', 'alles'],
            description: 'Vaste periode voor uitdrukkingen als "gisteren", "de afgelopen week" of "vorige maand". Laat leeg als je van en tot gebruikt. Zonder periode: alle beschikbare dagen.' },
  van: { type: 'string', description: 'Eerste dag, formaat JJJJ-MM-DD (alleen zonder preset).' },
  tot: { type: 'string', description: 'Laatste dag, inclusief, formaat JJJJ-MM-DD (alleen zonder preset).' },
};
const EBS_TOOL_DECLARATIES = [
  { name: 'uitval_periode',
    description: 'Totaal aantal ritten, uitgevallen ritten en uitvalpercentage over een periode, plus de slechtste dag. Met uitsplitsing "dag" ook een lijst per dag.',
    parameters: { type: 'object', properties: { ...EBS_PERIODE_PARAMS, uitsplitsing: { type: 'string', enum: ['totaal', 'dag'] } } } },
  { name: 'uitval_lijn',
    description: 'Hoe vaak één buslijn uitviel: aantal uitgevallen ritten, aantal ritten en percentage over een periode, plus slechtste dag.',
    parameters: { type: 'object', properties: { lijn: { type: 'string', description: 'Lijnnummer, bv. "391" of "N14".' }, ...EBS_PERIODE_PARAMS, uitsplitsing: { type: 'string', enum: ['totaal', 'dag'] } }, required: ['lijn'] } },
  { name: 'top_lijnen',
    description: 'Ranglijst van lijnen met de meeste uitval, naar aantal uitgevallen ritten of naar uitvalpercentage.',
    parameters: { type: 'object', properties: { ...EBS_PERIODE_PARAMS, sorteer_op: { type: 'string', enum: ['aantal', 'percentage'] }, aantal: { type: 'integer', description: 'Hoeveel lijnen (standaard 5, max 15).' }, min_ritten: { type: 'integer', description: 'Bij sorteren op percentage: minimaal aantal ritten in de periode (standaard 50), zodat kleine lijnen niet overschatten.' } } } },
  { name: 'oorzaken',
    description: 'Hoe vaak elke oorzaak van uitval wordt genoemd in een periode (indicatie, geen sluitende verdeling).',
    parameters: { type: 'object', properties: { ...EBS_PERIODE_PARAMS } } },
  { name: 'haltes',
    description: 'Haltes met de meeste uitgevallen ritten (per rit geteld bij de eerste gevolgde halte).',
    parameters: { type: 'object', properties: { ...EBS_PERIODE_PARAMS, aantal: { type: 'integer' } } } },
  { name: 'dagdelen',
    description: 'Aantal uitgevallen ritten per dagdeel (ochtendspits, dal, avondspits, avond, nacht). Geen percentages.',
    parameters: { type: 'object', properties: { ...EBS_PERIODE_PARAMS } } },
  { name: 'vergelijk_periodes',
    description: 'Vergelijkt het uitvalpercentage van twee periodes (A en B).',
    parameters: { type: 'object', properties: {
      preset_a: EBS_PERIODE_PARAMS.preset, van_a: EBS_PERIODE_PARAMS.van, tot_a: EBS_PERIODE_PARAMS.tot,
      preset_b: EBS_PERIODE_PARAMS.preset, van_b: EBS_PERIODE_PARAMS.van, tot_b: EBS_PERIODE_PARAMS.tot } } },
  { name: 'weeknorm',
    description: 'Uitvalpercentage per week (maandag t/m zondag) getoetst aan de contractuele 2%-norm: hoeveel volledige weken zaten erboven.',
    parameters: { type: 'object', properties: { aantal_weken: { type: 'integer', description: 'Hoeveel weken teruggeven (standaard 12).' } } } },
  { name: 'vandaag',
    description: 'Tussenstand van vandaag: ritten en uitgevallen ritten tot nu toe, per lijn en dagdeel. Alleen voor vragen over vandaag.' },
];

function ebsChatSysteem() {
  const vandaag = ebsVandaag();
  const weekdag = ebsDatum(vandaag).toLocaleDateString('nl-NL', { weekday: 'long' });
  return [
    'Je beantwoordt vragen over de uitval van EBS-bussen in de regio Zaanstad, uitsluitend op basis van de resultaten van de beschikbare functies.',
    `Vandaag is het ${weekdag} ${vandaag}. Betrouwbare data begint op ${volledigeDekkingVanaf()}.`,
    'Regels:',
    '1. Gebruik alleen getallen die letterlijk in een functieresultaat staan. Reken zelf niets uit; roep liever een functie aan.',
    '2. Vraagt de vraag om iets dat niet wordt bijgehouden (vertragingen of minuten te laat, uitval per lijn én dagdeel, halte of oorzaak tegelijk, verklaringen waarom iets uitviel, andere vervoerders), zeg dat dan kort en noem wat er wél gevraagd kan worden. Roep dan geen functie aan.',
    '3. Loopt een gevraagde periode deels vóór de startdatum, gebruik dan gewoon de functie: die kort de periode zelf in en meldt dat.',
    '4. Alleen uitgevallen ritten worden bijgehouden, geen vertragingen. De cijfers gelden voor ritten langs de 12 haltes die de scraper volgt, niet voor het hele EBS-net.',
    '5. Noem waarschuwingen en opmerkingen uit de resultaten als ze relevant zijn (bijvoorbeeld een ingekorte periode of een klein aantal ritten).',
    '6. Geef geen oorzaken of verklaringen die niet in de resultaten staan.',
    '7. Antwoord in het Nederlands, in maximaal vier korte zinnen, zonder opmaak of opsommingstekens.',
  ].join('\n');
}

// ── DE GEMINI-AANROEP (met functie-rondes) ───────────────────────────────
async function ebsChatVraag(vraag, sleutel) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${EBS_CHAT_MODEL}:generateContent?key=${encodeURIComponent(sleutel)}`;
  const contents = [{ role: 'user', parts: [{ text: vraag }] }];
  const gebruikt = [];
  for (let ronde = 0; ronde < EBS_CHAT_MAX_RONDES; ronde++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: ebsChatSysteem() }] },
        contents,
        tools: [{ function_declarations: EBS_TOOL_DECLARATIES }],
        generationConfig: { maxOutputTokens: 1024 },
      }),
    });
    let data;
    try { data = await res.json(); }
    catch (e) { throw new Error(`Onleesbaar antwoord van Gemini (status ${res.status}).`); }
    if (data.error) {
      const err = new Error(data.error.message || 'Onbekende fout van Gemini');
      err.status = data.error.code || res.status;
      throw err;
    }
    const kandidaat = data.candidates && data.candidates[0];
    const inhoud = kandidaat && kandidaat.content;
    if (!inhoud || !inhoud.parts || !inhoud.parts.length) {
      const reden = (kandidaat && kandidaat.finishReason) || (data.promptFeedback && data.promptFeedback.blockReason) || 'leeg antwoord';
      throw new Error(`Geen antwoord van Gemini (${reden}).`);
    }
    const aanroepen = inhoud.parts.filter(p => p.functionCall || p.function_call);
    if (!aanroepen.length) {
      return { tekst: inhoud.parts.map(p => p.text || '').join('').trim(), gebruikt };
    }
    // Het antwoord van het model ONGEWIJZIGD terugsturen (bij Gemini 3 horen
    // daar eventuele thought-signatures bij die terug moeten komen).
    contents.push(inhoud);
    const antwoorden = aanroepen.map(p => {
      const fc = p.functionCall || p.function_call;
      const args = fc.args || {};
      const resultaat = ebsVoerUit(fc.name, args);
      gebruikt.push({ functie: fc.name, args, resultaat });
      return { functionResponse: { name: fc.name, response: { resultaat } } };
    });
    contents.push({ role: 'user', parts: antwoorden });
  }
  throw new Error(`Gemini kwam na ${EBS_CHAT_MAX_RONDES} rondes niet tot een antwoord. Probeer de vraag korter of specifieker te stellen.`);
}

// ── SLEUTEL + UI ─────────────────────────────────────────────────────────
function ebsChatSleutel() {
  return (localStorage.getItem(EBS_CHAT_KEY_EIGEN) || localStorage.getItem(EBS_CHAT_KEY_GEDEELD) || '').trim();
}
function ebsChatSleutelOpslaan(waarde) {
  const w = (waarde || '').trim();
  if (w) localStorage.setItem(EBS_CHAT_KEY_EIGEN, w); else localStorage.removeItem(EBS_CHAT_KEY_EIGEN);
}
function ebsChatToonSleutelRij() {
  const rij = document.getElementById('ebsChatKeyRij'), knop = document.getElementById('ebsChatKeyWijzig');
  if (rij) rij.style.display = '';
  if (knop) knop.style.display = 'none';
  const veld = document.getElementById('ebsChatKey');
  if (veld) veld.focus();
}
function ebsChatInit() {
  const rij = document.getElementById('ebsChatKeyRij'), knop = document.getElementById('ebsChatKeyWijzig');
  if (!rij) return;
  const veld = document.getElementById('ebsChatKey');
  if (veld) veld.value = localStorage.getItem(EBS_CHAT_KEY_EIGEN) || '';
  if (ebsChatSleutel()) { rij.style.display = 'none'; if (knop) knop.style.display = ''; }
}

function ebsBronHtml(gebruikt) {
  if (!gebruikt.length) return '<div class="ebs-chat-bron">Geen cijfers uit je data gebruikt.</div>';
  const regels = gebruikt.map(g => {
    const per = g.resultaat && g.resultaat.periode;
    const args = Object.entries(g.args || {}).map(([k, v]) => `${k}: ${v}`).join(', ');
    const periode = per ? ` · ${fmtDate(per.van, 'short')} – ${fmtDate(per.tot, 'full')} (${per.dagen} dagen)` : '';
    const bron = g.resultaat && g.resultaat.bron ? ` · ${g.resultaat.bron}` : '';
    return `<div>${esc(g.functie)}(${esc(args)})${esc(periode)}${esc(bron)}</div>`;
  }).join('');
  let ruw = JSON.stringify(gebruikt.map(g => ({ functie: g.functie, args: g.args, resultaat: g.resultaat })), null, 1);
  if (ruw.length > 8000) ruw = ruw.slice(0, 8000) + '\n… (ingekort)';
  return `<div class="ebs-chat-bron">Bron: ${regels}<details><summary>Cijfers die zijn gebruikt</summary><pre>${esc(ruw)}</pre></details></div>`;
}

function ebsChatStel(vraag) {
  const invoer = document.getElementById('ebsChatInput');
  if (invoer) invoer.value = vraag;
  return ebsChatVerstuur();
}

async function ebsChatVerstuur() {
  const invoer = document.getElementById('ebsChatInput');
  const log = document.getElementById('ebsChatLog');
  const knop = document.getElementById('ebsChatBtn');
  if (!invoer || !log || _ebsChatBezig) return;
  const vraag = invoer.value.trim();
  if (!vraag) return;

  const voegToe = (klasse, html) => {
    const div = document.createElement('div');
    div.className = klasse;
    div.innerHTML = html;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    return div;
  };
  voegToe('ebs-chat-vraag', esc(vraag));

  const sleutel = ebsChatSleutel();
  if (!sleutel) {
    ebsChatToonSleutelRij();
    voegToe('ebs-chat-antwoord fout', '<div class="ebs-chat-tekst">Vul eerst een Gemini API key in.</div>');
    return;
  }
  if (!Object.keys(percentageHistorie || {}).length) {
    voegToe('ebs-chat-antwoord fout', '<div class="ebs-chat-tekst">De uitvaldata is nog niet geladen. Probeer het over een paar seconden opnieuw.</div>');
    return;
  }

  _ebsChatBezig = true;
  if (knop) { knop.disabled = true; knop.textContent = 'Bezig…'; }
  invoer.value = '';
  const wacht = voegToe('ebs-chat-antwoord', '<div class="ebs-chat-tekst" style="color:var(--muted);">Even rekenen…</div>');
  try {
    const { tekst, gebruikt } = await ebsChatVraag(vraag, sleutel);
    wacht.innerHTML = `<div class="ebs-chat-tekst">${esc(tekst || '(geen tekst teruggekregen)')}</div>${ebsBronHtml(gebruikt)}`;
  } catch (e) {
    let melding = e.message;
    if (e.status === 429) melding = 'Gemini meldt dat de limiet is bereikt (429). Wacht even, of gebruik een sleutel uit een ander Google-project: sleutels binnen één project delen dezelfde limiet.';
    else if (e.status === 400 && /API key/i.test(e.message)) melding = 'Gemini accepteert deze API key niet. Controleer de sleutel.';
    wacht.classList.add('fout');
    wacht.innerHTML = `<div class="ebs-chat-tekst">${esc(melding)}</div>`;
  } finally {
    _ebsChatBezig = false;
    if (knop) { knop.disabled = false; knop.textContent = 'Vraag'; }
    log.scrollTop = log.scrollHeight;
  }
}

document.addEventListener('DOMContentLoaded', ebsChatInit);

// ══════════════════════════════════════════════════════════════════════════
// NIEUW — WEEKARTIKEL-TAB
// Toont de door .github/workflows/weekartikel.yml gegenereerde weekartikelen
// (data/weekartikelen/index.json + <datum>.json). Puur weergave: het artikel
// zelf is al gecontroleerd door weekartikel_schrijf.py vóór het werd
// weggeschreven, dus hier wordt niets herberekend — alleen getoond, inclusief
// de onderbouwing (feiten + bron) per alinea, zodat je dat zelf kunt nalopen.
// ══════════════════════════════════════════════════════════════════════════
let waIndex = [];
let waHuidig = null;   // datum (YYYY-MM-DD) van het geselecteerde artikel

async function loadWeekartikelen() {
  const lijstEl = document.getElementById('waLijst');
  try {
    const r = await fetch('./data/weekartikelen/index.json');
    if (!r.ok) throw new Error(r.status);
    waIndex = await r.json();
    if (!Array.isArray(waIndex)) throw new Error('onverwacht formaat in index.json');
    renderWaLijst();
    if (waIndex.length) {
      await waSelecteer(waIndex[0].datum);
    } else {
      waHuidig = null;
      const labelEl = document.getElementById('waWeekLabel'), metaEl = document.getElementById('waMeta'), artEl = document.getElementById('waArtikel');
      if (labelEl) labelEl.textContent = 'Weekartikel';
      if (metaEl) metaEl.textContent = '';
      if (artEl) artEl.innerHTML = '<div class="empty">Nog geen weekartikelen — deze verschijnen elke vrijdagavond.</div>';
    }
  } catch (e) {
    waIndex = [];
    if (lijstEl) {
      lijstEl.innerHTML = e.message === '404'
        ? '<div class="empty">Nog geen weekartikelen — deze verschijnen elke vrijdagavond.</div>'
        : `<div class="error-msg">Kon de artikelindex niet laden: ${esc(e.message)}</div>`;
    }
    const artEl = document.getElementById('waArtikel');
    if (artEl) artEl.innerHTML = '';
  }
}

function renderWaLijst() {
  const el = document.getElementById('waLijst');
  if (!el) return;
  if (!waIndex.length) { el.innerHTML = '<div class="empty">Nog geen weekartikelen.</div>'; return; }
  el.innerHTML = waIndex.map(w => `<div class="wa-lijst-item${w.datum === waHuidig ? ' actief' : ''}" data-datum="${esc(w.datum)}" onclick="waSelecteer('${esc(w.datum)}')">
    <div class="wa-lijst-week">${esc(w.week)}</div>
    <div class="wa-lijst-titel">${esc(w.titel)}</div>
  </div>`).join('');
}

// gegenereerd_op is een volledige ISO-datumtijd ("2026-09-22T08:05:56"); fmtDate()
// verwacht een kale datum (het plakt zelf "T00:00:00" erachter), dus een eigen
// formatter voor dit ene datumtijd-veld.
function waFmtDatumTijd(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const datum = d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
  const tijd = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  return `${datum}, ${tijd}`;
}

async function waSelecteer(datum) {
  waHuidig = datum;
  renderWaLijst();
  const meta = waIndex.find(w => w.datum === datum);
  const labelEl = document.getElementById('waWeekLabel'), metaEl = document.getElementById('waMeta'), artEl = document.getElementById('waArtikel');
  if (labelEl) labelEl.textContent = meta ? meta.week : 'Weekartikel';
  if (metaEl) metaEl.textContent = '';
  if (artEl) artEl.innerHTML = '<div class="empty">Laden...</div>';
  try {
    const r = await fetch(`./data/weekartikelen/${encodeURIComponent(datum)}.json`);
    if (!r.ok) throw new Error(r.status);
    const art = await r.json();
    if (metaEl) {
      metaEl.textContent = `concept · ${art.woorden || '?'} woorden · gegenereerd ${waFmtDatumTijd(art.gegenereerd_op)}`;
    }
    if (artEl) artEl.innerHTML = waArtikelHtml(art);
  } catch (e) {
    if (artEl) artEl.innerHTML = e.message === '404'
      ? '<div class="empty">Dit artikel kon niet worden gevonden.</div>'
      : `<div class="error-msg">Kon het artikel niet laden: ${esc(e.message)}</div>`;
  }
}

function waArtikelHtml(art) {
  const feiten = {};
  (art.feiten || []).forEach(f => { feiten[f.id] = f; });

  const alineas = (art.alineas || []).map(a => {
    const chips = (a.feiten || []).map(fid => {
      const f = feiten[fid];
      if (!f) return `<span class="wa-feit-chip">${esc(fid)}</span>`;
      const titel = esc(f.tekst) + (f.bron_id ? ` (${esc(String(f.bron_id))})` : '');
      const inner = `${esc(fid)}`;
      return f.link
        ? `<a class="wa-feit-chip" href="${esc(f.link)}" target="_blank" rel="noopener" title="${titel}">${inner} ↗</a>`
        : `<span class="wa-feit-chip" title="${titel}">${inner}</span>`;
    }).join('');
    return `<div class="wa-alinea">
      ${a.kop ? `<h4>${esc(a.kop)}</h4>` : ''}
      <p>${esc(a.tekst)}</p>
      <div class="wa-onderbouwing"><details><summary>Onderbouwing (${(a.feiten || []).length})</summary><div class="wa-feit-chips">${chips}</div></details></div>
    </div>`;
  }).join('');

  const notities = (art.notities && art.notities.length)
    ? `<div class="wa-notities"><strong>Niet meegenomen / let op:</strong><ul>${art.notities.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>`
    : '';
  const waarschuwingen = (art.controles && art.controles.waarschuwingen && art.controles.waarschuwingen.length)
    ? `<div class="wa-notities"><strong>Opmerkingen bij het schrijven:</strong><ul>${art.controles.waarschuwingen.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>`
    : '';

  return `<h2 class="wa-titel">${esc(art.titel)}</h2>${alineas}${notities}${waarschuwingen}`;
}
