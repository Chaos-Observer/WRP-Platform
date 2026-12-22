"""Render the original WRP cover art. Requires NumPy, SciPy and Pillow only for regeneration.

Run from the portal root with python tools/art/render_orbit.py src/shell/art/orbit.webp.
This static illustration never participates in simulation or network decisions.
"""
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

SIZE = 800
rng = np.random.default_rng(41202)
axis = np.linspace(-1.24, 1.24, SIZE, dtype=np.float32)
x, y = np.meshgrid(axis, axis)
radius = np.hypot(x, y)
z = np.sqrt(np.maximum(0, 1 - radius**2))


def clamp(v):
    return np.clip(v, 0.0, 1.0)


def smooth(a, b, v):
    u = clamp((v - a) / (b - a))
    return u * u * (3 - 2 * u)


def mix(a, b, t):
    u = np.asarray(t)[..., None]
    return np.asarray(a) * (1 - u) + np.asarray(b) * u


def field(x, y, z, frequency, octaves, decay):
    values = np.zeros_like(x)
    for i in range(octaves):
        tile = rng.normal(size=(43, 43, 43)).astype(np.float32)
        coords = [c * frequency + rng.uniform(0, 42) for c in (x, y, z)]
        values += decay**i * map_coordinates(tile, coords, mode="grid-wrap", order=1)
        frequency *= 2.02
    return values


# Orthographic sphere with a tilted north pole and warped coastline.
lat = .85 * y - .37 * x + .375 * z
u, v = .906*x + .423*y, lat
warp = field(u, v, z, 3, 4, .54)
h = field(u + warp*.045, v, z, 2.15, 8, .64)
h += .25 * np.sin(7*u + 5*v + h)
land = smooth(.065, .125, h)
shelf = smooth(-.51, .08, h)
rock = smooth(.84, 1.8, h)
snow = smooth(.82, .97, abs(lat) + .12*h)
slope = np.gradient(h)
relief = clamp(.70 - 1.75*slope[0] - 2.4*slope[1])
sea = mix([12,40,94], [28,144,163], shelf**2)
sea = mix(sea, [122,222,198], smooth(-.075,.1,h))
ground = mix([143,181,146], [35,106,103], smooth(.075, .48, h))
ground = mix(ground, [159,139,127], rock)
ground = mix(ground, [237,224,196], smooth(1.6,2.5,h)) * relief[...,None]
albedo = mix(mix(sea, ground, land), [214,227,249], snow)
sun = -.76*x - .535*y + .352*z
diffuse = smooth(-.20,.93,sun)**.69
glint = clamp(-.462*x - .325*y + .824*z)**95 * (1 - land)
albedo += glint[...,None] * [215,168,126]
# Wind bands and water vapor curl independently from the terrain.
a = 1.4*np.sin(9*v) + 2.0*warp
cloud = field(u + .07*np.cos(a), v*2.1 + .11*np.sin(a), z, 5.9, 7, .65)
clouds = smooth(.02, 1.75, cloud) * .93
albedo = mix(albedo, [249,245,251], clouds)
color = mix([7,13,37], albedo, .07+diffuse)
# Night lights collect along coastlines and major rivers.
lit = np.exp(-((h-.215)/.22)**2) * land * (1-snow)
cities = (rng.random(x.shape) ** 11) * lit * (1 - diffuse) * (1 - clouds)
color += (cities*1.65 + gaussian_filter(cities, 2)*4)[...,None] * [246,155,83]
# A cool limb, warm dawn on the day side and an outer atmospheric halo.
rim = np.exp(-np.abs(radius-1)*21)
side = smooth(-.44,.8,sun)
color += (rim*(.21+.91*side))[...,None] * [81,148,245]
color += (np.exp(-((radius-1)/.008)**2) * (.21+side))[...,None] * [167,198,254]
color += (smooth(.25,.94,sun)*.17)[...,None] * [220,102,70]
halo = (np.exp(-np.maximum(radius-1,0)*29)*.80 + np.exp(-np.maximum(radius-1,0)*9)*.20)
alpha = np.where(radius <= 1, 1, halo*(.23+.76*side)*smooth(1.235,1.12,radius))
color = mix([80,126,244],color,smooth(1.018,1.0,radius))
image = np.concatenate((color, (255*alpha)[...,None]), axis=-1)
image = Image.fromarray(np.clip(image,0,255).astype(np.uint8))
image = image.resize((512,512),Image.Resampling.LANCZOS)
image.putalpha(image.getchannel("A").point(lambda a: round(a / 5) * 5))
image.save(sys.argv[1], format="WEBP", quality=71, method=6)
print(Path(sys.argv[1]).stat().st_size)
