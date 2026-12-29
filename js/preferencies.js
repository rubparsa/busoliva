// Preferències desades i controls de visualització de la capçalera (contrast, text gran i
// mode fosc). Compartit per l'app i la pàgina d'horaris.
export function llig(clau) {
  try { return localStorage.getItem('busoliva.' + clau); } catch (e) { return null; }
}
export function desa(clau, valor) {
  try {
    if (valor === null) localStorage.removeItem('busoliva.' + clau);
    else localStorage.setItem('busoliva.' + clau, valor);
  } catch (e) { /* sense emmagatzematge: no es recorda */ }
}

const $ = (sel) => document.querySelector(sel);
const MODES = { contrast: 'alt-contrast', text: 'text-gran' };
const sistemaFosc = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
// Mode fosc: «1» forçat, «0» forçat clar; sense valor, segueix el sistema.
const esFosc = () => llig('fosc') === '1' || (llig('fosc') !== '0' && !!sistemaFosc && sistemaFosc.matches);
function aplicaModes() {
  Object.keys(MODES).forEach((mode) => {
    const actiu = llig(mode) === '1';
    document.documentElement.classList.toggle(MODES[mode], actiu);
    const boto = $('[data-mode="' + mode + '"]');
    if (boto) boto.setAttribute('aria-pressed', String(actiu));
  });
  const fosc = esFosc();
  document.documentElement.classList.toggle('fosc', fosc);
  document.documentElement.classList.toggle('clar', !fosc);
  $('[data-mode="fosc"]').setAttribute('aria-pressed', String(fosc));
  // La barra del navegador segueix el mode triat en l'app, no només el del sistema.
  const barra = llig('contrast') === '1' ? '#000000' : fosc ? '#08121C' : '#14324E';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = barra; });
}

export function iniciaVisualitzacio() {
  aplicaModes();
  document.addEventListener('click', (e) => {
    const modeBoto = e.target.closest ? e.target.closest('[data-mode]') : null;
    if (!modeBoto) return;
    const mode = modeBoto.getAttribute('data-mode');
    if (mode === 'fosc') desa('fosc', esFosc() ? '0' : '1');
    else desa(mode, llig(mode) === '1' ? null : '1');
    aplicaModes();
  });
  if (sistemaFosc && sistemaFosc.addEventListener) sistemaFosc.addEventListener('change', aplicaModes);
  // Menú «Aa» (només en pantalles estretes): contrast, text gran i mode fosc.
  const ajustosBoto = $('#ajustos-boto');
  const ajustos = $('#ajustos');
  const tancaAjustos = (enfoca) => {
    ajustos.classList.remove('obert');
    ajustosBoto.setAttribute('aria-expanded', 'false');
    if (enfoca) ajustosBoto.focus();
  };
  ajustosBoto.addEventListener('click', () => {
    const obri = !ajustos.classList.contains('obert');
    ajustos.classList.toggle('obert', obri);
    ajustosBoto.setAttribute('aria-expanded', String(obri));
    if (obri) ajustos.querySelector('button').focus();
  });
  // Es tanca en fer clic fora (també en el selector d'idioma, perquè no queden oberts
  // els dos menús) i quan el focus ix del menú.
  const dinsAjustos = (el) => !!el && (ajustos.contains(el) || ajustosBoto.contains(el));
  document.addEventListener('click', (e) => {
    if (ajustos.classList.contains('obert') && !dinsAjustos(e.target)) tancaAjustos(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ajustos.classList.contains('obert')) tancaAjustos(true); });
  [ajustos, ajustosBoto].forEach((el) => el.addEventListener('focusout', (e) => {
    if (ajustos.classList.contains('obert') && e.relatedTarget && !dinsAjustos(e.relatedTarget)) tancaAjustos(false);
  }));
}
