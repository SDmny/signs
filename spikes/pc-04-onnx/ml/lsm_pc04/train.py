"""Entrena el modelo de PC-04, lo exporta a ONNX y calcula plantillas, umbrales y datos de paridad.

Uso (desde spikes/pc-04-onnx/ml):
    python -m lsm_pc04.train --synthetic   # tomas inventadas → fixtures/model-sintetico/ (lo que usa la CI)
    python -m lsm_pc04.train               # tus tomas en data/takes/ → web/public/model/

No recibe rutas por línea de comandos: lee y escribe solo en carpetas fijas del spike.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn

from . import dtw
from .augment import augmented, simulate_live
from .features import FEATURE_VERSION, FEATURES, FRAMES, NORM_VERSION, features_f1
from .model import PhraseGRU, export_onnx, param_count
from .synthetic import GLOSSES, LABELS, dataset
from .takes import Take, read_take, write_take

PC04 = Path(__file__).resolve().parents[2]
DATA_DIR = PC04 / "data" / "takes"
REAL_OUT = PC04 / "web" / "public" / "model"
SYNTH_OUT = PC04 / "fixtures" / "model-sintetico"

PHRASES = [label for label in LABELS if label != "other"]
BROW_KIND = {"phr_urg_001": "fruncidas", "phr_urg_003": "fruncidas", "phr_urg_006": "arriba"}
PARITY_TAKES = 10


def split(takes: list[Take], val_ratio: float = 0.2) -> tuple[list[Take], list[Take]]:
    """Por clase, las últimas tomas grabadas quedan para validar (aproxima la partición por sesión)."""
    train, val = [], []
    for label in LABELS:
        group = sorted((t for t in takes if t.entry_id == label), key=lambda t: t.sample_id)
        n_val = max(1, round(len(group) * val_ratio)) if len(group) > 2 else 0
        train += group[: len(group) - n_val]
        val += group[len(group) - n_val :]
    return train, val


def live_features(take: Take, seed: int) -> np.ndarray:
    return features_f1(simulate_live(take.active(), np.random.default_rng(seed)))


def fit(train: list[Take], epochs: int, seed: int, per_take: int = 6) -> PhraseGRU:
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    base = np.stack([live_features(t, i) for i, t in enumerate(train)])
    mean = base.reshape(-1, FEATURES).mean(axis=0)
    std = np.maximum(base.reshape(-1, FEATURES).std(axis=0), 0.05)
    model = PhraseGRU(len(LABELS), mean, std)
    opt = torch.optim.Adam(model.parameters(), lr=2e-3, weight_decay=1e-4)
    loss_fn = nn.CrossEntropyLoss()
    y_all = np.array([LABELS.index(t.entry_id) for t in train])
    for epoch in range(epochs):
        xs = np.stack([features_f1(augmented(t.slice(0, t.frames - 1), rng)) for t in train for _ in range(per_take)])
        ys = np.repeat(y_all, per_take)
        order = rng.permutation(len(xs))
        model.train()
        total = 0.0
        for b in range(0, len(order), 32):
            idx = order[b : b + 32]
            opt.zero_grad()
            loss = loss_fn(model.logits(torch.from_numpy(xs[idx])), torch.from_numpy(ys[idx]))
            loss.backward()
            opt.step()
            total += float(loss) * len(idx)
        if epoch % 10 == 0 or epoch == epochs - 1:
            print(f"  época {epoch + 1:3d}/{epochs}: pérdida {total / len(order):.4f}")
    model.eval()
    return model


@torch.no_grad()
def predict(model: PhraseGRU, x: np.ndarray) -> np.ndarray:
    return model(torch.from_numpy(x[None].astype(np.float32)))[0].numpy().astype(np.float64)


def accuracy(model: PhraseGRU, takes: list[Take], live: bool) -> float:
    if not takes:
        return float("nan")
    ok = 0
    for i, t in enumerate(takes):
        x = live_features(t, 10_000 + i) if live else features_f1(t.active())
        ok += int(predict(model, x).argmax() == LABELS.index(t.entry_id))
    return ok / len(takes)


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def parity_takes(train: list[Take], val: list[Take]) -> list[Take]:
    """10 tomas repartidas entre las clases, primero de validación."""
    pool = {label: [t for t in val + train if t.entry_id == label] for label in LABELS}
    out: list[Take] = []
    k = 0
    while len(out) < PARITY_TAKES and any(pool.values()):
        label = LABELS[k % len(LABELS)]
        if pool[label]:
            out.append(pool[label].pop(0))
        k += 1
    return out


def run(takes: list[Take], out: Path, epochs: int, seed: int, synthetic: bool, sources: dict[str, Path]) -> dict:
    missing = [label for label in LABELS if not any(t.entry_id == label for t in takes)]
    if missing:
        raise SystemExit(f"Faltan tomas de: {', '.join(missing)}")
    out.mkdir(parents=True, exist_ok=True)
    train, val = split(takes)
    print(f"Tomas: {len(takes)} ({len(train)} para entrenar, {len(val)} para validar)")
    t0 = time.perf_counter()
    model = fit(train, epochs, seed)
    train_s = time.perf_counter() - t0
    metrics = {
        "split": "ultimas_tomas_por_clase",
        "train": len(train),
        "val": len(val),
        "accuracy_val_live": accuracy(model, val, live=True),
        "accuracy_val_full": accuracy(model, val, live=False),
        "accuracy_train_live": accuracy(model, train, live=True),
        "params": param_count(model),
        "train_seconds": round(train_s, 1),
    }
    print(f"Exactitud en validación (como en vivo, 10 fps): {metrics['accuracy_val_live']:.2f}")

    onnx_path = out / "model.onnx"
    export_onnx(model, str(onnx_path))

    # Plantillas y umbrales (AD-08)
    templates = []
    thresholds: dict[str, dict] = {}
    for label in PHRASES:
        seqs = [live_features(t, 20_000 + i) for i, t in enumerate(train) if t.entry_id == label]
        tpl = dtw.to_f16(dtw.dba(seqs))
        templates.append(tpl)
        tpl64 = tpl.astype(np.float64)
        kind = BROW_KIND[label]
        thresholds[label] = {
            "layers": dtw.thresholds_for(tpl64, seqs),
            "brows": {"kind": kind, "template": dtw.brow_score(tpl64, kind), "message": dtw.BROW_MESSAGES[kind]},
        }
    tpl_path = out / "templates.f16.bin"
    tpl_path.write_bytes(np.stack(templates).astype("<f2").tobytes())
    th_path = out / "thresholds.json"
    th_path.write_text(json.dumps(thresholds, indent=2, ensure_ascii=False), encoding="utf-8")

    # Paridad: rasgos sin simular el modo en vivo, para que TypeScript reproduzca lo mismo desde el archivo.
    import onnxruntime as ort

    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    pdir = out / "parity"
    if pdir.exists():
        shutil.rmtree(pdir)
    pdir.mkdir()
    rows = []
    worst_ort = 0.0
    for t in parity_takes(train, val):
        name = f"{t.sample_id}.lsm.json.gz"
        if synthetic:
            write_take(pdir / name, t, GLOSSES[t.entry_id])
            t = read_take(pdir / name)  # lo que verá TypeScript: ya cuantizado
        else:
            shutil.copyfile(sources[t.sample_id], pdir / name)
        x = features_f1(t.active())
        probs = predict(model, x)
        ort_probs = session.run(None, {"x": x[None]})[0][0]
        worst_ort = max(worst_ort, float(np.abs(ort_probs - probs).max()))
        tpl_label = t.entry_id if t.entry_id in PHRASES else PHRASES[0]
        tpl64 = templates[PHRASES.index(tpl_label)].astype(np.float64)
        rows.append(
            {
                "file": name,
                "label": t.entry_id,
                "probs": probs.tolist(),
                "template": tpl_label,
                "distances": dtw.layer_distances(tpl64, x.astype(np.float64)),
                "feature_sum": float(x.astype(np.float64).sum()),
                "feature_frame_0": x[0].astype(np.float64).tolist(),
                "feature_frame_40": x[40].astype(np.float64).tolist(),
            }
        )
    metrics["parity_torch_vs_onnxruntime_python"] = worst_ort
    print(f"Paridad PyTorch frente a ONNX Runtime (Python): {worst_ort:.2e}")
    (out / "parity.json").write_text(json.dumps({"takes": rows}, indent=1), encoding="utf-8")

    manifest = {
        "schema": "lsm-studio/model",
        "model_id": "phrases-pc04",
        "version": "0.0.1-pc04",
        "package": {"slug": "pc04-sintetico" if synthetic else "pc04-beta", "version": "0.0.0"},
        "norm_version": NORM_VERSION,
        "feature_version": FEATURE_VERSION,
        "input": {"name": "x", "shape": [1, FRAMES, FEATURES], "dtype": "float32"},
        "output": {"name": "probs"},
        "labels": LABELS,
        "glosses": GLOSSES,
        "templates_order": PHRASES,
        "accept": {"min_prob": 0.6},
        "files": {
            "onnx": {"path": "model.onnx", "sha256": sha256(onnx_path), "bytes": onnx_path.stat().st_size},
            "templates": {"path": "templates.f16.bin", "sha256": sha256(tpl_path)},
            "thresholds": {"path": "thresholds.json", "sha256": sha256(th_path)},
        },
        "metrics": metrics,
        "trained_on": {"signers": 0 if synthetic else 1, "provenance": ["sintetico" if synthetic else "beta"], "takes": len(takes)},
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Listo: {out}")
    return manifest


def load_real() -> tuple[list[Take], dict[str, Path]]:
    takes, sources = [], {}
    for path in sorted(DATA_DIR.glob("*.lsm.json.gz")):
        t = read_take(path)
        if t.entry_id in LABELS:
            takes.append(t)
            sources[t.sample_id] = path
    return takes, sources


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--synthetic", action="store_true", help="usar tomas inventadas (CI)")
    ap.add_argument("--epochs", type=int, default=40)
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()
    if args.synthetic:
        run(dataset(per_class=20), SYNTH_OUT, args.epochs, args.seed, True, {})
    else:
        takes, sources = load_real()
        if not takes:
            raise SystemExit(f"No hay tomas en {DATA_DIR}")
        run(takes, REAL_OUT, args.epochs, args.seed, False, sources)


if __name__ == "__main__":
    main()
