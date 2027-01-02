// Eén soort tabel met periodefilter voor moties, stemmingen, vergaderingen en camera's.
// Zelfde regels als scrapers/ontdubbel.py.
function ontdubbelMoties(lijst) {
  const uniek = new Map();
  lijst.forEach(m => {
    const sleutel = [(m.titel || '').match(/\d{2}[AM]\d+/)?.[0] || m.id, m.datum, m.indiener].join('|');
    const score = x => (x.voor_pct != null) * 2 + ['aangenomen', 'verworpen'].includes(x.status);
    if (!uniek.has(sleutel) || score(m) > score(uniek.get(sleutel))) uniek.set(sleutel, m);
  });
  return [...uniek.values()];
}
function schoonVergaderingen(lijst) {
  const uniek = new Map();
  lijst.filter(v => !/TEST|Niet benodigd/.test(v.titel || '')).forEach(v => {
    const sleutel = v.datum + v.titel;
    if (!uniek.has(sleutel) || (v.agendapunten || []).length > (uniek.get(sleutel).agendapunten || []).length) uniek.set(sleutel, v);
  });
  return [...uniek.values()];
}
const schoonSluitingen = lijst => lijst.filter(w => /woningsluiting|gesloten|dicht\b|op slot/i.test(w.titel || ''));

const dagIso = d => d.toISOString().slice(0, 10);
const vandaagIso = () => dagIso(new Date());
const dagenTerug = n => dagIso(new Date(Date.now() - (n - 1) * 864e5));
const datumKort = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const partijenVan = m => [...new Set((m.partij || '').replace(/forum voor democratie/gi, 'Forum voor Democratie').split(/[\n,]+/).map(x => x.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'nl'));
const zetels = tekst => [...(tekst || '').matchAll(/([^,]+?)\s*\((\d+)\)/g)].map(t => [t[1].trim(), Number(t[2])]);
const codeVan = t => (t || '').match(/\d{2}[AM]\d+/)?.[0];

// Moties met stemuitslag en raadsvoorstellen samen.
function alleStemmingen() {
  const uitMoties = moties.filter(m => m.fracties_voor || m.fracties_tegen).map(m => ({ ...m, soort: m.type, link: '' }));
  const codes = new Set(uitMoties.map(m => codeVan(m.titel)));
  const overig = stemmingen.filter(s => (s.fracties_voor || s.fracties_tegen) && !(codeVan(s.titel) && codes.has(codeVan(s.titel))))
    .map(s => ({ ...s, soort: 'Voorstel', link: s.url }));
  return [...uitMoties, ...overig].map(s => {
    const voor = zetels(s.fracties_voor), tegen = zetels(s.fracties_tegen);
    const som = l => l.reduce((a, [, n]) => a + n, 0);
    return { ...s, voor, tegen, nVoor: som(voor), nTegen: som(tegen), uitslagS: som(voor) > som(tegen) ? 'Aangenomen' : som(voor) < som(tegen) ? 'Verworpen' : 'Gestaakt' };
  });
}

// De eigen fractie van een raadslid komt uit de stemregistratie, niet uit de motie.
function fractieVan(naam) {
  for (const s of stemmingen) {
    const lid = [...(s.raadsleden_voor || []), ...(s.raadsleden_tegen || [])].find(r => r.naam === naam);
    if (lid) return lid.fractie;
  }
  return '—';
}

// Telt per raadslid of per fractiecombinatie.
function telIndieners(lijst, naamVan) {
  const groepen = {};
  lijst.forEach(m => { const n = naamVan(m); if (n) (groepen[n] = groepen[n] || []).push(m); });
  return Object.entries(groepen).map(([naam, ms]) => {
    const tel = s => ms.filter(m => effectieveMotieStatus(m) === s).length;
    const ja = tel('aangenomen'), nee = tel('verworpen'), terug = tel('ingetrokken');
    return { naam, fractie: fractieVan(naam), ingediend: ms.length, ja, nee, terug, overig: ms.length - ja - nee - terug,
      slaagt: ja + nee ? { t: `${ja} van ${ja + nee} (${Math.round(ja / (ja + nee) * 100)}%)`, s: ja / (ja + nee) } : { t: '—', s: -1 },
      detail: ms.map(m => `<div>${datumKort(m.datum)} · ${esc(m.titel)} · <b>${esc(effectieveMotieStatus(m) || 'geen uitslag')}</b></div>`).join('') };
  });
}
const tellingKolommen = [['ingediend', 'Ingediend'], ['ja', 'Aangenomen'], ['nee', 'Verworpen'], ['terug', 'Ingetrokken'], ['overig', 'Overig'], ['slaagt', 'Slaagt']];

function motiesIn(p, f) {
  return moties.filter(m => inPeriode(p, m.datum) && (!f.type || m.type === f.type)
    && (!f.samen || (f.samen === 'Solo') === (partijenVan(m).length < 2))
    && (!f.uitslag || effectieveMotieStatus(m) === f.uitslag.toLowerCase()));
}
const motieFilters = { type: ['Motie', 'Amendement'], samen: ['Solo', 'Samen'], uitslag: ['Aangenomen', 'Verworpen', 'Ingetrokken'] };

function cameraRijen(p) {
  return telCamerasPerStraat([...camerasActief, ...camerasGeschiedenis]).map(s => {
    const inP = s.bronnen.filter(b => inPeriode(p, b.start, b.eind));
    if (!inP.length) return null;
    // Langste aaneengesloten reeks dagen over alle besluiten.
    let langste = 0, van = null, tot = null;
    s.bronnen.forEach(b => {
      const a = Date.parse(b.start), z = Date.parse(b.eind);
      if (van === null || a > tot + 864e5) { van = a; tot = z; } else tot = Math.max(tot, z);
      langste = Math.max(langste, Math.round((tot - van) / 864e5) + 1);
    });
    const eind = s.bronnen.map(b => b.eind).sort().pop();
    return { straat: s.naam, plaats: s.plaats || '—', eerste: s.bronnen[0].start, eind, dagen: langste, besluiten: inP.length,
      verlengd: inP.filter(b => /verlenging/i.test(b.titel)).length, status: eind >= vandaagIso() ? 'Actief' : 'Verlopen',
      detail: inP.map(b => `<div><a href="${esc(b.link)}" target="_blank" rel="noopener">${datumKort(b.start)} t/m ${datumKort(b.eind)}</a> · ${esc(b.titel)}</div>`).join('') };
  }).filter(Boolean);
}

const TABELLEN = {
  moties: { noot: 'Bron: iBabs Zaanstad. Dubbel geplaatste moties tellen één keer. Per raadslid telt alleen de eerste indiener.', weergaven: {
    'Per motie': { filters: motieFilters, sorteer: ['datum', -1], kolommen: [['datum', 'Datum'], ['nr', 'Nr'], ['titel', 'Titel'], ['type', 'Type'], ['indiener', 'Indiener'], ['partijen', 'Partijen'], ['uitslag', 'Uitslag'], ['voor', '% voor']],
      rijen: (p, f) => motiesIn(p, f).map(m => ({ datum: m.datum, nr: codeVan(m.titel) || '—', titel: (m.titel || '').replace(/^\d{2}[AM]\d+\s*/, ''), type: m.type, indiener: m.indiener, partijen: partijenVan(m).join(', '), uitslag: effectieveMotieStatus(m) || '—', voor: m.voor_pct != null ? Number(m.voor_pct) : '—',
        detail: `<div>Voor: ${esc(m.fracties_voor || '—')}</div><div>Tegen: ${esc(m.fracties_tegen || '—')}</div><div>Mede-ondertekenaars: ${esc([].concat(m.medeondertekenaars || []).join('; ') || '—')}</div><div>Agendapunt: ${esc(m.agendapunt || '—')}</div>` })),
      zin: r => `${r.length} voorstellen: ${r.filter(x => x.uitslag === 'aangenomen').length} aangenomen, ${r.filter(x => x.uitslag === 'verworpen').length} verworpen, ${r.filter(x => x.uitslag === 'ingetrokken').length} ingetrokken.` },
    'Per raadslid': { filters: motieFilters, sorteer: ['ingediend', -1], kolommen: [['naam', 'Raadslid'], ['fractie', 'Fractie'], ...tellingKolommen],
      rijen: (p, f) => telIndieners(motiesIn(p, f), m => m.indiener), zin: r => `${r.length} raadsleden dienden als eerste in.` },
    'Per fractie': { filters: motieFilters, sorteer: ['ingediend', -1], kolommen: [['naam', 'Fractie of combinatie'], ...tellingKolommen],
      rijen: (p, f) => telIndieners(motiesIn(p, f), m => partijenVan(m).join(' + ')), zin: r => `${r.length} fracties en combinaties.` },
  } },
  stemmingen: { noot: 'Bron: iBabs Zaanstad. Moties, amendementen en raadsvoorstellen met een geregistreerde stemming. Aantallen zijn zetels.', weergaven: {
    'Per stemming': { filters: { soort: ['Voorstel', 'Motie', 'Amendement'], uitslag: ['Aangenomen', 'Verworpen', 'Gestaakt'] }, sorteer: ['datum', -1], kolommen: [['datum', 'Datum'], ['onderwerp', 'Onderwerp'], ['soort', 'Soort'], ['voor', 'Voor'], ['tegen', 'Tegen'], ['uitslag', 'Uitslag'], ['tegenstemmers', 'Tegen stemden']],
      rijen: (p, f) => alleStemmingen().filter(s => inPeriode(p, s.datum) && (!f.soort || s.soort === f.soort) && (!f.uitslag || s.uitslagS === f.uitslag))
        .map(s => ({ datum: s.datum, onderwerp: s.titel, soort: s.soort, voor: s.nVoor, tegen: s.nTegen, uitslag: s.uitslagS, tegenstemmers: s.tegen.map(t => t[0]).join(', '),
          detail: `<div>Voor: ${esc(s.fracties_voor || '—')}</div><div>Tegen: ${esc(s.fracties_tegen || '—')}</div>${s.link ? `<a href="${esc(s.link)}" target="_blank" rel="noopener">Bron</a>` : ''}` })),
      zin: r => `${r.length} stemmingen, waarvan ${r.filter(x => !x.tegen).length} unaniem voor.` },
    'Fracties vergelijken': { filters: { fractie: () => [...new Set(alleStemmingen().flatMap(s => [...s.voor, ...s.tegen].map(t => t[0])))].sort() }, sorteer: ['pct', -1], kolommen: [['naam', 'Vergeleken met'], ['samen', 'Gezamenlijke stemmingen'], ['gelijk', 'Gelijk gestemd'], ['pct', '% gelijk']],
      rijen: (p, f) => {
        const kies = f.fractie, tel = {};
        const stand = (s, n) => { const a = s.voor.some(t => t[0] === n), b = s.tegen.some(t => t[0] === n); return a === b ? null : a; };
        if (kies) alleStemmingen().filter(s => inPeriode(p, s.datum)).forEach(s => {
          const eigen = stand(s, kies);
          if (eigen === null) return;
          [...new Set([...s.voor, ...s.tegen].map(t => t[0]))].filter(n => n !== kies && stand(s, n) !== null).forEach(n => {
            const r = tel[n] || (tel[n] = { naam: n, samen: 0, gelijk: 0 });
            r.samen++; if (stand(s, n) === eigen) r.gelijk++;
          });
        });
        return Object.values(tel).map(r => ({ ...r, pct: Math.round(r.gelijk / r.samen * 100) }));
      },
      zin: (r, f) => f.fractie ? `Hoe vaak stemden andere fracties gelijk met ${f.fractie}?` : 'Kies hierboven een fractie.' },
  } },
  vergaderingen: { noot: 'Bron: iBabs Zaanstad. Test- en reservevergaderingen zijn weggelaten. Tijden zijn gepland, daarom is er geen vergaderduur.', weergaven: {
    'Vergaderingen': { filters: {}, sorteer: ['datum', -1], kolommen: [['datum', 'Datum'], ['titel', 'Vergadering'], ['punten', 'Agendapunten'], ['voorstellen', 'Moties en amendementen'], ['ja', 'Aangenomen'], ['stemmingen', 'Stemmingen']],
      rijen: p => { const st = alleStemmingen(); return vergaderingen.filter(v => inPeriode(p, v.datum)).map(v => {
        const ms = moties.filter(m => m.datum === v.datum);
        return { datum: v.datum, titel: v.titel, punten: (v.agendapunten || []).length, voorstellen: ms.length, ja: ms.filter(m => effectieveMotieStatus(m) === 'aangenomen').length, stemmingen: st.filter(s => s.datum === v.datum).length,
          detail: `<a href="${esc(v.url)}" target="_blank" rel="noopener">Agenda en video in iBabs</a>${(v.agendapunten || []).map(a => `<div>${esc(a.nummer)}. ${esc(a.titel)}</div>`).join('')}` };
      }); },
      zin: r => `${r.length} vergaderingen.` },
  } },
  bekendmakingen: { noot: 'Camera’s: aanwijzingsbesluiten van officielebekendmakingen.nl sinds 1 juli 2026, niet gecontroleerd op straat. Sluitingen: nieuwsberichten van De Orkaan, dus niet volledig; de bronpagina geeft sinds december een fout.', weergaven: {
    'Camera’s per straat': { filters: { status: ['Actief', 'Verlopen'] }, sorteer: ['dagen', -1], kolommen: [['straat', 'Straat/plek'], ['plaats', 'Plaats'], ['eerste', 'Eerste besluit'], ['eind', 'Loopt tot'], ['dagen', 'Dagen achtereen'], ['besluiten', 'Besluiten'], ['verlengd', 'Verlengd'], ['status', 'Status']],
      rijen: (p, f) => cameraRijen(p).filter(r => !f.status || r.status === f.status), zin: r => `${r.length} plekken, waarvan ${r.filter(x => x.status === 'Actief').length} nu actief.` },
    'Woningsluitingen': { filters: {}, sorteer: ['datum', -1], kolommen: [['datum', 'Datum bericht'], ['kop', 'Kop'], ['plaats', 'Plaats'], ['duur', 'Maanden']],
      rijen: p => woningsluitingen.filter(w => inPeriode(p, w.datum)).map(w => ({ datum: w.datum, kop: w.titel, plaats: w.plaats || '—', duur: w.duur_maanden || '—', detail: `<a href="${esc(w.link)}" target="_blank" rel="noopener">Lees bij De Orkaan</a>` })),
      zin: r => `${r.length} berichten over een sluiting.` },
  } },
};

// Een periode is [van, tot]; iets telt mee als het die periode raakt.
const inPeriode = ([van, tot], start, eind = start) => (!van || eind >= van) && (!tot || start <= tot);

function periodeOpties() {
  const data = [...moties.map(m => m.datum), ...camerasActief.map(c => c.start), ...camerasGeschiedenis.map(c => c.start)].filter(Boolean);
  const jaren = [...new Set([...data.map(d => d.slice(0, 4)), vandaagIso().slice(0, 4)])].sort().reverse();
  const raad = [...new Set(vergaderingen.map(v => v.datum).filter(d => d <= vandaagIso()))].sort().reverse();
  return [['', 'Alles'], ['d3', 'Afgelopen 3 dagen'], ['d7', 'Afgelopen 7 dagen'], ['d30', 'Afgelopen 30 dagen'], ['d90', 'Afgelopen 90 dagen'], ['d365', 'Afgelopen 12 maanden'],
    ...jaren.map(j => ['j' + j, j]), ...raad.map(d => ['v' + d, 'Raadsvergadering ' + datumKort(d)]), ['eigen', 'Eigen periode…']];
}
function periodeGrens(s) {
  const k = s.periode;
  if (k === 'eigen') return [s.van, s.tot];
  if (k[0] === 'd') return [dagenTerug(Number(k.slice(1))), vandaagIso()];
  if (k[0] === 'j') return [k.slice(1) + '-01-01', k.slice(1) + '-12-31'];
  if (k[0] === 'v') return [k.slice(1), k.slice(1)];
  return ['', ''];
}

function maakTabel(id, def) {
  const vak = document.getElementById('tab-' + id);
  const s = { weergave: Object.keys(def.weergaven)[0], periode: '', van: '', tot: '', zoek: '', f: {}, sorteer: null };
  let zichtbaar = [];
  const waarde = (x, sorteer) => x && typeof x === 'object' ? (sorteer ? x.s : x.t) : x;
  const opties = (lijst, gekozen) => lijst.map(([w, n]) => `<option value="${esc(w)}"${w === gekozen ? ' selected' : ''}>${esc(n)}</option>`).join('');

  function teken() {
    const w = def.weergaven[s.weergave];
    const [kolom, op] = s.sorteer || w.sorteer;
    const zoek = s.zoek.toLowerCase();
    zichtbaar = w.rijen(periodeGrens(s), s.f)
      .filter(r => !zoek || w.kolommen.some(([k]) => String(waarde(r[k])).toLowerCase().includes(zoek)))
      .sort((a, b) => { const x = waarde(a[kolom], true), y = waarde(b[kolom], true); return op * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'nl', { numeric: true })); });
    vak.querySelector('.dt-zin').textContent = w.zin(zichtbaar, s.f);
    const cel = (r, k) => /^(datum|eerste|eind)$/.test(k) ? datumKort(r[k]) : esc(String(waarde(r[k])));
    const klasse = k => zichtbaar.some(r => typeof waarde(r[k], true) === 'number') ? ' class="getal"' : '';
    vak.querySelector('table').innerHTML = `<thead><tr>${w.kolommen.map(([k, n]) => `<th data-k="${k}"${klasse(k)}>${n}${k === kolom ? (op > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr></thead>
      <tbody>${zichtbaar.map(r => `<tr class="${r.detail ? 'open-baar' : ''}">${w.kolommen.map(([k]) => `<td${klasse(k)}>${cel(r, k)}</td>`).join('')}</tr>${r.detail ? `<tr class="dt-detail" hidden><td colspan="${w.kolommen.length}">${r.detail}</td></tr>` : ''}`).join('')
        || `<tr><td colspan="${w.kolommen.length}">Niets gevonden in deze periode of met deze filters.</td></tr>`}</tbody>`;
  }

  function balk() {
    const w = def.weergaven[s.weergave];
    vak.querySelector('.dt-weergaven').innerHTML = Object.keys(def.weergaven).length > 1 ? Object.keys(def.weergaven).map(n => `<button class="${n === s.weergave ? 'actief' : ''}" data-w="${n}">${n}</button>`).join('') : '';
    vak.querySelector('.dt-filters').innerHTML = `<select data-v="periode" aria-label="Periode">${opties(periodeOpties(), s.periode)}</select>
      ${s.periode === 'eigen' ? `<input type="date" data-v="van" value="${s.van}"><input type="date" data-v="tot" value="${s.tot}">` : ''}
      ${Object.entries(w.filters).map(([k, lijst]) => `<select data-f="${k}" aria-label="${k}">${opties([['', k[0].toUpperCase() + k.slice(1) + ': alle'], ...(typeof lijst === 'function' ? lijst() : lijst).map(x => [x, x])], s.f[k] || '')}</select>`).join('')}
      <input type="search" data-v="zoek" placeholder="Zoeken…" value="${esc(s.zoek)}"><button data-csv>Download CSV</button>`;
  }

  vak.innerHTML = `<div class="dt"><div class="dt-weergaven"></div><div class="dt-filters"></div><p class="dt-zin"></p><div class="dt-scroll"><table></table></div><p class="dt-noot">${def.noot}</p></div>`;
  vak.addEventListener('input', e => {
    const { v, f } = e.target.dataset;
    if (v) s[v] = e.target.value; else if (f) s.f[f] = e.target.value; else return;
    if (v === 'periode') balk();
    teken();
  });
  vak.addEventListener('click', e => {
    const th = e.target.closest('th[data-k]'), knop = e.target.closest('[data-w]'), rij = e.target.closest('tr.open-baar');
    if (knop) { s.weergave = knop.dataset.w; s.f = {}; s.sorteer = null; balk(); teken(); }
    else if (th) { const [k, op] = s.sorteer || def.weergaven[s.weergave].sorteer; s.sorteer = [th.dataset.k, th.dataset.k === k ? -op : -1]; teken(); }
    else if (e.target.closest('[data-csv]')) {
      const w = def.weergaven[s.weergave];
      const veld = t => '"' + String(t).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"';
      const regels = [w.kolommen.map(([, n]) => n), ...zichtbaar.map(r => w.kolommen.map(([k]) => waarde(r[k])))].map(r => r.map(veld).join(';'));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + regels.join('\r\n')], { type: 'text/csv' }));
      a.download = `zaanstad-${id}-${vandaagIso()}.csv`;
      a.click();
    }
    else if (rij && !e.target.closest('a')) rij.nextElementSibling.hidden = !rij.nextElementSibling.hidden;
  });
  balk();
  teken();
}

function bouwTabellen() {
  Object.entries(TABELLEN).forEach(([id, def]) => maakTabel(id, def));
}
