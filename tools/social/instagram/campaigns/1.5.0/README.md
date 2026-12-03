# Mulassa Memory i Mulassa Lane

Per joc, tres stories i dos reels. L'anunci de Memory fa servir la tipografia de Pop. El de Lane mostra la cursa nocturna a pantalla completa. La pàgina permet desplegar el peu de cada reel, extret del bloc de cadenes de `output/instagram/1.5.0/textos-final.md`.

| Peça | Memory | Lane |
| --- | --- | --- |
| Anunci | Bestiari dins la finestra verda | Cursa nocturna amb el campanar a tota la pantalla |
| Story 2 | Una partida al Seguici | Primer tram d'esquivades |
| Story 3 | Les últimes parelles i el final del Bestiari | Tram de cursa més avançat |
| Reel 1 | Gran barreja, 32 cartes | Muntatge d'esquivades |
| Reel 2 | Cinc nivells | Timelapse del campanar, produït per separat |

## Exportació local

Serviu el worktree amb Vite al port 5178. Calen FFmpeg, ffprobe, el llançador de Chrome de la guia compartida i Playwright en un projecte de confiança (variable `PW`). La captura usa el torn compartit de GPU. L'àudio de Memory és el del joc. Les dues pistes de Lane són interpretacions del seu reproductor amb la velocitat de cursa. El muntatge espera `ig150-aligot.mp3` i `ig150-bequetero.mp3` a `tmp/audio/lane/` o al directori `LANE_AUDIO`.

Des de l'arrel del worktree:

```sh
sh tools/social/instagram/campaigns/1.5.0/export.sh
uv run --with pillow python tools/social/instagram/campaigns/1.5.0/review.py
```

Amb els clips ja filmats, `export.sh --no-film` comença al muntatge. Amb els vídeos muts ja exportats, `export.sh --mux <nom> ...` hi posa la música. La revisió comprova les pistes de vídeo i àudio i extreu els fotogrames dels MP4 acabats.

La pàgina és `output/instagram/1.5.0/review.html`. Els vídeos amb so són a `seleccio/`. El timelapse `lane-campanar.mp4` es reenvasa amb les pistes originals. L'altre productor el genera amb `tools/social/lane-campanar/all.mjs`. Deseu-lo abans de generar la pàgina i els dos fulls de contacte.
