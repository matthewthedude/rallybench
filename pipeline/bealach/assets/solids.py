"""Everything beside the road of this stage that a car can hit, as upright cylinders: x, y, radius, top (world z), type. Takes the place of pipeline/stage/solids.py: the makers of plants, walls and houses leave their own lists in SIM_DIR/solids_*.npz."""
import glob, os
import numpy as np
import route as R, terrain as T

# the same list as in the first stage; the game knows these words
TYPES = [("tree", "fixed", 0), ("boulder", "fixed", 0), ("stack", "fixed", 0), ("post", "breaks", 3), ("board", "breaks", 9), ("fence", "breaks", 6), ("tape", "breaks", 1),
         ("stump", "fixed", 0), ("log", "fixed", 0), ("sign", "breaks", 14), ("pole", "breaks", 1), ("culvert", "fixed", 0), ("bush", "bends", 0)]
KIND = {n: i for i, (n, _, _) in enumerate(TYPES)}
REACH = 30.0


def save(name, rows): p = os.path.join(T.SIM, f"solids_{name}"); np.savez(p + ".tmp.npz", a=np.array(rows, float).reshape(-1, 5)); os.replace(p + ".tmp.npz", p + ".npz")


def collect():
    """(n, 5) float32, sorted along the stage; and (n, 2) = s, d."""
    a = np.concatenate([np.zeros((0, 5))] + [np.load(p)["a"] for p in sorted(glob.glob(os.path.join(T.SIM, "solids_*.npz")))]); s, d = T.project(a[:, :2]) if len(a) else (np.zeros(0), np.zeros(0)); k = np.abs(d) <= REACH + 1; a, s, d = a[k], s[k], d[k]; i = np.argsort(s, kind="stable"); return a[i].astype(np.float32), np.stack([s[i], d[i]], 1)
