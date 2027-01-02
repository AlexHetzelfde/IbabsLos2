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
  bouwTabellen();
  document.getElementById('headerMeta').textContent =
    vergaderingen[0]?.bijgewerkt ? 'bijgewerkt ' + vergaderingen[0].bijgewerkt : '';
});

// ── TABS ──────────────────────────────────────────────────────────────────────
function switchTab(el) {
  const name = el.dataset.tab;
  document.querySelectorAll('.tab').forEach(t => {
    t.classList.toggle('active', t === el);
    if (t === el) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  });
  document.querySelectorAll('.tab-content').forEach(c => c.classList.toggle('active', c.id === 'tab-' + name));
  const title = document.getElementById('pageTitle');
  title.textContent = el.querySelector('span').textContent;
  title.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  window.scrollTo(0, 0);
  if (name === 'overzicht') scrollNaarVandaag();
}

// ── LOAD DATA ─────────────────────────────────────────────────────────────────
async function loadVerg() {
  try {
    const r = await fetch('./data/vergaderingen.json');
    if (!r.ok) throw new Error(r.status);
    vergaderingen = schoonVergaderingen(await r.json());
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
    moties = ontdubbelMoties(await r.json());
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
    woningsluitingen = schoonSluitingen(await r.json());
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
