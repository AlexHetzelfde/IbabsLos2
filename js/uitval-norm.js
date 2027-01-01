// Gedeelde hulpfuncties en vaste waarden.
function volledigeDekkingVanaf() {
  return '2026-08-13';
}
const EBS_WEEKNORM_PCT = 2;

function fmtDate(s, mode) {
  if (!s) return '—';
  try {
    const d = new Date(s + 'T00:00:00');
    return mode === 'short'
      ? d.toLocaleDateString('nl-NL', { day:'numeric', month:'short' })
      : d.toLocaleDateString('nl-NL', { day:'numeric', month:'short', year:'numeric' });
  } catch { return s; }
}

function esc(s) {
  return decodeerEntiteiten(String(s||'')).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

// Sommige bronnen leveren tekst met codes als &amp; of &#x2018; aan.
function decodeerEntiteiten(tekst) {
  const namen = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return tekst.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (alles, code) => {
    if (code[0] !== '#') return namen[code.toLowerCase()];
    const nummer = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return nummer <= 0x10FFFF ? String.fromCodePoint(nummer) : alles;
  });
}
