"""Contrato TypeScript ⇄ Python (INV-9) sobre `fixtures/golden/`. El mismo que `packages/norm/src/contract.test.ts`."""

import hashlib
import json
from pathlib import Path

import numpy as np
import pytest

from lsm_ml.norm import FEATURES, features_f1, frame_features, hand_local
from lsm_ml.takes import HandTake, Take, read_take

GOLDEN = Path(__file__).resolve().parents[2] / "fixtures" / "golden"
TOL = 1e-5
EXPECTED = json.loads((GOLDEN / "expected.json").read_text(encoding="utf-8"))


def _load(name: str):
    path = GOLDEN / name
    assert hashlib.sha256(path.read_bytes()).hexdigest() == EXPECTED["files"][name]["sha256"], (
        f"{name} cambió (¿finales de línea? revisa .gitattributes)"
    )
    return read_take(path)


def test_frase_dorada():
    take = _load("phrase-0001.lsm.json.gz")
    assert isinstance(take, Take)
    assert (take.device.width, take.device.height) == (1280, 720)
    frames = frame_features(take)
    assert frames.shape == (take.frames, FEATURES)
    for row, want in EXPECTED["phrase"]["frame_features"].items():
        np.testing.assert_allclose(frames[int(row)], want, atol=TOL, rtol=0, err_msg=f"cuadro {row}")
    mi = EXPECTED["phrase"]["model_input"]
    x = features_f1(take, mi["start"], mi["end"])
    assert x.shape == (64, FEATURES) and x.dtype == np.float32
    for row, want in mi["rows"].items():
        np.testing.assert_allclose(x[int(row)], want, atol=TOL, rtol=0, err_msg=f"entrada {row}")


def test_mano_dorada():
    take = _load("hand-0001.lsm.json.gz")
    assert isinstance(take, HandTake)
    local = hand_local(take.hand, take.mask, EXPECTED["hand"]["aspect"])
    for row, want in EXPECTED["hand"]["hand_local"].items():
        np.testing.assert_allclose(local[int(row)], want, atol=TOL, rtol=0, err_msg=f"mano {row}")


@pytest.mark.parametrize("name", ["phrase-0001.lsm.json.gz", "hand-0001.lsm.json.gz"])
def test_tomas_doradas_cumplen_el_esquema(name):
    _load(name)  # read_take valida el esquema
