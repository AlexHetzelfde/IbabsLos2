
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
  return decodeerEntiteiten(String(s||'')).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

// Sommige bronnen leveren tekst met codes als &amp; of &#x2018; aan.
function decodeerEntiteiten(tekst) {
  const namen = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return tekst.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (alles, code) => {
    if (code[0] !== '#') return namen[code.toLowerCase()];
    const nummer = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return nummer <= 0x10FFFF ? String.fromCodePoint(nummer) : alles;
  });
}
