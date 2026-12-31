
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
