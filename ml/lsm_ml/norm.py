"""Normalización v1 y rasgos f1 (AD-06), idénticos a `packages/norm` (TypeScript).

Por cuadro, 381 valores:

| Rango   | Qué                                                     | Cuántos |
|---------|---------------------------------------------------------|---------|
| 0-74    | pose de cintura arriba (puntos 0-24) en marco del cuerpo | 75      |
| 75-137  | mano izquierda en marco del cuerpo                      | 63      |
| 138-200 | mano derecha en marco del cuerpo                        | 63      |
| 201-263 | mano izquierda en marco local (muñeca)                  | 63      |
| 264-326 | mano derecha en marco local                             | 63      |
| 327-378 | 52 blendshapes del rostro                               | 52      |
| 379-380 | máscaras de mano izquierda y derecha (1 = vista)        | 2       |

Marco del cuerpo: origen en el punto medio de los hombros, escala = ancho de hombros.
Marco local de la mano: origen en la muñeca, escala = muñeca a nudillo del dedo medio.
Antes de todo, x y z se multiplican por ancho/alto de la imagen (`capture.device`),
para que una unidad mida lo mismo en horizontal y en vertical (PC-04, hallazgo 4).
"""

from __future__ import annotations

import numpy as np

from .takes import Take

NORM_VERSION = "v1"
FEATURE_VERSION = "f1"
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


def _xyz(aspect: float) -> np.ndarray:
    return np.array([aspect, 1.0, aspect])


def body_frame(pose: np.ndarray, aspect: float) -> tuple[np.ndarray, np.ndarray]:
    """Centro (F, 3) y escala (F,) por cuadro. Cuadros sin pose toman el último válido."""
    p = pose * _xyz(aspect)
    left, right = p[:, 11], p[:, 12]
    center = (left + right) / 2
    scale = np.hypot(left[:, 0] - right[:, 0], left[:, 1] - right[:, 1])
    valid = scale > EPS
    f = pose.shape[0]
    if not valid.any():
        return np.zeros((f, 3)), np.ones(f)
    idx = np.maximum.accumulate(np.where(valid, np.arange(f), -1))
    idx[idx < 0] = int(np.argmax(valid))
    return center[idx], scale[idx]


def hand_local(hand: np.ndarray, mask: np.ndarray, aspect: float) -> np.ndarray:
    """(F, 63): mano con origen en la muñeca y escala muñeca → nudillo del dedo medio."""
    h = hand * _xyz(aspect)
    ref = np.linalg.norm(h[:, 9] - h[:, 0], axis=1)
    ok = mask & (ref > EPS)
    out = (h - h[:, 0:1]) / np.where(ok, ref, 1.0)[:, None, None]
    return np.where(ok[:, None, None], out, 0.0).reshape(-1, 63)


def _hand_body(hand: np.ndarray, mask: np.ndarray, center: np.ndarray, scale: np.ndarray, aspect: float) -> np.ndarray:
    h = hand * _xyz(aspect)
    out = np.empty_like(h)
    out[:, :, 0:2] = (h[:, :, 0:2] - center[:, None, 0:2]) / scale[:, None, None]
    out[:, :, 2] = h[:, :, 2] / scale[:, None]  # z de la mano ya es relativa a su muñeca
    return np.where(mask[:, None, None], out, 0.0).reshape(-1, 63)


def frame_features(take: Take, start: int = 0, end: int | None = None) -> np.ndarray:
    """Rasgos f1 de los cuadros [start, end] (inclusive), (F, 381) en float64."""
    end = take.frames - 1 if end is None else end
    s = slice(start, end + 1)
    pose, left, right = take.pose[s], take.left_hand[s], take.right_hand[s]
    m_left, m_right, m_face = take.mask_left[s], take.mask_right[s], take.mask_face[s]
    aspect = take.device.aspect
    f = pose.shape[0]
    center, scale = body_frame(pose, aspect)
    out = np.zeros((f, FEATURES))
    has_pose = (np.abs(pose[:, 11]).sum(axis=1) + np.abs(pose[:, 12]).sum(axis=1)) > 0
    upper = (pose[:, :UPPER_POSE] * _xyz(aspect) - center[:, None, :]) / scale[:, None, None]
    out[:, POSE] = np.where(has_pose[:, None], upper.reshape(f, -1), 0.0)
    out[:, LEFT_BODY] = _hand_body(left, m_left, center, scale, aspect)
    out[:, RIGHT_BODY] = _hand_body(right, m_right, center, scale, aspect)
    out[:, LEFT_LOCAL] = hand_local(left, m_left, aspect)
    out[:, RIGHT_LOCAL] = hand_local(right, m_right, aspect)
    out[:, BLEND] = np.where(m_face[:, None], take.blendshapes[s], 0.0)
    out[:, MASK_LEFT] = m_left
    out[:, MASK_RIGHT] = m_right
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
        i = min(max(int(np.searchsorted(timestamps_ms, t, side="right")) - 1, 0), f - 2)
        span = timestamps_ms[i + 1] - timestamps_ms[i]
        w = min(max((t - timestamps_ms[i]) / span, 0.0), 1.0) if span > 0 else 0.0
        out[k] = feats[i] * (1 - w) + feats[i + 1] * w
    return out


def features_f1(take: Take, start: int = 0, end: int | None = None) -> np.ndarray:
    """Entrada del modelo de frases: (64, 381) float32."""
    end = take.frames - 1 if end is None else end
    return resample(frame_features(take, start, end), take.timestamps_ms[start : end + 1]).astype(np.float32)
