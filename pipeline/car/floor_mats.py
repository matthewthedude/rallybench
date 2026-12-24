"""Materials of the underbody, in the way of the film's car_mats.py: paint under stone chips, scraped aluminium, castings, scale on the exhaust, aramid, and the dirt of a wet gravel stage on all of it.
All noise lies in car space (position of the point), so every part gets dirt of its own, also mirrored ones."""
from floor_kit import *

MUD_WET, MUD_FILM, MUD_DARK, DUST = (.060, .042, .027), (.108, .079, .052), (.028, .020, .013), (.165, .128, .090)
RUST, PRIMER, BARE = (.115, .045, .017), (.105, .092, .082), (.36, .35, .335)


class G(rk.M):
    """Node helper with coordinates in car space and masks for crevices, edges and the spray of the wheels."""
    _p = _s = None

    def coord(self, kind="Object"):
        if self._p is None: self._g = self.n("NewGeometry"); self._p = self._g.outputs["Position"]
        return self._p
    def xyz(self):
        if self._s is None: self._s = self.n("SeparateXYZ", Vector=self.coord()).outputs
        return self._s
    def way(self): self.coord(); return self.n("SeparateXYZ", Vector=self._g.outputs["Normal"]).outputs
    def place(self, sx, sy, sz, off=0.0):
        v = self.n("VectorMath", Vector=self.coord()); v.operation = "MULTIPLY_ADD"; v.inputs[1].default_value = (sx, sy, sz); v.inputs[2].default_value = (off, off * 1.7, off * .6); return v.outputs[0]
    def warp(self, v, scale, amount): t = self.n("TexNoise", Vector=v, Scale=scale, Detail=2.0); a = self.n("VectorMath"); a.operation = "MULTIPLY_ADD"; self.nt.links.new(t.outputs["Color"], a.inputs[0]); a.inputs[1].default_value = (amount,) * 3; self.nt.links.new(v, a.inputs[2]); return a.outputs[0]
    def drawn(self, scale, long, turn=0.0, off=0.0, detail=4, rough=.66):
        """Lines along the car, turned by some degrees."""
        r = self.n("VectorRotate", Vector=self.coord()); r.rotation_type = "Z_AXIS"; r.inputs["Angle"].default_value = math.radians(turn); v = self.n("VectorMath"); v.operation = "MULTIPLY_ADD"; self.nt.links.new(r.outputs[0], v.inputs[0]); v.inputs[1].default_value = (1, long, 1); v.inputs[2].default_value = (off, off * 1.7, off * .6); return self.noise(scale, detail, rough, coord=v.outputs[0])
    def fog(self, scale, lo, hi, detail=6, rough=.62, off=0.0, dist=.3, stretch=(1, 1, 1)): return self.range(self.noise(scale, detail, rough, coord=self.place(*stretch, off), dist=dist), lo, hi, 0, 1)
    def mul(self, *a):
        r = a[0]
        for b in a[1:]: r = self.math("MULTIPLY", r, b)
        return r
    def add(self, *a):
        r = a[0]
        for b in a[1:]: r = self.math("ADD", r, b)
        return r
    def top(self, *a):
        r = a[0]
        for b in a[1:]: r = self.math("MAXIMUM", r, b)
        return r
    def no(self, a): return self.math("SUBTRACT", 1.0, a)
    def one(self, a): return self.math("MINIMUM", a, 1.0)
    def ao(self, dist, inside=False, samples=12): a = self.n("AmbientOcclusion"); a.samples = samples; a.inside = inside; a.inputs["Distance"].default_value = dist; return a.outputs["AO"]
    def now(self, sock): s = self.b.inputs[sock]; return s.links[0].from_socket if s.links else (tuple(s.default_value)[:3] if s.type == "RGBA" else s.default_value)
    def lay(self, f, color, rough=None, metal=None):
        """A layer over what is there, f = how much of it."""
        self.base(self.mix(f, self.now("Base Color"), color))
        if rough is not None: self.rough(self.add(self.mul(self.now("Roughness"), self.no(f)), self.mul(f, rough)))
        if metal is not None: self.link("Metallic", self.add(self.mul(self.now("Metallic"), self.no(f)), self.mul(f, metal)))
        if self.b.inputs["Coat Weight"].links or self.b.inputs["Coat Weight"].default_value > 0: self.link("Coat Weight", self.mul(self.now("Coat Weight"), self.no(f)))
        return self


def spray(x):
    """Where the wheels throw: the outer halves behind the front wheels, the tail behind the rear ones, everything that looks forward."""
    X, Y, Z = x.xyz(); ax = x.math("ABSOLUTE", X); f = x.mul(x.range(ax, .36, .60, .15, 1), x.range(Y, -.55, .72, .28, 1)); r = x.mul(x.range(Y, -1.28, -1.55, 0, .9), x.range(ax, .1, .5, .5, 1)); return x.top(f, r)


def chips(x, scale=150, part=.32, color=PRIMER, seed=0.0, where=None, rough=.55, metal=0.0, deep=.0004):
    """Paint knocked off by stones: patches of all sizes in swarms, most of them where stones hit."""
    v = x.n("TexVoronoi", Vector=x.warp(x.place(1, 1, 1, seed), scale * 1.9, .42 / scale), Scale=scale); c = x.n("SeparateColor", Color=v.outputs["Color"]).outputs; size = x.range(x.mul(c[2], c[2], c[2]), 0, 1, .055, .46); k = x.range(x.math("SUBTRACT", size, v.outputs["Distance"]), 0, .07, 0, 1); swarm = x.fog(8.5, .40, .66, 5, .62, seed + 20, .4)
    k = x.mul(k, x.math("LESS_THAN", c[0], x.mul(part, where if where is not None else 1.0, x.range(swarm, 0, 1, .25, 1.6)), 0)); x.lay(k, color, rough, metal); x.bump(k, -.6, deep); return k


def scrape(x, k, color=BARE, rust=.35, much=.85, lines=.42, metal=1.0, seed=0.0):
    """Drawn over the ground: ragged bare patches and thin lines lengthwise, rust beside them. k = where it touches."""
    a = x.range(x.drawn(330, .022, 0, 3.1 + seed), .52, .64, 0, 1); b = x.range(x.drawn(210, .030, 5, 7.3 + seed), .56, .66, 0, 1); patch = x.fog(15, .50, .62, 7, .66, 6.0 + seed, .5, (1, .42, 1)); f = x.mul(k, x.one(x.add(x.mul(x.top(a, b), lines), x.mul(patch, much))))
    if rust: x.lay(x.mul(k, x.fog(26, .46, .64, 7, .66, 5.0 + seed, .4, (1, .5, 1)), rust), RUST, .78, 0.0)
    x.lay(f, x.mix(x.range(x.drawn(420, .02, 1, 1.0), .36, .64, 0, 1), tuple(c * .72 for c in color), color), .36, metal); x.bump(f, -.35, .0003); return x.mul(k, x.one(x.add(patch, x.mul(a, .4))))


def dirt(x, film=.6, mud=.6, wet=.42, seed=0.0, crev=.022, bump=.0016, dust=.5, clean=None):
    """Road film with streaks, dry dust, clods in the corners and behind the wheels. clean = where something scrapes it off again."""
    n = x.way(); sp = spray(x); cv = x.range(x.ao(crev), .92, .42, 0, 1); wide = x.fog(5.5, .34, .66, 5, .6, seed); fine = x.fog(46, .30, .72, 7, .68, seed + 2); streak = x.fog(34, .34, .70, 6, .62, seed + 4, .2, (1, .16, 1)); keep = x.no(clean) if clean is not None else 1.0
    f = x.mul(x.one(x.add(x.mul(film, x.add(.34, x.mul(wide, .40), x.mul(streak, .34))), x.mul(sp, film, .42), x.mul(cv, .55))), x.range(fine, 0, 1, .62, 1.0), keep); tone = x.mix(x.fog(3.1, .36, .64, 4, .6, seed + 7), MUD_FILM, x.mix(dust, MUD_FILM, DUST)); x.lay(f, tone, x.range(fine, 0, 1, .52, .82), 0.0)
    # splashes: drops of all sizes, elongated by the wind
    v = x.n("TexVoronoi", Vector=x.warp(x.place(1, .55, 1, seed + 9), 110, .0042), Scale=62.0); r = x.n("SeparateColor", Color=v.outputs["Color"]).outputs; d = x.range(x.math("SUBTRACT", x.range(x.mul(r[2], r[2]), 0, 1, .03, .40), v.outputs["Distance"]), 0, .06, 0, 1); dr = x.mul(d, x.math("LESS_THAN", r[1], x.add(.10, x.mul(sp, .42)), 0), x.range(x.noise(240, 4, .6), .30, .46, 0, 1), keep, mud, 1.2); x.lay(x.one(dr), x.mix(fine, MUD_WET, MUD_FILM), wet, 0.0)
    # clods
    g = x.noise(13, 5, .60, coord=x.place(1, .72, 1, seed + 11), dist=.7); lift = x.add(x.mul(cv, .17), x.mul(sp, .13), x.mul(x.range(n[1], .25, .9, 0, 1), .10)); q = x.mul(x.range(x.add(g, lift), .640, .735, 0, 1), keep, mud, 1.25); q = x.one(q); tint = x.mix(x.fog(60, .36, .66, 6, .62, seed + 3), MUD_WET, MUD_DARK); x.lay(q, x.mix(x.fog(2.3, .40, .62, 3, .5, seed + 5), tint, MUD_FILM), x.range(x.noise(13, 4), .35, .65, wet - .10, wet + .24), 0.0)
    crumb = x.add(x.noise(130, 6, .66), x.mul(g, 1.4)); x.bump(x.add(x.mul(q, x.add(.55, x.mul(crumb, .5))), x.mul(x.one(dr), .30), x.mul(f, x.noise(420, 4, .7), .10)), .85, bump); return x


def paint(name, color, rough=.46, rock=.35, low=None, film=.62, mud=.62, seed=0.0, chip=PRIMER, grain=.00022, coat=0.0, touch=(BARE, .35, .85, .42), **kw):
    x = G(name, color, rough, 0.0, IOR=1.5, **({"Coat_Weight": coat, "Coat_Roughness": .16} if coat else {})); x.base(x.mix(x.fog(2.6, .35, .65, 4, .55, seed + 1), color, tuple(c * k for c, k in zip(color, (.86, .82, .74))))); x.rough(x.range(x.noise(26, 6), .35, .65, rough - .08, rough + .12))
    if grain: x.bump(x.noise(330, 4, .62), .8, grain)                         # stone guard sprayed on
    n = x.way(); hit = x.one(x.add(.20, x.mul(x.range(n[1], .05, .7, 0, 1), 1.2), x.mul(spray(x), .50))); chips(x, 95, rock, chip, seed, hit); chips(x, 210, rock * .8, PRIMER, seed + 4, hit); chips(x, 60, rock * .22, RUST, seed + 8, hit, .8)
    e = x.mul(x.range(x.ao(.0012, True), .985, .78, 0, 1), x.fog(120, .42, .60, 5, .62, seed + 6)); x.lay(e, chip, .5, 0.0); cl = None
    if low:                                                                     # what has touched the ground: low = heights where it begins and is complete
        X, Y, Z = x.xyz(); k = x.mul(x.range(Z, low[0], low[1], 0, 1), x.range(n[2], -.75, -.96, 0, 1), x.fog(4.5, .30, .56, 4, .6, seed + 2, .3, (1, .4, 1))); cl = x.mul(scrape(x, k, *touch, seed=seed), .60)
    return dirt(x, film, mud, seed=seed, clean=cl, **kw).mat


def guard():
    """Sheet of the sump guard: rolled aluminium, scored lengthwise by the stones, the clay stays in the corners."""
    x = G("FLOOR_GUARD", (.47, .47, .475), .40, 1.0); n = x.way(); down = x.range(n[2], -.80, -.97, 0, 1); X, Y, Z = x.xyz(); rub = x.fog(5, .34, .62, 5, .6, 3.0, .4, (1, .35, 1)); tip = x.range(Y, 1.02, 1.62, .50, 1.0); wear = x.mul(down, rub, tip); fine = x.drawn(430, .018, 0, 1.0, 5, .72)
    x.base(x.mix(x.range(fine, .36, .62, 0, 1), (.30, .30, .305), (.47, .47, .475))); x.rough(x.add(x.range(fine, .34, .66, .28, .50), x.mul(x.no(wear), .12))); x.lay(x.mul(x.fog(48, .46, .66, 6, .62, 8.0), .42), (.15, .145, .14), .64, .55)          # weathered skin
    cut = None
    for sc, lo, tn, off, a, b in ((150, .028, 0, 6.0, .57, .66), (120, .035, 6, 11.0, .60, .67), (135, .032, -8, 17.0, .60, .67), (70, .045, 2, 23.0, .63, .69)): k = x.mul(x.range(x.drawn(sc, lo, tn, off), a, b, 0, 1), down); x.lay(x.mul(k, .60), (.58, .58, .585), .27, 1.0); cut = k if cut is None else x.top(cut, k)
    x.bump(x.add(x.mul(fine, .22), x.mul(cut, -1.5)), .8, .00045); return dirt(x, .82, .74, seed=21.0, clean=x.mul(wear, .72), dust=.35).mat


def aramid():
    """Woven aramid in resin, tan, fuzzy and pale where the stones have rubbed it."""
    x = G("FLOOR_ARAMID", (.40, .275, .085), .42, 0.0, IOR=1.5); X, Y, Z = x.xyz(); a, b = x.math("MULTIPLY", X, 235.0), x.math("MULTIPLY", Y, 235.0); ck = x.math("MODULO", x.add(x.math("FLOOR", a), x.math("FLOOR", b), 2000.0), 2.0); ck = x.math("GREATER_THAN", ck, .5); wa = x.math("ABSOLUTE", x.math("SINE", x.mul(a, math.pi))); wb = x.math("ABSOLUTE", x.math("SINE", x.mul(b, math.pi))); h = x.add(x.mul(ck, wa), x.mul(x.no(ck), wb)); fib = x.add(x.mul(ck, x.noise(1500, 2, .6, coord=x.place(.05, 1, 1))), x.mul(x.no(ck), x.noise(1500, 2, .6, coord=x.place(1, .05, 1))))
    x.base(x.mix(x.mul(x.range(h, .1, .9, .0, 1.0), x.range(fib, .3, .7, .5, 1)), (.235, .150, .042), (.47, .335, .115))); x.rough(x.range(h, 0, 1, .52, .38)); x.bump(x.add(h, x.mul(fib, .3)), .55, .00035); n = x.way(); hit = x.one(x.add(.35, x.mul(spray(x), .8))); k = x.mul(x.fog(28, .52, .68, 7, .68, 4.0, .4, (1, .5, 1)), hit); x.lay(x.mul(k, .62), (.52, .42, .24), .85); x.bump(x.mul(k, x.noise(700, 3, .7)), .6, .0004); chips(x, 120, .22, (.12, .080, .030), 2.0, hit)
    return dirt(x, .60, .62, seed=33.0).mat


def exhaust(name, color=(.235, .195, .165), heat=1.0, seed=0.0, film=.34, mud=.40):
    """Mild steel with aluminium spray, oxide in brown and blue near the engine, stone chips, dry baked dirt."""
    x = G(name, color, .46, .92); X, Y, Z = x.xyz(); h = x.mul(x.range(Y, -.2, .95, .12, 1), heat); w = x.fog(9, .30, .70, 6, .6, seed); x.base(x.mix(x.mul(h, x.range(w, 0, 1, .35, 1)), color, x.mix(x.fog(16, .42, .60, 5, .6, seed + 3), (.150, .070, .034), (.075, .078, .105)))); x.lay(x.mul(x.fog(48, .50, .68, 7, .66, seed + 6), .62), RUST, .82, .1); x.rough(x.range(x.noise(38, 6), .35, .65, .40, .66)); x.bump(x.noise(260, 4, .6), .5, .0003)
    n = x.way(); k = x.mul(x.range(n[2], -.80, -.97, 0, 1), x.range(Z, .212, .203, 0, 1), x.fog(7, .38, .56, 4, .6, seed)); scrape(x, k, (.40, .385, .365), .0); return dirt(x, film, mud, .66, seed=seed + 41, clean=x.mul(k, .6), dust=.8, bump=.0011).mat


def cast(name, color=(.31, .305, .295), oil=.5, seed=0.0, film=.52, mud=.60):
    """Sand cast aluminium with a skin of old oil that holds the dust."""
    x = G(name, color, .58, .86); x.base(x.mix(x.fog(24, .34, .66, 6, .62, seed), color, tuple(c * .72 for c in color))); x.bump(x.noise(520, 4, .64), .9, .00035); x.bump(x.noise(120, 3, .55), .4, .0004); x.rough(x.range(x.noise(44, 6), .35, .65, .48, .72))
    if oil: k = x.mul(x.fog(8, .44, .60, 6, .6, seed + 2, .6, (1, 1, .35)), oil); x.lay(k, (.030, .023, .016), .30, .25)
    return dirt(x, film, mud, seed=seed + 53).mat


def metal(name, color, rough=.36, film=.40, mud=.45, seed=0.0, rust=0.0, m=1.0, **kw):
    x = G(name, color, rough, m, **kw); x.rough(x.range(x.noise(52, 6), .35, .65, rough - .08, rough + .14)); x.bump(x.noise(800, 3), .3, .0002)
    if rust: x.lay(x.mul(x.fog(85, .40, .62, 7, .66, seed + 5), rust), RUST, .80, .05)
    return dirt(x, film, mud, seed=seed + 67, bump=.0009).mat


def foil():
    """Heat shield: aluminium gone dull and patchy from heat, dry dust baked onto it. Bright metal here would mirror the sky and look like a hole in the floor."""
    x = G("FLOOR_FOIL", (.33, .325, .32), .56, .82); x.base(x.mix(x.fog(8, .34, .66, 5, .6, 1.0, .4, (1, .55, 1)), (.33, .325, .32), (.205, .190, .172))); x.rough(x.range(x.noise(40, 6), .35, .65, .48, .68)); x.lay(x.mul(x.fog(58, .47, .66, 6, .64, 4.0), .55), (.095, .088, .080), .76, .15); x.bump(x.noise(620, 3), .3, .0002)
    return dirt(x, .74, .34, seed=70.0, dust=.60, crev=.016, bump=.0008).mat


def braid(name="FLOOR_BRAID", color=(.40, .40, .405), turns=330.0):
    """Steel braid around a hose: crossed strands."""
    x = G(name, color, .38, 1.0); X, Y, Z = x.xyz(); g = x.n("SeparateXYZ", Vector=x._g.outputs["Normal"]).outputs; an = x.math("ARCTAN2", g[0], g[2]); p, q = x.add(x.mul(an, 4.0), x.mul(Y, turns * 2.2)), x.add(x.mul(an, 4.0), x.mul(Y, -turns * 2.2)); h = x.math("MAXIMUM", x.math("ABSOLUTE", x.math("SINE", p)), x.math("ABSOLUTE", x.math("SINE", q))); x.base(x.mix(x.range(h, .55, 1, 0, 1), (.10, .098, .095), color)); x.bump(h, .6, .0004); return dirt(x, .42, .4, seed=71.0, bump=.0008).mat


def make():
    d = {}; W = (.60, .585, .535); K = (.030, .029, .028)
    d["floor"] = paint("FLOOR_PAN", W, .46, .34, None, .86, .70, 0.0); d["leg"] = paint("FLOOR_LEG", W, .46, .46, (.1755, .1690), .78, .64, 5.0); d["black"] = paint("FLOOR_BLACK", K, .42, .42, (.2262, .2205), .52, .62, 9.0, chip=(.20, .19, .18), grain=.00010); d["prop"] = paint("FLOOR_PROP", (.085, .088, .092), .40, .30, None, .42, .30, 12.0, chip=(.24, .235, .23), grain=0, crev=.012)
    d["guard"] = guard(); d["aramid"] = aramid(); d["foil"] = foil(); d["exhaust"] = exhaust("FLOOR_EXHAUST"); d["silencer"] = exhaust("FLOOR_SILENCER", (.27, .255, .24), .25, 14.0, .44, .52); d["cast"] = cast("FLOOR_CAST"); d["cast_dark"] = cast("FLOOR_CAST_DARK", (.125, .118, .110), .35, 6.0)
    d["bolt"] = metal("FLOOR_BOLT", (.43, .40, .335), .38, .42, .40, 1.0, .28); d["steel"] = metal("FLOOR_STEEL", (.40, .39, .375), .36, .40, .45, 2.0, .22); d["weld"] = metal("FLOOR_WELD", (.27, .25, .235), .44, .36, .40, 4.0, .30); d["alu"] = metal("FLOOR_ALU", (.52, .52, .525), .36, .44, .50, 7.0); d["copper"] = metal("FLOOR_COPPER", (.46, .335, .205), .34, .42, .35, 8.0); d["braid"] = braid(); d["flex"] = braid("FLOOR_FLEX", (.26, .235, .21), 150.0)
    d["rubber"] = metal("FLOOR_RUBBER", (.024, .023, .023), .62, .44, .45, 10.0, m=0.0); d["plastic"] = metal("FLOOR_PLASTIC", (.026, .026, .027), .48, .42, .45, 11.0, m=0.0); d["tray"] = paint("FLOOR_TRAY", (.026, .026, .027), .50, .16, (.2500, .2420), .56, .66, 13.0, chip=(.060, .058, .055), grain=.00012, touch=((.115, .112, .106), 0, .30, .34, 0.0)); d["void"] = rk.M("FLOOR_VOID", (.006, .006, .006), .9).mat; d["tow"] = paint("FLOOR_TOW", (.50, .014, .012), .36, .34, None, .40, .42, 15.0, chip=(.24, .20, .18), grain=0, coat=.5)
    d["blue"] = metal("FLOOR_BLUE", (.035, .085, .40), .30, .34, .30, 16.0); d["red"] = metal("FLOOR_RED", (.46, .020, .016), .30, .34, .30, 17.0); return d
