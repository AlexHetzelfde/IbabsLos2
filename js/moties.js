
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
  // Op een telefoon is de bolletjesgrafiek onleesbaar: toon een gesorteerde lijst.
  if (window.innerWidth < 600) {
    return [...scatter].sort((a, b) => b.pct - a.pct || b.totaal - a.totaal).map(p =>
      `<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--rule);font-size:12px;">
        <span>${esc(p.naam)}</span><span style="white-space:nowrap;"><strong>${Math.round(p.pct)}%</strong> · ${p.totaal} ingediend</span></div>`).join('');
  }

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
