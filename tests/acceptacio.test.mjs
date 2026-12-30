// Tests d'acceptació (Playwright + node:test). Execució: npm test
// Rellotge fixat amb page.clock, zona Europe/Madrid si no s'indica una altra,
// tessel·les del mapa avortades i comprovacions amb page.evaluate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { iniciaServidor } from './servidor.mjs';
import { TEXTOS } from '../js/i18n.js';
import { TEXTOS_HORARIS } from '../js/horaris-textos.js';
import '../js/valida-dades.js';

const llig = (ruta) => JSON.parse(readFileSync(new URL(ruta, import.meta.url), 'utf8'));
const servei = llig('../data/servei.json');
const festius = llig('../data/festius.json');
const linies = llig('../data/linies.json');
const avisos = llig('../data/avisos.json');
const parada = (num) => servei.parades.find((p) => p.num === num);
const TESSELES = /^https:\/\/tile\.openstreetmap\.org\//;
const VISTES = ['proper', 'anar', 'horari', 'mapa', 'linia', 'sobre'];

// Instant d'una hora de Madrid calculat sense el codi de l'app (CET/CEST).
function madrid(data, hhmm) {
  const [a, m, d] = data.split('-').map(Number);
  const ultimDiumenge = (mes) => { const t = new Date(Date.UTC(a, mes, 0)); return t.getUTCDate() - t.getUTCDay(); };
  const estiu = (m > 3 && m < 10) || (m === 3 && d >= ultimDiumenge(3)) || (m === 10 && d < ultimDiumenge(10));
  return new Date(`${data}T${hhmm}:00${estiu ? '+02:00' : '+01:00'}`);
}
const minuts = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmm = (min) => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');

let srv;
let navegador;
before(async () => {
  srv = await iniciaServidor();
  navegador = await chromium.launch();
});
after(async () => {
  await navegador.close();
  await srv.tanca();
});

async function obri({ hora, zona = 'Europe/Madrid', amplada = 360, geolocation, servidor = srv, abans, serviceWorkers } = {}) {
  const context = await navegador.newContext({
    timezoneId: zona,
    locale: 'ca-ES',
    viewport: { width: amplada, height: 740 },
    geolocation,
    permissions: geolocation ? ['geolocation'] : [],
    serviceWorkers,
  });
  await context.route(TESSELES, (ruta) => ruta.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !TESSELES.test(m.location().url || '')) errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  if (hora) await page.clock.setFixedTime(hora);
  if (abans) await abans(context);
  await page.goto(servidor.url);
  await page.waitForSelector('#proper-parada[data-num]', { state: 'attached' });
  return { context, page, errors };
}

async function triaParada(page, num) {
  await page.click('#triador summary');
  await page.fill('#cerca', String(num));
  await page.click(`#llista-parades button[data-num="${num}"]`);
  await page.waitForFunction((n) => document.querySelector('#proper-parada').dataset.num === String(n), num);
}

const proper = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  return {
    parada: q('#proper-parada').dataset.num,
    hora: q('#proper-hora').dataset.hora,
    data: q('#proper-hora').dataset.data,
    minuts: q('#proper-compte').dataset.minuts,
    compte: q('#proper-compte').textContent,
    textHora: q('#proper-hora').textContent,
    avis: q('#proper-avis').hidden ? '' : q('#proper-avis').textContent,
  };
});

async function vesA(page, vista) {
  await page.evaluate((v) => { location.hash = '#' + v; }, vista);
  await page.waitForFunction((v) => !document.querySelector('#vista-' + v).hidden, vista);
  if (vista === 'mapa') {
    await page.waitForFunction(() => document.querySelector('#mapa.leaflet-container .leaflet-marker-icon') || !document.querySelector('#mapa-avis').hidden);
  }
}

const esperaServiceWorker = (page) => page.evaluate(async () => {
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    await new Promise((resol) => navigator.serviceWorker.addEventListener('controllerchange', resol, { once: true }));
  }
});

test('Les dades publicades tenen els camps que utilitza l’app', () => {
  for (const fitxer of ['servei.json', 'festius.json', 'avisos.json', 'linies.json', 'recorregut.geojson', 'carrers.json']) {
    const ruta = 'data/' + fitxer;
    assert.ok(globalThis.validaDadesBusOliva(ruta, llig('../' + ruta)), ruta);
  }
});

test('El validador rebutja línies i enllaços d’avisos mal escrits', () => {
  const valida = (fitxer, original, canvia) => {
    const copia = structuredClone(original);
    canvia(copia);
    return globalThis.validaDadesBusOliva(fitxer, copia);
  };
  const sentit = (x) => x.linies[1].horaris[1].sentits[0];
  assert.equal(valida('data/linies.json', linies, () => {}), true);
  assert.equal(valida('data/linies.json', linies, (x) => sentit(x).passades[0].pop()), false, 'falta una hora');
  assert.equal(valida('data/linies.json', linies, (x) => { sentit(x).passades[0][5] = '01:16'; }), false, 'hores desordenades');
  assert.equal(valida('data/linies.json', linies, (x) => { sentit(x).nota.hora = '11:17'; }), false, 'nota sense hora');
  assert.equal(valida('data/linies.json', linies, (x) => { delete x.linies[2].per.en; }), false, 'falta una traducció');
  const avis = { avisos: [{ inici: '2026-12-29', text: { va: 'a', es: 'a', en: 'a' }, enllac: { url: 'horaris/', text: { va: 'b', es: 'b', en: 'b' } } }] };
  const ambUrl = (url) => valida('data/avisos.json', avis, (x) => { x.avisos[0].enllac.url = url; });
  for (const url of ['horaris/', '#horari', 'horaris/#1a', 'https://www.oliva.es/']) assert.equal(ambUrl(url), true, url);
  for (const url of ['javascript:alert(1)', '//exemple.com', '', null]) assert.equal(ambUrl(url), false, String(url));
});

test('1. Dilluns 2026-11-02 a les 07:20, parada 1 → pròxim bus a les 7.30, falten 10 min', async () => {
  const { context, page } = await obri({ hora: madrid('2026-11-02', '07:20') });
  await triaParada(page, 1);
  const r = await proper(page);
  assert.deepEqual(
    { parada: r.parada, data: r.data, hora: r.hora, minuts: r.minuts, compte: r.compte, textHora: r.textHora },
    { parada: '1', data: '2026-11-02', hora: '07:30', minuts: '10', compte: '10 min', textHora: 'a les 7.30' },
  );
  await context.close();
});

test('2. Divendres 2026-11-06 a les 18:40, parada 1 → pròxim bus dissabte a les 9.00', async () => {
  const { context, page } = await obri({ hora: madrid('2026-11-06', '18:40') });
  await triaParada(page, 1);
  const r = await proper(page);
  assert.equal(r.data, '2026-11-07');
  assert.equal(new Date(`${r.data}T12:00:00Z`).getUTCDay(), 6, 'ha de ser dissabte');
  assert.equal(r.hora, '09:00');
  assert.equal(r.textHora, 'demà a les 9.00');
  assert.equal(r.avis, 'Hui ja no hi ha més busos.');
  await context.close();
});

test('2b. Després de l\'última eixida, una parada intermèdia avisa que el bus encara pot estar de camí', async () => {
  const { context, page } = await obri({ hora: madrid('2026-11-06', '18:40') });
  await triaParada(page, 15);
  assert.equal((await proper(page)).avis,
    'Hui ja no hi ha més busos. El bus que ha eixit de la parada 1 a les 18.30 encara pot passar per esta parada.');
  await context.close();
  // Passada la durada de la volta (60 min), ja no s'avisa.
  const tard = await obri({ hora: madrid('2026-11-06', '19:31') });
  await triaParada(tard.page, 15);
  assert.equal((await proper(tard.page)).avis, 'Hui ja no hi ha més busos.');
  await tard.context.close();
});

test("2c. Amb un bus fent la volta, el compte enrere d'una parada intermèdia avisa que encara pot passar", async () => {
  const { context, page } = await obri({ hora: madrid('2026-11-02', '07:45') });
  await triaParada(page, 10);
  const r = await proper(page);
  assert.equal(r.minuts, '45');
  assert.equal(r.avis, 'El bus que ha eixit de la parada 1 a les 7.30 encara pot passar per esta parada.');
  await triaParada(page, 1);
  assert.equal((await proper(page)).avis, '', 'en la parada 1 no cal');
  await context.close();
});

test('3. Dissabte 2026-11-07 a les 10:00, parada 1 → 11.00', async () => {
  const { context, page } = await obri({ hora: madrid('2026-11-07', '10:00') });
  await triaParada(page, 1);
  const r = await proper(page);
  assert.deepEqual({ data: r.data, hora: r.hora, minuts: r.minuts, textHora: r.textHora },
    { data: '2026-11-07', hora: '11:00', minuts: '60', textHora: 'a les 11.00' });
  await context.close();
});

test('4. Dia laborable de festius.json → horari de festius', async () => {
  const festiu = festius.festius.find((f) => f.data >= servei.vigent_des_de && [1, 2, 3, 4, 5].includes(new Date(`${f.data}T12:00:00Z`).getUTCDay()));
  assert.ok(festiu, 'cal algun festiu en dia laborable dins del període del servei');
  const esperada = servei.eixides.caps_de_setmana_i_festius.find((h) => h >= '08:00');
  const laborable = servei.eixides.laborables.find((h) => h >= '08:00');
  assert.notEqual(esperada, laborable, 'les dues taules han de donar hores diferents perquè el test discrimine');
  const { context, page } = await obri({ hora: madrid(festiu.data, '08:00') });
  await triaParada(page, 1);
  const r = await proper(page);
  assert.deepEqual({ data: r.data, hora: r.hora }, { data: festiu.data, hora: esperada });
  await vesA(page, 'horari');
  const h = await page.evaluate(() => ({
    taulaHui: document.querySelector('#horari-taules table.hui').dataset.tipus,
    text: document.querySelector('#horari-hui').textContent,
  }));
  assert.equal(h.taulaHui, 'caps_de_setmana_i_festius');
  assert.ok(h.text.includes(festiu.nom.va), h.text);
  await context.close();
});

test('5. Zona America/New_York, dilluns a les 12:00 de Madrid, parada 1 → 12.30', async () => {
  const { context, page } = await obri({ hora: madrid('2026-11-02', '12:00'), zona: 'America/New_York' });
  await triaParada(page, 1);
  const r = await page.evaluate(() => ({
    zona: Intl.DateTimeFormat().resolvedOptions().timeZone,
    hora: document.querySelector('#proper-hora').dataset.hora,
    textHora: document.querySelector('#proper-hora').textContent,
  }));
  assert.deepEqual(r, { zona: 'America/New_York', hora: '12:30', textHora: 'a les 12.30' });
  await context.close();
});

test('6. Geolocalització en les coordenades de la parada 8 → la més propera és la 8', async () => {
  const p8 = parada(8);
  // Primer, amb data/carrers.json buit, per a provar la línia recta corregida.
  const { context, page } = await obri({
    hora: madrid('2026-11-02', '09:00'),
    geolocation: { latitude: p8.lat, longitude: p8.lon },
    abans: (context) => context.route('**/data/carrers.json', (ruta) => ruta.fulfill({ json: { nodes: [], arestes: [] } })),
  });
  await page.click('#boto-ubicacio');
  await page.waitForSelector('#llista-properes li');
  const r = await page.evaluate(() => ({
    triada: document.querySelector('#proper-parada').dataset.num,
    properes: [...document.querySelectorAll('#llista-properes button')].map((b) => b.dataset.num),
    detall: document.querySelector('#llista-properes .detall').textContent,
  }));
  assert.equal(r.triada, '8');
  assert.equal(r.properes[0], '8');
  assert.equal(r.properes.length, 3, 'la més propera i 2 alternatives');
  // Sense xarxa de carrers: línia recta corregida i marcada com a aproximada.
  assert.match(r.detall, /^0 m · uns 0 min a peu \(aprox\.\)$/);
  await context.close();

  // Amb xarxa de carrers: distància pel carrer, calculada en el mòbil. Xarxa de prova en L
  // que va de la parada 8 a la 9 passant per la cantonada (lat de la 9, lon de la 8).
  const p9 = parada(9);
  const e5 = (x) => Math.round(x * 1e5);
  const cantonada = { lat: p9.lat, lon: p8.lon };
  const tram = (a, b) => Math.round(2 * 6371008.8 * Math.asin(Math.sqrt(Math.sin((b.lat - a.lat) * Math.PI / 360) ** 2 +
    Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin((b.lon - a.lon) * Math.PI / 360) ** 2)));
  const xarxa = {
    nodes: [e5(p8.lat), e5(p8.lon), e5(cantonada.lat), e5(cantonada.lon), e5(p9.lat), e5(p9.lon)],
    arestes: [0, 1, tram(p8, cantonada), 1, 2, tram(cantonada, p9)],
  };
  const segon = await obri({
    hora: madrid('2026-11-02', '09:00'),
    geolocation: { latitude: p8.lat, longitude: p8.lon },
    abans: (context) => context.route('**/data/carrers.json', (ruta) => ruta.fulfill({ json: xarxa })),
  });
  await segon.page.click('#boto-ubicacio');
  await segon.page.waitForSelector('#llista-properes li');
  const primera = await segon.page.evaluate(() => document.querySelector('#llista-properes button').dataset.num);
  assert.equal(primera, '8');
  await triaParada(segon.page, 9);
  const apeu = await segon.page.evaluate(() => document.querySelector('#ubic-apeu').textContent);
  const metres9 = xarxa.arestes[2] + xarxa.arestes[5];
  const recta9 = Math.ceil(tram(p8, p9) * 1.3 / 75);
  assert.notEqual(Math.ceil(metres9 / 75), recta9, 'la xarxa de prova ha de donar un resultat diferent de la línia recta');
  assert.match(apeu, new RegExp(`uns ${Math.ceil(metres9 / 75)} min`), apeu);
  await segon.context.close();
});

test('6b. Geolocalització lluny d\'Oliva (València) → no canvia la parada triada ni dona minuts a peu', async () => {
  const { context, page } = await obri({
    hora: madrid('2026-11-02', '09:00'),
    geolocation: { latitude: 39.4699, longitude: -0.3763 },
    abans: (c) => c.addInitScript(() => localStorage.setItem('busoliva.parada', '5')),
  });
  await page.click('#boto-ubicacio');
  await page.waitForFunction(() => /km/.test(document.querySelector('#ubic-estat').textContent));
  const r = await page.evaluate(() => ({
    triada: document.querySelector('#proper-parada').dataset.num,
    estat: document.querySelector('#ubic-estat').textContent,
    properes: document.querySelector('#ubic-properes').hidden,
    apeu: document.querySelector('#ubic-apeu').hidden,
  }));
  assert.equal(r.triada, '5');
  assert.match(r.estat, /^La parada més pròxima és a \d+,\d km\. Tria la parada a mà\.$/);
  assert.ok(r.properes && r.apeu, 'ni parades més properes ni minuts a peu');
  await context.close();
});

test('6d. En obrir l\'app, la ubicació només es demana sola si el permís ja està concedit', async () => {
  const compta = (c) => c.addInitScript(() => {
    localStorage.setItem('busoliva.ubicacio', '1'); // marca que deixaven les versions anteriors
    window.peticionsUbicacio = 0;
    const original = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
    navigator.geolocation.getCurrentPosition = (...args) => { window.peticionsUbicacio++; return original(...args); };
  });
  const sense = await obri({ hora: madrid('2026-11-02', '09:00'), abans: compta });
  await sense.page.waitForTimeout(300);
  assert.equal(await sense.page.evaluate(() => window.peticionsUbicacio), 0, 'sense permís concedit no es demana la ubicació');
  await sense.context.close();

  const p8 = parada(8);
  const amb = await obri({ hora: madrid('2026-11-02', '09:00'), geolocation: { latitude: p8.lat, longitude: p8.lon }, abans: compta });
  await amb.page.waitForFunction(() => document.querySelector('#proper-parada').dataset.num === '8');
  assert.equal(await amb.page.evaluate(() => window.peticionsUbicacio), 1);
  await amb.context.close();
});

test('6c. Refrescar les dades després de geolocalitzar conserva la parada i actualitza la distància', async () => {
  const p8 = parada(8);
  const dades = structuredClone(servei);
  const p8Refresc = dades.parades.find((p) => p.num === 8);
  const { context, page, errors } = await obri({
    hora: madrid('2026-11-02', '09:00'),
    geolocation: { latitude: p8.lat, longitude: p8.lon },
    serviceWorkers: 'block',
    abans: async (c) => {
      await c.route('**/data/servei.json', (ruta) => ruta.fulfill({ json: dades }));
      await c.route('**/data/carrers.json', (ruta) => ruta.fulfill({ json: { nodes: [], arestes: [] } }));
    },
  });
  try {
    await page.click('#boto-ubicacio');
    const apeu = page.locator('#ubic-apeu');
    const detall = page.locator('#llista-properes button[data-num="8"] .detall');
    await apeu.waitFor();
    const inicial = await apeu.textContent();
    assert.match(inicial, /uns 0 min/);
    assert.match(await detall.textContent(), /^0 m/);

    // El nom permet esperar que cada resposta ja s'haja aplicat a la vista.
    p8Refresc.nom.va = 'Parada 8 · nom actualitzat';
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.getByText(p8Refresc.nom.va, { exact: false }).and(page.locator('#proper-parada')).waitFor();
    assert.equal(await apeu.textContent(), inicial);
    assert.match(await detall.textContent(), /^0 m/);
    assert.deepEqual(errors, []);

    // 0,001 graus de latitud són uns 111 m. Amb el factor 1,3 són 140 m arredonits i 2 min a peu.
    p8Refresc.lat += 0.001;
    p8Refresc.nom.va = 'Parada 8 · coordenades actualitzades';
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.getByText(p8Refresc.nom.va, { exact: false }).and(page.locator('#proper-parada')).waitFor();
    assert.equal(await page.locator('#proper-parada').getAttribute('data-num'), '8');
    assert.match(await apeu.textContent(), /uns 2 min/);
    assert.match(await detall.textContent(), /^140 m · uns 2 min/);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('7. De la parada 9 a la parada 1 → arribada aproximada segons els minuts de servei.json', async () => {
  const origen = parada(9);
  const desti = parada(1);
  const { context, page } = await obri({ hora: madrid('2026-11-02', '08:00') });
  await vesA(page, 'anar');
  await page.selectOption('#anar-origen', origen.punt);
  await page.selectOption('#anar-desti', desti.punt);
  await page.waitForSelector('#anar-arribada');
  const r = await page.evaluate(() => {
    const dades = (id) => (document.querySelector(id) ? { ...document.querySelector(id).dataset } : null);
    return { puja: dades('#anar-puja'), arribada: dades('#anar-arribada'), eixida: dades('#anar-eixida'), text: document.querySelector('#anar-arribada').textContent };
  });
  // Com que és un circuit, la parada 1 com a destí és la del final del recorregut.
  const i = servei.parades.indexOf(origen);
  const final = servei.parades.find((p, j) => j > i && p.punt === desti.punt);
  assert.equal(r.puja.num, '9');
  assert.equal(r.arribada.num, String(final.num));
  if (origen.minuts_des_de_eixida != null && final.minuts_des_de_eixida != null) {
    const eixida = servei.eixides.laborables.find((h) => minuts(h) + origen.minuts_des_de_eixida >= minuts('08:00'));
    assert.deepEqual(r.puja, { num: '9', hora: hhmm(minuts(eixida) + origen.minuts_des_de_eixida), data: '2026-11-02' });
    assert.deepEqual(r.arribada, { num: String(final.num), hora: hhmm(minuts(eixida) + final.minuts_des_de_eixida), data: '2026-11-02' });
    assert.match(r.text, /aprox\.$/);
  } else {
    // Sense hores de pas conegudes, no s'inventa l'arribada: es dona la pròxima eixida de la parada 1.
    assert.equal(r.arribada.hora, undefined);
    assert.deepEqual(r.eixida, { hora: servei.eixides.laborables.find((h) => h >= '08:00'), data: '2026-11-02' });
  }
  await context.close();
});

test('8. Sense connexió, després d\'una primera visita: pròxim bus i horari visibles i avís en el mapa', async () => {
  const propi = await iniciaServidor();
  const { context, page } = await obri({ hora: madrid('2026-11-02', '09:00'), servidor: propi });
  await esperaServiceWorker(page);
  await propi.tanca();
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#proper-hora[data-hora]');
  const r = await page.evaluate(() => ({
    enLinia: navigator.onLine,
    hora: document.querySelector('#proper-hora').dataset.hora,
    xarxa: document.querySelector('#estat-xarxa').hidden ? '' : document.querySelector('#estat-xarxa').textContent,
  }));
  assert.equal(r.enLinia, false);
  assert.equal(r.hora, '09:30');
  assert.match(r.xarxa, /^Sense connexió: es mostren les dades desades el \d+-\d+-\d{4} a les \d+\.\d\d\.$/);
  await vesA(page, 'horari');
  const files = await page.evaluate(() => document.querySelectorAll('#horari-taules tbody tr').length);
  assert.equal(files, servei.eixides.laborables.length + servei.eixides.caps_de_setmana_i_festius.length);
  await vesA(page, 'mapa');
  const avis = await page.evaluate(() => (document.querySelector('#mapa-avis').hidden ? '' : document.querySelector('#mapa-avis').textContent));
  assert.match(avis, /^Sense connexió: el mapa no es pot carregar/);
  await context.close();
});

test('8a. El service worker conserva el servei i els festius amb errors HTTP o JSON invàlid', async () => {
  const errors = new Map();
  const propi = await iniciaServidor(0, (url, res) => {
    const resposta = errors.get(url.pathname);
    if (!resposta) return false;
    res.writeHead(resposta.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(resposta.cos);
    return true;
  });
  const festiu = festius.festius.find((f) => f.data >= servei.vigent_des_de &&
    [1, 2, 3, 4, 5].includes(new Date(`${f.data}T12:00:00Z`).getUTCDay()));
  const esperada = servei.eixides.caps_de_setmana_i_festius.find((h) => h >= '08:00');
  const { context, page } = await obri({ hora: madrid(festiu.data, '08:00'), servidor: propi });
  try {
    await esperaServiceWorker(page);
    const estatXarxa = page.locator('#estat-xarxa');
    const refresca = () => page.evaluate(() => window.dispatchEvent(new Event('online')));

    // Falla només el calendari. Amb connexió, el pròxim bus continua sent el de festiu.
    errors.set('/busoliva/data/festius.json', { status: 503, cos: '{}' });
    await refresca();
    await estatXarxa.waitFor();
    assert.match(await estatXarxa.textContent(), /^Es mostren dades desades el /);
    assert.equal((await proper(page)).hora, esperada);

    // Prova amb una pàgina nova per a comprovar la memòria cau del service worker.
    errors.set('/busoliva/data/festius.json', { status: 200, cos: '{"festius":[{}]}' });
    errors.set('/busoliva/data/servei.json', { status: 200, cos: '{' });
    await page.reload();
    await page.waitForSelector('#proper-hora[data-hora]');
    assert.equal((await proper(page)).hora, esperada);
    assert.match(await estatXarxa.textContent(), /^Es mostren dades desades el /);

    // Ara falla el servei amb 503, i el calendari torna bé. El servei de reserva
    // encara és vàlid perquè el JSON trencat no l'ha substituït.
    errors.set('/busoliva/data/servei.json', { status: 503, cos: '{}' });
    errors.delete('/busoliva/data/festius.json');
    await page.reload();
    await page.waitForSelector('#proper-hora[data-hora]');
    assert.equal((await proper(page)).hora, esperada);
    assert.match(await estatXarxa.textContent(), /^Es mostren dades desades el /);

    errors.clear();
    await refresca();
    await estatXarxa.waitFor({ state: 'hidden' });
    assert.equal((await proper(page)).hora, esperada);
  } finally {
    await context.close();
    await propi.tanca();
  }
});

test('8b. El service worker s’instal·la amb el traçat i els avisos inaccessibles', async () => {
  let peticionsMapa = 0;
  const propi = await iniciaServidor(0, (url, res) => {
    if (url.pathname.endsWith('/recorregut.geojson')) peticionsMapa += 1;
    else if (!url.pathname.endsWith('/avisos.json')) return false;
    res.destroy();
    return true;
  });
  const { context, page } = await obri({ hora: madrid('2026-11-02', '09:00'), servidor: propi });
  try {
    await esperaServiceWorker(page);
    assert.equal(peticionsMapa, 0, 'el traçat només es demana en obrir el mapa');
    assert.match(await page.locator('#estat-xarxa').textContent(), /Els avisos del servei no estan disponibles/);
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector('#proper-hora[data-hora]');
    assert.equal((await proper(page)).hora, '09:30');
  } finally {
    await context.close();
    await propi.tanca();
  }
});

test('8c. Sense service worker, avisa si falta el calendari i conserva el que ja ha carregat', async () => {
  let calendari = false;
  const festiu = festius.festius.find((f) => f.data >= servei.vigent_des_de &&
    [1, 2, 3, 4, 5].includes(new Date(`${f.data}T12:00:00Z`).getUTCDay()));
  const esperada = servei.eixides.caps_de_setmana_i_festius.find((h) => h >= '08:00');
  const { context, page } = await obri({
    hora: madrid(festiu.data, '08:00'),
    serviceWorkers: 'block',
    abans: (c) => c.route('**/data/festius.json', (ruta) => calendari
      ? ruta.fulfill({ json: festius })
      : ruta.fulfill({ status: 503 })),
  });
  try {
    const estatXarxa = page.locator('#estat-xarxa');
    const refresca = () => page.evaluate(() => window.dispatchEvent(new Event('online')));
    assert.match(await estatXarxa.textContent(), /El calendari de festius no està disponible/);
    calendari = true;
    await refresca();
    await estatXarxa.waitFor({ state: 'hidden' });
    assert.equal((await proper(page)).hora, esperada);

    calendari = false;
    await refresca();
    await estatXarxa.waitFor();
    assert.match(await estatXarxa.textContent(), /^Es mostren dades desades el /);
    assert.equal((await proper(page)).hora, esperada);
  } finally {
    await context.close();
  }
});

test('9. Valencià → castellà → anglès sense claus sense traduir, i l\'idioma es manté', async () => {
  const claus = Object.keys(TEXTOS.va);
  assert.deepEqual(Object.keys(TEXTOS.es).sort(), [...claus].sort());
  assert.deepEqual(Object.keys(TEXTOS.en).sort(), [...claus].sort());
  const p5 = parada(5);
  const { context, page } = await obri({ hora: madrid('2026-11-02', '09:00'), geolocation: { latitude: p5.lat, longitude: p5.lon } });
  await page.click('#boto-ubicacio');
  await page.waitForSelector('#llista-properes li');
  const escaneja = () => page.evaluate((claus) => {
    const atributs = [...document.querySelectorAll('[aria-label], [title], [placeholder], [alt]')]
      .map((e) => ['aria-label', 'title', 'placeholder', 'alt'].map((a) => e.getAttribute(a) || '').join(' '));
    const text = [document.title, document.body.innerText].concat(atributs).join('\n');
    return {
      lang: document.documentElement.lang,
      claus: claus.filter((c) => text.includes(c)),
      plantilles: text.match(/\{\w+\}/g) || [],
    };
  }, claus);
  for (const [boto, lang, nav] of [[null, 'ca-ES-valencia', 'Horari'], ['es', 'es', 'Horario'], ['en', 'en', 'Timetable']]) {
    if (boto) {
      await page.click('#idioma-boto');
      await page.click(`#idioma-menu button[data-idioma="${boto}"]`);
    }
    for (const vista of VISTES) {
      await vesA(page, vista);
      if (vista === 'anar') await page.selectOption('#anar-desti', parada(9).punt);
      const r = await escaneja();
      assert.deepEqual(r, { lang, claus: [], plantilles: [] }, `${lang} · ${vista}`);
    }
    const textNav = await page.evaluate(() => document.querySelector('a[data-vista="horari"]').textContent);
    assert.equal(textNav, nav);
  }
  // En anglès, el nom oficial en valencià.
  await vesA(page, 'proper');
  const nomEn = await page.evaluate(() => document.querySelector('#proper-parada').textContent);
  assert.ok(nomEn.includes(p5.nom.va), nomEn);
  await page.reload();
  await page.waitForSelector('#proper-parada[data-num]');
  const desat = await page.evaluate(() => ({ lang: document.documentElement.lang, nav: document.querySelector('a[data-vista="horari"]').textContent }));
  assert.deepEqual(desat, { lang: 'en', nav: 'Timetable' });
  await context.close();
});

test("9b. Els menús d'idioma i «Aa» es tanquen en eixir-ne amb Tab i no queden oberts alhora", async () => {
  const { context, page } = await obri({ hora: madrid('2026-11-02', '10:00') });
  const obert = () => page.evaluate(() => ({
    idioma: !document.querySelector('#idioma-menu').hidden,
    aa: document.querySelector('#ajustos').classList.contains('obert'),
  }));
  await page.click('#ajustos-boto');
  assert.deepEqual(await obert(), { idioma: false, aa: true });
  await page.click('#idioma-boto');
  assert.deepEqual(await obert(), { idioma: true, aa: false });
  await page.click('#ajustos-boto');
  assert.deepEqual(await obert(), { idioma: false, aa: true });
  // Tab des de l'última opció d'«Aa» ix del menú i el tanca.
  await page.focus('#ajustos [data-mode="fosc"]');
  await page.keyboard.press('Tab');
  assert.deepEqual(await obert(), { idioma: false, aa: false });
  // Tab des de l'última opció d'idioma també.
  await page.click('#idioma-boto');
  await page.focus('#idioma-menu [data-idioma="en"]');
  await page.keyboard.press('Tab');
  assert.deepEqual(await obert(), { idioma: false, aa: false });
  await context.close();
});

test("9d. «Instal·la l'app» només es mostra si hi ha diàleg del navegador o en iOS", async () => {
  // Bloqueja el beforeinstallprompt real perquè la prova no depenga de Chromium.
  const blocaReal = (context) => context.addInitScript(() => {
    window.addEventListener('beforeinstallprompt', (e) => { if (e.isTrusted) e.stopImmediatePropagation(); }, true);
  });
  const visible = (page) => page.evaluate(() => !document.querySelector('#boto-installa').hidden);

  // Escriptori sense diàleg (Firefox, o Chrome amb l'app ja instal·lada): ocult.
  const { context, page } = await obri({ hora: madrid('2026-11-02', '10:00'), abans: blocaReal });
  assert.equal(await visible(page), false, 'sense diàleg, el botó no es mostra');
  // Arriba el diàleg: es mostra, el clic el crida i després s'amaga.
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => { window.__cridat = true; return Promise.resolve(); };
    window.dispatchEvent(e);
  });
  assert.equal(await visible(page), true, 'amb diàleg, el botó es mostra');
  await page.click('#boto-installa');
  assert.equal(await page.evaluate(() => window.__cridat), true);
  assert.equal(await visible(page), false, 'després del diàleg, el botó s\'amaga');
  assert.notEqual(await page.evaluate(() => location.hash), '#sobre');
  // appinstalled també l'amaga.
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => Promise.resolve();
    window.dispatchEvent(e);
    window.dispatchEvent(new Event('appinstalled'));
  });
  assert.equal(await visible(page), false, 'després d\'instal·lar, el botó s\'amaga');
  await context.close();

  // iPhone: es mostra i porta a les instruccions de «Sobre l'app».
  const ios = await navegador.newContext({
    locale: 'ca-ES',
    viewport: { width: 360, height: 740 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  await blocaReal(ios);
  const pIos = await ios.newPage();
  await pIos.clock.setFixedTime(madrid('2026-11-02', '10:00'));
  await pIos.goto(srv.url);
  await pIos.waitForSelector('#proper-parada[data-num]', { state: 'attached' });
  assert.equal(await visible(pIos), true, 'en iOS, el botó es mostra');
  await pIos.click('#boto-installa');
  await pIos.waitForFunction(() => location.hash === '#sobre' && document.activeElement.id === 'installa-ios');
  await ios.close();
});

test('9c. En alt contrast, el focus de la parada seleccionada en «Línia» té el contorn negre', async () => {
  const { context, page } = await obri({ hora: madrid('2026-11-02', '10:00') });
  await vesA(page, 'linia');
  const ombra = await page.evaluate(() => {
    document.documentElement.classList.add('alt-contrast');
    const b = document.querySelector('.linia-text .parada[aria-current="true"]');
    b.focus();
    return getComputedStyle(b).boxShadow;
  });
  assert.match(ombra, /rgb\(0, 0, 0\) 0px 0px 0px 7px/);
  await context.close();
});

// Obri la pàgina d'horaris i espera que estiga pintada.
async function obriHoraris(page, servidor = srv, fragment = '') {
  await page.goto(servidor.url + 'horaris/' + fragment);
  await page.waitForSelector('#fonts');
}
const desplegaHoraris = (page) => page.evaluate(() => document.querySelectorAll('.linia-h').forEach((d) => { d.open = true; }));
const apartatsOberts = (page) => page.evaluate(() => [...document.querySelectorAll('.linia-h[open]')].map((d) => d.id));
const taulesHoraris = (page) => page.evaluate(() => [...document.querySelectorAll('.taula-h table')].map((taula) => ({
  parades: [...taula.querySelectorAll('th')].map((x) => x.textContent),
  passades: [...taula.querySelectorAll('tbody tr')].map((tr) => [...tr.cells].map((x) => x.textContent)),
})));

test('9i. Tota la fila de «Línia» i tota la targeta de l’altra vorera es poden tocar', async () => {
  const { context, page, errors } = await obri({ hora: madrid('2026-11-02', '10:00') });
  await vesA(page, 'linia');
  const fila = page.locator('.linia-fila').nth(5);
  const { width, height } = await fila.boundingBox();
  await fila.click({ position: { x: width - 4, y: height - 4 } });
  await page.waitForFunction(() => document.querySelector('#proper-parada').dataset.num === '6');
  const vorera = page.locator('#vorera');
  await vorera.scrollIntoViewIfNeeded();
  await vorera.click({ position: { x: 6, y: 20 } });
  await page.waitForFunction(() => document.querySelector('#proper-parada').dataset.num === '13');
  assert.deepEqual(errors, []);
  await context.close();
});

test('9j. En carregar, l’avís no espenta la navegació ni es mou la pantalla', async () => {
  const { context, page } = await obri({
    hora: madrid(avisos.avisos[0].inici, '09:00'),
    abans: async (c) => {
      await c.addInitScript(() => {
        window.salts = 0;
        new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.salts += e.value; })).observe({ type: 'layout-shift', buffered: true });
      });
      // Les dades arriben tard, com en una connexió lenta.
      await c.route('**/data/*.json', async (ruta) => { await new Promise((ok) => setTimeout(ok, 500)); await ruta.continue(); });
    },
  });
  await page.waitForTimeout(500);
  assert.notEqual(await page.textContent('#avisos'), '');
  const salts = await page.evaluate(() => window.salts);
  assert.ok(salts < 0.05, `salts acumulats: ${salts}`);
  await context.close();
});

test('9k. El text fix de la capçalera i del bàner coincidix amb i18n.js', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const fixos = [...html.matchAll(/data-i18n="([^"]+)"[^>]*>([^<]+)</g)];
  assert.ok(fixos.length > 0);
  for (const [, clau, text] of fixos) assert.equal(text, TEXTOS.va[clau], clau);
});

test('9e. L’avís de les línies noves enllaça amb els horaris i caduca', async () => {
  const [avis] = avisos.avisos;
  const { context, page, errors } = await obri({ hora: madrid(avis.inici, '09:00') });
  assert.equal(await page.textContent('#avisos'), `${avis.text.va} ${avis.enllac.text.va}`);
  await page.click('#avisos a');
  await page.waitForSelector('#fonts');
  assert.equal(new URL(page.url()).pathname, new URL('horaris/', srv.url).pathname);
  await page.click('.peu a');
  await page.waitForSelector('#proper-parada[data-num]', { state: 'attached' });
  assert.deepEqual(errors, []);
  await context.close();
  const despres = await obri({ hora: madrid('2027-04-01', '09:00') });
  assert.equal(await despres.page.textContent('#avisos'), '');
  await despres.context.close();
});

test('9f. La pàgina d’horaris mostra totes les hores en els tres idiomes', async () => {
  const claus = Object.keys(TEXTOS_HORARIS.va);
  for (const idioma of ['es', 'en']) assert.deepEqual(Object.keys(TEXTOS_HORARIS[idioma]).sort(), [...claus].sort());
  const { context, page, errors } = await obri({ hora: madrid('2026-12-29', '09:00') });
  await obriHoraris(page, srv, '#7');
  assert.ok(await page.evaluate(() => Math.abs(document.getElementById('7').getBoundingClientRect().top) < 5), 'va a l’apartat enllaçat');
  assert.deepEqual(await apartatsOberts(page), ['7']);
  await desplegaHoraris(page);
  const sentits = linies.linies.flatMap((l) => l.horaris.flatMap((h) => h.sentits));
  for (const [boto, lang, separador, titol] of [[null, 'ca-ES-valencia', '.', "Horaris dels autobusos d'Oliva"], ['es', 'es', '.', 'Horarios de los autobuses de Oliva'], ['en', 'en', ':', 'Oliva bus timetables']]) {
    if (boto) {
      await page.click('#idioma-boto');
      await page.click(`#idioma-menu button[data-idioma="${boto}"]`);
    }
    const mostra = (h) => Number(h.slice(0, 2)) + separador + h.slice(3);
    assert.deepEqual(await taulesHoraris(page), sentits.map((s) => ({
      parades: s.parades,
      passades: s.passades.map((p) => p.map((h) => mostra(h) + (h === s.nota?.hora ? '*' : ''))),
    })));
    const r = await page.evaluate((claus) => {
      const text = [document.title, document.body.innerText, ...[...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label'))].join('\n');
      return {
        lang: document.documentElement.lang,
        titol: document.title,
        platja: [...document.querySelectorAll('.hores li')].map((x) => x.textContent),
        claus: claus.filter((c) => text.includes(c)),
        plantilles: text.match(/\{\w+\}|undefined|null/g) || [],
      };
    }, [...claus, ...Object.keys(TEXTOS.va)]);
    assert.deepEqual(r, {
      lang, titol, claus: [], plantilles: [],
      platja: [...servei.eixides.laborables, ...servei.eixides.caps_de_setmana_i_festius].map(mostra),
    });
  }
  // L'idioma triat ací també val per a l'app, i «comencen» desapareix quan ja han començat.
  assert.equal(await page.evaluate(() => localStorage.getItem('busoliva.idioma')), 'en');
  assert.equal(await page.locator('.avis-oficial strong').count(), 1);
  await page.clock.setFixedTime(madrid(linies.inici, '00:01'));
  await obriHoraris(page);
  assert.equal(await page.locator('.avis-oficial strong').count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});

test('9h. Els horaris ixen plegats i s’obrin d’un en un amb clic, teclat o enllaç', async () => {
  const { context, page, errors } = await obri({ hora: madrid('2026-12-29', '09:00') });
  await obriHoraris(page);
  assert.deepEqual(await apartatsOberts(page), []);
  assert.deepEqual(await page.locator('.linia-h').evaluateAll((els) => els.map((d) => d.id)), ['platja', '1a', '1b', '7', 'parades']);
  await page.click('[id="1a"] summary');
  await page.focus('[id="1b"] summary');
  await page.keyboard.press('Enter');
  assert.ok(await page.isVisible('[id="1b"] table'));
  assert.deepEqual(await apartatsOberts(page), ['1b'], 'en obrir-ne un, es plega l’altre');
  await page.click('#idioma-boto');
  await page.click('#idioma-menu button[data-idioma="es"]');
  assert.deepEqual(await apartatsOberts(page), ['1b'], 'el canvi d’idioma no el plega');
  // Quan es plega un apartat de més amunt, el que s'obri no es mou de la pantalla.
  const dalt = () => page.evaluate(() => document.querySelector('[id="7"] summary').getBoundingClientRect().top);
  await page.evaluate(() => document.querySelector('[id="7"] summary').scrollIntoView({ block: 'center' }));
  const abans = await dalt();
  await page.click('[id="7"] summary');
  assert.deepEqual(await apartatsOberts(page), ['7']);
  assert.ok(Math.abs(await dalt() - abans) < 2, `es mou de ${abans} a ${await dalt()}`);
  await page.click('[id="7"] summary');
  assert.deepEqual(await apartatsOberts(page), [], 'un segon clic el plega');
  await page.click('[id="1b"] summary');
  await page.evaluate(() => { location.hash = '#platja'; });
  await page.waitForSelector('#platja[open]');
  assert.deepEqual(await apartatsOberts(page), ['platja']);
  assert.ok(await page.isVisible('#platja a[href*="comunica.gva.es"]'));
  assert.deepEqual(errors, []);
  await context.close();
});

test('9g. La pàgina d’horaris funciona sense connexió i avisa si falten les dades', async () => {
  const propi = await iniciaServidor();
  const { context, page } = await obri({ hora: madrid('2026-12-29', '09:00'), servidor: propi });
  await esperaServiceWorker(page);
  await propi.tanca();
  await context.setOffline(true);
  for (const ruta of ['horaris/', 'horaris', 'horaris/index.html']) {
    await page.goto(propi.url + ruta);
    await page.waitForSelector('#fonts');
    assert.match(await page.textContent('#estat-xarxa'), /^Sense connexió: es mostren les dades desades el \d+-\d+-\d{4}\.$/, ruta);
  }
  await context.close();
  const sense = await navegador.newContext({ locale: 'ca-ES', serviceWorkers: 'block' });
  await sense.route('**/data/linies.json', (r) => r.fulfill({ status: 500 }));
  const pagina = await sense.newPage();
  await pagina.goto(srv.url + 'horaris/');
  await pagina.waitForSelector('#error-dades:not([hidden])');
  assert.equal(await pagina.textContent('#error-dades'), TEXTOS.va['error.dades']);
  await sense.close();
});

// Una prova per amplada, perquè es puguen passar per separat.
for (const amplada of [360, 1280]) {
  test(`10. axe sense violacions serious/critical, sense desplaçament horitzontal i sense errors de consola a ${amplada} px`, async () => {
    const p8 = parada(8);
    const { context, page, errors } = await obri({ hora: madrid('2026-11-02', '09:00'), amplada, geolocation: { latitude: p8.lat + 0.002, longitude: p8.lon } });
    const problemes = [];
    // `zona` limita la revisió (p. ex. a la capçalera amb un menú obert, que tapa un moment el contingut de davall).
    const revisa = async (on, zona) => {
      const axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
      const resultat = await (zona ? axe.include(zona) : axe).analyze();
      resultat.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .forEach((v) => problemes.push(`${amplada}px · ${on} · ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`));
      const desborda = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (desborda > 0) problemes.push(`${amplada}px · ${on} · desplaçament horitzontal de ${desborda}px`);
    };
    await page.click('#boto-ubicacio');
    await page.waitForSelector('#llista-properes li');
    await page.click('#boto-favorita');
    await page.waitForSelector('#llista-favorites li');
    await page.click('#idioma-boto');
    await revisa('menú d\'idioma obert');
    await page.keyboard.press('Escape');
    await page.click('#triador summary');
    for (const vista of VISTES) {
      await vesA(page, vista);
      if (vista === 'anar') await page.selectOption('#anar-desti', parada(1).punt);
      await revisa(vista);
    }
    // Modes d'alt contrast i de text gran (P2)
    await vesA(page, 'sobre');
    // En pantalles estretes, contrast, text gran i fosc són dins del menú «Aa».
    if (await page.isVisible('#ajustos-boto')) {
      await page.click('#ajustos-boto');
      await revisa("menú «Aa» obert", '.capcalera');
    }
    await page.click('[data-mode="contrast"]');
    await page.click('[data-mode="text"]');
    if (await page.isVisible('#ajustos-boto')) await page.keyboard.press('Escape');
    for (const vista of ['proper', 'horari', 'sobre']) {
      await vesA(page, vista);
      await revisa(`${vista} (alt contrast i text gran)`);
    }
    // Mode fosc
    if (await page.isVisible('#ajustos-boto')) await page.click('#ajustos-boto');
    await page.click('[data-mode="contrast"]');
    await page.click('[data-mode="text"]');
    if (await page.isVisible('#ajustos-boto')) await page.keyboard.press('Escape');
    await page.emulateMedia({ colorScheme: 'dark' });
    for (const vista of ['proper', 'horari', 'linia', 'mapa', 'sobre']) {
      await vesA(page, vista);
      await revisa(`${vista} (mode fosc)`);
    }
    // Pàgina d'horaris: fosc, clar, i alt contrast amb text gran
    await obriHoraris(page);
    await revisa('horaris plegats (mode fosc)');
    await desplegaHoraris(page);
    await revisa('horaris (mode fosc)');
    await page.emulateMedia({ colorScheme: 'light' });
    await revisa('horaris');
    for (const mode of ['contrast', 'text']) await page.evaluate((m) => document.querySelector(`[data-mode="${m}"]`).click(), mode);
    await revisa('horaris (alt contrast i text gran)');
    for (const mode of ['contrast', 'text']) await page.evaluate((m) => document.querySelector(`[data-mode="${m}"]`).click(), mode);
    await page.emulateMedia({ colorScheme: 'dark' });
    // Cartells per a imprimir (P2)
    for (const ruta of ['cartells.html?parada=8', 'cartells.html']) {
      await page.goto(srv.url + ruta);
      await page.waitForSelector('.cartell img');
      const qr = await page.evaluate(() => Promise.all([...document.querySelectorAll('.cartell img')].map((img) => (img.complete
        ? img.naturalWidth > 0
        : new Promise((resol) => { img.onload = () => resol(true); img.onerror = () => resol(false); })))));
      if (!qr.length || qr.includes(false)) problemes.push(`${amplada}px · ${ruta} · codis QR que no es carreguen`);
      await revisa(ruta);
    }
    assert.deepEqual(problemes, []);
    assert.deepEqual(errors, [], 'errors de consola');
    await context.close();
  });
}

test('11. El manifest és vàlid i el service worker controla la pàgina', async () => {
  const { context, page } = await obri({ hora: madrid('2026-11-02', '09:00') });
  await esperaServiceWorker(page);
  const sw = await page.evaluate(async () => {
    const registre = await navigator.serviceWorker.ready;
    return {
      controlada: Boolean(navigator.serviceWorker.controller),
      script: navigator.serviceWorker.controller.scriptURL,
      abast: registre.scope,
      base: new URL('./', location.href).href,
    };
  });
  assert.equal(sw.controlada, true);
  assert.equal(sw.script, sw.base + 'sw.js');
  assert.equal(sw.abast, sw.base);

  const cdp = await context.newCDPSession(page);
  const app = await cdp.send('Page.getAppManifest');
  assert.deepEqual(app.errors, [], 'errors del manifest segons Chromium');
  const instal = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(instal.installabilityErrors, [], 'errors d\'instal·lació segons Chromium');

  const m = JSON.parse(app.data);
  assert.ok(m.name && m.short_name, 'name i short_name');
  assert.equal(m.display, 'standalone');
  assert.equal(new URL(m.start_url, app.url).href, sw.base);
  const icones = await page.evaluate(async (llista) => Promise.all(llista.map(async (i) => {
    const res = await fetch(i.src);
    const imatge = await createImageBitmap(await res.blob());
    return { src: i.src, sizes: i.sizes, purpose: i.purpose || 'any', tipus: res.headers.get('content-type'), real: `${imatge.width}x${imatge.height}` };
  })), m.icons);
  for (const i of icones) assert.equal(i.real, i.sizes, i.src);
  assert.ok(icones.some((i) => i.sizes === '192x192' && i.purpose === 'any' && i.tipus === 'image/png'), 'icona de 192');
  assert.ok(icones.some((i) => i.sizes === '512x512' && i.purpose === 'any' && i.tipus === 'image/png'), 'icona de 512');
  assert.ok(icones.some((i) => i.purpose === 'maskable'), 'icona maskable');
  const apple = await page.evaluate(async () => {
    const enllac = document.querySelector('link[rel="apple-touch-icon"]');
    const imatge = await createImageBitmap(await (await fetch(enllac.href)).blob());
    return `${imatge.width}x${imatge.height}`;
  });
  assert.equal(apple, '180x180');
  await context.close();
});

// Comprovació addicional de les restriccions: la primera visita (pàgina i memòria
// cau del service worker) ha d'ocupar menys de 300 KB sense comprimir. Es compten
// els bytes que envia el servidor. Ací no s'intercepten peticions, perquè Playwright
// desactivaria la memòria cau HTTP; es comprova que la vista inicial no demana tessel·les.
test('Restricció: la primera càrrega ocupa menys de 300 KB', async (t) => {
  const propi = await iniciaServidor();
  const context = await navegador.newContext({ timezoneId: 'Europe/Madrid', locale: 'ca-ES', viewport: { width: 360, height: 740 } });
  let tesseles = 0;
  context.on('request', (req) => { if (TESSELES.test(req.url())) tesseles += 1; });
  const page = await context.newPage();
  await page.clock.setFixedTime(madrid('2026-11-02', '09:00'));
  await page.goto(propi.url);
  await esperaServiceWorker(page);
  while (Date.now() - propi.comptador.darrera < 1500) await new Promise((r) => setTimeout(r, 250));
  const { bytes, peticions } = propi.comptador;
  t.diagnostic(`primera càrrega: ${(bytes / 1024).toFixed(1)} KB en ${peticions} peticions`);
  assert.equal(tesseles, 0, 'la vista inicial no ha de demanar tessel·les');
  assert.ok(bytes < 300 * 1024, `${(bytes / 1024).toFixed(1)} KB`);
  await context.close();
  await propi.tanca();
});
