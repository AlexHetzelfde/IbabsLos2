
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
  if (motieTab) {
    if (openstaand) motieTab.dataset.open = `${openstaand} open`;
    else delete motieTab.dataset.open;
  }

  document.getElementById('statB').textContent = camerasActief.length + woningsluitingen.length;
  document.getElementById('statBsub').textContent = camerasActief.length + (camerasActief.length === 1 ? ' camera actief' : " camera’s actief")
    + ' (' + telCamerasPerStraat([...camerasActief, ...camerasGeschiedenis]).length + ' plekken ooit) · '
    + woningsluitingen.length + (woningsluitingen.length === 1 ? ' sluiting' : ' sluitingen');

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
    if (maand !== vorigeMaand) {
      // Sla een afgebroken eerste maand over als het volgende label er al naast staat.
      if (vorigeMaand !== -1 || weken[2][0].datum.slice(0, 7) === week[0].datum.slice(0, 7)) label = maandNamenKort[maand];
      vorigeMaand = maand;
    }
    return `<div>${label}</div>`;
  }).join('');

  const flatCells = weken.map(week => week.map(dag =>
    `<div class="heatmap-cell" style="background:${kleur(dag.count)};" title="${dag.datum}: ${dag.count} activiteit${dag.count === 1 ? '' : 'en'}"></div>`
  ).join('')).join('');

  el.innerHTML = `
    <div class="heatmap-wrap" style="--weeks:${weken.length}">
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
