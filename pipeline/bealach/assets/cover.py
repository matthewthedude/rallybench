"""What grows and lies where: one set of fields for the paint of the ground (make_land.py) and for the plants (make_plants.py), so that heather stands on the dark soil below it.

field(P, s, d) -> dict of arrays 0..1. Sections along the road: moor on the pass and down to the burn (590), the wood in the glen, the green strip along the shore, the village."""
import numpy as np
import route as R, terrain as T
from terrain import fbm
from route import sst, table

MOOR = [(0, 1), (560, 1), (640, .45), (720, .05), (1000, .05), (1080, .25), (1604, .25)]                  # brown deer grass, peat, heather
COAST = [(0, 0), (1030, 0), (1110, 1), (1604, 1)]                                                          # short green turf, thrift, gorse


def field(P, s, d, z=None, rock=None, beach=None):
    x, y = P.T; ad, side = np.abs(d), np.sign(d); q = {}
    if z is None: z, rock, beach = T.height(P, s, d, full=True)
    moor, coast = R.table(MOOR, s), R.table(COAST, s); cl, dens, deep, birch = R.zone(s, side); a, b, c = fbm(x / 11, y / 11, 401, 4), fbm(x / 6.5, y / 6.5, 402, 4), fbm(x / 27, y / 27, 403, 3); fine = fbm(x / 1.9, y / 1.9, 404, 3)
    trees = dens * sst(-3, 5, ad - cl)                                                                       # under the trees and at their feet
    town = sst(1352, 1392, s) * np.where(d > 0, 1 - sst(20, 24, ad), 1 - sst(6.5, 8, ad)); q["town"] = town; shore = 1 - sst(2.2, 4.6, z + .7 * fbm(x / 6, y / 6, 405, 3))
    q["wet"] = np.clip(sst(.25, .62, -c + .35 * a) * moor * (1 - rock) * sst(4.4, 7, ad), 0, 1)              # flushes and bog between the hummocks
    q["heather"] = np.clip(sst(-.02, .20, a + .35 * b + .10 * moor - .12) * (moor + .5 * trees * (1 - deep)) * (1 - q["wet"]) * (1 - rock) * (1 - town) * (1 - shore), 0, 1)
    q["bracken"] = np.clip(sst(.02, .20, c + .5 * b + .22 * sst(.05, .5, birch * dens) + .10 * coast - .06) * np.clip(R.table([(0, 0), (520, 0), (640, .8), (1330, 1), (1400, .8), (1604, .8)], s), 0, 1) * (1 - .8 * deep * trees) * (1 - rock) * (1 - town) * (1 - shore) * sst(4.3, 5.6, ad) * (1 - q["heather"] * .7), 0, 1)
    open_ = 1 - trees * (.35 + .6 * deep); q["grass"] = np.clip((1 - .85 * q["heather"]) * open_ * (1 - rock) * (1 - shore) * (1 - .55 * q["bracken"]) * (1 - town), 0, 1)
    q["moss"] = np.clip(trees * (.35 + .55 * deep) * sst(-.35, .25, b + .3 * fine) + .75 * q["wet"] + .35 * q["heather"] * (.5 + fine), 0, 1) * (1 - rock) * (1 - town) * (1 - shore)
    hag = sst(.30, .42, np.abs(fbm(x / 17, y / 17, 406, 3)) * 1.6 * moor) * sst(5, 9, ad) * (1 - rock)         # peat hags: black edges where the turf has torn
    lochan = np.exp(-(np.maximum(z - T.LOCHAN["level"], 0) / .25) ** 2) * (np.hypot((x - T.LOCHAN["x"]) / T.LOCHAN["rx"], (y - T.LOCHAN["y"]) / T.LOCHAN["ry"]) < 1.7); burn = np.exp(-(T.polyline(P, T.BURN)[0] / 2.2) ** 2) * (z > 1)
    q["mud"] = np.clip(np.maximum(hag * .9, .5 * lochan), 0, 1); q["stones"] = np.clip(np.maximum.reduce([burn, .6 * lochan, .55 * rock]), 0, 1); q["burn"] = burn
    scree = sst(.10, .35, a + .5 * b - .16) * sst(.35, .6, rock) * moor; q["bare"] = np.clip(np.maximum.reduce([burn * 1.2, .8 * lochan, scree, town * (.86 + .3 * fine) * sst(-.55, -.2, c + .3 * a + np.where(d > 0, .55 - .055 * np.maximum(ad - 7, 0), .6))]), 0, 1)
    q["turf"] = np.clip((q["grass"] * (.95 + .35 * fine) + .85 * town * (1 - q["bare"])) * (1 - q["mud"]) * (1 - .7 * q["bare"]), 0, 1); q["moss"] = np.clip(q["moss"] * (1 - q["bare"]) * (1 - q["mud"]), 0, 1); q["damp"] = np.clip(np.maximum.reduce([lochan, burn * .8, q["wet"] * .55]), 0, 1)
    # + bare rock, - what the sea has thrown up: shingle, on the rocks weed below the line of high water
    q["rock"] = np.clip(np.where(beach > .25, -sst(.25, .5, beach) * shore, np.where(z < 5, np.maximum(rock, shore * (1 - town)), rock)), -1, 1); q.update(z=z, moor=moor, coast=coast, trees=trees, shore=shore, deep=deep, birch=birch, clear=cl, beach=beach); return q
