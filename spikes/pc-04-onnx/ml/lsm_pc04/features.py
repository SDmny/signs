"""Normalización v1 y rasgos f1 (AD-06), idénticos a `web/src/features.ts`.

Por cuadro, 381 valores:

| Rango      | Qué                                              | Cuántos |
|------------|--------------------------------------------------|---------|
| 0-74       | pose de cintura arriba (puntos 0-24) en marco del cuerpo | 75 |
| 75-137     | mano izquierda en marco del cuerpo               | 63      |
| 138-200    | mano derecha en marco del cuerpo                 | 63      |
| 201-263    | mano izquierda en marco local (muñeca)           | 63      |
| 264-326    | mano derecha en marco local                      | 63      |
| 327-378    | 52 blendshapes del rostro                        | 52      |
| 379-380    | máscaras de mano izquierda y derecha (1 = vista) | 2       |

Marco del cuerpo: origen en el punto medio de los hombros, escala = ancho de hombros.
Marco local de la mano: origen en la muñeca, escala = muñeca a nudillo del dedo medio.
Antes de todo, x y z se multiplican por ancho/alto de la imagen (4/3 a 640 × 480) para
que una unidad mida lo mismo en horizontal y en vertical.
"""

from __future__ import annotations

import numpy as np

from .takes import Take

NORM_VERSION = "v1"
FEATURE_VERSION = "f1"
ASPECT = 4 / 3  # la prueba captura siempre a 640 × 480
UPPER_POSE = 25
FEATURES = 381
FRAMES = 64
EPS = 1e-6

POSE = slice(0, 75)
LEFT_BODY = slice(75, 138)
RIGHT_BODY = slice(138, 201)
LEFT_LOCAL = slice(201, 264)
RIGHT_LOCAL = slice(264, 327)
BLEND = slice(327, 379)
MASK_LEFT = 379
MASK_RIGHT = 380

_SCALE_XYZ = np.array([ASPECT, 1.0, ASPECT])


def body_frame(pose: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Centro (F, 3) y escala (F,) por cuadro. Cuadros sin pose toman el último válido."""
    p = pose * _SCALE_XYZ
    left, right = p[:, 11], p[:, 12]
    center = (left + right) / 2
    scale = np.hypot(left[:, 0] - right[:, 0], left[:, 1] - right[:, 1])
    valid = scale > EPS
    f = pose.shape[0]
    if not valid.any():
        return np.zeros((f, 3)), np.ones(f)
    idx = np.where(valid, np.arange(f), -1)
    idx = np.maximum.accumulate(idx)  # hacia adelante: último válido
    first = int(np.argmax(valid))
    idx[idx < 0] = first  # al inicio: el primero válido
    return center[idx], scale[idx]


def _hand_local(hand: np.ndarray, mask: np.ndarray) -> np.ndarray:
    h = hand * _SCALE_XYZ
    wrist = h[:, 0:1]
    ref = np.linalg.norm(h[:, 9] - h[:, 0], axis=1)
    ok = mask & (ref > EPS)
    out = (h - wrist) / np.where(ok, ref, 1.0)[:, None, None]
    return np.where(ok[:, None, None], out, 0.0).reshape(-1, 63)


def _hand_body(hand: np.ndarray, mask: np.ndarray, center: np.ndarray, scale: np.ndarray) -> np.ndarray:
    h = hand * _SCALE_XYZ
    out = np.empty_like(h)
    out[:, :, 0:2] = (h[:, :, 0:2] - center[:, None, 0:2]) / scale[:, None, None]
    out[:, :, 2] = h[:, :, 2] / scale[:, None]  # z de la mano ya es relativa a su muñeca
    return np.where(mask[:, None, None], out, 0.0).reshape(-1, 63)


def frame_features(take: Take) -> np.ndarray:
    """Rasgos f1 por cuadro, (F, 381) en float64."""
    f = take.frames
    center, scale = body_frame(take.pose)
    out = np.zeros((f, FEATURES))
    has_pose = (np.abs(take.pose[:, 11]).sum(axis=1) + np.abs(take.pose[:, 12]).sum(axis=1)) > 0
    pose = (take.pose[:, :UPPER_POSE] * _SCALE_XYZ - center[:, None, :]) / scale[:, None, None]
    out[:, POSE] = np.where(has_pose[:, None], pose.reshape(f, -1), 0.0)
    out[:, LEFT_BODY] = _hand_body(take.left_hand, take.mask_left, center, scale)
    out[:, RIGHT_BODY] = _hand_body(take.right_hand, take.mask_right, center, scale)
    out[:, LEFT_LOCAL] = _hand_local(take.left_hand, take.mask_left)
    out[:, RIGHT_LOCAL] = _hand_local(take.right_hand, take.mask_right)
    out[:, BLEND] = np.where(take.mask_face[:, None], take.blendshapes, 0.0)
    out[:, MASK_LEFT] = take.mask_left
    out[:, MASK_RIGHT] = take.mask_right
    return out


def resample(feats: np.ndarray, timestamps_ms: np.ndarray, n: int = FRAMES) -> np.ndarray:
    """Interpolación lineal en el tiempo a `n` cuadros igualmente espaciados."""
    f = feats.shape[0]
    if f == 0:
        return np.zeros((n, feats.shape[1]))
    t0, t1 = float(timestamps_ms[0]), float(timestamps_ms[-1])
    if f == 1 or t1 <= t0:
        return np.repeat(feats[0:1], n, axis=0)
    out = np.empty((n, feats.shape[1]))
    for k in range(n):
        t = t0 + (t1 - t0) * k / (n - 1)
        i = int(np.searchsorted(timestamps_ms, t, side="right")) - 1
        i = min(max(i, 0), f - 2)
        span = timestamps_ms[i + 1] - timestamps_ms[i]
        w = (t - timestamps_ms[i]) / span if span > 0 else 0.0
        w = min(max(w, 0.0), 1.0)
        out[k] = feats[i] * (1 - w) + feats[i + 1] * w
    return out


def features_f1(take: Take) -> np.ndarray:
    """Entrada del modelo: (64, 381) float32."""
    return resample(frame_features(take), take.timestamps_ms).astype(np.float32)
