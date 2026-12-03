# Mulassa Lane: textos definitius

El català és l'idioma font. Els catàlegs del joc i del menú contenen els textos definitius de la versió 1.5.0
en 16 idiomes (ca, de, en, es, eu, fr, gl, it, ja, ko, oc, pt, ro, ru, uk, zh-Hans).
Els noms de les figures (Nans, Gegants, Gegantons) no es tradueixen: són els de Memory (`src/jocs/games/lane/figures.js` NAMES).

## Menú de jocs (`src/jocs/menu/locales/<lang>.json`)

| Clau | Text actual | Context | Límit |
| --- | --- | --- | --- |
| `lane` | Mulassa Lane | Nom del joc: igual a tots els idiomes | — |
| `laneDesc` | Corre cap a Valls sense xocar. | Sota el nom a la targeta i al destacat del selector | 1 línia a 320 px, com `popDesc` |

## El joc (`src/jocs/games/lane/locales/<lang>.json`)

| Clau | Text actual | Context | Límit |
| --- | --- | --- | --- |
| `title` | Mulassa Lane | Pestanya del navegador | — |
| `canvas` | El camí cap a Valls | Nom del llenç 3D per al lector de pantalla | — |
| `back`, `more` | Torna als jocs, Més jocs! | Botó de la cantonada i la bombolla que convida a més jocs | Com Pop |
| `home.pitch` | Toca un costat o llisca per esquivar les figures. | Inici, sota el logo, amb punter principal tàctil (`pointer: coarse`) | 2 línies a 320 px |
| `home.pitchKeyboard` | Prem les fletxes per esquivar les figures. | Inici, sota el logo, amb la resta de dispositius. També funcionen A i D | 2 línies a 320 px |
| `play` | Juga | Botó d'inici | 12 caràcters |
| `home.creditsOpen` | Crèdits | Botó d'inici al mòbil, davant de les tres marques, i títol del menú de crèdits. El CSS afegeix els dos punts al botó | 1 paraula, màxim 12 caràcters |
| `home.credits` | Figures de | Inici, sota els botons, davant de dues entitats amb la seva marca: «Ajuntament de Valls» i «UAF» (noms propis, no es tradueixen). No diu «col·laboració»: no hi ha cap acord confirmat amb l'Ajuntament | 1 línia a 375 px amb les dues entitats |
| `pause`, `resume`, `quit` | Pausa, Continua, Surt | Full de pausa | 12 caràcters |
| `again`, `menu` | Torna-hi, Menú | Botons del full final | 12 caràcters |
| `end.hitBy` | Has xocat contra | Full final, petit, a sobre del nom de la figura (p. ex. «Sabater», «Gegantona»). Sense article. El nom es conserva en català, tret de les figures amb una clau pròpia com `figure.exalcalde` | 1 línia |
| `end.title` | Temps esgotat | Títol del full final quan la cursa s'acaba per temps (20 minuts), sense xoc | Uns 16 caràcters |
| `end.metres` | {m} m | La puntuació, gran; també el rècord del dispositiu dins el botó «Rànquing» de l'inici | — |
| `end.best` | Rècord: {m} m | Sota la puntuació, si no és rècord | 1 línia |
| `end.newRecord` | Millor marca personal | Sota la puntuació, si ho és. A sota hi pot sortir `rank.newBest` («Nou rècord! Número N del rànquing»): que no es repeteixin | 1 línia |
| `figure.exalcalde` | Antic alcalde de Valls | Nom de la figura (l'antic alcalde, una figura èpica) al títol del full final després d'una topada. Es tradueix i es manté «Valls» | 22 caràcters |
| `rank.*`, `badge.*`, `settings`, `settings.promptOff` | (els de Pop) | El rànquing i ⚙, compartits amb Pop: el català és una còpia dels de Pop; `rank.open` és el botó «Rànquing» de l'inici | Com Pop |
| `fail.*`, `lost.*`, `rotate.*` | (els de Pop) | Errors de càrrega, de 3D i el gira-el-mòbil | Com Pop |

## La pàgina (`jocs/lane/index.html`, `public/llms.txt`)

| On | Text actual | Context |
| --- | --- | --- |
| `<title>` | Mulassa Lane \| Corre cap a Valls sense xocar | Per als cercadors |
| `description`, `og:description`, `twitter:description`, JSON-LD, `llms.txt` | La Mulassa i el Bou tradicional s'alternen en les curses cap a Valls. Esquiva els Nans de la Ciutat, els Gegants i els Gegantons. | A cada partida corre una de les dues figures. S'alternen d'una partida a l'altra. |
| `og:title`, `twitter:title` | Mulassa Lane · Corre cap a Valls | Vista prèvia en compartir |
| `og:image:alt`, `twitter:image:alt` | Logotip de Mulassa Lane sobre la carretera de nit, amb la Mulassa a l'esquerra, els Gegants al mig amb el campanar entremig, fanals encesos i el Bou a la dreta. A baix, un distintiu daurat de mulassa.cat. | Descriu `og-lane.jpg` |
