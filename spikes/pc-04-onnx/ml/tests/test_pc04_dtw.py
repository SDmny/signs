import numpy as np

from lsm_pc04 import dtw


def _seq(n, fn):
    t = np.linspace(0, 1, n)[:, None]
    d = np.arange(381)[None, :]
    return fn(t, d)


def wave(t, d):
    return np.sin(2 * np.pi * t + d * 0.01)


def test_identidad():
    a = _seq(64, wave)
    path, cost = dtw.align(a, a)
    assert all(i == j for i, j in path)
    assert cost == 0
    assert dtw.layer_distances(a, a) == {"manos": 0.0, "trayectoria": 0.0, "rostro": 0.0}


def test_perdona_velocidad_no_forma():
    a = _seq(64, wave)
    slow = _seq(64, lambda t, d: wave(t**1.6, d))
    other = _seq(64, lambda t, d: np.cos(3 * np.pi * t + d * 0.02))
    assert dtw.layer_distances(a, slow)["trayectoria"] < dtw.layer_distances(a, other)["trayectoria"] / 3


def test_capa_rostro_aislada():
    a = _seq(64, wave)
    b = a.copy()
    b[:, 328:379] += 0.5
    d = dtw.layer_distances(a, b)
    assert d["manos"] == 0 and d["trayectoria"] == 0
    assert abs(d["rostro"] - 0.5) < 1e-9


def test_dba_y_umbrales():
    rng = np.random.default_rng(0)
    base = _seq(64, wave)
    seqs = [base + rng.normal(0, 0.05, base.shape) for _ in range(5)]
    tpl = dtw.dba(seqs, iterations=2)
    assert tpl.shape == base.shape
    assert np.abs(tpl - base).mean() < 0.05
    assert dtw.dba([base]) is not None
    th = dtw.thresholds_for(tpl, seqs)
    for layer in dtw.LAYERS:
        assert th[layer]["green"] < th[layer]["yellow"]
    assert dtw.grade(0.0, th["manos"]) == "verde"
    assert dtw.grade(th["manos"]["green"] + 1e-9, th["manos"]) == "amarillo"
    assert dtw.grade(10.0, th["manos"]) == "rojo"


def test_cejas_y_float16():
    a = np.zeros((64, 381))
    a[:, 327 + 3 : 327 + 6] = 0.6
    assert abs(dtw.brow_score(a, "arriba") - 0.6) < 1e-12
    assert dtw.brow_score(a, "fruncidas") == 0
    assert dtw.to_f16(a).dtype == np.dtype("<f2")
