# Mulassa Lane: textos definitius

El català és l'idioma font. Els catàlegs del joc i del menú contenen els textos definitius de la versió 1.5.0
en 16 idiomes (ca, de, en, es, eu, fr, gl, it, ja, ko, oc, pt, ro, ru, uk, zh-Hans).
Els noms de les figures (Nans, Gegants, Gegantons) no es tradueixen: són els de Memory (`src/jocs/games/lane/figures.js` NAMES).

## Menú de jocs (`src/jocs/menu/locales/<lang>.json`)

| Clau | Text actual | Context | Límit |
| --- | --- | --- | --- |
| `lane` | Mulassa Lane | Nom del joc: igual a tots els idiomes | — |
| `laneDesc` | Esquiva les figures de Valls. | Sota el nom a la targeta i al destacat del selector | 1 línia a 320 px, com `popDesc` |

## El joc (`src/jocs/games/lane/locales/<lang>.json`)

| Clau | Text actual | Context | Límit |
| --- | --- | --- | --- |
| `title` | Mulassa Lane | Pestanya del navegador | — |
| `canvas` | El camí cap a Valls | Nom del llenç 3D per al lector de pantalla | — |
| `back`, `more` | Torna als jocs, Més jocs! | Botó de la cantonada i la bombolla que convida a més jocs | Com Pop |
| `home.pitch` | Toca un costat o llisca el dit per esquivar les figures. | Inici, sota el logo. Les figures que cal esquivar són els Nans de la Ciutat, els Gegants i els Gegantons | 2 línies a 320 px |
| `play` | Juga | Botó d'inici | 12 caràcters |
| `home.credits` | Figures de | Inici, sota els botons, davant de dues entitats amb la seva marca: «Ajuntament de Valls» i «UAF» (noms propis, no es tradueixen). No diu «col·laboració»: no hi ha cap acord confirmat amb l'Ajuntament | 1 línia a 375 px amb les dues entitats |
| `pause`, `resume`, `quit` | Pausa, Continua, Surt | Full de pausa | 12 caràcters |
| `again`, `menu` | Torna-hi, Menú | Botons del full final | 12 caràcters |
| `end.hitBy` | Has xocat contra | Full final, petit, a sobre del nom de la figura (p. ex. «Sabater», «Gegantona»). Sense article. El nom es conserva en català, tret de les figures amb una clau pròpia com `figure.exalcalde` | 1 línia |
| `end.title` | Temps esgotat | Títol del full final quan la cursa s'acaba per temps (20 minuts), sense xoc | Uns 16 caràcters |
| `end.metres` | {m} m | La puntuació, gran; també el rècord del dispositiu dins el botó «Rànquing» de l'inici | — |
| `end.best` | Rècord: {m} m | Sota la puntuació, si no és rècord | 1 línia |
| `end.newRecord` | Millor marca personal | Sota la puntuació, si ho és. A sota hi pot sortir `rank.newBest` («Nou rècord! Número N del rànquing»): que no es repeteixin | 1 línia |
| `found.title` | Àlbum de topades | Títol del full de l'àlbum i nom accessible del botó amb icona i recompte a l'inici | 22 caràcters |
| `found.group.nans` | Nans de la Ciutat | Grup dels Nans a l'àlbum | 20 caràcters |
| `found.group.gegants` | Gegantons i Gegants | Grup dels Gegantons i els Gegants a l'àlbum | 20 caràcters |
| `found.group.rare` | Rars | Grup de les figures rares a l'àlbum | 20 caràcters |
| `found.group.epic` | Èpics | Grup de les figures èpiques a l'àlbum | 20 caràcters |
| `found.from` | Des de {m} m | Distància a partir de la qual pot aparèixer la figura. Sota la silueta o el signe d'interrogació. `{m}` ja arriba formatat | 16 caràcters amb la distància |
| `found.secret` | Figura secreta | Nom d'una figura èpica abans de la primera topada | 14 caràcters, 2 línies a 320 px |
| `found.new` | Cromo nou! · {n}/{total} | Botó del full final que obre l'àlbum quan topes per primer cop amb una figura. Mostra el recompte de cromos | 26 caràcters amb «· 18/20» |
| `figure.exalcalde` | Antic alcalde de Valls | Nom de la figura al títol del full final després d'una topada i sota el seu cromo a l'àlbum. Es tradueix i es manté «Valls» | 22 caràcters, 2 línies a 320 px (cromo d'uns 78 px) |
| `rank.*`, `badge.*`, `settings`, `settings.promptOff` | (els de Pop) | El rànquing i ⚙, compartits amb Pop: el català és una còpia dels de Pop; `rank.open` és el botó «Rànquing» de l'inici | Com Pop |
| `fail.*`, `lost.*`, `rotate.*` | (els de Pop) | Errors de càrrega, de 3D i el gira-el-mòbil | Com Pop |

## La pàgina (`jocs/lane/index.html`, `public/llms.txt`)

| On | Text actual | Context |
| --- | --- | --- |
| `<title>` | Mulassa Lane \| Esquiva les figures de Valls | Per als cercadors |
| `description`, `og:description`, `twitter:description`, JSON-LD, `llms.txt` | La Mulassa i el Bou tradicional s'alternen en les curses cap a Valls. Esquiva els Nans de la Ciutat, els Gegants i els Gegantons. | A cada partida corre una de les dues figures. S'alternen d'una partida a l'altra. |
| `og:title`, `twitter:title` | Mulassa Lane · Corre cap a Valls | Vista prèvia en compartir |
| `og:image:alt`, `twitter:image:alt` | Logotip de Mulassa Lane. La Mulassa corre cap als Gegants per la carretera, amb el distintiu de mulassa.cat al peu. | Descriu `og-lane.jpg`: el logo MULASSA LANE, els Gegants a la carretera, la Mulassa i el distintiu mulassa.cat |
