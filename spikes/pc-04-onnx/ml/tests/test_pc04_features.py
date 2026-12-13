import json
from pathlib import Path

import numpy as np

from lsm_pc04.features import ASPECT, FEATURES, FRAMES, body_frame, features_f1, frame_features, resample
from lsm_pc04.synthetic import make_take
from lsm_pc04.takes import read_take

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "model-sintetico"


def test_marco_del_cuerpo_rellena_cuadros_sin_pose():
    pose = np.zeros((4, 33, 3))
    pose[:, 11] = (0.6, 0.5, 0)
    pose[:, 12] = (0.3, 0.5, 0)
    pose[0] = 0
    pose[2] = 0
    center, scale = body_frame(pose)
    assert np.allclose(scale, 0.3 * ASPECT)
    assert np.allclose(center[:, 0], 0.45 * ASPECT)
    c, s = body_frame(np.zeros((2, 33, 3)))
    assert (s == 1).all() and (c == 0).all()


def test_381_rasgos_y_mascaras():
    t = make_take("phr_urg_003", 1)
    f = frame_features(t)
    assert f.shape == (t.frames, FEATURES)
    assert (f[:, 379] == t.mask_left).all()
    assert (f[:, 380] == t.mask_right).all()
    # muñeca derecha en el origen de su marco local; nudillo medio a distancia 1
    seen = t.mask_right
    assert np.abs(f[seen, 264:267]).max() < 1e-12
    assert np.allclose(np.linalg.norm(f[seen, 264 + 27 : 264 + 30], axis=1), 1)
    assert (f[~seen, 138:201] == 0).all()


def test_remuestreo_lineal():
    out = resample(np.array([[0.0], [10.0], [20.0]]), np.array([0.0, 100.0, 300.0]), n=4)
    assert out[:, 0].tolist() == [0, 10, 15, 20]
    assert resample(np.array([[7.0]]), np.array([0.0]), n=3)[:, 0].tolist() == [7, 7, 7]
    assert resample(np.zeros((0, 2)), np.zeros(0), n=2).shape == (2, 2)
    assert resample(np.array([[1.0], [2.0]]), np.array([5.0, 5.0]), n=2)[:, 0].tolist() == [1, 1]


def test_features_f1_forma():
    x = features_f1(make_take("other", 0))
    assert x.shape == (FRAMES, FEATURES)
    assert x.dtype == np.float32


def test_fixtures_coinciden_con_parity_json():
    rows = json.loads((FIXTURES / "parity.json").read_text())["takes"]
    assert len(rows) == 10
    for row in rows:
        x = features_f1(read_take(FIXTURES / "parity" / row["file"]).active())
        assert np.abs(x[0] - np.array(row["feature_frame_0"])).max() < 1e-6
        assert np.abs(x[40] - np.array(row["feature_frame_40"])).max() < 1e-6
