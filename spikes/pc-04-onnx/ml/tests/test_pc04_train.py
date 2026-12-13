import json

from lsm_pc04 import train
from lsm_pc04.synthetic import dataset


def test_entrena_exporta_y_paridad(tmp_path):
    manifest = train.run(dataset(per_class=5, seed=3), tmp_path, epochs=2, seed=1, synthetic=True, sources={})
    assert manifest["input"]["shape"] == [1, 64, 381]
    assert manifest["labels"][-1] == "other"
    assert manifest["metrics"]["parity_torch_vs_onnxruntime_python"] < 1e-4
    for name in ("model.onnx", "templates.f16.bin", "thresholds.json", "parity.json"):
        assert (tmp_path / name).exists()
    assert (tmp_path / "templates.f16.bin").stat().st_size == 3 * 64 * 381 * 2
    parity = json.loads((tmp_path / "parity.json").read_text())
    assert len(parity["takes"]) == 10
    th = json.loads((tmp_path / "thresholds.json").read_text())
    assert th["phr_urg_006"]["brows"]["kind"] == "arriba"


def test_falta_una_clase(tmp_path):
    takes = [t for t in dataset(per_class=3) if t.entry_id != "other"]
    try:
        train.run(takes, tmp_path, epochs=1, seed=1, synthetic=True, sources={})
    except SystemExit as e:
        assert "other" in str(e)
    else:
        raise AssertionError("debió fallar")


def test_split_por_clase():
    tr, va = train.split(dataset(per_class=5))
    assert len(va) == 4 and len(tr) == 16
