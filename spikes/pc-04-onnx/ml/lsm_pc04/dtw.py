"""Retroalimentación por plantillas (AD-08), idéntica a `web/src/dtw.ts`.

DTW (dynamic time warping) alinea dos secuencias que tienen la misma forma pero distinta
velocidad: busca qué cuadro del intento corresponde a qué cuadro de la plantilla.
Se alinea una sola vez con manos y trayectoria, y sobre ese camino se mide la distancia
de cada capa por separado, para poder decir qué parte falló.
"""

from __future__ import annotations

import numpy as np

from .features import BLEND, FRAMES

BAND = 16  # ventana de Sakoe-Chiba: un cuadro solo se compara con ±16 de su posición
ALIGN = slice(0, 327)  # pose + manos (cuerpo y local)
LAYERS: dict[str, slice] = {
    "manos": slice(201, 327),  # configuración: manos en marco local
    "trayectoria": slice(0, 201),  # pose y manos en marco del cuerpo
    "rostro": slice(328, 379),  # blendshapes sin `_neutral`
}
# Índices de MediaPipe dentro de los 52 blendshapes.
BROWS = {
    "arriba": (3, 4, 5),  # browInnerUp, browOuterUpLeft, browOuterUpRight
    "fruncidas": (1, 2),  # browDownLeft, browDownRight
}
BROW_MESSAGES = {
    "arriba": "Sube las cejas: es una pregunta de sí o no.",
    "fruncidas": "Frunce las cejas: es una pregunta qu (qué, cómo, dónde).",
}


def cost_matrix(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    d = a[:, None, ALIGN] - b[None, :, ALIGN]
    return np.sqrt((d * d).sum(axis=2))


def align(a: np.ndarray, b: np.ndarray, band: int = BAND) -> tuple[list[tuple[int, int]], float]:
    """Camino de DTW entre `a` (plantilla) y `b` (intento) y su costo medio por paso."""
    n, m = a.shape[0], b.shape[0]
    c = cost_matrix(a, b)
    acc = np.full((n + 1, m + 1), np.inf)
    acc[0, 0] = 0.0
    for i in range(1, n + 1):
        lo, hi = max(1, i - band), min(m, i + band)
        for j in range(lo, hi + 1):
            best = min(acc[i - 1, j - 1], acc[i - 1, j], acc[i, j - 1])
            acc[i, j] = c[i - 1, j - 1] + best
    # Camino de regreso; en empate gana la diagonal, luego arriba, luego izquierda.
    i, j = n, m
    path = [(i - 1, j - 1)]
    while i > 1 or j > 1:
        diag, up, left = acc[i - 1, j - 1], acc[i - 1, j], acc[i, j - 1]
        if diag <= up and diag <= left:
            i, j = i - 1, j - 1
        elif up <= left:
            i -= 1
        else:
            j -= 1
        path.append((i - 1, j - 1))
    path.reverse()
    return path, float(acc[n, m] / len(path))


def layer_distances(template: np.ndarray, attempt: np.ndarray) -> dict[str, float]:
    """Distancia por capa (raíz del error cuadrático medio) sobre el camino de DTW."""
    path, _ = align(template, attempt)
    ti = np.array([p[0] for p in path])
    aj = np.array([p[1] for p in path])
    out = {}
    for name, sl in LAYERS.items():
        d = template[ti, sl] - attempt[aj, sl]
        out[name] = float(np.sqrt((d * d).mean(axis=1)).mean())
    return out


def brow_score(seq: np.ndarray, kind: str) -> float:
    cols = [BLEND.start + k for k in BROWS[kind]]
    return float(seq[:, cols].mean())


def dba(seqs: list[np.ndarray], iterations: int = 5) -> np.ndarray:
    """Promedio de secuencias alineadas con DTW (DTW Barycenter Averaging)."""
    n = len(seqs)
    if n == 1:
        return seqs[0].astype(np.float64)
    costs = np.zeros((n, n))
    for i in range(n):
        for j in range(i + 1, n):
            costs[i, j] = costs[j, i] = align(seqs[i], seqs[j])[1]
    avg = seqs[int(costs.sum(axis=1).argmin())].astype(np.float64).copy()
    for _ in range(iterations):
        sums = np.zeros_like(avg)
        counts = np.zeros(avg.shape[0])
        for s in seqs:
            for i, j in align(avg, s)[0]:
                sums[i] += s[j]
                counts[i] += 1
        avg = sums / np.maximum(counts, 1)[:, None]
    return avg


def thresholds_for(template: np.ndarray, seqs: list[np.ndarray]) -> dict[str, dict[str, float]]:
    """Verde hasta media + 1 desviación de las tomas de entrenamiento; amarillo hasta media + 2.5."""
    dists = [layer_distances(template, s) for s in seqs]
    out = {}
    for name in LAYERS:
        v = np.array([d[name] for d in dists])
        mu, sd = float(v.mean()), float(v.std())
        sd = max(sd, 0.05 * mu, 1e-3)
        out[name] = {"mean": mu, "std": sd, "green": mu + sd, "yellow": mu + 2.5 * sd}
    return out


def grade(dist: float, th: dict[str, float]) -> str:
    if dist <= th["green"]:
        return "verde"
    if dist <= th["yellow"]:
        return "amarillo"
    return "rojo"


def to_f16(template: np.ndarray) -> np.ndarray:
    assert template.shape[0] == FRAMES
    return template.astype("<f2")
