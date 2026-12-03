"""Show all stills, both posters, and samples decoded from each finished movie."""
import io
import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

root = Path(sys.argv[1])
menu = root / 'public/jocs/menu'
ig = root / 'output/instagram/1.5.0'
sheet = Image.new('RGB', (1000, 1000), '#24262a')
draw = ImageDraw.Draw(sheet)
samples = [(p, None) for p in [menu/'cards/lane.jpg', menu/'hero/lane.jpg',
           *sorted((root/'tools/social/og').glob('*.jpg')), *sorted((root/'public').glob('og*.jpg')),
           *sorted((menu/'video').glob('*.jpg'))]]
for movie in [menu/'video/lane.mp4', menu/'video/lane-tall.mp4', ig/'lane-campanar.mp4']:
    samples.extend((movie, t) for t in (0, 2.5, 5, 7.5))
for i, (file, t) in enumerate(samples):
    source = file if t is None else io.BytesIO(subprocess.check_output([
        'ffmpeg', '-loglevel', 'error', '-ss', str(t), '-i', str(file), '-frames:v', '1',
        '-vf', 'scale=250:170:force_original_aspect_ratio=decrease', '-f', 'image2pipe', '-vcodec', 'png', '-']))
    image = ImageOps.contain(Image.open(source), (248, 170))
    x, y = (i % 4) * 250, (i // 4) * 200
    sheet.paste(image, (x + (250-image.width)//2, y))
    label = file.relative_to(menu) if file.is_relative_to(menu) else file.name
    draw.text((x+4, y+174), str(label) + ('' if t is None else f' · {t}s'), fill='white')
sheet.save(ig/'lane-contact.png')
