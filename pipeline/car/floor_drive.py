"""Underbody, driveline and exhaust: transaxle, propeller shaft with its middle bearing, front pipe, flexible piece, box, hangers, braces across the tunnel."""
from floor_kit import *
import floor_mid as M

PROP_Z = .290                                                                  # both ends of the shaft
PIPE_R = .0335
PIPE = [(.262, 1.020, .400), (.246, .930, .352), (.150, .800, .290), (.078, .700, .2660), (.068, .570, .2365), (.068, -.870, .2365), (.186, -1.015, .2365), (.186, -1.315, .2365), (.384, -1.462, .3040)]          # downpipe - tunnel - past the final drive - silencer


def gearbox():
    ax = .345

    def F(x, y, z):
        a = np.abs(x); r = np.interp(y, [1.12, 1.24, 1.300, 1.36, 1.420], [.100, .118, .134, .148, .152]); bell = smax(np.hypot(x, (z - .362)) - r, np.abs(y - 1.27) - .150, .006)
        diff = np.sqrt((x / 1.12) ** 2 + ((y - 1.205) / 1.0) ** 2 + ((z - ax) / .98) ** 2) - .118; side = cyl_x(x, y, z, (1.205, ax), .066, -.127, .127, .008); w = np.interp(y, [.60, .76, 1.05, 1.15], [.060, .077, .092, .100]); h = np.interp(y, [.60, .76, 1.05, 1.15], [.050, .064, .078, .085]); zc = np.interp(y, [.60, .76, 1.10], [.297, .312, .330])
        q = np.hypot(np.maximum(a - w + .030, 0), np.maximum(np.abs(z - zc) - h + .030, 0)) + np.minimum(np.maximum(a - w + .030, np.abs(z - zc) - h + .030), 0) - .030; case = smax(q, np.abs(y - .875) - .250, .008); d = smin(smin(bell, diff, .022), smin(case, side, .012), .020)
        ribs = 1e3 + 0 * x                                                      # ribs run round the case and along it
        for yy in (.700, .840, .920, 1.000): ribs = np.minimum(ribs, smax(q - .0095, np.abs(y - yy) - .0028, .002))
        for xx in (.0, .046): ribs = np.minimum(ribs, smax(smax(np.abs(a - xx) - .0030, d - .0100, .002), smax(np.abs(y - .925) - .165, z - ax, .003), .002))
        for t in np.radians((-90, -52, -14, 14, 52)): u = x * math.cos(t) + (z - .362) * math.sin(t); v = -x * math.sin(t) + (z - .362) * math.cos(t); ribs = np.minimum(ribs, smax(smax(np.abs(v) - .0030, -u, .002), smax(d - .0085, np.abs(y - 1.325) - .075, .003), .002))
        for yy, t in ((1.412, .0075), (1.128, .0065), (.762, .0065)): ribs = np.minimum(ribs, smax(d - .0135, np.abs(y - yy) - t, .0025))                                                   # flanges between the parts of the case
        d = smin(d, ribs, .0045); d = smin(d, cyl_y(x, y, z, (0, PROP_Z), .046, .575, .640, .005), .008); d = smin(d, smax(np.hypot(x - .040, y - .965) - .0175, np.abs(z - .246) - .010, .003), .004)          # boss of the drain plug
        return d - .0004 * np.sin(x * 210 + z * 90) * np.sin(y * 160)
    o = solid("TRANSAXLE", F, (-.185, .560, .175), (.185, 1.435, .455), .0026, "cast"); grain(o, .00035, 170, 3, 5)
    for yy, n, k in ((1.412, 12, .0125), (1.128, 10, .0085), (.762, 10, .0082)):          # bolts of the flanges stand on the rim, heads to the front or back
        for i in range(n):
            t = math.tau * (i + .5) / n; d = np.array([math.cos(t), math.sin(t)]); r = np.linspace(.03, .22, 260); c = np.array([0, .362 if yy > 1.3 else np.interp(yy, [.60, .76, 1.10], [.297, .312, .330])]); q = F(c[0] + r * d[0], np.full(260, yy), c[1] + r * d[1]); k_ = np.nonzero(q > 0)[0]
            if len(k_): e = c + d * (r[k_[0]] - .0085); bolt("hex", .0145, (e[0], yy - .0078, e[1]), (0, -1, 0))
    bolt("hex", .024, (.040, .965, .2355)); ring("DRAIN_WASHER", (.040, .965, .2362), (0, 0, -1), [(.010, .0002), (.0155, .0002), (.0155, -.001)], "copper", 28); bolt("hex", .020, (-.0935, .935, .315), (-1, 0, 0))
    for sx in (1, -1):                                                          # covers round the outputs: the shafts of the wheels begin at x = .128
        ring("OUTPUT_COVER", (.120 * sx, 1.205, ax), (sx, 0, 0), [(.034, .0125), (.042, .0125), (.046, .0090), (.060, .0080), (.0635, .0050), (.0635, -.012)], "cast_dark", 48)
        for i in range(6): t = math.tau * i / 6 + .3; bolt("hex", .0110, (.1278 * sx, 1.205 + .0535 * math.cos(t), ax + .0535 * math.sin(t)), (sx, 0, 0))
    # carrier across the legs with its rubber mount
    p = [(-.352, .688, .2010), (-.240, .688, .2050), (-.150, .688, .2120), (.150, .688, .2120), (.240, .688, .2050), (.352, .688, .2010)]; bar("GEARBOX_BEAM", p, .062, .024, "black", .006, .07); [flat("BEAM_FOOT", rk.rrect(.052, .088, .008), [], .004, "black", (.372 * sx, .688, .1985)) for sx in (1, -1)]
    for sx in (1, -1):
        for v in (-.028, .028): bolt("hex", .0145, (.378 * sx, .688 + v, .1965))
    rk.lathe("GEARBOX_MOUNT", [(0, 0), (.036, 0), (.038, .004), (.030, .013), (.030, .022), (.038, .031), (.038, .040), (0, .040)], MT["rubber"], 40, loc=(-.018, .688, .2215)); bolt("hex", .019, (-.018, .688, .1995)); block("DATA_PLATE", (.0015, .062, .030), (.0862, .885, .318), "alu", r=.0006)
    # shift rod and clutch pipe on the left, breather
    pipe("SHIFT_ROD", [(-.052, .640, .322), (-.062, .400, .330), (-.060, -.060, .334)], .0065, "steel", .05, 18); ring("SHIFT_JOINT", (-.056, .560, .325), (0, 1, 0), [(0, -.022), (.012, -.022), (.013, -.018), (.013, .018), (.012, .022), (0, .022)], "black", 28)
    rk.cable("CLUTCH_PIPE", [(-.100, 1.180, .400), (-.125, 1.060, .365), (-.118, .960, .335), (-.140, .860, .345), (-.180, .815, .395)], .0048, MT["braid"], n=12, seg=12); ring("CLUTCH_CYLINDER", (-.112, 1.085, .372), (0, 1, .15), [(0, -.055), (.016, -.055), (.018, -.050), (.018, .045), (.012, .052), (.012, .066), (0, .066)], "cast", 32); ring("CLUTCH_FITTING", (-.120, .998, .347), (0.05, -1, -.2), [(.0085, -.012), (.0085, .010), (.0065, .014)], "blue", 6)


def joint(y, z=PROP_Z, turn=0.0, front=True, back=True, r=.028):
    """Cardan joint: two forks and the cross with its caps."""
    for s, on in ((1, front), (-1, back)):
        if not on: continue
        a = turn + (0 if s > 0 else math.pi / 2); ux, uz = math.cos(a), math.sin(a)

        def F(x, yy, zz, ux=ux, uz=uz, s=s):
            u, v, w = x * ux + (zz - z) * uz, -x * uz + (zz - z) * ux, (yy - y) * s; neck = smax(np.hypot(u, v) - np.interp(w, [.030, .052], [.0265, .0285]), np.abs(w - .044) - .010, .004); ear = smax(smax(np.abs(np.abs(u) - .0255) - .0062, np.hypot(np.maximum(-(w - .030) - .0, 0) * 1.0, v) - .0165 + 0 * v, .002), np.maximum(w - .040, -w - .0165), .003); return smin(neck, ear, .006)
        solid("JOINT_FORK", F, (-.036, y - .060, z - .036), (.036, y + .060, z + .036), .0016, "steel")
    for a in (turn, turn + math.pi / 2):
        d = np.array([math.cos(a), 0, math.sin(a)]); ring("JOINT_CROSS", (0, y, z), d, [(0, -.0325), (.0085, -.0325), (.0092, -.0315), (.0092, .0315), (.0085, .0325), (0, .0325)], "steel", 28)


def shaft():
    """Two tubes with three joints; the middle bearing hangs in rubber."""
    yb = -.060; joint(.545, turn=.35); joint(yb - .085, turn=.9); joint(-.945, turn=.2)
    ring("FLANGE", (0, .5865, PROP_Z), (0, 1, 0), [(0, -.006), (.042, -.006), (.0435, -.0045), (.0435, .006), (.030, .0075), (0, .0075)], "steel", 40)
    for i in range(4): t = math.tau * i / 4 + .5; bolt("hex", .0125, (.0345 * math.cos(t), .5800, PROP_Z + .0345 * math.sin(t)), (0, -1, 0))
    for y0, y1 in ((.495, yb + .022), (yb - .138, -.893)):
        L = y0 - y1; ring("PROPSHAFT", (0, y0, PROP_Z), (0, -1, 0), [(.0265, -.006), (.0285, .004), (.0300, .012), (.0300, L - .012), (.0285, L - .004), (.0265, L + .006)], "prop", 56); bead_weld("PROP_WELD", (0, y0 - .008, PROP_Z), (0, 1, 0), .0295); bead_weld("PROP_WELD", (0, y1 + .008, PROP_Z), (0, 1, 0), .0295)
        for y, t in ((y0 - .055, 1.1), (y1 + .070, 4.2)): d = np.array([math.cos(t), 0, -abs(math.sin(t))]); o = block("PROP_WEIGHT", (.014, .026, .0030), np.array([0, y, PROP_Z]) + d * .0312, "steel", r=.0008); o.matrix_world = rk.frame_matrix(tuple(np.array([0, y, PROP_Z]) + d * .0312), tuple(d), (0, 1, 0)) @ Matrix.Identity(4)
    ring("SPLINE_SLEEVE", (0, yb - .030, PROP_Z), (0, 1, 0), [(.0215, -.030), (.0235, -.028), (.0235, -.004), (.0195, 0), (.0195, .050), (.0230, .053)], "steel", 40)
    ring("MIDDLE_BEARING", (0, yb, PROP_Z), (0, 1, 0), [(.0200, -.0125), (.0370, -.0125), (.0385, -.0110), (.0385, .0110), (.0370, .0125), (.0200, .0125)], "steel", 48); ring("BEARING_RUBBER", (0, yb, PROP_Z), (0, 1, 0), [(.0380, -.0100), (.0440, -.0060), (.0490, -.0095), (.0500, 0), (.0490, .0095), (.0440, .0060), (.0380, .0100)], "rubber", 56); ring("BEARING_RING", (0, yb, PROP_Z), (0, 1, 0), [(.0485, -.0150), (.0520, -.0150), (.0530, -.0140), (.0530, .0140), (.0520, .0150), (.0485, .0150)], "black", 56)
    p = [(-.150, yb, .2115), (-.112, yb, .2115), (-.052, yb, .2300), (.0, yb, .2345), (.020, yb, .2345), (.040, yb, .2760), (.080, yb, .3080), (.0925, yb, .3180)]; bar("BEARING_BRACKET", [(-.158, yb, .2105), (-.115, yb, .2105), (-.056, yb, .2330), (.024, yb, .2330)], .040, .0050, "black", .0018, .03); bar("BEARING_BRACKET", [(.016, yb, .2330), (.0300, yb, .2480), (.0420, yb, .2890), (.0880, yb, .3170)], .040, .0050, "black", .0018, .02)
    for v in (-.012, .012): bolt("hex", .0125, (-.139, yb + v, .2072))


def exhaust():
    P = along(PIPE, .13, 16); rk.sweep("PIPE_FRONT", P, r=PIPE_R, m=MT["exhaust"], seg=44, cap=False); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    for y in (.905, .762, .655, .300, -.815, -.905, -.985, -1.075, -1.250, -1.355): p, d = at(P, y); bead_weld("PIPE_WELD", p, d, PIPE_R + .0004)
    # flexible piece in steel braid, V clamp, sleeve with band clamps
    p, d = at(P, .455); L = .072; ring("FLEX", p, d, [(PIPE_R, -L - .012), (PIPE_R + .0055, -L - .010), (PIPE_R + .0058, -L + .006), (PIPE_R + .0045, -L + .008)] + [(PIPE_R + .0060 + .0032 * math.sin(math.pi * t) + .0007 * math.cos(t * 60), -L + .008 + (2 * L - .016) * t) for t in np.linspace(0, 1, 60)] + [(PIPE_R + .0045, L - .008), (PIPE_R + .0058, L - .006), (PIPE_R + .0055, L + .010), (PIPE_R, L + .012)], "flex", 56)
    p, d = at(P, .575); ring("V_CLAMP", p, d, [(PIPE_R, -.0120), (PIPE_R + .0070, -.0100), (PIPE_R + .0125, -.0055), (PIPE_R + .0135, 0), (PIPE_R + .0125, .0055), (PIPE_R + .0070, .0100), (PIPE_R, .0120)], "steel", 52); ring("V_CLAMP_BAND", p, d, [(PIPE_R + .0118, -.0105), (PIPE_R + .0150, -.0095), (PIPE_R + .0150, .0095), (PIPE_R + .0118, .0105)], "steel", 52); q = p + np.array([-.0455, 0, -.022]); rk.cyl("V_CLAMP_BOLT", .0036, .034, tuple(q), (0.5, 0, 0), MT["bolt"], 16); bolt("hex", .0105, q + (0, -.0085, -.0150))
    for y in (-.215, -.285):
        p, d = at(P, y); ring("BAND_CLAMP", p, d, [(PIPE_R + .0022, -.0085), (PIPE_R + .0036, -.0078), (PIPE_R + .0036, .0078), (PIPE_R + .0022, .0085)], "steel", 52); u = p + np.array([.020, 0, -PIPE_R - .0040]); [block("BAND_EAR", (.0030, .0160, .0130), u + (s * .0050, 0, -.0025), "steel", r=.0008) for s in (1, -1)]; rk.cyl("BAND_BOLT", .0030, .030, tuple(u + (0, 0, -.0040)), (0, math.pi / 2, 0), MT["bolt"], 14); bolt("hex", .0098, u + (.0125, 0, -.0040), (1, 0, 0))
    p, d = at(P, -.250); ring("SLEEVE", p, d, [(PIPE_R, -.062), (PIPE_R + .0022, -.060), (PIPE_R + .0022, .060), (PIPE_R, .062)], "exhaust", 52)
    # middle box
    p, d = at(P, .115); L = .125; n = 60; rows = []; k = 72; a = np.linspace(0, math.tau, k, endpoint=False)
    for s, r in [(-L - .004, 1.0)] + [(-L + .001, .93)] + [(q, 0) for q in np.linspace(-L, L, 24)] + [(L - .001, .93), (L + .004, 1.0)]:
        w = np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .85 * .0385, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .85 * .0395], 1); e = 1 - r; w = w * e + np.stack([np.cos(a), np.sin(a)], 1) * PIPE_R * r; e2 = 1 + .045 * (abs(abs(s) - L) < .004); rows.append(np.stack([p[0] + w[:, 0] * e2, np.full(k, p[1] + s), p[2] - .001 + w[:, 1] * e2], 1))
    loft("RESONATOR", rows, "silencer", smooth=40); [bead_weld("PIPE_WELD", p + d * s * (L + .004), d, PIPE_R + .0006) for s in (1, -1)]
    for y, s in ((-.080 - .062, 1), (-.700, 1)):                                  # hangers: hook on the pipe, rubber, hook on the tunnel
        p, d = at(P, y); a = np.array([p[0] + PIPE_R * .72, y, p[2] - PIPE_R * .72]); rk.sweep("HANGER", rk.round_poly([tuple(p + (PIPE_R * .3, .018, -PIPE_R * .96)), tuple(a + (.004, .012, -.004)), (.118, y + .006, .2020), (.134, y, .2020), (.134, y - .030, .2020)], .008, 6, closed=False), r=.0042, m=MT["steel"], seg=14); rk.sweep("HANGER_RUBBER", [(.134 + .0115 * math.cos(t), y - .020 + .0040 * 0, .2030 + .0135 * math.sin(t)) for t in np.linspace(0, math.tau, 33)[:-1]], prof=rk.rrect(.0085, .0150, .003, 4), m=MT["rubber"], closed=True, up=(0, 1, 0))
    for y in (.330, -.545):                                                     # braces that keep the tunnel from opening, bowed under the pipe
        z = lambda x: .2095 - .0165 * (1 - sstep(.095, .128, np.abs(x))); rows = []
        for x in np.linspace(-.176, .176, 61): zz = float(z(x)); w = .0235 * (1 - .22 * math.cos(x / .176 * math.pi / 2) ** 2); q = np.array(rk.rrect(2 * w, .0048, .0014, 3)); rows.append(np.stack([np.full(len(q), x), y + q[:, 0], zz + q[:, 1] - .0024], 1))
        loft("TUNNEL_BRACE", rows, "alu", caps=True, smooth=35)
        for sx in (1, -1):
            for v in (-.012, .012): bolt("hex", .0135, (.1465 * sx + (.0 if sx > 0 else .0), y + v, .2046))


def make(): gearbox(); shaft(); exhaust()
