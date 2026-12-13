"""Tomas sintéticas para la CI: 3 frases y "otra cosa" con movimientos inventados.

No se parecen a la LSM real; sirven para probar que el camino completo funciona
(rasgos, entrenamiento, ONNX, DTW) sin depender de grabaciones de una persona.
"""

from __future__ import annotations

import math

import numpy as np

from .takes import Take

LABELS = ["phr_urg_001", "phr_urg_003", "phr_urg_006", "other"]
GLOSSES = {
    "phr_urg_001": "TU NOMBRE CUÁL",
    "phr_urg_003": "TÚ SENTIR CÓMO",
    "phr_urg_006": "TÚ FIEBRE TENER",
    "other": "OTRA-COSA",
}

# Cuerpo de frente a la cámara, en coordenadas de imagen 640 × 480.
_BASE_POSE = np.zeros((33, 3))
_BASE_POSE[0] = (0.50, 0.30, -0.3)  # nariz
for k, (x, y) in enumerate([(0.48, 0.27), (0.47, 0.27), (0.46, 0.27), (0.52, 0.27), (0.53, 0.27), (0.54, 0.27)], start=1):
    _BASE_POSE[k] = (x, y, -0.28)
_BASE_POSE[7] = (0.44, 0.29, -0.15)
_BASE_POSE[8] = (0.56, 0.29, -0.15)
_BASE_POSE[9] = (0.48, 0.34, -0.25)
_BASE_POSE[10] = (0.52, 0.34, -0.25)
_BASE_POSE[11] = (0.62, 0.52, -0.1)  # hombro izquierdo de la persona (a la derecha de la imagen)
_BASE_POSE[12] = (0.38, 0.52, -0.1)
_BASE_POSE[23] = (0.58, 1.05, 0.0)
_BASE_POSE[24] = (0.42, 1.05, 0.0)

NEUTRAL = {"left": np.array([0.64, 1.02]), "right": np.array([0.36, 1.02])}

# Forma de mano: curvatura de pulgar, índice, medio, anular y meñique (0 = estirado, 1 = cerrado).
SHAPES = {
    "abierta": (0.1, 0.0, 0.0, 0.0, 0.0),
    "indice": (0.8, 0.0, 1.0, 1.0, 1.0),
    "puno": (0.7, 1.0, 1.0, 1.0, 1.0),
    "h": (0.8, 0.0, 0.0, 1.0, 1.0),
    "y": (0.0, 1.0, 1.0, 1.0, 0.0),
}


def hand_points(wrist: np.ndarray, curls: tuple[float, ...], roll: float, mirror: bool, size: float = 0.08) -> np.ndarray:
    """21 puntos de mano a partir de la muñeca y la curvatura de cada dedo."""
    pts = np.zeros((21, 3))
    side = -1.0 if mirror else 1.0
    bases = [(-0.35, -0.25), (-0.18, -0.55), (0.0, -0.6), (0.17, -0.55), (0.32, -0.45)]
    c, s = math.cos(roll), math.sin(roll)
    for f, (bx, by) in enumerate(bases):
        theta = 0.0
        x, y, z = bx * size * side, by * size, 0.0
        for j in range(4):
            idx = 1 + f * 4 + j
            if j > 0:
                theta += curls[f] * 1.1
                seg = size * (0.3 if f else 0.25)
                y -= seg * math.cos(theta)
                z -= seg * math.sin(theta)
                x += seg * 0.15 * side * (1 if f == 0 else 0)
            rx, ry = c * x - s * y, s * x + c * y
            pts[idx] = (wrist[0] + rx / (4 / 3), wrist[1] + ry, z)
    pts[0] = (wrist[0], wrist[1], 0.0)
    return pts


def _trajectory(label: str, u: float, rng_params: dict) -> dict:
    """Posición de la muñeca derecha (y a veces izquierda), forma y cejas en la fase u ∈ [0, 1]."""
    a = rng_params["amp"]
    if label == "phr_urg_001":  # señala, luego círculo al frente del pecho
        right = np.array([0.42 + 0.06 * a * math.cos(2 * math.pi * u), 0.62 + 0.05 * a * math.sin(2 * math.pi * u)])
        shape = "indice" if u < 0.5 else "h"
        return {"right": right, "left": None, "shape": shape, "brow": "fruncidas"}
    if label == "phr_urg_003":  # mano abierta sube y baja sobre el pecho, dos veces
        right = np.array([0.47, 0.66 - 0.08 * a * abs(math.sin(2 * math.pi * u))])
        left = np.array([0.56, 0.75]) if u > 0.6 else None
        return {"right": right, "left": left, "shape": "abierta", "brow": "fruncidas"}
    if label == "phr_urg_006":  # puño a la frente y luego mano Y al frente
        right = np.array([0.47 + 0.03 * a * u, 0.30 + 0.30 * u * a])
        shape = "puno" if u < 0.55 else "y"
        return {"right": right, "left": None, "shape": shape, "brow": "arriba"}
    # otra cosa: movimiento suave al azar
    ph = rng_params["phase"]
    right = np.array([0.40 + 0.08 * math.sin(3 * u + ph), 0.55 + 0.1 * math.cos(2 * u + ph * 2)])
    left = np.array([0.6 + 0.05 * math.sin(4 * u), 0.6]) if rng_params["two_hands"] else None
    return {"right": right, "left": left, "shape": rng_params["shape"], "brow": rng_params["brow"]}


def make_take(label: str, index: int, seed: int = 0) -> Take:
    rng = np.random.default_rng(seed * 1000 + index * 7 + LABELS.index(label))
    fps = rng.uniform(20, 26)
    params = {
        "amp": rng.uniform(0.85, 1.15),
        "phase": rng.uniform(0, 2 * math.pi),
        "two_hands": bool(rng.random() < 0.4),
        "shape": str(rng.choice(list(SHAPES))),
        "brow": str(rng.choice(["arriba", "fruncidas", "nada"])),
    }
    t_rest, t_up, t_sign, t_down, t_end = 0.4, 0.3, rng.uniform(1.4, 2.4), 0.3, 0.7
    total = t_rest + t_up + t_sign + t_down + t_end
    f = int(total * fps)
    ts = np.round(np.arange(f) * 1000 / fps + rng.normal(0, 2, f).clip(-4, 4)).clip(0)
    ts = np.maximum.accumulate(ts)
    shift = rng.normal(0, 0.01, 2)
    take = Take(
        timestamps_ms=ts,
        pose=np.zeros((f, 33, 3)),
        pose_visibility=np.zeros((f, 33)),
        left_hand=np.zeros((f, 21, 3)),
        right_hand=np.zeros((f, 21, 3)),
        blendshapes=np.zeros((f, 52)),
        mask_face=np.ones(f, dtype=bool),
        mask_left=np.zeros(f, dtype=bool),
        mask_right=np.zeros(f, dtype=bool),
        entry_id=label,
        extractor="sintetico",
        sample_id=f"sint-{label}-{index:02d}",
    )
    start = end = None
    for k in range(f):
        t = ts[k] / 1000
        pose = _BASE_POSE.copy()
        pose[:, :2] += shift + rng.normal(0, 0.002, (33, 2))
        vis = np.full(33, 0.95)
        blend = np.clip(rng.normal(0.05, 0.02, 52), 0, 1)
        if t < t_rest or t > t_rest + t_up + t_sign + t_down:
            w = {"right": NEUTRAL["right"], "left": NEUTRAL["left"]}
            info = None
            lift = 0.0
        else:
            u_raw = (t - t_rest - t_up) / t_sign
            u = min(max(u_raw, 0.0), 1.0)
            info = _trajectory(label, u, params)
            if t < t_rest + t_up:
                lift = (t - t_rest) / t_up
            elif t > t_rest + t_up + t_sign:
                lift = 1 - (t - t_rest - t_up - t_sign) / t_down
            else:
                lift = 1.0
            w = {
                "right": NEUTRAL["right"] + (info["right"] - NEUTRAL["right"]) * lift,
                "left": NEUTRAL["left"] + ((info["left"] if info["left"] is not None else NEUTRAL["left"]) - NEUTRAL["left"]) * lift,
            }
            if info["brow"] in ("arriba", "fruncidas"):
                cols = (3, 4, 5) if info["brow"] == "arriba" else (1, 2)
                for c in cols:
                    blend[c] = 0.55 + 0.1 * rng.random()
        pose[16, :2] = w["right"] + shift
        pose[15, :2] = w["left"] + shift
        pose[14, :2] = (pose[12, :2] + pose[16, :2]) / 2 + (0.03, 0.05)
        pose[13, :2] = (pose[11, :2] + pose[15, :2]) / 2 + (-0.03, 0.05)
        for wi, fingers in ((16, (18, 20, 22)), (15, (17, 19, 21))):
            for fi in fingers:
                pose[fi, :2] = pose[wi, :2] + (0, -0.03)
        vis[15] = 0.9 if pose[15, 1] < 0.95 else 0.3
        vis[16] = 0.9 if pose[16, 1] < 0.95 else 0.3
        take.pose[k] = pose
        take.pose_visibility[k] = vis
        take.blendshapes[k] = blend
        shape = SHAPES[info["shape"]] if info else SHAPES["abierta"]
        if pose[16, 1] < 0.95:
            take.right_hand[k] = hand_points(pose[16, :2], shape, 0.0, mirror=False) + rng.normal(0, 0.002, (21, 3))
            take.mask_right[k] = True
        if pose[15, 1] < 0.95:
            take.left_hand[k] = hand_points(pose[15, :2], SHAPES["abierta"], 0.0, mirror=True) + rng.normal(0, 0.002, (21, 3))
            take.mask_left[k] = True
        active = lift > 0.05
        if active:
            start = k if start is None else start
            end = k
    take.segments = [{"gloss": GLOSSES[label], "start_frame": int(start or 0), "end_frame": int(end or f - 1)}]
    return take


def dataset(per_class: int = 20, seed: int = 0) -> list[Take]:
    return [make_take(label, i, seed) for label in LABELS for i in range(per_class)]
