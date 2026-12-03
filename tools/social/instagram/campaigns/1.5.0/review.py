"""Build the local review from the finished MP4s, including Lane's separately produced reel."""
import argparse
import io
import json
import re
import subprocess
from html import escape
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

source = Path(__file__).resolve().parent
out = source.parents[4] / 'output/instagram/1.5.0'
review = out / 'review'
review.mkdir(exist_ok=True)
games = {
    'Memory': [
        ('Anunci · Memory', 'memory-anunci-b'),
        ('Story 2 · Seguici', 'memory-story-2'), ('Story 3 · Bestiari', 'memory-story-3'),
        ('Reel 1 · Gran barreja', 'memory-reel-1'), ('Reel 2 · Cinc nivells', 'memory-reel-2'),
    ],
    'Lane': [
        ('Anunci · Cursa nocturna', 'lane-anunci-nit'),
        ('Story 2 · Cap a Valls', 'lane-story-2'), ('Story 3 · De nit a l’alba', 'lane-story-3'),
        ('Reel 1 · Esquivades', 'lane-reel-1'), ('Reel 2 · Campanar', 'lane-campanar'),
    ],
}
page = ['''<!doctype html><html lang="ca"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Memory i Lane · Instagram</title><style>
*{box-sizing:border-box}html{color-scheme:dark}body{max-width:1160px;margin:auto;padding:clamp(16px,4vw,48px);background:#121516;color:#f5f2e9;font:16px/1.45 system-ui,sans-serif}
h1{font-size:clamp(26px,4vw,42px);margin:0 0 8px}p{margin:0}a{color:#f5cd70}section{margin:40px 0}
details{margin-top:8px}summary{cursor:pointer;color:#f5cd70}details p{margin:8px 0}h2{font-size:26px;margin:0}header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px 16px}
figure{margin:0}video{display:block;width:100%;aspect-ratio:9/16;background:#202526;border-radius:12px}figcaption{margin-top:8px;font-weight:600}
@media(max-width:800px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:420px){.grid{grid-template-columns:minmax(0,1fr)}}
</style><main><h1>Memory i Lane</h1><p>Tres stories i dos reels per joc.</p>''']
copy = dict(re.findall(r'^([A-Z0-9-]+): (.+)$', (out/'textos-final.md').read_text(), re.M))
post_ids = {'memory-reel-1': 'MR1', 'memory-reel-2': 'MR2', 'lane-reel-1': 'LR1', 'lane-campanar': 'LR2'}
font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 20)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--sheet', choices=games, help='Build a single contact sheet.')
selected = parser.parse_args().sheet
for game, pieces in games.items():
    if selected and selected != game:
        continue
    sheet_name = game.lower() + '-frames.png'
    page.append(f'<section><header><h2>Mulassa {game}</h2><a href="review/{sheet_name}">Full de contacte</a></header><div class="grid">')
    w, h, gap = 144, 256, 8
    block_w, block_h = 5*w + 4*gap, h + 62
    sheet = Image.new('RGB', (block_w+32, len(pieces)*block_h+18), '#171c20')
    draw = ImageDraw.Draw(sheet)
    for index, (title, name) in enumerate(pieces):
        path = out/'seleccio'/(name+'.mp4')
        probe = json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',path]))
        video = next(s for s in probe['streams'] if s['codec_type']=='video')
        sound = next(s for s in probe['streams'] if s['codec_type']=='audio')
        assert (video['codec_name'], video['width'], video['height'], video['avg_frame_rate'], sound['codec_name']) == ('h264',1080,1920,'30/1','aac'), name
        duration = float(video['duration'])
        assert abs(float(sound['duration'])-duration) < 0.1, name
        x, y = 16, 10+index*block_h
        times = [0, round(duration/4, 1), round(duration/2, 1), round(duration*0.75, 1), duration-0.6]
        draw.text((x,y), title, font=font, fill='white')
        for col, t in enumerate(times):
            data = subprocess.check_output(['ffmpeg','-v','error','-ss',str(t),'-i',path,'-frames:v','1','-vf','scale=360:640','-f','image2pipe','-c:v','png','-'])
            with Image.open(io.BytesIO(data)) as frame:
                if col == 0:
                    frame.save(review/(name+'.jpg'), quality=88)
                pos = x+col*(w+gap)
                sheet.paste(frame.resize((w,h),Image.Resampling.LANCZOS),(pos,y+28))
                draw.text((pos,y+h+30),f'{t:g} s'.replace('.',','),font=font,fill='#afb5b5')
        url = path.relative_to(out).as_posix()
        seconds = f'{duration:g}'.replace('.', ',')
        page.append(f'<figure><video controls playsinline preload="none" poster="review/{name}.jpg" src="{url}" aria-label="{escape(title)}"></video><figcaption>{escape(title)} · {seconds} s</figcaption></figure>')
        if name in post_ids:
            prefix = post_ids[name] + '-POST-'
            paragraphs = [escape(copy[prefix+field]) for field in ('TITLE','SCENE','PLAY','BIO','TAGS')]
            details = '<details><summary>Peu del reel</summary><p>' + '</p><p>'.join(paragraphs) + '</p></details>'
            page[-1] = page[-1].replace('</figure>', details+'</figure>')
    sheet.save(review/sheet_name)
    page.append('</div></section>')
page.append('<a href="textos-final.md">Textos finals</a></main></html>')
if not selected:
    (out/'review.html').write_text('\n'.join(page))
