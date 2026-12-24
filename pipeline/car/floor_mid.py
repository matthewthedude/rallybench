"""Underbody, middle: the pressed floor with its tunnel, toe board and heel board, chassis legs, outriggers, guards of the outer halves, heat shield, lines and cables."""
from floor_kit import *

ZF, ZT, ZR = .214, .386, .434                                                  # floor, roof of the tunnel, floor over the rear axle: everywhere at least 5 mm under the cabin


def shell(x, y):
    """The sheet of the floor without its beads."""
    a = np.abs(x); top = ZT - .062 * (1 - sstep(-.890, -.858, y)); tun = 1 - sstep(.068, .120, a)
    toe = smin(ZF + smax((y - .697) * 1.75, 0 * y, .03) - .0075, .425 + 0 * y, .02); heel = smin(ZF + smax((-.902 - y) * 5, 0 * y, .02) - .005, ZR + 0 * y, .02); rise = np.where(y > 0, toe, heel); inner = 1 - sstep(.452, .470, a)
    h = np.maximum(ZF + (top - ZF) * tun, ZF + (rise - ZF) * inner)
    foot = .245 + .155 * (sstep(-.98, -1.03, y) - sstep(-1.41, -1.46, y)); h = np.where(y < -.89, h + (np.minimum(foot, h) - h) * sstep(.429, .438, a), h)          # the inner arch panel ends in a flange, open where shaft and arms pass
    return h + .008 * sstep(.760, .775, a) * (y > -.9)


def floor_press():
    q = Press(); [q.bead((a, .115), (a, .590), .0105, .0078) for a in (.190, .245, .300)]
    q.bead((.178, -.300), (.322, -.040), .0100, .0065).bead((.322, -.300), (.178, -.040), .0100, .0065).ring((.250, -.170), .030, .005, .0035)
    for a in (.190, .245, .300): q.bead((a, -.430), (a, -.800), .0105, .0078)
    for i in range(9):
        y = .000 - i * .085
        if i != 4: q.bead((.470, y), (.690, y), .0125, .0082)
        else: q.pocket(.505, .655, y - .038, y + .038, .0065, .036, .009)
    for a in (.180, .250, .320): q.bead((a, .735), (a, .905), .010, .006)
    for a in (.055, .140, .225, .310): q.bead((a, -.985), (a, -1.600), .011, .006)
    q.bead((.150, .640), (.330, .640), .010, .005).bead((.480, .735), (.690, .735), .012, .006)
    for c in ((.250, .045), (.212, -.362), (.292, -.362), (.700, .110), (.700, -.790)): q.ring(c, .0225, .004, .0028)
    q.spots((.724, -.800), (.724, .800), .040).spots((.782, -.790), (.782, .790), .040).spots((.150, -.352), (.335, -.352), .036).spots((.455, -.812), (.780, -.812), .038).spots((.480, .806), (.780, .806), .038).spots((.133, -.840), (.133, .640), .042)
    r = random.Random(11)
    for _ in range(26):
        x, y = r.uniform(-.70, .70), r.uniform(-.78, .60)
        if abs(x) > .14: q.dent((x, y), r.uniform(.012, .038), r.uniform(.0012, .0050), r.uniform(0, 3), r.uniform(1, 1.8))
    return q


PRESS = floor_press()
def wavy(x, y): p = np.stack([x, y], -1).reshape(-1, 2); return (rk.fbm(p, 5.5, 3, 7) * .0011).reshape(np.shape(x))
def skin(x, y): return shell(x, y) + PRESS(x, y) + wavy(x, y) + .0013 * sstep(-.359, -.361, y) * (np.abs(x) > .125)          # front panel laps over the rear one


def leg_z(y): return smax(smax(.168 + (y - .690) * 1.05, .168 + 0 * y, .05), .168 + (-.815 - y) * 1.6, .05)
def leg(x, y):
    """Hat section under the floor; its flanges lie on the sheet."""
    d = np.abs(np.abs(x) - .395); z = np.minimum(leg_z(y), .392); top = shell(x, y) - .0016; k = sstep(.0235, .0320, d); return z + (top - z) * k


def outrigger(y0, a1=.735, z1=.196, w=.034, tag="OUTRIGGER"):
    """Pressed arm from the chassis leg to the sill."""
    for sx in (1, -1):
        rows = []
        for a in np.linspace(.424, a1, 14):
            t = (a - .424) / (a1 - .424); z = .1765 + (z1 - .1765) * t; b = w * (1 - .12 * t); p = [(-b - .015, ZF - .0016), (-b, ZF - .0016), (-b + .006, z), (b - .006, z), (b, ZF - .0016), (b + .015, ZF - .0016)]
            p = np.array(rk.round_poly([(u, v, 0) for u, v in p], [0, .004, .007, .007, .004, 0], 5, closed=False)); rows.append(np.stack([np.full(len(p), a * sx), y0 + p[:, 0], p[:, 1]], 1))
        loft(tag, rows, "leg", closed=False, smooth=40, d=(0, 0, -1))
        for u in (-w - .008, w + .008):
            for a in np.linspace(.460, a1 - .02, 5): bolt("rivet", .0085, (a * sx, y0 + u, ZF - .0018), m="leg")


def floor():
    ol = [(.452, .950), (.452, .8215), (.804, .8215), (.804, -.8245), (.456, -.8245), (.456, -1.620)]; ol = np.array(ol + [(-a, b) for a, b in ol[::-1]]); sheet("PAN", skin, [dense(C.orient(ol), .010)], "floor", r=.0015, flange=.016, H=.0128, hmin=.0016, tol=7, etol=.8, lmax=.03)
    # chassis legs with their tooling holes
    ol = np.array([(.343, .930), (.447, .930), (.447, -.955), (.343, -.955)]); holes = [oval(.395, y, .022, .042) for y in (.560, .330, .100, -.130, -.360, -.590)] + [rk.circle(.395, y, .0075, 20) for y in (.445, .215, -.015, -.245, -.475, -.705)]
    sp = Press().spots((.3515, -.800), (.3515, .690), .033, .0038, .0006).spots((.4385, -.800), (.4385, .690), .033, .0038, .0006); r = random.Random(5)
    for _ in range(16): sp.dent((r.choice((-1, 1)) * (.395 + r.uniform(-.012, .012)), r.uniform(-.80, .66)), r.uniform(.010, .026), r.uniform(.0015, .0060), 0, r.uniform(1, 2.4))
    sheet("LEG", lambda x, y: leg(x, y) + sp(x, y) + wavy(x, y) * .7, [dense(ol, .012)] + holes, "leg", r=[.0012] + [.0025] * len(holes), flange=[.003] + [.006] * len(holes), H=.0080, hmin=.0010, tol=7, etol=1.0, lmax=.02, mirror=True)
    for sx in (1, -1):                                                          # closing plates: spliced on with bolts where the leg is cut for repairs
        flat("LEG_SPLICE", rk.rrect(.046, .120, .008), [], .003, "leg", (.395 * sx, .640, .1662))
        for u in (-.014, .014):
            for v in (-.045, .045): bolt("hex", .0125, (.395 * sx + u, .640 + v, .1645))
    # flange that joins floor and sill: two sheets, spot welded, notched for the jack
    for sx in (1, -1):
        y = np.arange(-.800, .8005, .004); z = .1935 + .010 * (np.exp(-((y - .53) / .035) ** 4) + np.exp(-((y + .53) / .035) ** 4)) + .0008 * np.sin(y * 31) + .0012 * rk.fbm(np.stack([y, y * 0], 1), 14, 2, 3); w = .0011 * rk.fbm(np.stack([y, y * 0 + 5], 1), 9, 2, 4)
        rows = [np.stack([sx * (.752 + o + w), y, z + dz], 1) for o, dz in ((-.0100, .0190), (-.0032, .0185), (-.0022, .0165), (-.0019, .0006), (-.0011, 0), (.0011, 0), (.0019, .0006), (.0022, .0165), (.0032, .0185), (.0100, .0190))]; loft("SILL_FLANGE", rows, "leg", closed=False, d=(0, 0, -1), smooth=50)
        for q in np.arange(-.78, .79, .045):
            for s in (1, -1): bolt("rivet", .0075, (sx * (.752 + s * .0016), q, .2025), (s, 0, 0), "leg")
    outrigger(.745, .700, .204, .030); outrigger(.075, .742, .188, .036); outrigger(-.760, .700, .204, .030)
    # sockets of the quick jack
    for sx in (1, -1):
        y = .075; q = np.array(rk.rrect(.044, .040, .005, 5)); i = np.array(rk.rrect(.036, .032, .003, 5)); X = lambda a, p: np.stack([np.full(len(p), a * sx), y + p[:, 0], .1935 + p[:, 1]], 1); loft("JACK_SOCKET", [X(.690, i), X(.798, i), X(.7995, i * 1.03), X(.7995, q * .985), X(.798, q), X(.690, q)], "tow", closed=True, smooth=40); block("JACK_PLATE", (.004, .078, .034), (.7440 * sx, y, .1990), "leg", r=.0015); block("JACK_DARK", (.002, .034, .030), (.700 * sx, y, .1935), "void", r=.0005)


def plates():
    """Aramid guards over the outer floor halves, where the front wheels throw the stones."""
    r = random.Random(23)
    for sx in (1, -1):
        pr = Press(); [pr.dent((sx * r.uniform(.48, .70), r.uniform(.17, .64)), r.uniform(.014, .034), r.uniform(.0008, .0028), r.uniform(0, 3), r.uniform(1, 2)) for _ in range(14)]; pts = [(a, y) for a in (.470, .710) for y in np.linspace(.172, .650, 5)] + [(.590, .172), (.590, .650)]
        for a, y in pts: pr.ring((sx * a, y), .0125, .005, .0016, False)
        h = lambda x, y, pr=pr: .2068 + .0065 * sstep(.007, 0, .5 * (.262 + 0 * x) - np.abs(np.abs(x) - .590)) + .0065 * sstep(.007, 0, .264 - np.abs(y - .411)) + pr(x, y) + wavy(x + 3, y) * .9 - .0012 * np.cos((np.abs(x) - .590) * 11)
        ol = np.array(rk.rrect(.262, .528, .022, 8, .590 * sx, .411)); sheet("GUARD_SIDE", h, [dense(ol, .010)], "aramid", r=.0012, flange=.0025, H=.024, hmin=.0020, tol=6, etol=.8, lmax=.05)
        for a, y in pts: ring("CUP_WASHER", (sx * a, y, .2070), (0, 0, -1), [(.0040, .0004), (.0085, .0016), (.0105, .0010), (.0108, -.0010)], "bolt", 28); bolt("button", .0105, (sx * a, y, .2062))


def shield():
    """Dull aluminium sheet in the roof of the tunnel, two lengths, stiffened by beads along and across."""
    for i, (y0, y1) in enumerate(((.545, -.215), (-.200, -.838))):
        n, m = 73, int((y0 - y1) / .0026); X, Y = np.meshgrid(np.linspace(-.1005, .1005, n), np.linspace(y0, y1, m)); wr = rk.fbm(np.stack([X * 1.6, Y], -1).reshape(-1, 2), 11, 4, 3 + i).reshape(X.shape); h = lambda x, y: shell(x, y); Z = h(X, Y) - .0065 - .0030 * np.abs(wr) - (.0012 if i else 0); pitch = (y0 - y1) / 8
        for c in (.055, -.055): Z -= .0030 * (1 - sstep(.003, .0095, np.abs(X - c)))
        Z -= .0024 * (1 - sstep(.002, .0088, np.abs(((Y - y1) / pitch) % 1 - .5) * pitch)) * (1 - sstep(.034, .043, np.abs(X)))
        q = np.arange(m - 1)[:, None] * n + np.arange(n - 1)[None]; q = q.ravel(); o = rk.mesh("SHIELD", np.stack([X, Y, Z], -1).reshape(-1, 3), np.stack([q, q + 1, q + n + 1, q + n], 1), MT["foil"], smooth=60); out_from(o, d=(0, 0, -1))
        for y in np.arange(y0 - .03, y1, -.115):
            for sx in (1, -1): x = .092 * sx; N = Height(lambda a, b: shell(a, b)).N(np.array([[x, y, 0.0]]))[0]; ring("SHIELD_WASHER", np.array((x, y, float(shell(np.array(x), np.array(y))))) + N * .0085, N, [(0, .0008), (.0080, .0008), (.0092, 0), (.0092, -.002)], "bolt", 24); bolt("button", .0085, np.array((x, y, float(shell(np.array(x), np.array(y))))) + N * .0095, N)


def plugs():
    for a, y, r in ((.250, .045, .0205), (.212, -.362, .0205), (.292, -.362, .0205), (.700, .110, .0205), (.700, -.790, .0205), (.250, -.170, .0265)):
        for sx in (1, -1):
            z = float(skin(np.array(a * sx), np.array(y))); ring("PLUG", (a * sx, y, z - .0012), (0, 0, -1), [(0, .0008), (r * .62, .0008), (r * .70, .0022), (r * .90, .0030), (r, .0016), (r * 1.04, -.0005)], "rubber", 40)
    y = 0 - 4 * .085
    for sx in (1, -1):                                                          # inspection cover in the outer half
        flat("FLOOR_COVER", rk.rrect(.136, .062, .026), [], .0025, "leg", (.580 * sx, y, .2185)); [bolt("hex", .0105, (.580 * sx + u, y + v, .2168)) for u in (-.052, .052) for v in (0,)]


def lines():
    """Fuel and brake pipes left of the tunnel, cables of the hand brake, battery cable on the right."""
    runs = (("FUEL_LINE", "braid", -.158, .0060), ("FUEL_LINE", "alu", -.1735, .0045), ("BRAKE_LINE", "copper", -.1855, .0026), ("BRAKE_LINE", "copper", -.1935, .0026)); wob = lambda y, s: .0009 * np.sin(y * 13 + s) + .0006 * np.sin(y * 37 + s * 2)
    for k, (nm, m, x, r) in enumerate(runs):
        y = np.r_[np.linspace(.640, -.860, 90)]; z = np.full(len(y), .2058 - .0002); p = np.stack([x + wob(y, k), y, z - .0004 * np.sin(y * 21 + k)], 1)
        up = [(x + .012, .790, .372 - r), (x + .006, .745, .286 - r), (x + .001, .690, .216)]; dn = [(x - .004, -.900, .2090), (x - .010, -.935, .305), (x - .016, -.965, .410), (x - .020, -1.030, .424 - r), (x - .024, -1.420, .424 - r)]
        rk.sweep(nm, rk.smooth_path(np.vstack([up, p[::6], dn]), 8), r=r, m=MT[m], seg=14)
    for y in (.585, .360, .135, -.090, -.420, -.640, -.815):
        block("LINE_CLIP", (.056, .016, .0075), (-.1745, y, .2085), "plastic", r=.0022); block("LINE_CLIP_BAR", (.056, .012, .0045), (-.1745, y, .2005), "plastic", r=.0020); bolt("cap", .0075, (-.1480 - .0012, y, .1985)); bolt("cap", .0075, (-.2000, y, .1985))
    for sx in (1, -1):
        rk.cable("HANDBRAKE_CABLE", [(.022 * sx, -.330, .345), (.030 * sx, -.420, .300), (.085 * sx, -.560, .232), (.150 * sx, -.640, .2075), (.270 * sx, -.735, .2060), (.338 * sx, -.800, .2060), (.400 * sx, -.862, .1960), (.440 * sx, -.930, .2300), (.462 * sx, -1.030, .2520)], .0052, MT["rubber"], n=14, seg=14)
        for x, y in ((.205, -.688), (.300, -.763)): block("CABLE_CLIP", (.020, .014, .010), (x * sx, y, .2075), "plastic", r=.0025, rot=(0, 0, sx * .68)); bolt("cap", .0065, (x * sx, y, .2020))
    y = np.linspace(.600, -.780, 60); rk.sweep("BATTERY_CABLE", rk.smooth_path(np.vstack([[(.170, .790, .365), (.165, .740, .276)], np.stack([.158 + .0016 * np.sin(y * 17), y, np.full(60, .2055)], 1)[::5], [(.166, -.905, .222), (.180, -.950, .395), (.200, -1.05, .421)]]), 8), r=.0068, m=MT["rubber"], seg=14)
    for q in (.560, .300, .060, -.200, -.440, -.700): rk.strap("CABLE_P_CLIP", [(.145, q, .2115), (.1495, q, .2010), (.158, q, .1975), (.1665, q, .2010), (.172, q, .2115), (.184, q, .2122)], .012, .0016, MT["steel"], normals=(0, 0, -1), n=5); bolt("hex", .0085, (.1785, q, .2110))


def sill_ends():
    """What closes the flares of the bodywork in front of and behind the sills."""
    for nm, p in (("rear", [(.776, -.640), (.7835, -.655), (.790, -.6685), (.8165, -.6925), (.8815, -.7495), (.8925, -.7600), (.8985, -.7750), (.8996, -.8000), (.8996, -.8362), (.776, -.8295)]), ("front", [(.776, .6450), (.7825, .6600), (.7890, .6740), (.8180, .7000), (.8870, .7560), (.8960, .7680), (.8990, .7800), (.9000, .8100), (.9000, .8258), (.776, .8256)])):
        for sx in (1, -1): sheet("SILL_END", lambda x, y: .2636 + wavy(x + 2, y), [dense(C.orient(np.array([(a * sx, b) for a, b in p])), .010)], "tray", r=.0010, flange=.0030, H=.012, hmin=.002, tol=8, etol=1.2, lmax=.030)


def make(): floor(); plates(); shield(); plugs(); lines(); sill_ends()
