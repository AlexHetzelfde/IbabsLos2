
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

  document.getElementById('bkCamActiefTotaal').textContent  = camerasActief.length;
  document.getElementById('bkCamTotaalOoit').textContent    = telCamerasPerStraat([...camerasActief, ...camerasGeschiedenis]).length;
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
              <div class="bk-title-link" style="cursor:default;">${esc(c.camera)}</div>
              <div class="bk-meta">
                <span class="bk-date">${fmtDate(c.start,'full')} t/m ${fmtDate(c.eind,'full')}</span>
                <span class="badge ${bijnaVerlopen ? 'badge-hold' : 'badge-go'}">${dagenResterend} dagen resterend</span>
                ${aantalVerlengingen(c) > 0 ? `<span class="badge badge-teal">${aantalVerlengingen(c)}× verlengd op deze plek</span>` : ''}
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
  tekenOpBreedte(container, W => {
    const H = 200, PAD = { t: 10, r: 22, b: 30, l: 40 };
    const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;
    const maxC = Math.max(...data.map(d => d.count), 1);
    const pts = data.map((d, i) => [PAD.l + (i / (data.length - 1)) * pW, PAD.t + (1 - d.count / maxC) * pH]);
    const line = pts.map(([x,y]) => `${x},${y}`).join(' ');
    const area = [`${PAD.l},${PAD.t+pH}`, ...pts.map(([x,y]) => `${x},${y}`), `${PAD.l+pW},${PAD.t+pH}`].join(' ');
    const maandNamen = ['Jan','Feb','Mrt','Apr','Mei','Jun','Jul','Aug','Sep','Okt','Nov','Dec'];
    let laatsteX = -Infinity;
    const labels = data.map((d, i) => {
      // De punten zijn weken. Zet hooguit één label per maand.
      if (i && d.maand.slice(0, 7) === data[i-1].maand.slice(0, 7)) return '';
      const x = pts[i][0];
      const m = Number(d.maand.slice(5, 7));
      const stap = Math.ceil(data.length * 12 / pW);
      if (x - laatsteX < 36 || (Number(d.maand.slice(0, 4)) * 12 + m - 1) % stap) return '';
      laatsteX = x;
      return `<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--muted)">${maandNamen[m-1]}</text>`;
    }).join('');
    const yTicks = [...new Set([0, Math.ceil(maxC/2), maxC])];
    const yLabels = yTicks.map(v => { const y = PAD.t + (1 - v / maxC) * pH; return `<text x="${PAD.l - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#6B7280">${v}</text>`; }).join('');
    const dots = pts.map(([x,y], i) => `<circle cx="${x}" cy="${y}" r="3" fill="white" stroke="var(--teal)" stroke-width="2"><title>${data[i].count} in ${data[i].maand}</title></circle>`).join('');
    return `<svg role="img" aria-label="${esc(label)}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:${H}px;"><line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/><line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>${yLabels}<polygon points="${area}" fill="var(--teal)" fill-opacity="0.06"/><polyline points="${line}" fill="none" stroke="var(--teal)" stroke-width="2.5" stroke-linejoin="round"/>${dots}${labels}</svg>`;
  });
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

  tekenOpBreedte(container, W => {
    const H = 200, PAD = { t: 10, r: 16, b: 30, l: 36 };
    const pW = W - PAD.l - PAD.r, pH = H - PAD.t - PAD.b;
    const maxC = Math.max(...dagLijst.map(([, n]) => n), 1);
    const slot = pW / dagLijst.length;
    const barW = Math.min(46, slot * 0.6);
    const labelStap = Math.max(1, Math.ceil(dagLijst.length * 46 / pW));

    const bars = dagLijst.map(([datum, n], i) => {
      const x = PAD.l + i * slot + (slot - barW) / 2;
      const h = Math.round((n / maxC) * pH);
      const y = PAD.t + pH - h;
      const label = (i % labelStap === 0)
        ? `<text x="${x + barW / 2}" y="${H - 8}" text-anchor="middle" font-size="9" fill="#6B7280">${datum.slice(5)}</text>`
        : '';
      return `<rect x="${x}" y="${y}" width="${barW}" height="${h}" fill="var(--teal)" opacity="0.82" rx="1"><title>${datum}: ${n}</title></rect>${label}`;
    }).join('');

    const yTicks = [...new Set([0, Math.ceil(maxC / 2), maxC])].map(v => {
      const y = PAD.t + pH - (v / maxC) * pH;
      return `<text x="${PAD.l - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#6B7280">${v}</text>`;
    }).join('');

    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;">
      <line x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
      <line x1="${PAD.l}" y1="${PAD.t+pH}" x2="${PAD.l+pW}" y2="${PAD.t+pH}" stroke="var(--rule)" stroke-width="1"/>
      ${yTicks}${bars}
    </svg>`;
  });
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

// Toon de standaardperiode, onafhankelijk van zoeken en sorteren in EBS.
function renderOvEbs() {
  const dagen = uvDagen('');
  const lijnen = uvPerLijn(dagen).sort((a, b) => b.uitgevallen - a.uitgevallen);
  const el = document.getElementById('ovEbs');
  const gepland = lijnen.reduce((som, r) => som + r.gepland, 0);
  const uit = lijnen.reduce((som, r) => som + r.uitgevallen, 0);
  if (!gepland) {
    el.innerHTML = '<div class="empty">Geen uitvaldata beschikbaar</div>';
    return;
  }
  el.innerHTML = `
    <div class="ebs-cijfers">
      <strong>${uvProcent(uit / gepland * 100)}</strong>
      <span>${uvGetal(uit)} van ${uvGetal(gepland)} ritten uitgevallen</span>
      <small>${fmtDate(dagen[0][0])} t/m ${fmtDate(dagen[dagen.length - 1][0])}</small>
    </div>
    <div class="viz-bar-list">${lijnen.filter(r => r.uitgevallen).slice(0, 5).map(r => `
      <div class="viz-bar-row">
        <span>Lijn ${esc(r.lijn)}</span>
        <div class="viz-bar-track"><div class="viz-bar-fill" style="width:${100*r.uitgevallen/lijnen[0].uitgevallen}%;background:var(--teal)"></div></div>
        <span title="Uitgevallen ritten">${uvGetal(r.uitgevallen)}</span>
      </div>`).join('')}
    </div>`;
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
        <div class="bk-title-link" style="cursor:default;">${esc(c.camera)}</div>
        <div class="bk-meta">
          <span class="badge badge-hold">Verlopen</span>
          <span class="bk-date">${fmtDate(c.start,'full')} t/m ${fmtDate(c.eind,'full')}</span>
          ${aantalVerlengingen(c) > 0 ? `<span class="badge badge-teal">${aantalVerlengingen(c)}× verlengd op deze plek</span>` : ''}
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
    return { naam: s.naam, plaats: s.plaats, opgehangen: titels.length - verlengd - extra, verlengd, extra, totaal: titels.length, bronnen: [...s.besluiten.values()].sort((a, b) => (a.start || '').localeCompare(b.start || '')) };
  }).sort((a, b) => b.totaal - a.totaal || b.verlengd - a.verlengd || a.naam.localeCompare(b.naam, 'nl'));
}

// Zelfde telling als de tabel, zodat de labels op de kaarten kloppen.
function aantalVerlengingen(c) {
  const rijen = telCamerasPerStraat([...camerasActief, ...camerasGeschiedenis]);
  const namen = plekkenVanCamera(c).map(([naam]) => naam.toLowerCase());
  return Math.max(0, ...rijen.filter(r => namen.includes(r.naam.toLowerCase())).map(r => r.verlengd));
}

function renderCamStraatTabel() {
  const el = document.getElementById('camStraatTabel');
  if (!el) return;
  const rijen = telCamerasPerStraat([...camerasActief, ...camerasGeschiedenis]);
  if (!rijen.length) { el.innerHTML = '<div class="viz-empty">Geen camera-data</div>'; return; }
  el.innerHTML = `<div style="overflow-x:auto;"><table>
    <thead><tr><th>Straat/plek</th><th>Opgehangen</th><th>Verlengd</th><th>Extra camera</th><th>Totaal besluiten</th></tr></thead>
    <tbody>${rijen.map(r => `<tr>
      <td><details><summary>${esc(r.naam)}${r.plaats ? `, ${esc(r.plaats)}` : ''}</summary>
        ${r.bronnen.map(p => `<div style="font-size:11px;padding-top:4px;"><a href="${esc(p.link)}" target="_blank" rel="noopener">${esc(p.start)} t/m ${esc(p.eind)}</a></div>`).join('')}
      </details></td>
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
      <div class="bk-title-link" style="cursor:default;">${esc(m.camera)} ↔ 🏠 ${esc(m.woning.adres)}</div>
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
