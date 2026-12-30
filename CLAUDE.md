# Bus poble ⇄ platja · Oliva — estat del projecte

PWA no oficial per a consultar el servei especial d’autobús entre el poble i la platja d’Oliva, posat en marxa arran de la DANA. Es publica des de `main` amb GitHub Pages en <https://busoliva.es/>. El `README.md` explica l’ús i el manteniment de l’app.

## Com treballar

- Parla amb l’usuari en valencià. Si una dada del servei no consta en l’avís oficial i l’usuari no l’ha facilitada, demana-li que la confirme.
- Abans de fer canvis visuals grans, mostra una maqueta o una captura i espera el vistiplau de l’usuari.
- Treballa en la branca de la sessió. Abans d’integrar canvis en `main`, fes `git fetch origin` i revisa els canvis que l’usuari hi haja pogut fer. Demana-li l’aprovació abans de publicar en `main`.
- Si canvies l’HTML, el CSS, el JavaScript, les icones o les fonts que precàrrega l’app, incrementa `VERSIO` en `sw.js`. Per a canvis només en `data/*.json`, no cal.
- Guarda les maquetes, les captures i altres fitxers temporals fora del repositori.

## Dades del servei

- **`data/servei.json`** conté les 20 parades i les eixides oficials des de la parada 1. Els noms de les parades estan en valencià i castellà. En la interfície anglesa es mostren en valencià.
- **Hores de pas.** `minuts_des_de_eixida` és `0` en la parada 1 i `null` en la resta. En les parades intermèdies, l’app mostra l’hora d’eixida des de la parada 1 i ho indica. `durada_volta_minuts` val `60` perquè l’avís municipal diu que la volta dura aproximadament una hora.
- **`data/festius.json`** recull festius nacionals i autonòmics de 2026 i 2027. Els locals d’Oliva de 2026 són el 17 de juliol i el 8 de setembre. El 7 de desembre de 2026 es tracta com a dia laborable.
- **`data/avisos.json`** porta un sol avís, el de les línies noves, amb enllaç a `horaris/`; caduca el 31-03-2027. L’enllaç «Avisa d’un error» usa el `mailto:` configurat en `servei.json`.
- **`data/linies.json`** conté les línies 1A, 1B i 7 (Vilallonga), que comencen el 7-01-2027. Les hores són les del projecte GVA CV-114 La Safor Sud (2023), l’única font oficial trobada; no hi ha horari definitiu publicat. L’«1:16» del PDF es mostra com a 11.16 amb una nota, amb el vistiplau de l’usuari.
- **`data/recorregut.geojson`** conté el traçat calculat amb OSRM. Els punts de pas de `PUNTS_DE_PAS` (en `eines/genera-recorregut.mjs`) forcen el carrer correcte quan OSRM en tria un altre: de la 8 a la 9, el bus baixa pel carrer de l’Aigua Blanca i gira pel de la Comarca de la Marina. L’app llig el fitxer local i mostra el mapa amb Leaflet i OpenStreetMap.
- **`data/carrers.json`** conté la xarxa de carrers d’OpenStreetMap, generada amb `npm run carrers`. L’app hi calcula la distància a peu. Si el fitxer estiguera buit, usaria la línia recta multiplicada per 1,3 i la marcaria com a aproximada.
- Les coordenades de les 20 parades estan verificades per l’usuari. La 11 no coincideix amb el GTFS d’estiu: és correcta així.

## Comportament de l’app

- Les parelles 5/14, 6/13 i 7/12 són parades diferents, en voreres contràries de la mateixa carretera. L’app les relaciona en «A l’altra vorera».
- Si dues parades tenen els mateixos minuts a peu, es prioritza la més avançada del recorregut quan, segons l’horari, hi pot haver un autobús fent la volta. En la resta de casos, es prioritza la més pròxima a l’inici del recorregut.
- Els textos han de deixar clar que les indicacions es calculen a partir de l’horari. Per a publicar hores de pas o d’arribada cal disposar de dades confirmades.
- La navegació principal té cinc vistes: Pròxim bus, On vols anar?, Horari, Mapa i Línia. Al peu hi ha Sobre l’app, Avisa d’un error i Instal·la l’app.

## Disseny

- La paleta de juliol es defineix en variables CSS (`--ink`, `--mar`, `--teal`, `--sand`, `--coral`), amb variants de contrast com `--coral-fosc` i `--vora`. Les tipografies són Lexend 400 i Archivo Black.
- L’app té text gran, alt contrast i mode fosc. El mode fosc segueix la preferència del sistema fins que l’usuari en tria una.
- En pantalles amples, la capçalera mostra el títol, els tres controls de visualització i el selector d’idioma amb bandera i codi. Fins a `36rem`, el títol ocupa dues línies, els controls passen al menú «Aa» i el selector mostra visualment només la bandera.
- Conserva la icona de bus creada per l’usuari en `icons/icona.svg`. La capçalera usa l’SVG directament. Si es modifica la icona, regenera les PNG de 192 i 512 px, la versió *maskable* i la icona d’Apple.

## Estructura

| Fitxer o directori | Funció |
|---|---|
| `index.html` | Pàgina principal, amb vistes seleccionades pel fragment de l’URL. |
| `js/servei.js` | Lògica d’horaris en `Europe/Madrid`, passades, trajectes i distàncies. |
| `js/app.js` i `js/i18n.js` | Interfície i textos en valencià, castellà i anglès. |
| `js/mapa.js` i `js/diagrama.js` | Mapa Leaflet carregat en diferit i diagrama SVG disponible sense connexió. |
| `horaris/`, `js/horaris.js`, `js/horaris-textos.js` i `css/horaris.css` | Pàgina amb tots els horaris. Té textos i estils propis perquè funcione encara que la memòria cau servisca un `i18n.js` o un `app.css` antics. |
| `js/preferencies.js` | Preferències desades i controls de visualització, compartits per l’app i `horaris/`. |
| `cartells.html`, `js/cartells.js` i `qr/` | Cartells A4 amb codis QR per parada. |
| `sw.js` i `manifest.webmanifest` | Memòria cau i instal·lació de la PWA. |
| `eines/` | Editor de parades i scripts de manteniment. |

## Proves i publicació

- `npm start` serveix l’app en <http://localhost:8080/busoliva/>.
- `npm test` executa les proves d’acceptació amb `node:test`, Playwright i axe, i comprova que la primera càrrega ocupa menys de 300 KB.
- La versió de Playwright està fixada en `package.json`. Si l’entorn ja té un Chromium compatible, usa’l. Si cal instal·lar-lo, seguix els passos del `README.md`.
- En entorns amb servidor intermediari, els scripts que fan peticions de xarxa poden necessitar `NODE_USE_ENV_PROXY=1`. Overpass respon 406 si la petició porta el `User-Agent` per defecte de Node; per això `eines/genera-carrers.mjs` n’envia un de propi.
- El workflow **Tests i publicació** executa les proves en cada *push* i *pull request*. El treball `publica` només s’executa en un *push* a `main` si passa `tests`. L’origen de Pages ha de ser **GitHub Actions**.

## Estat actual

- Auditoria de llançament feta el 15-11-2026 i fusionada en `main`. L’informe `AUDITORIA.md` és només local: està exclòs en `.git/info/exclude` i no es puja al repositori públic.
- Arreglat: la ubicació només es demana sola si el permís ja està concedit.
- Arreglat: els menús d’idioma i «Aa» es tanquen quan el focus n’ix i no poden estar oberts alhora; el focus de la parada seleccionada en «Línia» té contorn negre en alt contrast; en les parades intermèdies, l’avís `proper.enCami` («El bus que ha eixit de la parada 1 a les X encara pot passar per esta parada») apareix sempre que hi ha una eixida de fa menys d’una volta (60 min), no sols amb l’últim bus.
- Arreglat: «Instal·la l’app» només es mostra amb `beforeinstallprompt` (navegadors Chromium on l’app no està instal·lada) o en iOS; s’amaga amb `appinstalled`. Abans, en Chrome amb l’app ja instal·lada i en Firefox, portava a les instruccions d’iPhone. Cada navegador porta el seu registre d’instal·lació: és normal que Edge oferisca instal·lar-la encara que ja ho estiga en Chrome. Prova 9d.
- Arreglat: troballes 7, 8, 9, 12, 15, 16 i 17 de l’auditoria. El mapa té fons fosc i focus visible en mode fosc; amb moviment reduït no anima el desplaçament amb el teclat; els botons de zoom estan traduïts (`mapa.apropa`, `mapa.allunya`) i l’atribució només porta «© OpenStreetMap»; `sobre.estimades` diu que l’app no mostra hores de pas en les parades intermèdies; «Avisa d’un error» ja no obri una pestanya; la ubicació sense dades mostra `error.dades`; i el títol de la pàgina és «vista · títol de l’app». `VERSIO` és `18`.
- Troballes de l’auditoria que esperen decisió de l’usuari: 10 (parades 4 i 17 com a parella de voreres), 11 (font oficial dels festius locals), 13 (`README.md` i `eines/` es publiquen en el web; cal tocar el workflow), 14 (àlies per a l’adreça de contacte), 18 (rutes absolutes en `404.html`) i 19 (cartells i QR sense connexió). El registre és `auditoria-progres.md`, només local.
- Decisió de l’usuari: no s’afig l’avís «no és oficial» en la pantalla principal.
- `CLAUDE.md` es manté en el repositori però no es publica en el web (exclòs en el workflow).
- Corregit: el traçat de la 8 a la 9 va pel carrer de l’Aigua Blanca i la Comarca de la Marina, segons l’usuari.
- Tot està fusionat en `main` i pujat a GitHub el 18-11-2026; no queden altres branques. El desplegament en Pages, bloquejat aquell dia, torna a funcionar: el 29-12-2026 es va publicar la `VERSIO` 20. Queda: confirmar la redacció de `proper.enCami` i de `sobre.estimades`, i fer les proves en mòbil real.

- Fet el 29-12-2026 en la branca `horaris-linies-noves`, ja integrat en `main`: avís de les línies noves en la portada i pàgina `horaris/` (platja, 1A, 1B i 7) en tres idiomes. Els horaris ixen plegats, amb un símbol a l’esquerra per a obrir-los, i fan d’índex.
- Fet el 29-12-2026 en la mateixa branca, ja integrat en `main`: interfície polida segons la guia del skill `polir-ui` (desat en `~/.claude/skills`). Sense vores de color a l’esquerra, menys text, botó d’ubicació dalt de tot, i tota la fila de «Línia» i tota la targeta «A l’altra vorera» es poden tocar. `VERSIO` és `20`. Les 33 proves passen.
- Salts en carregar: de 0,288 a 0,001. La classe `carregant` de `#cos` amaga la navegació i el contingut fins que arriben les dades; els textos fixos de la capçalera i del bàner estan escrits en `index.html` i han de coincidir amb `i18n.js` (prova 9k).
- Decisions de l’usuari: l’avís de les línies noves es queda dalt, en totes les vistes; la nota de l’horari diu «l’app no sap on és el bus»; el salt de 0,100 de `horaris/` es deixa com està.
- Decisió de l’usuari: l’apartat de la platja esmenta la [nota de la GVA del 29-12-2026](https://comunica.gva.es/es/detalle?id=419051935&site=373428693) (contracte de quatre mesos des del 2-11-2026, dos mesos gratuïts i integració en la CV-114 a partir de gener). No vol preguntar a l’Ajuntament.
- Decisió de l’usuari (29-12-2026): es deixa «Gratuït» (`gratuit` en `servei.json`), encara que els dos mesos de la nota de la GVA podrien acabar cap al 2-01-2027.
- Publicació de les línies noves i de la interfície polida: aprovada per l’usuari i pujada a `main` el 29-12-2026. Per a saber quina versió servix el web, mira `VERSIO` en <https://busoliva.es/sw.js>.
- Fet el 30-12-2026, aprovat per l’usuari i pujat a `main`: la parada de Gandia és «C.C. Plaza Mayor» (confirmat per l’usuari; el nom no es tradueix, i en anglés és «the Plaza Mayor shopping centre»); en `horaris/` només hi ha un apartat obert alhora (`obri()` en `js/horaris.js`) i ja no es diu «Consultada l’última vegada»; «Sobre l’app» separa les fonts del bus de la platja (Ajuntament) i de les línies 1A, 1B i 7 (projecte licitat). `VERSIO` és `21`. Les 33 proves passen.
- Fet el 30-12-2026, aprovat per l’usuari i pujat a `main`: imatge ampla de previsualització en compartir l’enllaç, `icons/compartir-2.png` (1200×630), en `index.html` i `horaris/`. WhatsApp la retalla en un quadrat pel centre: tot l’important ha de cabre entre x = 285 i x = 915. Si es canvia, cal posar-li un nom nou, perquè les xarxes guarden l’antiga. No es precarrega en `sw.js`. `VERSIO` és `23`. Les 33 proves passen.
- Fonts de les línies noves: el [projecte CV-114](https://mediambient.gva.es/es/web/transportes/projectes-definitius-de-servei-public-de-transports-de-viatgers-amb-autobus/-/documentos/YN0YShtsPBco/folder/168083748) dona hores i parades i consta entre els documents de la licitació CMAYOR/2022/03Y05/62; l’anunci del 15-12-2026 dona l’inici (7-01-2027) i els viatges per dia, que coincidixen amb els del projecte, però no les hores ni totes les parades. No s’ha de dir que l’horari està confirmat.
- Instal·lació comprovada en Chrome amb un perfil temporal: el botó ix si l’app no està instal·lada, desapareix quan ho està i torna en desinstal·lar-la. Límits: en iPhone la web no pot saber si ja està instal·lada, i en Chrome el botó continua si l’app està configurada per a obrir-se en una pestanya.

## Pendent

- Comprovar si es publica l’horari definitiu de les línies 1A, 1B i 7 i actualitzar `data/linies.json`.
- Incorporar els festius locals d’Oliva de 2027 quan es confirmen.
- Les rutes en transport públic des d’Oliva fins a Gandia, l’hospital o València estan aparcades.

## Límits del projecte

- Mantín l’app estàtica. Les dependències en execució es limiten a Leaflet i les tipografies que ja estan al repositori. Evita afegir CDN, servidor propi, comptes, analítica o notificacions push.
- Canvia els noms oficials, els horaris, les hores de pas i els festius només amb una font oficial o amb confirmació de l’usuari.
