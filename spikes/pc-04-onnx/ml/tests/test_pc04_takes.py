import numpy as np

from lsm_pc04.synthetic import GLOSSES, make_take
from lsm_pc04.takes import read_take, write_take


def test_escribir_y_leer_conserva_datos_y_segmentos(tmp_path):
    t = make_take("phr_urg_006", 3)
    path = tmp_path / "t.lsm.json.gz"
    write_take(path, t, GLOSSES[t.entry_id])
    r = read_take(path)
    assert r.frames == t.frames
    assert r.entry_id == "phr_urg_006"
    assert r.segments == t.segments
    assert np.abs(r.pose - t.pose).max() < 1e-4
    assert np.abs(r.blendshapes - t.blendshapes).max() <= 0.5 / 255 + 1e-9
    assert (r.mask_right == t.mask_right).all()
    # mismo contenido, mismos bytes (fixtures reproducibles)
    other = tmp_path / "u.lsm.json.gz"
    write_take(other, t, GLOSSES[t.entry_id])
    assert other.read_bytes() == path.read_bytes()


def test_active_recorta_al_segmento():
    t = make_take("phr_urg_001", 0)
    seg = t.segments[0]
    a = t.active()
    assert a.frames == seg["end_frame"] - seg["start_frame"] + 1
    t.segments = []
    assert t.active().frames == t.frames
