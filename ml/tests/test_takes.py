import copy
import gzip
import json
from pathlib import Path

import numpy as np
import pytest

from lsm_ml import schema
from lsm_ml.norm import body_frame, resample
from lsm_ml.takes import Device, read_bytes

GOLDEN = Path(__file__).resolve().parents[2] / "fixtures" / "golden"


def _doc(name: str) -> dict:
    return json.loads(gzip.decompress((GOLDEN / name).read_bytes()))


def test_lee_la_toma_ya_descomprimida():
    raw = (GOLDEN / "hand-0001.lsm.json.gz").read_bytes()
    assert read_bytes(gzip.decompress(raw)).sample_id == "golden-hand-0001"


def test_el_validador_pide_device_y_sesion():
    doc = _doc("phrase-0001.lsm.json.gz")
    sin_device = copy.deepcopy(doc)
    del sin_device["capture"]["device"]
    assert schema.errors("sample", sin_device) == ["/capture: falta device"]
    sin_sesion = copy.deepcopy(doc)
    del sin_sesion["capture"]["session_id"]
    with pytest.raises(schema.SchemaError, match="session_id"):
        read_bytes(json.dumps(sin_sesion).encode())


def test_deletreo_solo_con_extractor_de_mano():
    doc = _doc("hand-0001.lsm.json.gz")
    doc["capture"]["extractor"]["name"] = "mediapipe-holistic-tasks-vision"
    assert schema.errors("sample", doc)


def test_frase_sin_rostro_no_pasa():
    doc = _doc("phrase-0001.lsm.json.gz")
    del doc["landmarks"]["face"]
    assert schema.errors("sample", doc) == ["/landmarks: falta face"]


def test_timestamps_de_mas_se_detectan():
    doc = _doc("hand-0001.lsm.json.gz")
    doc["capture"]["frame_count"] = 19
    with pytest.raises(ValueError, match="timestamps_ms"):
        read_bytes(json.dumps(doc).encode())


def test_esquema_desconocido():
    with pytest.raises(ValueError, match="desconocido"):
        schema.errors("otro", {})


def test_device_invalido():
    with pytest.raises(ValueError, match="width y height"):
        _ = Device(0, 480).aspect


def test_cuerpo_sin_pose_y_remuestreo():
    center, scale = body_frame(np.zeros((2, 33, 3)), 4 / 3)
    assert scale.tolist() == [1.0, 1.0] and center.sum() == 0
    feats = np.array([[0.0], [10.0], [20.0]])
    assert resample(feats, np.array([0.0, 100.0, 200.0]), 5)[:, 0].tolist() == [0, 5, 10, 15, 20]
    assert resample(np.zeros((0, 1)), np.array([]), 3).shape == (3, 1)
    assert resample(np.array([[7.0]]), np.array([0.0]), 2)[:, 0].tolist() == [7, 7]
