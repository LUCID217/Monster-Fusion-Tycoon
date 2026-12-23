"""The Monster Fusion theme: composed and synthesised here, note by note (23 Dec 2026). No samples, no presets, no
outside recordings: every sound is maths in this file, so the studio owns all of it.

    python3 tools/music/make_music.py            writes assets/music/{theme,fusion,ring}.mp3 and reveal.mp3
    python3 tools/music/make_music.py --wav DIR  also keeps full-quality WAVs

The hook (HOOK) is four notes that sing the game's name: "Mon-ster FU-sion", two quick steps up, a leap, then home.
Every loop uses it: whole and bright in the theme, slow and glassy in the Fusion Chamber, clipped and driving in the
Ring, and as a fanfare when a fusion is revealed.
Loops are rendered on a circular timeline (tails and echoes wrap round), then saved with ROLL seconds of the loop's own
end before it and its own start after it: js/music.js loops inside that, so MP3 padding can never leave a gap.
"""
import os, subprocess, sys, tempfile
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io import wavfile

SR = 44100
ROLL = 0.25
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'music')
rng = np.random.default_rng(20261223)
N = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}


def hz(name):
    return 440.0 * 2 ** ((N[name[:-1]] + 12 * (int(name[-1]) + 1) - 69) / 12)


def T(d):
    return np.arange(int(d * SR)) / SR


def lp(x, f, order=2):
    return sosfilt(butter(order, min(f, SR * .45), 'low', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, 'high', fs=SR, output='sos'), x)


def fade(x, a=.004, r=.03):
    n, m = max(1, int(a * SR)), max(1, int(r * SR))
    x = x.copy(); x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m)
    return x


# --- instruments: each returns a mono note ---------------------------------------------------------------------------
def marimba(f, d, v=1):
    t = T(max(d, .55))
    x = np.sin(2*np.pi*f*t)*np.exp(-t*6.5) + .26*np.sin(2*np.pi*f*3.93*t)*np.exp(-t*17) + .07*np.sin(2*np.pi*f*9.2*t)*np.exp(-t*38)
    return fade(x*v, .002)


def kalimba(f, d, v=1):
    t = T(max(d, 1.1))
    x = np.sin(2*np.pi*f*t)*np.exp(-t*3.6) + .30*np.sin(2*np.pi*f*2.0*t)*np.exp(-t*6) + .10*np.sin(2*np.pi*f*5.4*t)*np.exp(-t*22)
    return fade(x*v, .002)


def bell(f, d, v=1):
    t = T(max(d, 2.2))
    m = np.sin(2*np.pi*f*2.0*t)*1.1*np.exp(-t*3.2)
    x = np.sin(2*np.pi*f*t + m)*np.exp(-t*2.1) + .22*np.sin(2*np.pi*f*3.0*t)*np.exp(-t*5)
    return fade(x*v, .003)


def ocarina(f, d, v=1, vib=5.1):
    """The singing voice of the theme: round, a little breathy, vibrato that arrives late on long notes."""
    t = T(d + .09)
    depth = .0055*np.clip((t - .16)/.25, 0, 1)
    scoop = -.018*np.exp(-t*38)
    ph = 2*np.pi*np.cumsum(f*(1 + depth*np.sin(2*np.pi*vib*t) + scoop))/SR
    x = np.sin(ph) + .24*np.sin(2*ph) + .11*np.sin(3*ph) + .035*np.sin(4*ph)
    x += .030*hp(lp(rng.standard_normal(len(t)), min(f*4, 9000)), f*1.5)
    env = np.minimum(1, t/.022)*(.82 + .18*np.exp(-t*7))
    return fade(x*env*v, .006, .085)


def whistle(f, d, v=1):
    return .8*ocarina(f, d, v, 5.8)


def pluck(f, d, v=1):
    t = T(max(d, .35))
    x = sum(np.sin(2*np.pi*f*k*t)/k*np.exp(-t*(5 + 3.2*k)) for k in range(1, 9))
    return fade(x*v*.7, .002)


def bass(f, d, v=1):
    t = T(d)
    x = np.sin(2*np.pi*f*t) + .42*np.sin(4*np.pi*f*t)*np.exp(-t*5) + .16*np.sin(6*np.pi*f*t)*np.exp(-t*9)
    return fade(np.tanh(1.3*x)*np.exp(-t*1.4)*v, .005, .04)


def pad(f, d, v=1, bright=1500):
    t = T(d + .7)
    x = np.zeros(len(t))
    for det in (-.0042, -.0015, .0018, .0045):
        p = (f*(1 + det)*t + rng.random()) % 1
        x += 2*p - 1
    x = lp(x/4, bright, 2)
    a, r = int(min(.45, d*.4)*SR), int(.7*SR)
    env = np.ones(len(t)); env[:a] = np.sin(np.linspace(0, np.pi/2, a)); env[-r:] = np.cos(np.linspace(0, np.pi/2, r))
    return x*env*v


def synth(f, d, v=1):
    t = T(d + .05)
    p = f*t
    x = sum(np.sin(2*np.pi*k*p)/k for k in range(1, 12, 2))
    return fade(lp(x, 3200)*np.exp(-t*2.2)*v*.8, .003, .05)


def kick(v=1):
    t = T(.28)
    return fade(np.sin(2*np.pi*(48*t + 78*(1 - np.exp(-t*34))/34))*np.exp(-t*13)*v, .001)


def snap(v=1):
    t = T(.16)
    n = rng.standard_normal(len(t))
    e = np.exp(-t*42) + .5*np.exp(-((t - .012)/.004)**2)
    return fade(hp(lp(n, 5200), 1100)*e*v*.55, .001)


def snare(v=1):
    t = T(.2)
    return fade((hp(lp(rng.standard_normal(len(t)), 7500), 900)*np.exp(-t*24)*.6 + np.sin(2*np.pi*188*t)*np.exp(-t*28)*.6)*v, .001)


def shaker(v=1):
    t = T(.075)
    return fade(hp(rng.standard_normal(len(t)), 6200)*np.sin(np.pi*t/.075)**2*v*.32, .002, .02)


def block(v=1, f=860):
    t = T(.12)
    return fade((np.sin(2*np.pi*f*t) + .5*np.sin(2*np.pi*f*1.48*t))*np.exp(-t*46)*v*.6, .001)


# --- a circular mix --------------------------------------------------------------------------------------------------
class Song:
    def __init__(self, bpm, bars, swing=0.0):
        self.beat = 60/bpm; self.bars = bars; self.swing = swing
        self.n = int(round(bars*4*self.beat*SR))
        self.dry = np.zeros((self.n, 2)); self.wet = np.zeros((self.n, 2)); self.echo = np.zeros((self.n, 2))

    def at(self, bar, beat):
        whole, frac = divmod(beat, 1)
        if abs(frac - .5) < 1e-6:
            frac += self.swing*.5
        return (bar*4 + whole + frac)*self.beat

    def add(self, x, bar, beat, gain=1.0, pan=0.0, rev=.2, echo=0.0):
        i = int(round(self.at(bar, beat)*SR)) % self.n
        a = (pan + 1)*np.pi/4
        st = np.stack([x*np.cos(a), x*np.sin(a)], 1)*gain*1.3
        while len(st):
            m = min(len(st), self.n - i)
            self.dry[i:i+m] += st[:m]; self.wet[i:i+m] += st[:m]*rev; self.echo[i:i+m] += st[:m]*echo
            st = st[m:]; i = 0

    def line(self, inst, notes, bar, gain, pan=0, rev=.25, echo=0.0, up=0, hold=.95):
        """notes: (beat, length in beats, name[, velocity]); beat counts on across bars."""
        for n in notes:
            b, d, name = n[:3]; v = n[3] if len(n) > 3 else 1
            self.add(inst(hz(name)*2**up, d*self.beat*hold, v), bar + int(b//4), b % 4, gain, pan, rev, echo)

    def mix(self, room=1.7, wet=.5, bright=6500):
        d = int(self.beat*.75*SR)
        e = self.echo; tap = np.zeros_like(e)
        for k in range(1, 5):
            r = np.roll(e, d*k, 0)*.46**k
            tap += r[:, ::-1] if k % 2 else r
        tap = np.stack([lp(np.concatenate([tap[-4000:, c], tap[:, c]]), 4200)[4000:] for c in (0, 1)], 1)
        send = self.wet + tap*.35
        m = int(room*1.6*SR); t = np.arange(m)/SR
        out = np.zeros_like(send)
        for c in (0, 1):
            ir = lp(hp(rng.standard_normal(m), 220), bright)*np.exp(-t*4.2/room)
            ir[:int(.012*SR)] = 0; ir /= np.sqrt((ir**2).sum())
            k = np.zeros(self.n)
            for s in range(0, m, self.n):
                q = ir[s:s+self.n]; k[:len(q)] += q
            out[:, c] = np.fft.irfft(np.fft.rfft(send[:, c])*np.fft.rfft(k), self.n)
        y = self.dry + tap + out*wet
        return np.tanh(y*(.85/np.percentile(np.abs(y), 99.9)))*.8


CH = {'C': ['C3', 'E4', 'G4', 'C5'], 'G': ['G2', 'D4', 'G4', 'B4'], 'Am': ['A2', 'E4', 'A4', 'C5'], 'F': ['F2', 'F4', 'A4', 'C5'],
      'Em': ['E2', 'E4', 'G4', 'B4'], 'Dm': ['D3', 'D4', 'F4', 'A4'], 'E': ['E2', 'E4', 'G#4', 'B4']}

# "Mon - ster FU - sion": the hook, then its reply. (beat, length, note)
HOOK = [(0, .5, 'C5'), (.5, .5, 'E5'), (1, 1.5, 'A5', 1.08), (2.5, 1.25, 'G5')]
A = (HOOK + [(4, .5, 'D5'), (4.5, .5, 'E5'), (5, .5, 'G5'), (5.5, .5, 'E5'), (6, 1.5, 'D5')]
     + [(8, .5, 'C5'), (8.5, .5, 'E5'), (9, 1.5, 'A5', 1.08), (10.5, .5, 'B5'), (11, .75, 'C6')]
     + [(12, 1, 'A5'), (13, .5, 'G5'), (13.5, .5, 'E5'), (14, 1.5, 'D5')]
     + [(16 + n[0],) + n[1:] for n in HOOK]
     + [(20, .5, 'D5'), (20.5, .5, 'E5'), (21, .5, 'G5'), (21.5, 1, 'B5'), (22.5, 1, 'G5')]
     + [(24, .5, 'C6'), (24.5, .5, 'B5'), (25, .5, 'A5'), (25.5, .5, 'G5'), (26, .5, 'A5'), (26.5, 1, 'E5')]
     + [(28, .5, 'F5'), (28.5, .5, 'E5'), (29, .5, 'D5'), (29.5, 2, 'C5')])
A_CH = ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F']
B = [(0, 1.5, 'A5'), (1.5, .5, 'G5'), (2, 1, 'F5'), (3, 1, 'A5'), (4, 1.5, 'G5'), (5.5, .5, 'F5'), (6, 1.75, 'D5'),
     (8, 1.5, 'G5'), (9.5, .5, 'F5'), (10, 1, 'E5'), (11, 1, 'G5'), (12, 1.5, 'E5'), (13.5, .5, 'D5'), (14, 1.75, 'C5'),
     (16, 1.5, 'A5'), (17.5, .5, 'G5'), (18, 1, 'F5'), (19, 1, 'A5'), (20, 1, 'B5'), (21, 1, 'A5'), (22, 1.75, 'G5'),
     (24, .5, 'C5'), (24.5, .5, 'D5'), (25, .5, 'E5'), (25.5, .5, 'G5'), (26, 1.75, 'G5'), (28, .5, 'E5'), (28.5, .5, 'D5'), (29, 1.75, 'G5')]
B_CH = ['F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'G']


def bed(s, bar, chords, drums=1.0, full=True, padv=.10, arp=marimba, arpg=.16):
    for i, c in enumerate(chords):
        b = bar + i; root, *up = CH[c]
        for n in up:
            s.add(pad(hz(n)/2, 4*s.beat, 1), b, 0, padv, {0: -.5, 1: .1, 2: .5}[up.index(n)], .5)
        pat = [0, 1, 2, 1, 0, 2, 1, 2]
        for k, p in enumerate(pat):
            if full or k % 2 == 0:
                s.add(arp(hz(up[p]), .3, .75 + .25*(k % 4 == 0)), b, k*.5, arpg, -.42 if k % 2 else .42, .3, .12)
        if full:
            for bt, ln, o in ((0, .9, 1), (1.5, .45, 1), (2, .9, 1), (3.5, .45, 2 if i % 2 else 1)):
                s.add(bass(hz(root)*o, ln*s.beat, 1), b, bt, .30, 0, .03)
        else:
            s.add(bass(hz(root), 3.2*s.beat, 1), b, 0, .24, 0, .05)
        if drums:
            for bt in (0, 2.5) if i % 2 else (0, 2):
                s.add(kick(), b, bt, .46*drums, 0, .02)
            for bt in (1, 3):
                s.add(snap(), b, bt, .34*drums, .06, .22)
            for k in range(8):
                s.add(shaker(.55 if k % 2 == 0 else 1), b, k*.5, .26*drums, .3, .08)
            if i % 4 == 3:
                for k, f in enumerate((700, 860, 1040)):
                    s.add(block(1, f), b, 3 + k*.25, .15*drums, -.3 + .3*k, .3)


def theme():
    s = Song(108, 40, swing=.16)
    # 0-7: easy opening, the hook only hinted at, so the loop breathes every time round
    bed(s, 0, A_CH, drums=.45, full=False, arp=kalimba, arpg=.20)
    s.line(kalimba, HOOK + [(16 + n[0],) + n[1:] for n in HOOK], 0, .24, .15, .4, .35)
    # 8-15: the theme
    bed(s, 8, A_CH)
    s.line(ocarina, A, 8, .27, -.05, .32, .14)
    # 16-23: the middle, warmer
    bed(s, 16, B_CH, drums=.8, padv=.13)
    s.line(ocarina, B, 16, .24, -.05, .36, .16)
    s.line(kalimba, B, 16, .09, .3, .4, .1)
    # 24-31: the theme again with its harmony and answers
    bed(s, 24, A_CH, padv=.12)
    s.line(ocarina, A, 24, .25, -.12, .32, .14)
    s.line(marimba, A, 24, .13, .2, .3, 0, up=-1)
    for r in (0, 4):
        s.line(bell, [(3.5, .5, 'G5', .8), (7, .5, 'B5', .8), (7.5, .5, 'D6', .8), (11.75, .25, 'E6', .7), (15, .5, 'C6', .7), (15.5, .5, 'A5', .7)], 24 + r, .055, .45, .5, .3)
    # 32-39: afterglow, thins out into the opening
    bed(s, 32, ['F', 'C', 'Dm', 'Am', 'F', 'C', 'G', 'G'], drums=.45, full=False, arp=kalimba, arpg=.19, padv=.13)
    s.line(whistle, [(2, .5, 'C5'), (2.5, .5, 'E5'), (3, 2.5, 'A5'), (5.5, 2, 'G5'), (10, .5, 'D5'), (10.5, .5, 'F5'), (11, 2.5, 'A5'), (13.5, 2, 'E5'),
                     (18, .5, 'C5'), (18.5, .5, 'E5'), (19, 2.5, 'A5'), (21.5, 2, 'G5'), (24, 1.5, 'B5'), (25.5, .5, 'A5'), (26, 3.5, 'G5')], 32, .15, .1, .5, .3)
    return s.mix(1.5, .42)


def fusion():
    """The Fusion Chamber: the same four chords starting from A minor, half asleep, all glass and warm air."""
    s = Song(84, 16)
    for i, c in enumerate(['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'E']*2):
        root, *up = CH[c]
        for k, n in enumerate(up):
            s.add(pad(hz(n)/2, 4*s.beat, 1, 1100), i, 0, .17, (-.6, 0, .6)[k], .7)
            s.add(pad(hz(n), 4*s.beat, 1, 1900), i, 0, .045, (.6, 0, -.6)[k], .9)
        s.add(bass(hz(root), 3.6*s.beat, 1), i, 0, .26, 0, .08)
        for k, p in enumerate([0, 1, 2, 1, 0, 2, 1, 2]):     # two strands, winding round each other
            s.add(kalimba(hz(up[p]), .5, .8), i, k*.5, .12, np.sin(np.pi*k/4)*.75, .5, .3)
            s.add(kalimba(hz(up[2 - p])*2, .5, .6), i, k*.5 + .25, .060, -np.sin(np.pi*k/4)*.75, .6, .3)
        s.add(kick(.8), i, 0, .26, 0, .3); s.add(kick(.6), i, .5, .16, 0, .3)   # a slow heartbeat
    slow = [(0, 1, 'C5'), (1, 1, 'E5'), (2, 3, 'A5'), (5, 2.5, 'G5'), (8, 1, 'E5'), (9, 1, 'G5'), (10, 3, 'C6'), (13, 2.5, 'B5'),
            (16, 1, 'C5'), (17, 1, 'E5'), (18, 3, 'A5'), (21, 2.5, 'G5'), (24, 1, 'E5'), (25, 1, 'D5'), (26, 2, 'C5'), (28, 1.5, 'B4'), (29.5, 2, 'E5')]
    s.line(bell, slow, 0, .13, 0, .7, .4)
    s.line(bell, slow, 8, .10, .15, .7, .4)
    s.line(whistle, slow, 8, .11, -.1, .7, .3)
    return s.mix(3.0, .75, 5000)


def ring():
    """The Sparring Ring: the hook clipped short over a running bass. Cheeky rather than angry."""
    s = Song(136, 16)
    ch = ['Am', 'F', 'C', 'G', 'Am', 'F', 'G', 'E']*2
    for i, c in enumerate(ch):
        root, *up = CH[c]
        for k in range(8):
            s.add(bass(hz(root)*(2 if k in (3, 6) else 1), .42*s.beat, 1), i, k*.5, .29, 0, .02)
        for bt in (0, 1.5, 2.5, 3.5) if i >= 8 else (.5, 1.5, 2.5, 3.5):
            for k, n in enumerate(up):
                s.add(pluck(hz(n), .2, .8), i, bt, .075, (-.5, 0, .5)[k], .2)
        for bt in (0, 1, 2, 3):
            s.add(kick(), i, bt, .40, 0, .02)
        for bt in (1, 3):
            s.add(snare(), i, bt, .30, .05, .15)
        for k in range(16):
            s.add(shaker(1 if k % 4 == 2 else .5), i, k*.25, .22, .3, .05)
        if i % 4 == 3:
            for k in range(4):
                s.add(snare(.4 + .2*k), i, 3 + k*.25, .22, .05, .15)
    riff = [(0, .5, 'C5'), (.5, .5, 'E5'), (1, .75, 'A5'), (2, .5, 'A5'), (2.5, .5, 'G5'), (3, .5, 'E5'),
            (4, .5, 'C5'), (4.5, .5, 'E5'), (5, .75, 'A5'), (6, .5, 'C6'), (6.5, 1, 'A5'),
            (8, .5, 'C5'), (8.5, .5, 'E5'), (9, .75, 'G5'), (10, .5, 'G5'), (10.5, .5, 'E5'), (11, .5, 'C5'),
            (12, .5, 'D5'), (12.5, .5, 'E5'), (13, .75, 'G5'), (14, .5, 'B5'), (14.5, 1, 'G5'),
            (16, .5, 'C5'), (16.5, .5, 'E5'), (17, .75, 'A5'), (18, .5, 'A5'), (18.5, .5, 'G5'), (19, .5, 'E5'),
            (20, .5, 'F5'), (20.5, .5, 'A5'), (21, .75, 'C6'), (22, .5, 'A5'), (22.5, 1, 'F5'),
            (24, .5, 'G5'), (24.5, .5, 'A5'), (25, .5, 'B5'), (25.5, .5, 'A5'), (26, .5, 'G5'), (26.5, 1, 'D5'),
            (28, .5, 'E5'), (28.5, .5, 'G#5'), (29, .5, 'B5'), (29.5, .5, 'G#5'), (30, 1.5, 'E5')]
    s.line(marimba, riff, 0, .24, -.1, .2, .12)
    s.line(synth, riff, 8, .11, .1, .2, .16, hold=.7)
    s.line(marimba, riff, 8, .20, -.1, .2, .1)
    return s.mix(1.0, .32)


def reveal():
    """The newborn's fanfare: the hook at full height, then a shimmer. Not a loop."""
    s = Song(108, 3)
    h = [(0, .33, 'C5'), (.33, .33, 'E5'), (.67, 1.33, 'A5'), (2, 2.4, 'G5')]
    s.line(ocarina, h, 0, .22, 0, .4, .1); s.line(bell, h, 0, .15, .1, .6, .2); s.line(marimba, h, 0, .2, -.1, .3, 0, up=-1)
    for n, p in (('F3', -.4), ('A3', 0), ('C4', .4)):
        s.add(pad(hz(n), 1.3*s.beat, 1, 2200), 0, .67, .12, p, .5)
    for n, p in (('C3', -.4), ('G3', 0), ('E4', .4), ('C4', .2)):
        s.add(pad(hz(n), 2.4*s.beat, 1, 2400), 0, 2, .12, p, .5)
    s.add(bass(hz('F2'), 1.2*s.beat), 0, .67, .3); s.add(bass(hz('C2'), 2.4*s.beat), 0, 2, .3); s.add(kick(), 0, .67, .4); s.add(kick(), 0, 2, .4)
    for k, n in enumerate(['C6', 'E6', 'G6', 'C7', 'E7', 'G7']):
        s.add(bell(hz(n), .5, .7), 0, 2.15 + k*.17, .035, -.5 + .2*k, .7, .2)
    y = s.mix(1.6, .5)
    y = y[:int(3.6*SR)].copy(); m = int(.9*SR); y[-m:] *= np.linspace(1, 0, m)[:, None]**2
    return y


def save(name, y, loop=True, wav=None, lufs=-19, kbps=112):
    if loop:
        r = int(ROLL*SR)
        y = np.concatenate([y[-r:], y, y[:r]])
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        src = os.path.join(wav or td, name + '.wav')
        wavfile.write(src, SR, (np.clip(y, -1, 1)*32767).astype(np.int16))
        log = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', src, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
        now = float(log.rsplit('I:', 1)[1].split('LUFS')[0])
        gain = min(lufs - now, -1 - 20*np.log10(np.abs(y).max()))   # one flat gain, never a limiter: the loop stays seamless
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-af', f'volume={gain:.2f}dB', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-map_metadata', '-1',
                        '-metadata', 'artist=Ebon Tide Studios', '-metadata', f'title=Monster Fusion: {name}', os.path.join(OUT, name + '.mp3')], check=True)
    n = len(y)/SR - (2*ROLL if loop else 0)
    print(f'{name}: {n:.4f} s{" loop" if loop else ""}, {os.path.getsize(os.path.join(OUT, name + ".mp3"))/1024:.0f} KB, was {now:.1f} LUFS')


if __name__ == '__main__':
    keep = sys.argv[sys.argv.index('--wav') + 1] if '--wav' in sys.argv else None
    if keep:
        os.makedirs(keep, exist_ok=True)
    save('theme', theme(), wav=keep)
    save('fusion', fusion(), wav=keep)
    save('ring', ring(), wav=keep)
    save('reveal', reveal(), loop=False, wav=keep, lufs=-16)
