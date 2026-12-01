# Mulassa Memory: textos definitius

El català és l'idioma font. Els catàlegs del joc i del menú contenen els textos definitius de la versió 1.5.0
en 16 idiomes (ca, de, en, es, eu, fr, gl, it, ja, ko, oc, pt, ro, ru, uk, zh-Hans).

## Menú de jocs (`src/jocs/menu/locales/<lang>.json`)

| Clau | Text actual | Context | Límit |
| --- | --- | --- | --- |
| `memory` | Mulassa Memory | Nom del joc: igual a tots els idiomes | — |
| `memoryDesc` | Fes parelles amb el Seguici. | Sota el nom del joc a la targeta i al destacat del selector | 1 línia a 320 px, com `popDesc` |

## El joc (`src/jocs/games/memory/locales/<lang>.json`)

| Clau | Text actual | Context | Límit |
| --- | --- | --- | --- |
| `title` | Mulassa Memory | Pestanya del navegador | — |
| `home.pitch` | Troba les parelles. | Inici, sota el logo | 2 línies a 320 px |
| `entities` | Amb les figures de | Inici, sobre els noms de les entitats | 30 caràcters |
| `play` | Juga | Botó d'inici | 12 caràcters |
| `levels` | Nivells | Títol de la secció de nivells i botó per tornar al selector | 12 caràcters |
| `levels.sub` | fes-los per ordre | A la dreta de «Nivells» | 20 caràcters |
| `locked` | nivell bloquejat | El lector de pantalla ho afegeix al número i al nom d'un nivell que encara no es pot jugar | — |
| `free.name` | Sorpresa | Títol de la partida lliure al selector i durant el joc | 12 caràcters |
| `free.sub` | figures noves cada cop | A la dreta de «Sorpresa» | 24 caràcters, 1 línia a 320 px |
| `free.unit` | cartes | Sota el número de cada botó de mida (8, 12 i 16) | 8 caràcters |
| `free.done` | Molt bé! | Títol del full de final de partida lliure | 16 caràcters |
| `free.next` | Juga amb {n} cartes | Botó principal després de jugar amb 8 o 12 cartes. Proposa la mida següent. | Uns 20 caràcters, 1 línia a 320 px |
| `free.again` | Una altra de {n} cartes | Botó principal després de jugar amb 16 cartes. Manté la mida. | Uns 23 caràcters, 1 línia a 320 px |
| `free.fresh` | figures noves | Segona línia del botó principal. Indica que el joc torna a triar les figures. | 16 caràcters |
| `free.same` | Repeteix les mateixes | Botó secundari. Torna a barrejar les cartes amb les mateixes figures. | Uns 21 caràcters, 1 línia a 320 px |
| `hud.back` | Torna als nivells | Nom accessible del botó per tornar al selector des d'un nivell o una partida lliure. | — |
| `quit.title` | Vols deixar la partida? | Confirmació en tornar enrere amb una partida a mig fer, també a Sorpresa | 2 línies a 320 px |
| `quit.stay` | Continua jugant | Botó principal. Tanca el full i manté les cartes tal com estan | 18 caràcters |
| `quit.go` | Surt | Botó secundari. Torna als nivells i descarta la partida en curs | 12 caràcters |
| `done.title` | Nivell superat! | Títol del full que apareix en acabar un nivell triat al selector | Uns 20 caràcters |
| `next` | Següent | Botó del mateix full per jugar el nivell següent | Uns 12 caràcters |
| `moves.count` | {n} moviment / {n} moviments | Sota el nom del nivell. Compta els moviments del nivell. Girar dues cartes compta com un moviment. | Uns 16 caràcters amb un nombre de tres xifres |
| `next.num` | Nivell {n} de {total} | Rètol entre nivells | 1 línia |
| `level.primers` … `level.barreja` | Primeres figures, Bestiari, Calçotada, Gegants, Seguici, Nans i gegants, Gegantons, Gran barreja | Nom del nivell, gran al rètol entre nivells | 18 caràcters |
| `next.cards` | {n} cartes | Rètol entre nivells | 1 línia |
| `music`, `back`, `more` | Música, Torna als jocs, Més jocs! | Lector de pantalla i rètol del botó de tornar | — |
| `card.down` | Carta {n}, tapada | Lector de pantalla | — |
| `card.pair` | Parella: {name} | Lector de pantalla, en fer parella | — |
| `rotate.*` | Gira el mòbil, Gira la tauleta, En vertical/horitzontal per jugar | Cartell de girar | com al joc principal |
| `fail.*`, `lost.*` | Missatges d'error | Mateixos textos que a Mulassa Pop, llevat de `fail.level` | — |
| `fail.level` | No s’ha pogut carregar el nivell. | Inici, en lloc del pitch, si falla una imatge | 2 línies a 320 px |

Els noms de les figures a les cartes (`figures.js`) i els de les entitats a l'inici es mantenen en la llengua original.

## Fora dels locales

- `jocs/memory/index.html`, `<meta name="description">`: «Gira les cartes i troba les parelles del Seguici de Valls. Juga els vuit nivells o tria una Sorpresa.» Només en català, com la resta de pàgines de joc.
