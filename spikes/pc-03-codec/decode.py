"""PC-03 · Lector de tomas .lsm.json.gz en Python, solo con la biblioteca estándar.

Comprueba la paridad con TypeScript (INV-9): decodifica la toma dorada y la compara
con la salida esperada que generó el codec de TypeScript, con tolerancia 1e-5.

Uso: python -I spikes/pc-03-codec/decode.py [ruta.lsm.json.gz] [expected.json]
"""

from __future__ import annotations

import base64
import gzip
import hashlib
import json
import struct
import sys
from pathlib import Path

SCALE = 0.0001
TOLERANCE = 1e-5
POINTS = {"pose": 33, "face": 478, "left_hand": 21, "right_hand": 21}
BLENDSHAPES = 52

HERE = Path(__file__).resolve().parent
GOLDEN_FILE = HERE / "golden" / "pc03-golden-0001.lsm.json.gz"
EXPECTED_FILE = HERE / "golden" / "expected.json"


def _b64(text: str) -> bytes:
    return base64.b64decode(text, validate=True)


def unpack_int16(text: str) -> list[float]:
    raw = _b64(text)
    return [v * SCALE for v in struct.unpack(f"<{len(raw) // 2}h", raw)]


def unpack_uint8_unit(text: str) -> list[float]:
    return [v / 255 for v in _b64(text)]


def unpack_uint32(text: str) -> list[int]:
    raw = _b64(text)
    return list(struct.unpack(f"<{len(raw) // 4}I", raw))


def unpack_float32(text: str) -> list[float]:
    raw = _b64(text)
    return list(struct.unpack(f"<{len(raw) // 4}f", raw))


def unpack_bitset(text: str, count: int) -> list[bool]:
    raw = _b64(text)
    return [bool(raw[i >> 3] & (1 << (i & 7))) for i in range(count)]


def decode_take(doc: dict) -> dict:
    """Objeto JSON de la toma → arreglos de números, con los mismos nombres que expected.json."""
    if doc.get("schema") != "lsm-studio/sample":
        raise ValueError(f"schema inesperado: {doc.get('schema')}")
    if not str(doc.get("schema_version", "")).startswith("1."):
        raise ValueError(f"schema_version no soportada: {doc.get('schema_version')}")
    frames = doc["capture"]["frame_count"]
    lm = doc["landmarks"]
    take = {
        "frame_count": frames,
        "timestamps_ms": unpack_uint32(doc["capture"]["timestamps_ms"]),
        "pose": unpack_int16(lm["pose"]),
        "pose_world": unpack_int16(lm["pose_world"]),
        "pose_visibility": unpack_uint8_unit(lm["pose_visibility"]),
        "face": unpack_int16(lm["face"]),
        "face_blendshapes": unpack_uint8_unit(lm["face_blendshapes"]),
        "left_hand": unpack_int16(lm["left_hand"]),
        "right_hand": unpack_int16(lm["right_hand"]),
        "mask": {name: unpack_bitset(lm["mask"][name], frames) for name in ("face", "left_hand", "right_hand")},
        "normalization_per_frame": unpack_float32(doc["normalization"]["per_frame"]),
    }
    sizes = {
        "timestamps_ms": frames,
        "pose": frames * POINTS["pose"] * 3,
        "pose_world": frames * POINTS["pose"] * 3,
        "pose_visibility": frames * POINTS["pose"],
        "face": frames * POINTS["face"] * 3,
        "face_blendshapes": frames * BLENDSHAPES,
        "left_hand": frames * POINTS["left_hand"] * 3,
        "right_hand": frames * POINTS["right_hand"] * 3,
        "normalization_per_frame": frames * 3,
    }
    for name, want in sizes.items():
        if len(take[name]) != want:
            raise ValueError(f"{name}: {len(take[name])} valores, se esperaban {want}")
    return take


def read_take_file(path: Path) -> tuple[dict, str]:
    data = path.read_bytes()
    doc = json.loads(gzip.decompress(data))
    return decode_take(doc), hashlib.sha256(data).hexdigest()


PER_FRAME = {
    "pose": POINTS["pose"] * 3,
    "pose_world": POINTS["pose"] * 3,
    "pose_visibility": POINTS["pose"],
    "face": POINTS["face"] * 3,
    "face_blendshapes": BLENDSHAPES,
    "left_hand": POINTS["left_hand"] * 3,
    "right_hand": POINTS["right_hand"] * 3,
    "normalization_per_frame": 3,
}


def compare(take: dict, sha256: str, expected: dict) -> float:
    """Devuelve la diferencia máxima frente a la salida esperada; lanza error si algo no coincide."""
    if sha256 != expected["file_sha256"]:
        raise AssertionError("el sha256 del archivo no coincide con la toma dorada")
    if take["frame_count"] != expected["frame_count"]:
        raise AssertionError("frame_count distinto")
    if take["timestamps_ms"] != expected["timestamps_ms"]:
        raise AssertionError("timestamps_ms distintos")
    if take["mask"] != expected["mask"]:
        raise AssertionError("máscaras distintas")
    worst = 0.0
    for name, per_frame in PER_FRAME.items():
        values = take[name]
        want = expected[name]
        if len(values) != want["length"]:
            raise AssertionError(f"{name}: longitud distinta")
        for frame, wanted in want["frames"].items():
            got = values[int(frame) * per_frame : (int(frame) + 1) * per_frame]
            for a, b in zip(got, wanted, strict=True):
                worst = max(worst, abs(a - b))
        # La suma detecta diferencias en cuadros que no se copiaron completos.
        sum_diff = abs(sum(values) - want["sum"])
        if sum_diff > TOLERANCE * len(values):
            raise AssertionError(f"{name}: la suma difiere en {sum_diff}")
    if worst > TOLERANCE:
        raise AssertionError(f"diferencia máxima {worst} mayor a {TOLERANCE}")
    return worst


def main(argv: list[str]) -> int:
    path = Path(argv[1]) if len(argv) > 1 else GOLDEN_FILE
    expected_path = Path(argv[2]) if len(argv) > 2 else EXPECTED_FILE
    take, sha256 = read_take_file(path)
    expected = json.loads(expected_path.read_text(encoding="utf-8"))
    worst = compare(take, sha256, expected)
    print(f"Archivo: {path.name} · {path.stat().st_size / 1024:.1f} KB · sha256 {sha256}")
    print(f"Cuadros: {take['frame_count']} · Python {sys.version.split()[0]}")
    print(f"Diferencia máxima frente a TypeScript: {worst:.2e} (tolerancia {TOLERANCE})")
    print("Paridad TypeScript-Python: sí")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
