// Pàgina horaris/: tots els horaris en una sola pàgina. El bus de la platja ix de
// data/servei.json i les línies de la concessió CV-114, de data/linies.json.
import { IDIOMES, estableixIdioma, idioma, idiomaInicial, iniciaSelectorIdioma, marcaIdioma, durada, t } from './i18n.js';
import { diaMadrid } from './servei.js';
import { desa, iniciaVisualitzacio } from './preferencies.js';
import { TEXTOS_HORARIS } from './horaris-textos.js';

const $ = (sel) => document.querySelector(sel);
const escapa = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const h = (clau, valors = {}) => (TEXTOS_HORARIS[idioma()][clau] ?? clau).replace(/\{(\w+)\}/g, (m, k) => valors[k] ?? m);
const e = (clau, valors) => escapa(h(clau, valors));
let dades = null;
const NOTA_GVA = 'https://comunica.gva.es/es/detalle?id=419051935&site=373428693';

// Apartat plegable. El símbol de l'esquerra el posa el CSS; `xip` és el codi de la línia.
function apartat(id, xip, titol, contingut) {
  return '<details class="linia-h" id="' + escapa(id) + '"><summary><h2>' + (xip ? '<span class="xip">' + escapa(xip) + '</span> ' : '') +
    escapa(titol) + '</h2></summary><div class="contingut-h">' + contingut + '</div></details>';
}

const horaText = (hhmm) => Number(hhmm.slice(0, 2)) + (idioma() === 'en' ? ':' : '.') + hhmm.slice(3, 5);
function data(iso) {
  const d = iso.split('-');
  return idioma() === 'en' ? +d[2] + '/' + +d[1] + '/' + d[0] : +d[2] + '-' + +d[1] + '-' + d[0];
}
// Els noms de carrers i pobles es mostren en valencià en la versió anglesa.
const nom = (x) => (idioma() === 'es' ? x.es : x.va);
const text = (x) => x[idioma()] ?? x.va;

function platja(sv) {
  const hores = (tipus) => '<h3>' + escapa(t(tipus === 'laborables' ? 'horari.laborables' : 'horari.festius')) + '</h3><ul class="hores">' +
    sv.eixides[tipus].map((x) => '<li>' + horaText(x) + '</li>').join('') + '</ul>';
  return apartat('platja', h('h.platja'), h('h.platjaNom'),
    '<p>' + escapa(t('banner.temporal')) + (sv.gratuit ? ' ' + escapa(t('banner.gratuit')) : '') + ' ' +
    e('h.platjaText', { nom: nom(sv.parades[0].nom) }) + ' ' + escapa(t('horari.durada', { durada: durada(sv.durada_volta_minuts) })) + '</p>' +
    '<div class="parell"><div>' + hores('laborables') + '</div><div>' + hores('caps_de_setmana_i_festius') + '</div></div>' +
    '<p>' + e('h.notaGva') + ' <a href="' + escapa(NOTA_GVA) + '" rel="noopener">' + e('h.notaGvaEnllac') + '</a></p>' +
    '<p><a class="enllac" href="../#proper">' + e('h.platjaEnllac') + '</a></p>');
}

// En la 1B, el destí també nomena Oliva perquè hi passa abans d'arribar a Pego.
function desti(parades) {
  const final = parades[parades.length - 1];
  return final === 'Pego' ? h('h.i', { a: 'Oliva', b: final }) : final;
}

function taula(sentit) {
  const classe = (parada) => (parada === 'Oliva' ? ' class="oliva"' : '');
  const marcada = sentit.nota?.hora;
  return '<div class="taula-h"><table><caption>' + e('h.capA', { lloc: desti(sentit.parades) }) + '</caption><thead><tr>' +
    sentit.parades.map((p) => '<th scope="col"' + classe(p) + '><span>' + escapa(p) + '</span></th>').join('') + '</tr></thead><tbody>' +
    sentit.passades.map((passada) => '<tr>' + passada.map((x, i) => '<td' + classe(sentit.parades[i]) + '>' + horaText(x) + (x === marcada ? '*' : '') + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>' + (sentit.nota ? '<p class="nota">* ' + escapa(text(sentit.nota.text)) + '</p>' : '');
}

function linia(l) {
  return apartat(l.id, l.codi, l.nom,
    '<p>' + e('h.inici') + ' ' + escapa(text(l.per)) + ' ' + escapa(text(l.detall)) + ' ' + e('h.anunciada', { num: l.anunciada }) + '</p>' +
    l.horaris.map((b) => '<h3>' + e('h.' + b.dies) + '</h3><div class="parell">' + b.sentits.map((s) => '<div>' + taula(s) + '</div>').join('') + '</div>').join(''));
}

function parades(ps) {
  return apartat('parades', '', h('h.on'), '<p>' + e('h.onText') + '</p><div class="parell">' +
    ['cap_a_piles', 'des_de_piles'].map((sentit) => '<div><h3>' + e('h.' + sentit) + '</h3><ol>' +
      ps[sentit].map((p) => '<li>' + escapa(nom(p)) + '</li>').join('') + '</ol></div>').join('') + '</div>');
}

function fonts(sv, ls) {
  const font = (url, titol, mes) => '<li><a href="' + escapa(url) + '" rel="noopener">' + escapa(titol) + '</a>' + (mes ? '. ' + mes : '') + '</li>';
  return '<section class="fonts-h" id="fonts"><h2>' + e('h.fonts') + '</h2><ul>' +
    font(idioma() === 'es' ? sv.font.url.es : sv.font.url.va, h('h.platjaNom') + ': ' + t('banner.font')) +
    font(ls.font.url, text(ls.font.titol), e('h.pagines', { pagines: ls.linies.flatMap((l) => l.pagines.split(', ')).sort((a, b) => a - b).join(', ') })) +
    '</ul><p>' + e('h.noOficial') + '</p></section>';
}

// Amb text gran, les taules amb més pobles poden no cabre: es desplacen dins del seu
// marc, que en eixe cas ha de poder rebre el focus del teclat.
function ajustaTaules() {
  document.querySelectorAll('.taula-h').forEach((marc) => {
    if (marc.scrollWidth > marc.clientWidth) marc.tabIndex = 0;
    else marc.removeAttribute('tabindex');
  });
}

function pinta() {
  document.documentElement.lang = IDIOMES[idioma()];
  document.title = h('h.titol');
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.getAttribute('data-i18n')); });
  document.querySelectorAll('[data-h]').forEach((el) => { el.textContent = h(el.getAttribute('data-h')); });
  marcaIdioma();
  if (!dades) return;
  const { servei: sv, linies: ls } = dades;
  const pendent = diaMadrid(Date.now()) < ls.inici;
  const oberts = [...document.querySelectorAll('.linia-h[open]')].map((el) => el.id);
  $('#contingut-horaris').innerHTML =
    '<p class="avis-oficial">' + (pendent ? '<strong>' + e('h.noves') + '</strong> ' : '') + e('h.provisional', { data: data(ls.font.comprovat) }) + '</p>' +
    platja(sv) + ls.linies.map(linia).join('') + parades(ls.parades_oliva) + fonts(sv, ls);
  // En canviar d'idioma, els apartats oberts continuen oberts.
  oberts.forEach((id) => { document.getElementById(id).open = true; });
  ajustaTaules();
}

// Només hi ha un apartat obert alhora. El que s'obri es queda on era en la pantalla,
// encara que se'n plegue un de més amunt.
function obri(apartat) {
  const dalt = apartat.getBoundingClientRect().top;
  document.querySelectorAll('.linia-h[open]').forEach((el) => { el.open = el === apartat; });
  apartat.open = true;
  window.scrollBy(0, apartat.getBoundingClientRect().top - dalt);
}

// Els apartats ixen plegats: horaris/#1a obri el de la línia 1A i hi va.
function obriEnllacat() {
  const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!el) return;
  if (el.matches('.linia-h')) obri(el);
  el.scrollIntoView();
}

async function carrega(nomFitxer) {
  const res = await fetch('../data/' + nomFitxer + '.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(nomFitxer + ': ' + res.status);
  // El service worker marca les còpies desades amb la data.
  const desat = Date.parse(res.headers.get('x-desat-el'));
  return { json: await res.json(), desat: Number.isFinite(desat) ? desat : null };
}

async function inicia() {
  iniciaVisualitzacio();
  estableixIdioma(idiomaInicial());
  pinta();
  let desades = null;
  const pintaEstat = () => {
    const estat = $('#estat-xarxa');
    estat.hidden = desades === null;
    if (desades !== null) estat.textContent = t(navigator.onLine ? 'pwa.desadesEnLinia' : 'pwa.desades', { data: data(diaMadrid(desades)) });
  };
  iniciaSelectorIdioma((nou) => {
    estableixIdioma(nou);
    desa('idioma', nou);
    pinta();
    pintaEstat();
  });
  window.addEventListener('resize', ajustaTaules);
  window.addEventListener('hashchange', obriEnllacat);
  // Una taula plegada no té amplària: es mesura en obrir l'apartat («toggle» no bombolleja).
  document.addEventListener('toggle', ajustaTaules, true);
  // El teclat (Retorn i espai) també genera un clic en el «summary».
  $('#contingut-horaris').addEventListener('click', (ev) => {
    const apartat = ev.target.closest('.linia-h > summary')?.parentElement;
    if (!apartat || apartat.open) return;
    ev.preventDefault();
    obri(apartat);
  });
  document.addEventListener('click', (ev) => { if (ev.target.closest?.('[data-mode]')) ajustaTaules(); });
  try {
    const [servei, linies] = await Promise.all([carrega('servei'), carrega('linies')]);
    dades = { servei: servei.json, linies: linies.json };
    const dates = [servei.desat, linies.desat].filter((x) => x !== null);
    desades = dates.length ? Math.min(...dates) : null;
    pinta();
    pintaEstat();
  } catch (error) {
    dades = null;
    $('#error-dades').hidden = false;
    return;
  }
  obriEnllacat();
}

inicia();
