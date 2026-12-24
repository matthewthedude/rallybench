"""Underbody, rear: rails over the axle, frame of the rear arms, final drive with its finned cover, silencer and tail pipe, tank with guard and straps, tail behind the arches."""
from floor_kit import *
import floor_mid as M


def rails():
    for sx in (1, -1):
        h = lambda x, y: .3985 + (.4325 - .3985) * sstep(.0235, .0310, np.abs(np.abs(x) - .3935)) - .012 * sstep(-1.50, -1.62, y); ol = [(.349, -.930), (.4285, -.930), (.4285, -1.618), (.349, -1.618)]; sp = Press().spots((.3545, -.96), (.3545, -1.60), .034, .0038, .0006)
        sheet("RAIL_REAR", lambda x, y: h(x, y) + sp(x, y), [dense(np.array(ol) * (sx, 1), .012), oval(.3935 * sx, -1.460, .020, .040)], "leg", r=.0012, flange=.004, H=.0085, hmin=.0012, tol=7, etol=1.0, lmax=.03)


def frame():
    for sx in (1, -1):
        bar("SUBFRAME_R", [(.270 * sx, -1.030, .2525), (.270 * sx, -1.425, .2525)], .054, .061, "black", .008, 0)
        for y in (-1.062, -1.395):
            rows = []
            for t in np.linspace(0, 1, 15): x = .285 + .108 * t; zb = .2260 + .162 * sstep(.05, .95, t); w = .034 - .004 * math.sin(t * math.pi); d = .030 + .02 * t; p = np.array(rk.round_poly([(-w - .010, zb + d, 0), (-w, zb + d, 0), (-w + .003, zb, 0), (w - .003, zb, 0), (w, zb + d, 0), (w + .010, zb + d, 0)], [0, .003, .007, .007, .003, 0], 5, closed=False)); rows.append(np.stack([np.full(len(p), x * sx), y + p[:, 0], p[:, 1]], 1))
            loft("SUBFRAME_TOWER", rows, "black", closed=False, d=(0, 0, -1), smooth=40); flat("TOWER_FOOT", rk.rrect(.058, .086, .010), [], .0045, "black", (.3940 * sx, y, .3935)); [bolt("hex", .0165, (.3940 * sx, y + v, .3912)) for v in (-.028, .028)]
            bolt("hex", .0190, (.270 * sx, y, .2215)); ring("BIG_WASHER", (.270 * sx, y, .2218), (0, 0, -1), [(.004, .001), (.0170, .001), (.0170, -.001)], "bolt", 28)
        clevis("ARM_BRACKET", (ARM[0] * sx, -ARM[1], ARM[2]), (0, 0, 1), .0500, .0245, (-.050 * sx, 0, 0), wide=.044); clevis("TIE_BRACKET", (TIE_R[0] * sx, TIE_R[1], TIE_R[2]), (0, 0, 1), .0500, .0230, (-.050 * sx, 0, 0), wide=.032, bolt_d=.0150); block("BRACKET_WEB", (.010, .200, .044), (.297 * sx, -1.285, .2600), "black", r=.002)
    # the rear beam is arched over the exhaust, the front one over the nose of the final drive as well
    bar("SUBFRAME_CROSS", [(-.262, -1.395, .2640), (.100, -1.395, .2640), (.150, -1.395, .3150), (.222, -1.395, .3150), (.262, -1.395, .2700)], .050, .036, "black", .007, .035); bar("SUBFRAME_CROSS", [(-.262, -1.062, .2640), (-.205, -1.062, .3620), (.205, -1.062, .3620), (.262, -1.062, .2700)], .050, .034, "black", .007, .045)
    for sx in (1, -1): bar("DIFF_EAR", [(.040 * sx, -1.0620, .3480), (.040 * sx, -1.0700, .3200)], .034, .012, "black", .003, 0)
    bar("DIFF_HANGER", [(-.045, -1.392, .2820), (-.045, -1.360, .3100), (-.045, -1.330, .3120)], .060, .010, "black", .003, .02); bolt("hex", .0190, (-.045, -1.405, .2445))


def final_drive():
    zc = .335; yo = -1.215

    def F(x, y, z):
        s = lambda a, b: ((np.abs(x) / a) ** 2.6 + (np.abs(z - zc) / b) ** 2.6) ** (1 / 2.6) - 1                     # flat round section
        body = np.sqrt((x / .104) ** 2 + ((y - yo) / .108) ** 2 + ((z - zc) / .090) ** 2) - 1; body = body * .092; t = np.clip((y + 1.262) / .10, 0, 1); cone = smax(s(.098 - .045 * t, .086 - .036 * t) * .075, np.abs(y + 1.200) - .062, .008); nose = cyl_y(x, y, z, (0, .290), .0445, -1.140, -1.012, .005); nose2 = cyl_y(x, y, z, (0, .290), .0520, -1.034, -1.020, .003); side = cyl_x(x, y, z, (yo, zc), .058, -.127, .127, .006)
        d = smin(smin(body, cone, .02), smin(nose, side, .014), .020); d = smin(d, nose2, .004)
        rib = d - .0095
        for k in (-1, 0, 1): d = smin(d, smax(smax(np.abs(x - k * (.034 + (-1.10 - y) * .30)) - .0030, rib, .002), smax(np.abs(y + 1.120) - .078, z - .325, .003), .002), .0045)
        fl = smax(s(.112, .0925) * .1, np.abs(y + 1.2630) - .0085, .002); cov = smax(s(.094 + (y + 1.29) * .22, .080 + (y + 1.29) * .22) * .085, np.abs(y + 1.290) - .032, .010); c = smin(fl, cov, .005)
        for k in range(-4, 5): c = smin(c, smax(smax(np.abs(x - k * .0195) - .0021, np.abs(y + 1.293) - .044, .002), np.abs(z - zc) - np.sqrt(np.maximum(.074 ** 2 - (k * .0165) ** 2, 1e-5)), .003), .0025)
        return smin(d, c, .0008)
    o = solid("FINAL_DRIVE", F, (-.140, -1.350, .225), (.140, -1.000, .440), .0021, "cast"); grain(o, .0003, 180, 3, 12)
    for i in range(10): t = math.tau * (i + .5) / 10; c, s = math.cos(t), math.sin(t); r = 1 / ((abs(c) / .1035) ** 2.6 + (abs(s) / .0845) ** 2.6) ** (1 / 2.6); bolt("hex", .0130, (r * c, -1.2712, zc + r * s), (0, -1, 0))
    bolt("hex", .0210, (.062, -1.2925, .2800), (.0, -.55, -.83)); ring("FLANGE", (0, -1.0085, .290), (0, 1, 0), [(0, -.0055), (.0420, -.0055), (.0435, -.0040), (.0435, .0045), (.030, .0055), (0, .0055)], "steel", 40)
    for i in range(4): t = math.tau * i / 4 + .5; bolt("hex", .0125, (.0345 * math.cos(t), -1.0030, .290 + .0345 * math.sin(t)), (0, 1, 0))
    for sx in (1, -1):
        ring("OUTPUT_COVER", (.1195 * sx, yo, zc), (sx, 0, 0), [(.034, .0125), (.042, .0125), (.046, .0090), (.0560, .0080), (.0590, .0050), (.0590, -.012)], "cast_dark", 48)
        for i in range(6): t = math.tau * i / 6 + .3; bolt("hex", .0105, (.1272 * sx, yo + .0500 * math.cos(t), zc + .0500 * math.sin(t)), (sx, 0, 0))


def silencer():
    c = np.array([.392, -1.552, .3085]); a = np.linspace(0, math.tau, 80, endpoint=False); q = np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .80 * .0860, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .80 * .0485], 1); L = .0930; rows = []
    for s, k, e in ((-L - .007, .30, 0), (-L - .006, .80, 0), (-L - .003, .93, 0), (-L - .0045, .985, 0), (-L - .0045, 1.035, 0), (-L + .0045, 1.035, 0), (-L + .0065, 1.0, 0), *[(t, 1.0, .0012 * math.sin(t * 90)) for t in np.linspace(-L + .010, L - .010, 14)], (L - .0065, 1.0, 0), (L - .0045, 1.035, 0), (L + .0045, 1.035, 0), (L + .0045, .985, 0), (L + .003, .93, 0), (L + .006, .80, 0), (L + .007, .30, 0)): rows.append(np.stack([c[0] + q[:, 0] * k, np.full(80, c[1] + s), c[2] + q[:, 1] * k + e], 1))
    loft("SILENCER", rows, "silencer", caps=True, smooth=40); y = np.linspace(-L + .010, L - .010, 90); rk.weld("SILENCER_SEAM", np.stack([np.full(90, c[0] - .052), c[1] + y, np.full(90, c[2] - .0452)], 1), .0018, MT["weld"], closed=False)
    P = along([(.4105, -1.640, .3140), (.4115, -1.700, .3158), (.4125, -1.770, .3142)], .05, 6); rk.sweep("PIPE_TAIL", P, r=.0300, m=MT["exhaust"], seg=44, cap=False); bead_weld("PIPE_WELD", (.4110, -1.6530, .3143), (0, 1, 0), .0306); bead_weld("PIPE_WELD", (.3870, -1.4520, .3035), (.55, -.80, .2), .0345)
    for dy in (-.050, .055):                                                    # straps with rubber blocks under the rail
        rk.strap("SILENCER_STRAP", [(c[0] + 1.02 * u, c[1] + dy, c[2] + 1.03 * v) for u, v in [(-.0868, .0830), (-.0868, .0450), (-.0868, .0050), (-.0800, -.0300), (-.0450, -.0478), (0, -.0494), (.0450, -.0478), (.0800, -.0300), (.0868, .0050), (.0868, .0450), (.0868, .0830)]], .022, .0022, MT["steel"], normals=[(-1, 0, 0), (-1, 0, 0), (-1, 0, 0), (-.8, 0, -.6), (-.2, 0, -1), (0, 0, -1), (.2, 0, -1), (.8, 0, -.6), (1, 0, 0), (1, 0, 0), (1, 0, 0)], n=8); [block("SILENCER_RUBBER", (.016, .026, .034), (c[0] + s * .0790, c[1] + dy, .3760), "rubber", r=.004) for s in (1, -1)]; [bolt("hex", .0115, (c[0] + s * .0900, c[1] + dy, .3730), (s, 0, 0)) for s in (1, -1)]
    X, Y = np.meshgrid(np.linspace(.292, .4500, 60), np.linspace(-1.440, -1.612, 64)); Z = .3905 - .0025 * np.abs(np.sin(X * 118)) * sstep(.292, .300, X) - .0012 * np.abs(rk.fbm(np.stack([X, Y], -1).reshape(-1, 2), 22, 4, 9).reshape(X.shape)); k = (np.arange(63)[:, None] * 60 + np.arange(59)[None]).ravel(); out_from(rk.mesh("SHIELD_REAR", np.stack([X, Y, Z], -1).reshape(-1, 3), np.stack([k, k + 1, k + 61, k + 60], 1), MT["foil"], smooth=60), d=(0, 0, -1))


def tank():
    c = (-.098, -1.5120, .3560); block("TANK", (.492, .164, .150), c, "plastic", r=.032, seg=6); r = random.Random(77); q = Press(); [q.dent((r.uniform(-.32, .12), r.uniform(-1.58, -1.44)), r.uniform(.014, .034), r.uniform(.001, .0038), r.uniform(0, 3), r.uniform(1, 2)) for _ in range(9)]
    d = lambda x, y: rbox(x, y, c[0] - .2560, c[0] + .2560, c[1] - .0900, c[1] + .0900, .040); h = lambda x, y: .2690 + .070 * sstep(-.0150, -.0010, d(x, y)) + q(x, y) + M.wavy(x + 5, y) - .0020 * np.cos((x - c[0]) * 6) + .0045 * (1 - sstep(.006, .013, np.abs(np.abs(x - c[0]) - .115))) * sstep(0, -.02, d(x, y)); ol = rk.rrect(.5118, .1798, .040, 10, c[0], c[1]); sheet("GUARD_TANK", h, [dense(ol, .008), rk.circle(c[0], c[1], .017, 30)], "aramid", r=[.0010, .0015], flange=[.003, .005], H=.0100, hmin=.0014, tol=7, etol=1.0, lmax=.025)
    for x in (c[0] - .115, c[0] + .115):
        y0, y1 = c[1] - .0965, c[1] + .0965; z = .2660; pts = [(x, y1 + .004, .4180), (x, y1, .3900), (x, y1, .3000), (x, y1 - .0060, .2740), (x, y1 - .0300, z), (x, c[1], z - .0015), (x, y0 + .0300, z), (x, y0 + .0060, .2740), (x, y0, .3000), (x, y0, .3900), (x, y0 - .004, .4180)]; rk.strap("TANK_STRAP", pts, .0235, .0022, MT["steel"], normals=[(0, 1, 0), (0, 1, 0), (0, 1, -.1), (0, .8, -.6), (0, .15, -1), (0, 0, -1), (0, -.15, -1), (0, -.8, -.6), (0, -1, -.1), (0, -1, 0), (0, -1, 0)], n=7); bolt("hex", .0125, (x, y0 - .0025, .3680), (0, -1, 0)); bolt("hex", .0125, (x, y1 + .0025, .3680), (0, 1, 0))
    ring("TANK_FITTING", (c[0] + .205, c[1] + .080, .3900), (0, 1, 0), [(0, .030), (.0090, .030), (.0090, .018), (.0120, .017), (.0120, .004), (.0150, 0)], "blue", 6); rk.cable("FUEL_HOSE", [(c[0] + .205, c[1] + .108, .3900), (c[0] + .200, c[1] + .150, .3960), (-.020, -1.330, .4060), (-.100, -1.330, .4120)], .0065, MT["braid"], n=10, seg=14)


def tail():
    """What closes the car behind the arches: last panel of the boot floor, beam of the bumper, dark ceiling above it."""
    y = np.array([(-1.6120, .5160), (-1.6140, .4340), (-1.6200, .4200), (-1.6225, .3720), (-1.6300, .3640), (-1.6520, .3630)]); y = np.array(rk.round_poly([(a, b, 0) for a, b in y], [0, .02, .006, .006, .005, 0], 5, closed=False))[:, :2]; rows = [np.stack([np.full(len(y), x), y[:, 0], y[:, 1] + .0005 * math.sin(x * 40)], 1) for x in np.linspace(-.456, .456, 60)]; loft("TAIL_PANEL", rows, "leg", closed=False, d=(0, -1, -.3), smooth=40)
    e = [(0, -1.812), (.18, -1.810), (.36, -1.803), (.54, -1.791), (.66, -1.777), (.74, -1.762), (.80, -1.738), (.850, -1.690), (.880, -1.6420), (.440, -1.6420), (.440, -1.6100)]; ol = np.array(e + [(-a, b) for a, b in e[::-1][:-1]]); q = Press()
    for a in (.120, .320, .520, .700): q.bead((a, -1.660), (a, -1.760), .014, .007)
    sheet("TAIL_CEILING", lambda x, y: .5130 + q(x, y) + M.wavy(x, y + 4), [dense(C.orient(ol), .012)], "tray", r=.0012, flange=.004, H=.014, hmin=.002, tol=8, etol=1.2, lmax=.035)
    bar("BUMPER_BEAM", [(x, -1.7120 + .030 * (x / .58) ** 2, .4620) for x in np.linspace(-.575, .575, 25)], .066, .070, "black", .006, 0)
    for sx in (1, -1): bar("BEAM_BRACKET", [(.3950 * sx, -1.600, .4080), (.3950 * sx, -1.660, .4250), (.3950 * sx, -1.695, .4350)], .060, .006, "black", .002, .02); [bolt("hex", .0135, (.3950 * sx + u, -1.640, .4130), (0, .35, -1)) for u in (-.018, .018)]


# the skin of the rear bumper as the outside has it: right half of its outline at z = .45, and how far it is drawn in below and above
SKIN = np.array([(0, -1.8399), (.10, -1.8393), (.20, -1.8374), (.30, -1.8340), (.36, -1.8314), (.43, -1.8276), (.50, -1.8224), (.56, -1.8170), (.62, -1.8102), (.68, -1.8027), (.73, -1.7945), (.76, -1.7871), (.80, -1.7707), (.8425, -1.7535), (.8560, -1.7400), (.8680, -1.7258), (.8790, -1.7090), (.8905, -1.6845), (.9008, -1.6535), (.9044, -1.6338)])
DRAWN = np.array([(.312, .0123), (.320, .0114), (.330, .0103), (.345, .0086), (.360, .0076), (.380, .0057), (.400, .0043), (.425, .0019), (.450, 0), (.500, .0002), (.510, .0008), (.520, .0033), (.530, .0052), (.540, .0082)])


def behind_bumper():
    """The inner side of the bumper, whose skin the outside only has from without, and the back of the rear wheel arches."""
    p = np.vstack([SKIN[:0:-1] * (-1, 1), SKIN]); l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; q = np.arange(0, 1.0001, 1 / 230) * l[-1]; q = np.unique(np.r_[q, np.interp([.302, .306, .310, .314, .318, .322, .498, .502, .506, .510, .514, .518], p[:, 0], l)]); O = np.stack([np.interp(q, l, p[:, i]) for i in (0, 1)], 1)
    f = np.gradient(O, q, axis=0); w = np.exp(-.5 * ((q[:, None] - q[None]) / .012) ** 2); f = w @ f; f /= np.linalg.norm(f, axis=1, keepdims=True); I = np.stack([-f[:, 1], f[:, 0]], 1); rows = []        # towards the inside
    for o, i in zip(O, I):
        low = .3114 + .0651 * float(sstep(.300, .319, o[0]) * sstep(.520, .501, o[0])); e = lambda d, z: (*(o + i * (d + float(np.interp(z, DRAWN[:, 0], DRAWN[:, 1])))), z)      # between the two the skin leaves room for the tail pipe
        rows.append(np.array([e(.0340, low + .0006), e(.0140, low + .0002), e(.0070, low + .0060), e(.0054, max(.385, low + .015)), e(.0050, .425), e(.0050, .455), e(.0050, .497), e(.0080, .509), e(.0420, .5150)]))
    loft("BUMPER_LINER", rows, "tray", closed=False, d=(0, 1, -.3), smooth=40)
    for sx in (1, -1): loft("ARCH_BACK", [np.array([(x * sx, -1.6287, .3168), (x * sx, -1.6360, .3190), (x * sx, -1.6385, .400 + .001 * math.sin(x * 60)), (x * sx, -1.6405, .490), (x * sx, -1.6450, .5145)]) for x in np.linspace(.440, .8925, 30)], "tray", closed=False, d=(0, -1, -.2), smooth=40)


def cage_boxes():
    """Pressed box in the top of each rear arch: there the liner of the film is cut out for the foot of the roll cage, which stands a little lower than the arch."""
    top = lambda y: .325 + np.sqrt(.447 ** 2 - (y + 1.23) ** 2)
    for sx in (1, -1):
        d = lambda x, y: rbox(np.abs(x), y, .300, .6460, -1.700, -1.3120, .018); h = lambda x, y: .6520 + (top(y) - .6520) * sstep(-.0130, -.0010, d(x, y)) - .0020 * np.cos((np.abs(x) - .55) * 14) * (1 - sstep(-.030, -.010, d(x, y))) + .3 * M.wavy(x + 7, y)
        sheet("ARCH_BOX", h, [dense(C.orient(np.array([(a * sx, b) for a, b in ((.4520, -1.5280), (.6620, -1.5280), (.6620, -1.2380), (.4520, -1.2380))])), .008)], "tray", r=.0010, flange=.0030, H=.012, hmin=.0015, tol=7, etol=1.0, lmax=.030)


def make(): rails(); frame(); final_drive(); silencer(); tank(); tail(); behind_bumper(); cage_boxes()
