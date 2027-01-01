// Bediening: groepen tabbladen, lange lijsten inklappen, activiteitskaart op vandaag.
// Eén stijl voor alle Chart.js-grafieken.
if (window.Chart?.defaults) {
  Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
  Chart.defaults.color = '#64748B';
  Chart.defaults.borderColor = '#EEF1F5';
  Chart.defaults.elements.bar.borderRadius = 6;
  Chart.defaults.elements.line.tension = 0.35;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
}

const TABGROEPEN = {
  'Start': ['overzicht', 'weekartikel'],
  'Raad': ['vergaderingen', 'moties', 'stemmingen', 'collegebrieven', 'aanbestedingen'],
  'Leefomgeving': ['bekendmakingen', 'uitval', 'nos'],
  'Factcheck': ['factcheck'],
};

function toonGroep(tabNaam) {
  const groep = Object.keys(TABGROEPEN).find(g => TABGROEPEN[g].includes(tabNaam));
  document.querySelectorAll('.tabgroep').forEach(k => k.classList.toggle('actief', k.textContent === groep));
  // Een nieuw tabblad dat in geen groep staat, blijft altijd zichtbaar.
  const alle = Object.values(TABGROEPEN).flat();
  document.querySelectorAll('.tab').forEach(t => {
    const naam = t.dataset.tab;
    t.style.display = !alle.includes(naam) || TABGROEPEN[groep]?.includes(naam) ? '' : 'none';
  });
}

function scrollNaarVandaag() {
  const kaart = document.querySelector('#activiteitHeatmap .heatmap-wrap');
  if (kaart) kaart.scrollLeft = kaart.scrollWidth;
}

function beperkLijst(id, aantal) {
  const lijst = document.getElementById(id);
  if (!lijst) return;
  const knop = document.createElement('button');
  knop.className = 'toon-meer';
  (lijst.closest('table') || lijst).after(knop);
  let alles = false;
  const werkBij = () => {
    [...lijst.children].forEach((kind, i) => { kind.style.display = alles || i < aantal ? '' : 'none'; });
    knop.style.display = lijst.children.length > aantal ? '' : 'none';
    knop.textContent = alles ? 'Toon minder' : `Toon meer (${lijst.children.length - aantal})`;
  };
  knop.addEventListener('click', () => { alles = !alles; werkBij(); });
  new MutationObserver(werkBij).observe(lijst, { childList: true });
  werkBij();
}

document.addEventListener('DOMContentLoaded', () => {
  const balk = document.createElement('div');
  balk.className = 'tabgroepen';
  Object.entries(TABGROEPEN).forEach(([groep, tabs]) => {
    const knop = document.createElement('button');
    knop.className = 'tabgroep';
    knop.textContent = groep;
    knop.addEventListener('click', () => switchTab(document.querySelector(`.tab[data-tab="${tabs[0]}"]`)));
    balk.appendChild(knop);
  });
  document.querySelector('nav').before(balk);
  toonGroep('overzicht');

  beperkLijst('motiesTable', 10);

  const kaart = document.getElementById('activiteitHeatmap');
  if (kaart) new MutationObserver(scrollNaarVandaag).observe(kaart, { childList: true });
});
