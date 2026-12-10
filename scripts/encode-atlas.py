"""Encode captures without adding runtime dependencies to Code City (Python, Pillow, FFmpeg)."""
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image

RAW = Path('.artifacts/atlas-film')
MEDIA = Path('public/media/atlas')
SHOTS = Path('assets/screenshots')
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')
MEDIA.mkdir(parents=True, exist_ok=True)


def ffmpeg(*arguments):
    subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-y', *map(str, arguments)], check=True)


def still(source, target, width=1280, quality=80):
    with Image.open(source) as picture:
        result = picture.convert('RGB')
    result.thumbnail((width, 1024), Image.Resampling.LANCZOS)
    result.save(target, quality=quality, method=5)
    return result


def movie(source, target, filters, quality):
    ffmpeg('-i', source, '-an', '-vf', filters, '-c:v', 'libx264', '-threads', '3',
           '-pix_fmt', 'yuv420p', '-preset', 'medium', '-crf', str(quality),
           '-movflags', '+faststart', target)


if sys.argv[1] == 'plates':
    movie(RAW / 'orbit-source.webm', MEDIA / 'orbit.mp4', 'setpts=1.4*PTS,scale=960:540:flags=lanczos,fps=24', 25)
    ffmpeg('-ss', '3', '-i', MEDIA / 'orbit.mp4', '-frames:v', '1', RAW / 'orbit-still.png')
    still(RAW / 'orbit-still.png', MEDIA / 'orbit-still.webp')
    frames = []
    for path in sorted(RAW.glob('history-*.png')):
        with Image.open(path) as picture:
            frames.append(picture.convert('RGB').resize((800, 450), Image.Resampling.LANCZOS))
    assert len(frames) == 17, 'Expected 17 real slider positions'
    frames[0].save(MEDIA / 'history.webp', save_all=True, append_images=frames[1:],
                   duration=[700] + [220] * 15 + [1400], loop=0, quality=70, method=4)
    still(RAW / 'history-16.png', MEDIA / 'history-still.webp', 960)
    for name in ['vite-city', 'vite-architecture', 'vite-insights', 'flask-phone', 'twin-city']:
        still(RAW / f'{name}.png', SHOTS / f'{name}.webp')
elif sys.argv[1] == 'walk':
    movie(RAW / 'walk-source.webm', MEDIA / 'walk.mp4', 'scale=1120:630:flags=lanczos,fps=22', 27)
    ffmpeg('-ss', '22', '-i', MEDIA / 'walk.mp4', '-frames:v', '1', RAW / 'walk-still.png')
    still(RAW / 'walk-still.png', MEDIA / 'walk-still.webp', 960)
else:
    raise ValueError('Use plates or walk')
