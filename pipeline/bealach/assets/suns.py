"""The two suns of this stage and the parts of the land where they shine, for pipeline/sun/frame.py. The directions are those of src/stages/bealach.ts; box = u (metres to the right of the sun's direction) and a (towards it)."""
SUNS = [dict(name="pass", azimuth=-138.0, elevation=13.0, u=(48.0, 358.0), a=(-190.0, 30.0)),               # s = 110 ... 640
        dict(name="evening", azimuth=-110.0, elevation=7.2, u=(428.0, 758.0), a=(466.0, 924.0))]            # s = 1070 ... 1604 and the first metres behind it


def evening(EV, F):
    """The evening of pipeline/light/evening.py under the sun of this stage; sky, clouds and disc turn with it."""
    EV.SUN = dict(EV.SUN, azimuth=SUNS[1]["azimuth"], elevation=SUNS[1]["elevation"]); EV.DIR = F.sun_dir(SUNS[1]["azimuth"], SUNS[1]["elevation"])
