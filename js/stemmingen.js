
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
