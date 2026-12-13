import numpy as np

from lsm_pc04.augment import augmented, drop_hand, jitter_segment, simulate_live, spatial
from lsm_pc04.synthetic import make_take


def test_simula_10_fps_y_rostro_cada_3():
    t = make_take("phr_urg_001", 0)
    live = simulate_live(t)
    dur = (t.timestamps_ms[-1] - t.timestamps_ms[0]) / 1000
    assert abs(live.frames / dur - 10) < 1.5
    assert (live.blendshapes[1] == live.blendshapes[0]).all()
    assert (live.blendshapes[2] == live.blendshapes[0]).all()
    one = t.slice(0, 0)
    assert simulate_live(one).frames == 1


def test_aumentos_conservan_formas():
    rng = np.random.default_rng(1)
    t = make_take("phr_urg_003", 2)
    s = spatial(t, rng)
    assert s.pose.shape == t.pose.shape
    assert (s.left_hand[~t.mask_left] == 0).all()
    j = jitter_segment(t, rng)
    assert 2 <= j.frames <= t.frames
    t.segments = []
    assert jitter_segment(t, rng) is t
    d = drop_hand(t, np.random.default_rng(5), p=1.0)
    assert d.mask_left.sum() + d.mask_right.sum() <= t.mask_left.sum() + t.mask_right.sum()
    assert drop_hand(t, rng, p=0.0) is t
    assert augmented(make_take("other", 1), rng).frames >= 2
