"""Aumentos de datos: hacen que 20 tomas parezcan muchas más y que el modelo vea lo mismo que en vivo."""

from __future__ import annotations

import math

import numpy as np

from .features import ASPECT
from .takes import Take

LIVE_FPS = 10.0
FACE_EVERY = 3  # en vivo, el rostro se detecta cada 3 cuadros y se repite el último


def simulate_live(take: Take, rng: np.random.Generator | None = None, fps: float = LIVE_FPS) -> Take:
    """Reduce la toma a ~10 fps y repite el rostro cada 3 cuadros, como el Simulador (AD-02)."""
    ts = take.timestamps_ms
    if take.frames < 2:
        return take
    period = 1000.0 / fps
    phase = 0.0
    if rng is not None:
        period *= rng.uniform(0.85, 1.15)
        phase = rng.uniform(0, period)
    wanted = np.arange(ts[0] + phase, ts[-1] + 1e-9, period)
    idx = np.unique(np.clip(np.searchsorted(ts, wanted), 0, take.frames - 1))
    if idx.size < 2:
        idx = np.array([0, take.frames - 1])
    out = Take(
        ts[idx],
        take.pose[idx],
        take.pose_visibility[idx],
        take.left_hand[idx],
        take.right_hand[idx],
        take.blendshapes[idx].copy(),
        take.mask_face[idx].copy(),
        take.mask_left[idx],
        take.mask_right[idx],
        take.entry_id,
        take.extractor,
        take.sample_id,
        [],
    )
    for k in range(out.frames):
        src = k - k % FACE_EVERY
        out.blendshapes[k] = out.blendshapes[src]
        out.mask_face[k] = out.mask_face[src]
    return out


def jitter_segment(take: Take, rng: np.random.Generator, frames: int = 3) -> Take:
    """El inicio y el fin de la seña se mueven unos cuadros, como pasa al segmentar en vivo."""
    if not take.segments:
        return take
    seg = take.segments[0]
    s = int(seg["start_frame"]) + int(rng.integers(-frames, frames + 1))
    e = int(seg["end_frame"]) + int(rng.integers(-frames, frames + 1))
    s = min(max(s, 0), take.frames - 2)
    e = min(max(e, s + 1), take.frames - 1)
    return take.slice(s, e)


def spatial(take: Take, rng: np.random.Generator) -> Take:
    """Rotación (±8°), escala (±10 %) y desplazamiento ligeros alrededor de los hombros."""
    ang = math.radians(rng.uniform(-8, 8))
    sc = rng.uniform(0.9, 1.1)
    dx, dy = rng.uniform(-0.03, 0.03, 2)
    c, s = math.cos(ang) * sc, math.sin(ang) * sc

    def tf(p: np.ndarray, center: np.ndarray) -> np.ndarray:
        q = p.copy()
        x = (p[..., 0] - center[..., 0]) * ASPECT
        y = p[..., 1] - center[..., 1]
        q[..., 0] = (c * x - s * y) / ASPECT + center[..., 0] + dx
        q[..., 1] = s * x + c * y + center[..., 1] + dy
        q[..., 2] = p[..., 2] * sc
        return q

    center = ((take.pose[:, 11] + take.pose[:, 12]) / 2)[:, None, :]
    left = np.where(take.mask_left[:, None, None], tf(take.left_hand, center), 0.0)
    right = np.where(take.mask_right[:, None, None], tf(take.right_hand, center), 0.0)
    return Take(
        take.timestamps_ms,
        tf(take.pose, center),
        take.pose_visibility,
        left,
        right,
        take.blendshapes,
        take.mask_face,
        take.mask_left,
        take.mask_right,
        take.entry_id,
        take.extractor,
        take.sample_id,
        take.segments,
    )


def drop_hand(take: Take, rng: np.random.Generator, p: float = 0.15) -> Take:
    """A veces una mano se pierde en algunos cuadros, como cuando MediaPipe no la ve."""
    if rng.random() > p:
        return take
    lost = rng.random(take.frames) < 0.2
    ml, mr = take.mask_left.copy(), take.mask_right.copy()
    if rng.random() < 0.5:
        ml &= ~lost
    else:
        mr &= ~lost
    return Take(
        take.timestamps_ms,
        take.pose,
        take.pose_visibility,
        np.where(ml[:, None, None], take.left_hand, 0.0),
        np.where(mr[:, None, None], take.right_hand, 0.0),
        take.blendshapes,
        take.mask_face,
        ml,
        mr,
        take.entry_id,
        take.extractor,
        take.sample_id,
        take.segments,
    )


def augmented(take: Take, rng: np.random.Generator) -> Take:
    t = spatial(take, rng)
    t = jitter_segment(t, rng)
    t = drop_hand(t, rng)
    return simulate_live(t, rng)
