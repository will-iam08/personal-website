"""Original procedural sky and optics stills for build_observatory.py."""
from math import pi
from pathlib import Path

import bpy
import numpy as np


def jpeg(path, rgb):
    """Write display-referred sRGB from a top-left-origin, float RGB raster."""
    height, width = rgb.shape[:2]
    img = bpy.data.images.new(path.stem, width=width, height=height, alpha=False)
    pixels = np.ones((height, width, 4), dtype=np.float32)
    pixels[:, :, :3] = np.clip(rgb[::-1], 0, 1)
    img.pixels.foreach_set(pixels.ravel())
    img.filepath_raw = str(path)
    img.file_format = "JPEG"
    img.save(quality=94)
    bpy.data.images.remove(img)


def noise(grid, x, y, z=None):
    """Smoothed value noise with a repeat period fixed by the grid dimensions."""
    def indexes(value, side):
        base = np.floor(value).astype(np.int32)
        blend = value - base.astype(np.float32)
        blend = blend * blend * (3 - 2 * blend)
        return base % side, (base + 1) % side, blend

    ix, jx, u = indexes(x, grid.shape[0])
    iy, jy, v = indexes(y, grid.shape[1])

    def layer(k):
        a = grid[ix, iy] if k is None else grid[ix, iy, k]
        b = grid[jx, iy] if k is None else grid[jx, iy, k]
        c = grid[ix, jy] if k is None else grid[ix, jy, k]
        d = grid[jx, jy] if k is None else grid[jx, jy, k]
        return (a + u * (b - a)) * (1 - v) + (c + u * (d - c)) * v

    if z is None:
        return layer(None)
    iz, jz, t = indexes(z, grid.shape[2])
    return layer(iz) * (1 - t) + layer(jz) * t


def starfield(rgb, rng, count, spherical=False, layer=(.78, .87, 1.)):
    """Paint stellar point spread functions with a few resolved, coloured stars."""
    h, w = rgb.shape[:2]
    xs = rng.uniform(0, w, count)
    ys = (np.arccos(rng.uniform(-1, 1, count)) / pi * h if spherical
          else rng.uniform(0, h, count))
    intensity = (1 - rng.random(count)) ** 3 * .59 + .09
    temperature = rng.random(count)
    for index, (x, y, light, tint) in enumerate(zip(xs, ys, intensity, temperature)):
        wide = index < 20
        spread = (1.15 + light if wide else .45 + light * .38)
        color = ((.61, .79, 1.) if tint < .29 else (1., .77, .63) if tint < .55 else layer)
        xi, yi = int(x), int(y)
        reach = 4 if wide else 1
        xp = np.arange(xi - reach, xi + reach + 1)
        yp = np.arange(max(0, yi - reach), min(h, yi + reach + 1))
        sx = (xp - x) * max(.32, np.sin(y * pi / h)) if spherical else xp - x
        sy = yp - y
        shape = np.exp(-.5 * ((sx[None, :] ** 2 + sy[:, None] ** 2) / spread ** 2))
        if wide:
            cross = (np.exp(-np.abs(sx[None, :]) / 3.0 - sy[:, None] ** 2 * 5)
                     + np.exp(-np.abs(sy[:, None]) / 3.0 - sx[None, :] ** 2 * 5))
            shape += cross * .27
            light += .57
        rgb[yp[:, None], xp[None, :] % w] += shape[:, :, None] * light * color


def milky_way(path):
    """Sample the galactic field on unit vectors so longitude wraps exactly."""
    w, h = 4096, 2048
    rng = np.random.default_rng(26913)
    lattice = rng.random((49, 49, 49), dtype=np.float32)
    lon = (np.arange(w, dtype=np.float32) / (w - 1) - .5) * 2 * pi
    lat = (.5 - np.arange(h, dtype=np.float32) / (h - 1)) * pi
    rgb = np.empty((h, w, 3), dtype=np.float32)
    for i in range(0, h, 128):
        latitude = lat[i:i + 128, None]
        x = np.cos(latitude) * np.cos(lon)
        y = np.sin(latitude) + np.zeros_like(lon)
        z = np.cos(latitude) * np.sin(lon)

        def sample(scale):
            return noise(lattice, x * scale + 15.7, y * scale + 18.2, z * scale + 22.9)

        cloud = .47 * sample(6) + .28 * sample(16) + .15 * sample(42) + .10 * sample(112)
        dark = .52 * sample(11) + .28 * sample(28) + .20 * sample(74)
        knots = sample(164)
        # Nearly vertical great circle: visible across the upper hemisphere,
        # rather than confined to the horizon by the old .872 Y normal.
        plane = .91 * x + .12 * y + .397 * z
        core = np.maximum(0, -.18 * x + .88 * y - .439 * z) ** 4
        broad = np.exp(-((plane + (cloud - .5) * .14) / (.16 + .11 * core)) ** 2)
        dust = np.exp(-((plane - (dark - .5) * .17) / .045) ** 2)
        stream = np.exp(-((plane + .055 - (cloud - .5) * .32) / .055) ** 2)
        band = broad * (cloud ** 1.65 * 1.64 + knots ** 2 * .10)
        band *= (.54 + .92 * core) * (1 - dust * (.42 + .47 * dark))
        gold = stream * cloud * core * (1 - dust * .65) * .22
        haze = sample(4) * .025 + .014
        rgb[i:i + 128] = (
            haze[..., None] * np.array((.72, .81, 1.))
            + band[..., None] * np.array((.64, .70, .90))
            + gold[..., None] * np.array((1., .65, .37))
        )
    starfield(rgb, rng, 11200, spherical=True)
    # Dense, faint unresolved stars concentrated on the same great circle.
    for _ in range(18000):
        col = rng.integers(w - 1)
        l = lon[col]
        center = np.arctan2(-(.91 * np.cos(l) + .397 * np.sin(l)), .12)
        row = int((.5 - (center + rng.normal(0, .14)) / pi) * (h - 1))
        if 0 <= row < h:
            rgb[row, col] += rng.uniform(.015, .11) * np.array((1., .91, .83))
    rgb[:, -1] = rgb[:, 0]
    jpeg(path, rgb)


def telescope_stills(directory):
    """Create three distinct targets with an astrophotographic colour palette."""
    w, h = 1600, 900
    rng = np.random.default_rng(18408)
    x, y = np.meshgrid(np.linspace(-w / h, w / h, w, dtype=np.float32),
                       np.linspace(1, -1, h, dtype=np.float32))
    lattice = rng.random((173, 173), dtype=np.float32)

    def sample(s, u=x, v=y):
        return noise(lattice, 67.3 + u * s, 83.1 + v * s)

    def plume(u, v):
        return (.44 * sample(3, u, v) + .27 * sample(9, u, v)
                + .17 * sample(24, u, v) + .09 * sample(61, u, v)
                + .03 * sample(150, u, v))

    colors = np.array(((.91, .24, .12), (1., .53, .23), (.15, .54, .88)))
    cloud = plume(x, y)
    warp = plume(x + 19.4, y + 8.2)
    trace = y + .30 * np.sin(x * 2.25) - .26 * x + (cloud - .47) * 1.04
    spread = np.exp(-((x + .25) / 1.27) ** 2)
    dust = 1 - .88 * np.exp(-((trace + .06) / .095) ** 2) * (.48 + warp * .52)
    outer = np.exp(-((trace + .18) / (.57 + cloud * .18)) ** 2) * spread * cloud ** 1.55 * dust * 1.75
    beam = np.exp(-((trace - .14) / .14) ** 2) * spread * np.maximum(0, cloud - .20) * .92
    blue = np.exp(-((y - .03 + .23 * x + (warp - .5) * .5) / .37) ** 2
                  - ((x - .3) / .95) ** 2) * (1 - cloud) ** 2.2 * dust * 1.44
    filament = np.exp(-((trace - .27 + .06 * np.sin(10 * x)) / .057) ** 2) * spread * warp ** 2 * .33
    rgb = (.018 + outer[..., None] * colors[0] + (beam + filament)[..., None] * colors[1]
           + blue[..., None] * colors[2]).astype(np.float32)
    starfield(rgb, rng, 3900)
    jpeg(directory / "telescope_view_nebula.jpg", rgb)

    u = x * .904 + y * .427
    v = (-x * .427 + y * .904) * 2.04
    rad = np.sqrt(u * u + v * v)
    phi = np.arctan2(v, u)
    spirals = .5 + .5 * np.cos(2 * (phi + 1.65 * np.log(rad + .17)) + (cloud - .5) * 2.5)
    debris = (.5 + .5 * np.cos(2 * (phi + 1.63 * np.log(rad + .17)) + 1.65)) ** 7
    arms = spirals ** 4 * np.exp(-rad * 1.3) * (1 - np.exp(-rad * 7)) * (.28 + cloud) * 1.85
    disk = np.exp(-2.1 * rad) * (.58 + cloud) * (1 - .68 * debris)
    core = np.exp(-((u / .23) ** 2 + (v / .19) ** 2)) * .9 + np.exp(-rad * 4.3) * .39
    rgb = (.016 + arms[..., None] * (.49, .64, 1.)
           + disk[..., None] * (.58, .53, .59) + core[..., None] * (1., .79, .57)).astype(np.float32)
    starfield(rgb, rng, 1650)
    jpeg(directory / "telescope_view_galaxy.jpg", rgb)

    u = x * .960 + y * .280
    v = -x * .280 + y * .960
    sphere_rad = .47
    ry = v / .94
    body_r2 = (u * u + ry * ry) / sphere_rad ** 2
    body = body_r2 < 1
    normal = np.sqrt(np.maximum(0, 1 - body_r2))
    bands = ry / sphere_rad + .20 * normal
    striped = (.52 + .06 * np.sin(30 * bands) + .033 * np.cos(69 * bands)
               + .027 * np.sin(133 * bands) + (cloud - .5) * .08)
    glow = np.clip(-.48 * u / sphere_rad + .37 * ry / sphere_rad + .84 * normal, 0., 1.)
    r = np.sqrt(u * u + (v / .365) ** 2)
    rings = (r > .57) & (r < 1.17)
    divisions = np.exp(-((r - .934) / .016) ** 2) + .56 * np.exp(-((r - 1.119) / .008) ** 2)
    shad = (1 - .77 * np.clip(divisions, 0., 1.)) * (.67 + .1 * np.sin(80 * r) + .04 * np.sin(184 * r))
    shad *= (.65 + .35 * np.clip(1 - u * .55, 0., 1.))
    rgb = np.full((h, w, 3), .015, dtype=np.float32)
    starfield(rgb, rng, 770)
    for mx, my, mr, value in ((-1.46, .36, .035, .70), (1.48, -.41, .021, .56), (.93, .54, .012, .49)):
        moon_r2 = ((x - mx) ** 2 + (y - my) ** 2) / mr ** 2
        moon = moon_r2 <= 1
        rgb[moon] = (.27 + .72 * np.sqrt(1 - moon_r2[moon]))[:, None] * value * np.array((1., .87, .73))
    back = rings & (v >= 0) & ~body
    front = rings & (v < 0)
    rgb[back] = shad[back, None] * np.array((.89, .73, .56))
    saturn = striped * glow + .062
    rgb[body] = saturn[body, None] * np.array((1., .83, .58))
    front_shad = shad * (1 - .64 * np.exp(-((u - .29) / .11) ** 4) * np.exp(-((v + .31) / .14) ** 2))
    rgb[front] = front_shad[front, None] * np.array((.91, .78, .63))
    jpeg(directory / "telescope_view_saturn.jpg", rgb)


def build_space_images(directory: Path):
    directory.mkdir(parents=True, exist_ok=True)
    milky_way(directory / "sky_galaxy.jpg")
    telescope_stills(directory)
