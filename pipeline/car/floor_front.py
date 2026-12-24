"""Underbody, front: sump guard with its skid strips, tray of the nose, front rails, frame of the lower arms, rack boots, sump."""
from floor_kit import *

GY = np.array(rk.round_poly([(1.962, .2400, 0), (1.905, .2325, 0), (1.590, .1795, 0), (1.020, .1785, 0), (.912, .1990, 0)], [0, .10, .16, .08, 0], 12, closed=False))[::-1, :2]          # guard from the side: y, z
def guard_z(y): return np.interp(y, GY[:, 0], GY[:, 1])
def guard_w(y): return .334 - .036 * sstep(1.72, 1.95, y) - .030 * sstep(1.00, .915, y)


def guard():
    q = Press(); r = random.Random(41); bolts_ = [(.300, y) for y in (1.835, 1.620, 1.370, 1.120)] + [(.115, 1.905), (.225, .950), (.110, .945)]
    for a in (.086, .245): q.bead((a, 1.780), (a, 1.075 if a < .1 else 1.200), .016, .0065)
    for x, y in bolts_: q.ring((x, y), .0170, .0085, .0046)
    for _ in range(34): q.dent((r.uniform(-.30, .30), r.uniform(1.00, 1.88)), r.uniform(.010, .040), r.uniform(.0012, .0060), r.uniform(-.4, .4), r.uniform(1, 2.6))
    for _ in range(9): x, y = r.uniform(-.28, .28), r.uniform(1.05, 1.60); q.bead((x, y), (x + r.uniform(-.02, .02), y + r.uniform(.05, .20)), r.uniform(.0022, .0040), r.uniform(.0005, .0012), False)
    h = lambda x, y: guard_z(y) + .030 * sstep(guard_w(y) - .021, guard_w(y) - .001, np.abs(x)) + .010 * sstep(.940, .914, y) + q(x, y) + wavy(x, y)
    ys = np.linspace(.913, 1.960, 80); ol = np.array([(guard_w(y), y) for y in ys]); ol = np.vstack([ol, ol[::-1] * (-1, 1)]); ol = C.fillet(np.vstack([[(.255, .913), (.292, .935)], ol[3:-3], [(-.292, .935), (-.255, .913)]]), .02, 5)
    holes = [rk.circle(.040, .985, .030, 40), rk.circle(-.060, 1.610, .030, 40)] + [oval(x, 1.150, .015, .076) for x in (-.205, -.140, .140, .205)] + [oval(x, 1.480, .015, .076) for x in (-.205, .205)]; sheet("SUMP_GUARD", h, [dense(ol, .012)] + holes, "guard", r=[.0024] + [.0028] * len(holes), flange=[.0035] + [.007] * len(holes), H=.0150, hmin=.0018, tol=7, etol=.9, lmax=.035)
    for x, y in bolts_:
        for sx in (1, -1): z = float(h(np.array(x * sx), np.array(y))); bolt("cap" if y > 1.9 or y < .96 else "hex", .0190, (x * sx, y, z + .0006))
    for x in (0, .170, -.170):                                                  # skid strips with round ends, welded on in stitches
        t = np.r_[np.radians([-90, -84, -74, -60, -42, -20]), np.linspace(0, 0, 34), np.radians([20, 42, 60, 74, 84, 90])]; y = 1.3025 + np.r_[np.full(6, -.2600), np.linspace(-.2600, .2600, 34), np.full(6, .2600)] + .0125 * np.sin(t); w = .0125 * np.cos(t) + 1e-5; rows = []
        for yy, ww in zip(y, w):
            z = float(guard_z(yy)); q = np.array([(-ww, .003), (-ww, -.0040), (-ww * .97, -.0050), (-ww * .86, -.0058), (-ww * .70, -.0060), (ww * .70, -.0060), (ww * .86, -.0058), (ww * .97, -.0050), (ww, -.0040), (ww, .003)]); rows.append(np.stack([x + q[:, 0], np.full(len(q), yy), z + q[:, 1]], 1))
        loft("SKID", rows, "guard", closed=False, d=(0, 0, -1), smooth=40)
        for i, yy in enumerate(np.arange(1.062, 1.53, .070)):
            for s in (1, -1): yw = np.linspace(yy, yy + .034, 14); rk.weld("SKID_WELD", np.stack([np.full(14, x + s * .0135), yw, guard_z(yw) - .0010], 1), .0026, MT["alu"], closed=False)
    for x in (-.200, 0, .200): block("GUARD_TAB", (.040, .046, .004), (x, 1.968, .2425), "steel", r=.0012, rot=(.10, 0, 0)); bolt("button", .0130, (x, 1.980, .2398))


def wavy(x, y): p = np.stack([x, y], -1).reshape(-1, 2); return (rk.fbm(p, 7.0, 3, 17) * .0016).reshape(np.shape(x))


def tray():
    """Plastic tray from the lip of the bumper to the arches."""
    e = [(0, 1.992), (.12, 1.990), (.24, 1.986), (.36, 1.978), (.48, 1.967), (.60, 1.949), (.66, 1.937), (.72, 1.921), (.78, 1.896), (.824, 1.862), (.855, 1.800), (.873, 1.725), (.886, 1.668), (.8915, 1.6385)]; half = e + [(.4585, 1.6385), (.4585, 1.448), (.340, 1.448), (.312, 1.476), (.312, 1.750), (.296, 1.850), (.268, 1.925)]; ol = np.array(half + [(-a, b) for a, b in half[::-1][:-1]]); q = Press()
    for y in (1.700, 1.745, 1.790):                                             # outlets of the brake cooling: louvres open to the rear
        for sx in (1, -1): q._put((min(sx * .50, sx * .70), max(sx * .50, sx * .70), y - .034, y + .004), lambda x, yy, y=y, sx=sx: -.0125 * sstep(y + .004, y - .024, yy) * (yy > y - .0262) * (1 - sstep(.074, .094, np.abs(np.abs(x) - .600))))
    q.bead((.480, 1.860), (.690, 1.838), .011, .006).bead((.760, 1.690), (.752, 1.830), .011, .006).bead((.390, 1.490), (.390, 1.900), .012, .006).bead((.300, 1.952), (-.300, 1.952), .010, .005, False).bead((.480, 1.663), (.800, 1.663), .008, .004)
    r = random.Random(3); [q.dent((r.choice((-1, 1)) * r.uniform(.36, .82), r.uniform(1.66, 1.90)), r.uniform(.015, .04), r.uniform(.001, .004), 0, 1.5) for _ in range(12)]
    h = lambda x, y: .2425 + q(x, y) + wavy(x + 9, y) - .0018 * np.cos(x * 9); sheet("NOSE_TRAY", h, [dense(C.orient(ol), .010)], "tray", r=.0014, flange=.007, H=.0125, hmin=.0015, tol=7, etol=1.0, lmax=.03)
    for x, y in [(.405, 1.955), (.560, 1.938), (.700, 1.905), (.805, 1.835), (.852, 1.700), (.780, 1.655), (.660, 1.6500), (.500, 1.6500), (.437, 1.560), (.437, 1.465)]:
        for sx in (1, -1): ring("TRAY_WASHER", (x * sx, y, float(h(np.array(x * sx), np.array(y))) - .0004), (0, 0, -1), [(0, .0010), (.0088, .0010), (.0098, 0), (.0098, -.001)], "alu", 28); bolt("dzus", .0135, (x * sx, y, float(h(np.array(x * sx), np.array(y))) - .0012))


def frame():
    """Rails, frame of the arms with its towers, brackets, boots of the steering rack, sump and dark ends of the bay."""
    for sx in (1, -1):
        X = lambda *p: [(a * sx, b, c) for a, b, c in p]
        bar("LEG_FRONT", X((.395, .900, .4320), (.395, 1.655, .4320)), .066, .072, "leg", .007, 0); block("LEG_FLANGE", (.0030, .690, .016), (.4295 * sx, 1.270, .3930), "leg", r=.0010)
        for y in np.arange(.95, 1.61, .055): bolt("rivet", .0085, (.4312 * sx, y, .3900), (sx, 0, 0), "leg")
        bar("SUBFRAME_F", X((.270, .985, .2525), (.270, 1.440, .2525)), .054, .061, "black", .008, 0)
        for y in (1.022, 1.420):
            rows = []
            for t in np.linspace(0, 1, 15): x = .285 + .110 * t; zb = .2260 + .164 * sstep(.05, .95, t); w = .034 - .004 * math.sin(t * math.pi); d = .030 + .02 * t; p = np.array(rk.round_poly([(-w - .010, zb + d, 0), (-w, zb + d, 0), (-w + .003, zb, 0), (w - .003, zb, 0), (w, zb + d, 0), (w + .010, zb + d, 0)], [0, .003, .007, .007, .003, 0], 5, closed=False)); rows.append(np.stack([np.full(len(p), x * sx), y + p[:, 0], p[:, 1]], 1))
            loft("SUBFRAME_TOWER", rows, "black", closed=False, d=(0, 0, -1), smooth=40); flat("TOWER_FOOT", rk.rrect(.060, .086, .010), [], .0045, "black", (.397 * sx, y, .3915)); [bolt("hex", .0165, (.398 * sx, y + v, .3893)) for v in (-.028, .028)]
            bolt("hex", .0190, (.270 * sx, y, .2215)); ring("BIG_WASHER", (.270 * sx, y, .2218), (0, 0, -1), [(.004, .001), (.0170, .001), (.0170, -.001)], "bolt", 28)
        clevis("ARM_BRACKET", (ARM[0] * sx, ARM[1], ARM[2]), (0, 0, 1), .0500, .0245, (-.050 * sx, 0, 0), wide=.044); block("BRACKET_WEB", (.010, .088, .048), (.297 * sx, ARM[1], ARM[2]), "black", r=.002)
        n = 9; pr = [(.0165, 0)] + [(.0215 + (.0075 if i % 2 else 0) + .0035 * i / (2 * n), .010 + .115 * i / (2 * n)) for i in range(2 * n + 1)] + [(.0225, .130), (.0225, .142), (.0175, .144)]; ring("RACK_BOOT", (.318 * sx, TIE_F[1], TIE_F[2]), (-sx, 0, 0), pr, "rubber", 40); ring("RACK_TUBE", (.180 * sx, TIE_F[1], TIE_F[2]), (-sx, 0, 0), [(.0180, -.004), (.0195, 0), (.0195, .070)], "cast_dark", 36); [ring("BOOT_CLAMP", (x * sx, TIE_F[1], TIE_F[2]), (1, 0, 0), [(.0232, -.004), (.0242, -.0035), (.0242, .0035), (.0232, .004)], "steel", 36) for x in (.182,)]
        block("BAY_DARK", (.090, .760, .004), (.425 * sx, 1.290, .4700), "void", r=.001)
    bar("SUBFRAME_CROSS", [(-.262, 1.030, .2230), (.262, 1.030, .2230)], .046, .034, "black", .007, 0)

    def F(x, y, z): d = box3(x, y, z, (0, 1.565, .3150), (.150, .115, .0920), .028); f = 1e3 + 0 * x; [f := np.minimum(f, smax(smax(np.abs(x - xx) - .0022, d - .0110, .0015), np.abs(y - 1.565) - .100, .003)) for xx in np.linspace(-.125, .125, 9)]; return smin(d, f, .003)
    grain(solid("SUMP", F, (-.175, 1.430, .200), (.175, 1.700, .420), .0026, "cast"), .0003, 150, 3, 8); bolt("hex", .0240, (-.060, 1.610, .2215))


def make(): guard(); tray(); frame()
