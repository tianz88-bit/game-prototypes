import sys
from edit import *

class TL:
    """Timeline helper: appends segments and maps source frames to output seconds."""
    def __init__(self): self.segs, self.ov, self.au, self.t = [], [], [], 0.0; self.spans = []
    def add(self, seg):
        n = seg.nframes(); self.spans.append((seg, self.t)); self.segs.append(seg); self.t += n / FPS; return self.t - n / FPS
    def at(self, clip, f):
        for seg, t0 in reversed(self.spans):
            if getattr(seg, 'clip', None) is clip and seg.hold is None and not seg.reverse and seg.a <= f < seg.b:
                return t0 + (f - seg.a) / (FPS * seg.speed)
        return None
    def counters(self, clip, frames, start=1, y=0.80, size=120, big=None):
        for i, f in enumerate(frames):
            t = self.at(clip, f)
            if t is None: continue
            n = start + i; last = i == len(frames) - 1
            nxt = self.at(clip, frames[i + 1]) if not last else t + 0.55
            self.ov.append(pop_text(t, nxt, f'x{n}', y=y, size=int(size * (1 + 0.06 * n)), fill=(255, 214, 74), stroke=(120, 40, 30), rot=(-6 if n % 2 else 6), pop=0.12))
            self.au.append((t, 'ding', 0.25 + 0.03 * n, 1 + 0.06 * n))

BOARD = (0.5, 0.49)

def face_fn(idx, row, size, cx, cy):
    sheet = Image.open(os.path.join(ART, 'customer-reactions.webp')).convert('RGBA')
    face = sheet.crop((idx * 128, row * 128, idx * 128 + 128, row * 128 + 128))
    def fn(img, d, lt):
        sc = out_back(min(1, lt / 0.2)); w = max(2, int(size * sc))
        im = face.resize((w, w), Image.LANCZOS)
        img.paste(im, (int(cx - w / 2), int(cy - w / 2)), im)
    return fn

def ad_one_swipe():
    h = Clip('hero98'); tl = TL()
    big = h.mark('big'); ex = [f for f in (286, 292, 295, 307, 312, 317, 328, 338)]
    # Cold open: the preview already says "8 trains leave", then the chain in slow motion.
    t = tl.add(Seg(h, big + 6, big + 22, speed=0.8, zoom=(1.12, 1.18), center=(0.5, 0.52)))
    tl.ov.append(pop_text(t + 0.05, t + 1.4, 'ONE SWIPE...', y=0.10, size=120))
    t = tl.add(Seg(h, big + 22, 345, speed=0.7, zoom=(1.18, 1.0), center=(0.5, 0.52), center1=BOARD))
    tl.au.append((0.0, 'riser', 0.6))
    tl.counters(h, ex, y=0.82)
    te = tl.at(h, ex[-1])
    tl.ov.append(flash(te, 0.2))
    tl.au.append((te, 'boom', 0.9))
    t = tl.add(Seg(h, 345, hold=0.9))
    tl.ov.append(pop_text(te + 0.05, t + 0.9, '8 TRAINS GONE', y=0.10, size=118, fill=(255, 214, 74)))
    # Record scratch, rewind to the start.
    t = tl.add(Seg(h, 345, hold=0.55, zoom=(1.0, 1.04)))
    tl.au += [(t, 'scratch', 0.8)]
    tl.ov.append(pop_text(t, t + 0.55, 'wait, how?', y=0.12, size=100, fill=(255, 255, 255)))
    t = tl.add(Seg(h, 40, 345, speed=10, reverse=True, tint=((70, 90, 160), 0.22), sound=False))
    tl.au.append((t, 'rewind', 0.7)); tl.ov.append(pop_text(t, t + 1.0, '<< REWIND', y=0.5, size=130, fill=(200, 220, 255), pop=0))
    # The real solve: 4 moves.
    t = tl.add(Seg(h, 50, hold=1.1))
    tl.ov.append(pop_text(t, t + 1.1, '12 trains. 4 moves.', y=0.10, size=96))
    t = tl.add(Seg(h, 50, 54, speed=1))
    starts = [54, 103, 167]
    for i, s in enumerate(starts):
        e = starts[i + 1] if i + 1 < len(starts) else big
        t = tl.add(Seg(h, s, e, speed=1.8))
        tl.ov.append(badge(t, t + (e - s) / (FPS * 1.8), f'MOVE {i + 1}/4', W / 2, 200, size=62, bg=(60, 120, 200)))
    t = tl.add(Seg(h, big, big + 40, speed=1.0, zoom=(1.0, 1.1), center=BOARD))
    tl.ov.append(badge(t, t + 1.3, 'MOVE 4/4', W / 2, 200, size=62))
    t = tl.add(Seg(h, big + 40, 400, speed=1.0, zoom=(1.1, 1.0), center=BOARD))
    tl.counters(h, ex, y=0.82, size=100)
    te = tl.at(h, ex[-1]); tl.au.append((te, 'boom', 0.6)); tl.ov.append(flash(te, 0.15))
    t = tl.add(Seg(h, 400, 460, speed=1.0))
    tl.ov.append(pop_text(t + 0.2, t + 2.0, 'PERFECT!', y=0.11, size=130, fill=(255, 214, 74)))
    t = tl.add(EndCard(2.8, 'Play free', 'Can you find the swipe?'))
    tl.au.append((t + 0.5, 'ding', 0.4))
    render('kaiten_ad_one_swipe', tl.segs, tl.ov, tl.au, bed=('bgm.wav', 0, tl.t, 0.32, 4.0))

def ad_meme_kuma():
    f = Clip('fail98'); h = Clip('hero98'); tl = TL()
    cap1 = 'me: "I\'ll just send the trains out one at a time"'
    t = tl.add(Seg(f, 1, 9, speed=1))
    t = tl.add(Seg(f, 9, 27, speed=1))
    t = tl.add(Seg(f, 27, hold=0.8, zoom=(1.0, 1.9), center=(0.72, 0.62)))
    tl.au.append((t, 'boom', 0.9)); tl.ov.append(pop_text(t + 0.1, t + 0.8, 'NO GAP??', y=0.80, size=150, fill=(255, 90, 90), rot=-8))
    t = tl.add(Seg(f, 45, 300, speed=2.6))
    tl.ov.append(Ov(0, tl.t, meme_caption(0, 0, cap1).fn))
    t = tl.add(Seg(f, 300, 330, speed=1))
    tc = tl.t
    t = tl.add(Seg(f, 330, hold=1.7, zoom=(1.0, 1.08), center=(0.5, 0.5), shake=6))
    tl.au += [(t, 'boom', 1.0)]
    tl.ov += [vignette_dim(t, t + 1.7, 0.35), Ov(t, t + 1.7, face_fn(1, 1, 640, W / 2, 1050))]
    tl.ov.append(Ov(tc, tl.t, meme_caption(0, 0, 'Neko, still waiting for 6 plates:').fn))
    # The other guy.
    tg = tl.t
    t = tl.add(Seg(h, 239, 262, speed=1, zoom=(1.0, 1.08), center=BOARD))
    tl.au.append((t, 'scratch', 0.5))
    t = tl.add(Seg(h, 262, 345, speed=0.85, zoom=(1.08, 1.0), center=BOARD))
    tl.counters(h, [286, 292, 295, 307, 312, 317, 328, 338], y=0.82, size=100)
    te = tl.at(h, 338); tl.au.append((te, 'boom', 0.7)); tl.ov.append(flash(te, 0.15))
    t = tl.add(Seg(h, 395, 450, speed=1))
    tl.ov.append(Ov(tg, tl.t, meme_caption(0, 0, 'the guy who looked at the board for 5 seconds:').fn))
    t = tl.add(EndCard(2.6, 'Play free', 'Think first. Swipe once.'))
    render('kaiten_ad_meme_neko', tl.segs, tl.ov, tl.au, bed=('bgm.wav', 0, tl.t, 0.28, 30.0))

def ad_challenge():
    h = Clip('hero110'); tl = TL()
    t = tl.add(Seg(h, 1, 50, speed=1))
    tl.ov.append(pop_text(0.1, 1.6, '12 trains. 4 moves.\nCan you?', y=0.09, size=88))
    t = tl.add(Seg(h, 50, hold=3.0, zoom=(1.0, 1.06), center=BOARD))
    for i in range(3):
        tl.ov.append(pop_text(t + i, t + i + 0.95, str(3 - i), y=0.82, size=260, fill=(255, 214, 74), pop=0.15))
        tl.au.append((t + i, 'tick', 0.8))
    tl.ov.append(pop_text(t, t + 3.0, 'Pause and find it', y=0.10, size=96))
    tl.au.append((tl.t, 'ding', 0.5))
    starts = [54, 98, 139, 242]
    for i, s in enumerate(starts[:3]):
        e = starts[i + 1]
        t = tl.add(Seg(h, s, e, speed=1.6 if i < 2 else 1.2))
        tl.ov.append(badge(t, t + (e - s) / (FPS * (1.6 if i < 2 else 1.2)), f'MOVE {i + 1}', W / 2, 200, size=62, bg=(60, 120, 200)))
    tl.counters(h, [166, 179, 187, 196], y=0.82, size=90)
    t = tl.add(Seg(h, 242, 270, speed=1, zoom=(1.0, 1.12), center=BOARD))
    tl.ov.append(badge(t, t + 0.9, 'MOVE 4', W / 2, 200, size=62))
    tl.au.append((t, 'riser', 0.5))
    t = tl.add(Seg(h, 270, 345, speed=0.75, zoom=(1.12, 1.0), center=BOARD))
    tl.counters(h, [283, 289, 293, 307, 315, 325, 332, 336], y=0.82, size=100)
    te = tl.at(h, 336); tl.au.append((te, 'boom', 0.7)); tl.ov += [flash(te, 0.18), pop_text(te, tl.at(h, 344), 'ALL CLEAR', y=0.10, size=130, fill=(255, 214, 74))]
    t = tl.add(Seg(h, 390, 450, speed=1))
    tl.ov.append(pop_text(t + 0.1, t + 2.0, 'Did you get it?', y=0.11, size=110))
    t = tl.add(EndCard(2.6, 'Your turn', '110 levels · new daily puzzle'))
    render('kaiten_ad_challenge', tl.segs, tl.ov, tl.au, bed=('bgm.wav', 0, tl.t, 0.3, 60.0))

def ad_satisfying():
    a, b, c = Clip('hero76'), Clip('hero110'), Clip('hero98'); tl = TL()
    cap = 'POV: you finally find the right swipe'
    for clip, s, e, ex in [(a, 160, 240, [172, 187, 208, 216, 225, 236]), (b, 262, 340, [283, 289, 293, 307, 315, 325, 332, 336]), (c, 262, 342, [286, 292, 295, 307, 312, 317, 328, 338])]:
        t = tl.add(Seg(clip, s, e, speed=0.9, zoom=(1.15, 1.0), center=BOARD))
        tl.counters(clip, ex, y=0.82, size=100)
        te = tl.at(clip, ex[-1]); tl.au.append((te, 'boom', 0.45)); tl.ov.append(flash(te, 0.12))
    t = tl.add(Seg(c, 400, 450, speed=1))
    tl.ov.append(Ov(0, tl.t, meme_caption(0, 0, cap).fn))
    t = tl.add(EndCard(2.4, 'Play free', 'Oddly satisfying sushi trains'))
    render('kaiten_ad_satisfying', tl.segs, tl.ov, tl.au, bed=('bgm.wav', 0, tl.t, 0.3, 90.0))

if __name__ == '__main__':
    for name in sys.argv[1:] or ['one_swipe', 'meme_kuma', 'challenge', 'satisfying']:
        globals()['ad_' + name]()
