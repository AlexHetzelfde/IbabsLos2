// Bediening van de activiteitskaart en lange lijsten.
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
  beperkLijst('motiesTable', 10);

  const kaart = document.getElementById('activiteitHeatmap');
  if (kaart) new MutationObserver(scrollNaarVandaag).observe(kaart, { childList: true });
});

// Verborgen tabbladen hebben nog geen breedte. Teken zodra die bekend is en
// opnieuw bij een breedtewijziging, zonder filters of andere kaarten te resetten.
const grafieken = new WeakMap();
const grafiekObserver = new ResizeObserver(items => {
  for (const { target, contentRect } of items) {
    const breedte = Math.floor(contentRect.width);
    const grafiek = grafieken.get(target);
    if (!breedte || grafiek.breedte === breedte) continue;
    grafiek.breedte = breedte;
    target.innerHTML = grafiek.teken(breedte);
  }
});

function tekenOpBreedte(element, teken) {
  grafiekObserver.unobserve(element);
  grafieken.set(element, { teken });
  grafiekObserver.observe(element);
}
