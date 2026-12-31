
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
