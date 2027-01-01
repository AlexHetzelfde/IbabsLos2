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
    renderOvEbs();
  } catch (e) {
    document.getElementById('ovEbs').innerHTML = '<div class="empty">Geen uitvaldata beschikbaar</div>';
    document.getElementById('uvKern').innerHTML =
      e.message === '404'
        ? '<div class="empty">Nog geen uitvaldata — draai eerst scrape_ebs.py.</div>'
        : `<div class="error-msg">Fout: ${e.message}</div>`;
  }
}

// ── Eén tabel per lijn ─────────────────────────────────────────────────────
let uvSortering = { kolom: 'uitgevallen', op: -1 };

// Afgesloten dagen vanaf de volledige dekking. "vandaag" loopt nog en staat apart.
function uvDagen(periode) {
  if (periode === 'vandaag') {
    return Object.keys(totaalTeller).map(datum => {
      const perLijn = {};
      uitval.filter(r => r.datum === datum && r.status === 'cancelled').forEach(r => { perLijn[r.lijn] = (perLijn[r.lijn] || 0) + 1; });
      return [datum, { totaal_per_lijn: totaalTeller[datum].totaal_per_lijn || {}, per_lijn: perLijn }];
    });
  }
  const dagen = Object.entries(percentageHistorie)
    .filter(([datum]) => datum >= volledigeDekkingVanaf())
    .sort(([a], [b]) => a.localeCompare(b));
  if (periode === '7' || periode === '30') return dagen.slice(-Number(periode));
  return periode ? dagen.filter(([datum]) => datum.startsWith(periode)) : dagen;
}

function uvPerLijn(dagen) {
  const lijnen = {};
  dagen.forEach(([, dag]) => {
    Object.entries(dag.totaal_per_lijn || {}).forEach(([lijn, aantal]) => {
      const r = lijnen[lijn] || (lijnen[lijn] = { lijn, gepland: 0, uitgevallen: 0, dagen: 0 });
      const uit = (dag.per_lijn || {})[lijn] || 0;
      r.gepland += aantal;
      r.uitgevallen += uit;
      if (uit) r.dagen++;
    });
  });
  return Object.values(lijnen).map(r => ({ ...r, gereden: r.gepland - r.uitgevallen, pct: r.gepland ? r.uitgevallen / r.gepland * 100 : 0 }));
}

// Alleen volledige weken (maandag t/m zondag) tellen mee voor de norm.
function uvWekenBovenNorm() {
  const weken = {};
  uvDagen('').forEach(([datum, dag]) => {
    const d = new Date(datum + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
    const w = weken[d.toISOString().slice(0, 10)] || (weken[d.toISOString().slice(0, 10)] = { dagen: 0, totaal: 0, uit: 0 });
    w.dagen++; w.totaal += dag.totaal; w.uit += dag.cancelled;
  });
  const vol = Object.values(weken).filter(w => w.dagen === 7);
  return { boven: vol.filter(w => w.uit / w.totaal * 100 > EBS_WEEKNORM_PCT).length, totaal: vol.length };
}

const uvGetal = n => n.toLocaleString('nl-NL');
const uvProcent = n => n.toLocaleString('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';

function renderUitval() {
  const keuze = document.getElementById('uvPeriodeKeuze');
  if (!keuze) return;
  if (keuze.options.length === 0) {
    const maanden = [...new Set(uvDagen('').map(([d]) => d.slice(0, 7)))].reverse();
    const opties = [['', 'Sinds 13 aug'], ['7', 'Laatste 7 dagen'], ['30', 'Laatste 30 dagen'], ['vandaag', 'Vandaag (loopt nog)'],
      ...maanden.map(m => [m, new Date(m + '-15').toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' })])];
    keuze.innerHTML = opties.map(([waarde, naam]) => `<option value="${waarde}">${naam}</option>`).join('');
  }
  const dagen = uvDagen(keuze.value);
  const alle = uvPerLijn(dagen);
  const gepland = alle.reduce((s, r) => s + r.gepland, 0);
  const uit = alle.reduce((s, r) => s + r.uitgevallen, 0);
  const pct = gepland ? uit / gepland * 100 : 0;
  const norm = uvWekenBovenNorm();

  document.getElementById('uvKern').innerHTML = `
    <div class="uv-hoofd ${pct > EBS_WEEKNORM_PCT ? 'boven' : 'binnen'}">
      <span>Uitvalpercentage</span><strong>${gepland ? uvProcent(pct) : '—'}</strong>
      <small>norm: maximaal ${EBS_WEEKNORM_PCT}%${dagen.length ? ` · ${fmtDate(dagen[0][0])} t/m ${fmtDate(dagen[dagen.length - 1][0])}` : ''}</small>
    </div>
    ${[['Uitgevallen ritten', uvGetal(uit)], ['Gereden ritten', uvGetal(gepland - uit)],
       ['Lijnen boven 2%', `${alle.filter(r => r.pct > EBS_WEEKNORM_PCT).length} van ${alle.length}`],
       ['Weken boven norm (sinds 13 aug)', `${norm.boven} van ${norm.totaal}`]]
      .map(([naam, waarde]) => `<div class="uv-tegel"><span>${naam}</span><strong>${waarde}</strong></div>`).join('')}`;

  const zoek = document.getElementById('uvZoek').value.trim().toLowerCase();
  const alleenBoven = document.getElementById('uvAlleenBoven').checked;
  const { kolom, op } = uvSortering;
  const rijen = alle
    .filter(r => r.lijn.toLowerCase().includes(zoek) && (!alleenBoven || r.pct > EBS_WEEKNORM_PCT))
    .sort((a, b) => op * (kolom === 'lijn' ? a.lijn.localeCompare(b.lijn, 'nl', { numeric: true }) : a[kolom] - b[kolom]));
  const grootste = Math.max(1, ...rijen.map(r => r.pct));

  document.querySelectorAll('#uvTabel th').forEach(th => {
    th.dataset.richting = th.dataset.kolom === kolom ? (op > 0 ? '▲' : '▼') : '';
  });
  document.querySelector('#uvTabel tbody').innerHTML = rijen.length ? rijen.map(r => `<tr>
      <td><b class="uv-lijn">${esc(r.lijn)}</b></td><td>${uvGetal(r.gepland)}</td><td>${uvGetal(r.gereden)}</td><td>${uvGetal(r.uitgevallen)}</td>
      <td class="${r.pct > EBS_WEEKNORM_PCT ? 'boven' : 'binnen'}"><i style="width:${r.pct / grootste * 100}%"></i><span>${uvProcent(r.pct)}</span></td>
      <td class="uv-extra">${r.dagen}</td></tr>`).join('') : '<tr><td colspan="6">Geen lijnen gevonden</td></tr>';
}

function uvSorteer(kolom) {
  uvSortering = { kolom, op: uvSortering.kolom === kolom ? -uvSortering.op : (kolom === 'lijn' ? 1 : -1) };
  renderUitval();
}
