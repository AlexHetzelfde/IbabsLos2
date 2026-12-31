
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
