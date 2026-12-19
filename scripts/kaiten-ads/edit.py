"""Small ad editor: recorded game frames -> 1080x1920 MP4 with captions, zooms, ramps and a rebuilt audio mix.

Timeline = list of segments. A segment plays source frames [a, b) of a clip at a constant speed
(or holds one frame), with an optional animated zoom and shake. Overlays are drawn by output time.
Game sounds inside a segment are re-timed by its speed, so the mix stays in sync.
"""
import json, math, os, random, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, FPS, SR = 1080, 1920, 30, 44100
ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
# Everything generated lives in the work folder (git-ignored .cache by default): the pinned source
# checkout with its R2 art, decoded audio, recorded clips and the finished ads.
WORK = os.environ.get('KAITEN_ADS_WORK') or os.path.join(REPO, '.cache', 'kaiten-ads')
SRC = os.path.join(WORK, 'src')
AUD = os.path.join(WORK, 'aud')
CLIPS = os.path.join(WORK, 'clips')
OUT = os.path.join(WORK, 'out')
ART = os.path.join(SRC, 'public/prototypes/densha-domino/assets/loose')
FONT = os.path.join(SRC, 'prototypes/densha-domino/src/fonts/Nunito-ExtraBold.ttf')
_fonts = {}
def font(size):
    if size not in _fonts: _fonts[size] = ImageFont.truetype(FONT, size)
    return _fonts[size]

# ---------- clips ----------
class Clip:
    def __init__(self, name):
        self.dir = os.path.join(CLIPS, name)
        m = json.load(open(os.path.join(self.dir, 'marks.json')))
        self.n = m['frames']; self.marks = m['marks']
        self.sounds = json.load(open(os.path.join(self.dir, 'sounds.json')))
        self._cache = {}
    def mark(self, label, k=0):
        return [m for m in self.marks if m['label'] == label][k]['frame']
    def frame(self, i):
        i = max(1, min(self.n, int(i)))
        if i not in self._cache:
            if len(self._cache) > 40: self._cache.clear()
            self._cache[i] = Image.open(os.path.join(self.dir, f'f{i:05d}.png')).convert('RGB')
        return self._cache[i]
    def sounds_in(self, a, b):
        """Sounds whose time falls in frames [a, b), as (seconds from a, name, rate, volume)."""
        ta, tb = (a - 1) / FPS, (b - 1) / FPS
        return [((s['t'] / 1000) - ta, s['name'], s['rate'], s['volume']) for s in self.sounds if ta <= s['t'] / 1000 < tb]
    def exits(self, a, b):
        return [s for s in self.sounds_in(a, b) if s[1] == 'exit']

def ease(t): return t * t * (3 - 2 * t)
def out_back(t, s=1.7):
    t -= 1; return t * t * ((s + 1) * t + s) + 1

class Seg:
    def __init__(self, clip, a, b=None, speed=1.0, hold=None, zoom=(1, 1), center=(0.5, 0.5), center1=None, shake=0, sound=True, reverse=False, tint=None):
        self.clip, self.a, self.b, self.speed = clip, a, b, speed
        self.hold = hold  # seconds to hold frame a
        self.zoom, self.c0, self.c1 = zoom, center, center1 or center
        self.shake, self.sound, self.reverse, self.tint = shake, sound, reverse, tint
    def nframes(self):
        if self.hold is not None: return round(self.hold * FPS)
        return max(1, round((self.b - self.a) / self.speed))
    def src(self, k):
        if self.hold is not None: return self.a
        f = self.a + k * self.speed
        return self.b - 1 - k * self.speed if self.reverse else f
    def render(self, k):
        n = self.nframes(); p = ease(k / max(1, n - 1))
        img = self.clip.frame(self.src(k))
        z = self.zoom[0] + (self.zoom[1] - self.zoom[0]) * p
        cx = self.c0[0] + (self.c1[0] - self.c0[0]) * p; cy = self.c0[1] + (self.c1[1] - self.c0[1]) * p
        iw, ih = img.size
        if z != 1 or self.shake or (iw, ih) != (W, H):
            cw, ch = iw / z, ih / z
            sx = random.uniform(-1, 1) * self.shake; sy = random.uniform(-1, 1) * self.shake
            x0 = min(max(cx * iw - cw / 2 + sx, 0), iw - cw); y0 = min(max(cy * ih - ch / 2 + sy, 0), ih - ch)
            img = img.resize((W, H), Image.BICUBIC, box=(x0, y0, x0 + cw, y0 + ch))
        else:
            img = img.copy()
        if self.tint:
            img = Image.blend(img, Image.new('RGB', img.size, self.tint[0]), self.tint[1])
        return img

# ---------- overlays ----------
def outline_text(d, xy, text, size, fill=(255, 255, 255), stroke=(40, 20, 30), sw=None, anchor='mm'):
    d.text(xy, text, font=font(size), fill=fill, stroke_width=sw if sw is not None else max(4, size // 9), stroke_fill=stroke, anchor=anchor)

def wrap(text, size, maxw):
    lines = []
    for para in text.split('\n'):
        cur = ''
        for w in para.split(' '):
            t = (cur + ' ' + w).strip()
            if font(size).getlength(t) <= maxw or not cur: cur = t
            else: lines.append(cur); cur = w
        lines.append(cur)
    return lines

class Ov:
    def __init__(self, t0, t1, fn): self.t0, self.t1, self.fn = t0, t1, fn

def meme_caption(t0, t1, text, size=64, top=0):
    """Classic white caption bar across the top, black text, left aligned."""
    lines = wrap(text, size, W - 120)
    lh = int(size * 1.22); bh = lh * len(lines) + 70
    def fn(img, d, lt):
        d.rectangle([0, top, W, top + bh], fill=(255, 255, 255))
        for i, l in enumerate(lines): d.text((60, top + 35 + i * lh), l, font=font(size), fill=(20, 20, 20))
    return Ov(t0, t1, fn)

def pop_text(t0, t1, text, y=0.5, size=150, fill=(255, 255, 255), stroke=(60, 20, 40), rot=0, pop=0.18):
    def fn(img, d, lt):
        s = out_back(min(1, lt / pop)) if pop else 1
        if s <= 0.02: return
        fs = max(8, int(size * s))
        lines = wrap(text, fs, W - 80)
        layer = Image.new('RGBA', (W, H), (0, 0, 0, 0)); ld = ImageDraw.Draw(layer)
        lh = int(fs * 1.08); y0 = y * H - lh * (len(lines) - 1) / 2
        for i, l in enumerate(lines): outline_text(ld, (W / 2, y0 + i * lh), l, fs, fill, stroke)
        if rot: layer = layer.rotate(rot, center=(W / 2, y * H), resample=Image.BICUBIC)
        img.paste(layer, (0, 0), layer)
    return Ov(t0, t1, fn)

def flash(t0, dur=0.18, color=(255, 255, 255), peak=0.85):
    def fn(img, d, lt):
        a = peak * (1 - lt / dur)
        if a > 0: img.paste(Image.blend(img, Image.new('RGB', img.size, color), a))
    return Ov(t0, t0 + dur, fn)

def badge(t0, t1, text, x, y, size=54, bg=(232, 67, 79), fg=(255, 255, 255)):
    def fn(img, d, lt):
        s = out_back(min(1, lt / 0.15))
        fs = max(8, int(size * s)); tw = font(fs).getlength(text)
        pad = fs * 0.45
        d.rounded_rectangle([x - tw / 2 - pad, y - fs * 0.75, x + tw / 2 + pad, y + fs * 0.75], radius=fs * 0.6, fill=bg, outline=(255, 255, 255), width=5)
        d.text((x, y), text, font=font(fs), fill=fg, anchor='mm')
    return Ov(t0, t1, fn)

def vignette_dim(t0, t1, a=0.45):
    def fn(img, d, lt): img.paste(Image.blend(img, Image.new('RGB', img.size, (0, 0, 0)), a))
    return Ov(t0, t1, fn)

def image_ov(t0, t1, path, cx, cy, width, pop=0.25, bob=0):
    src = Image.open(path).convert('RGBA')
    def fn(img, d, lt):
        s = out_back(min(1, lt / pop)) if pop else 1
        w = max(2, int(width * s)); h = int(src.height * w / src.width)
        im = src.resize((w, h), Image.LANCZOS)
        img.paste(im, (int(cx - w / 2), int(cy - h / 2 + math.sin(lt * 3) * bob)), im)
    return Ov(t0, t1, fn)

# ---------- audio ----------
_wav = {}
def wav(name):
    if name not in _wav:
        p = os.path.join(AUD, name if name.endswith('.wav') else f'sfx-{name}.wav')
        raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', p, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True).stdout
        _wav[name] = np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
    return _wav[name]

def synth(kind):
    t = lambda d: np.arange(int(d * SR)) / SR
    if kind == 'boom':  # deep sub hit with a pitch drop
        x = t(1.4); f = 45 + 90 * np.exp(-x * 9); ph = 2 * np.pi * np.cumsum(f) / SR
        y = np.tanh(2.5 * np.sin(ph)) * np.exp(-x * 2.6) * 0.9
        y += np.random.randn(len(x)) * np.exp(-x * 40) * 0.25
    elif kind == 'scratch':  # record scratch: band noise with a fast pitch wobble
        x = t(0.45); n = np.random.randn(len(x))
        f = 900 + 700 * np.sin(2 * np.pi * 7 * x)
        y = n * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x * 4) * 0.5
    elif kind == 'ding':
        x = t(0.9); y = (np.sin(2 * np.pi * 1568 * x) * 0.5 + np.sin(2 * np.pi * 2349 * x) * 0.3) * np.exp(-x * 6) * 0.5
    elif kind == 'tick':
        x = t(0.08); y = np.sin(2 * np.pi * 2200 * x) * np.exp(-x * 70) * 0.6
    elif kind == 'riser':
        x = t(1.2); n = np.random.randn(len(x)); f = 300 + 3000 * (x / 1.2) ** 2
        y = n * np.sin(2 * np.pi * np.cumsum(f) / SR) * (x / 1.2) ** 2 * 0.35
    elif kind == 'rewind':  # tape rewind: descending warble
        x = t(0.9); f = 1400 - 1000 * x / 0.9 + 200 * np.sin(2 * np.pi * 18 * x)
        y = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.12 * np.minimum(1, (0.9 - x) * 8)
    elif kind == 'honk':  # cute two-note toot
        x = t(0.32); f = np.where(x < 0.14, 660, 880)
        y = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.35 * np.minimum(1, (0.32 - x) * 20) * np.minimum(1, x * 200)
    return np.stack([y, y], 1).astype(np.float32)

def stretch(x, rate):
    if rate == 1: return x
    n = int(len(x) / rate); idx = np.arange(n) * rate
    return np.stack([np.interp(idx, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1).astype(np.float32)

class Mix:
    def __init__(self, dur):
        self.buf = np.zeros((int(dur * SR) + SR, 2), np.float32)
    def add(self, t, x, vol=1.0, rate=1.0):
        x = stretch(x, rate) * vol; i = int(t * SR)
        if i < 0: x = x[-i:]; i = 0
        j = min(len(self.buf), i + len(x)); self.buf[i:j] += x[:j - i]
    def bed(self, name, t0, t1, vol=0.35, offset=0.0, fade=0.6):
        x = wav(name)[int(offset * SR):]
        n = int((t1 - t0) * SR); x = x[:n].copy()
        env = np.ones(len(x)); fi = int(fade * SR)
        env[:fi] = np.linspace(0, 1, fi)[:len(env[:fi])]; env[-fi:] = np.linspace(1, 0, fi)[-len(env[-fi:]):]
        self.add(t0, x * env[:, None], vol)

# ---------- render ----------
def render(name, segs, overlays, extra_audio, bed=None, sound_vol=1.0, out_dir=None):
    out_dir = out_dir or OUT
    os.makedirs(out_dir, exist_ok=True)
    total = sum(s.nframes() for s in segs); dur = total / FPS
    mix = Mix(dur)
    if bed: mix.bed(bed[0], bed[1], bed[2], bed[3], bed[4] if len(bed) > 4 else 0.0)
    t = 0.0
    for s in segs:
        if s.sound and s.hold is None and not s.reverse:
            for st, nm, rate, vol in s.clip.sounds_in(s.a, s.b):
                if nm in ('tap',): continue
                mix.add(t + st / s.speed, wav(nm), vol * sound_vol, rate)
        t += s.nframes() / FPS
    for ev in extra_audio:
        at, src = ev[0], ev[1]; vol = ev[2] if len(ev) > 2 else 1.0; rate = ev[3] if len(ev) > 3 else 1.0
        mix.add(at, synth(src) if src in ('boom', 'scratch', 'ding', 'tick', 'riser', 'rewind', 'honk') else wav(src), vol, rate)
    buf = mix.buf[:int(dur * SR)]
    peak = np.abs(buf).max() or 1
    buf = np.tanh(buf / max(1.0, peak * 0.8) * 1.1) * 0.95  # soft limit
    apath = os.path.join(out_dir, f'.{name}.f32')
    buf.astype(np.float32).tofile(apath)
    mp4 = os.path.join(out_dir, f'{name}.mp4')
    ff = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                           '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', apath,
                           '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
                           '-movflags', '+faststart', '-shortest', mp4], stdin=subprocess.PIPE)
    k_out = 0
    for s in segs:
        for k in range(s.nframes()):
            tt = k_out / FPS
            img = s.render(k); d = ImageDraw.Draw(img)
            for o in overlays:
                if o.t0 <= tt < o.t1: o.fn(img, d, tt - o.t0); d = ImageDraw.Draw(img)
            ff.stdin.write(img.tobytes()); k_out += 1
    ff.stdin.close(); ff.wait(); os.remove(apath)
    print(name, f'{dur:.1f}s', mp4)
    return mp4

# ---------- end card ----------
class EndCard:
    """Static end card from the game's own art: counter backdrop, logo, customers and a Play button."""
    sound = False; hold = None; reverse = False
    def __init__(self, dur=2.6, line='Play free', sub='110 levels · new daily puzzle'):
        self.dur, self.line, self.sub = dur, line, sub
        self.bg = Image.open(os.path.join(ART, 'bg-pack-1.webp')).convert('RGB').resize((W, H))
        self.logo = Image.open(os.path.join(ART, 'kaiten-express.webp')).convert('RGBA')
        sheet = Image.open(os.path.join(ART, 'customer-reactions.webp')).convert('RGBA')
        self.faces = [sheet.crop((i * 128, 0, i * 128 + 128, 128)).resize((230, 230), Image.LANCZOS) for i in range(4)]
    def nframes(self): return round(self.dur * FPS)
    def render(self, k):
        t = k / FPS; img = self.bg.copy()
        img = Image.blend(img, Image.new('RGB', img.size, (255, 244, 228)), 0.35)
        s = out_back(min(1, t / 0.35)); lw = max(2, int(980 * s)); lh = int(lw / 2)
        lg = self.logo.resize((lw, lh), Image.LANCZOS); img.paste(lg, ((W - lw) // 2, int(520 - lh / 2)), lg)
        for i, f in enumerate(self.faces):
            ft = t - 0.25 - i * 0.08
            if ft <= 0: continue
            y = 1010 + math.sin(t * 5 + i) * 10 - 60 * (1 - out_back(min(1, ft / 0.3)))
            img.paste(f, (int(W / 2 - 2 * 245 + i * 245 + 8), int(y)), f)
        d = ImageDraw.Draw(img)
        bt = t - 0.5
        if bt > 0:
            bs = out_back(min(1, bt / 0.3)) * (1 + 0.04 * math.sin(t * 8))
            bw, bh = 620 * bs, 170 * bs; cx, cy = W / 2, 1460
            d.rounded_rectangle([cx - bw / 2, cy - bh / 2 + 14, cx + bw / 2, cy + bh / 2 + 14], radius=bh / 2, fill=(150, 40, 55))
            d.rounded_rectangle([cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2], radius=bh / 2, fill=(232, 67, 79), outline=(255, 255, 255), width=8)
            d.text((cx, cy), self.line.upper(), font=font(max(8, int(84 * bs))), fill=(255, 255, 255), anchor='mm')
        if t > 0.8:
            d.text((W / 2, 1660), self.sub, font=font(52), fill=(110, 60, 70), anchor='mm')
        return img
