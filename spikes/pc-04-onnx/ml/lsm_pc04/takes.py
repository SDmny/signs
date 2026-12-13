"""Lectura y escritura de tomas `.lsm.json.gz` (AD-05) con numpy.

Es el mismo formato que el codec de PC-03 (TypeScript): int16 × 0.0001, uint8 / 255,
máscaras en bitset, todo en base64 y comprimido con gzip. La escritura solo se usa
para generar tomas sintéticas de prueba.
"""

from __future__ import annotations

import base64
import gzip
import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

SCALE = 0.0001
POINTS = {"pose": 33, "face": 478, "left_hand": 21, "right_hand": 21}
BLENDSHAPES = 52


@dataclass
class Take:
    """Toma decodificada. Coordenadas de imagen (0 a 1) como las da MediaPipe."""

    timestamps_ms: np.ndarray  # (F,) float64
    pose: np.ndarray  # (F, 33, 3)
    pose_visibility: np.ndarray  # (F, 33)
    left_hand: np.ndarray  # (F, 21, 3)
    right_hand: np.ndarray  # (F, 21, 3)
    blendshapes: np.ndarray  # (F, 52)
    mask_face: np.ndarray  # (F,) bool
    mask_left: np.ndarray  # (F,) bool
    mask_right: np.ndarray  # (F,) bool
    entry_id: str = ""
    extractor: str = ""
    sample_id: str = ""
    segments: list[dict] = field(default_factory=list)

    @property
    def frames(self) -> int:
        return int(self.timestamps_ms.shape[0])

    def slice(self, start: int, end: int) -> Take:
        """Cuadros [start, end] inclusive, como `entry.segments` del esquema."""
        s = slice(start, end + 1)
        return Take(
            self.timestamps_ms[s],
            self.pose[s],
            self.pose_visibility[s],
            self.left_hand[s],
            self.right_hand[s],
            self.blendshapes[s],
            self.mask_face[s],
            self.mask_left[s],
            self.mask_right[s],
            self.entry_id,
            self.extractor,
            self.sample_id,
            [],
        )

    def active(self) -> Take:
        """Solo el tramo de la seña si la toma trae `entry.segments`; si no, la toma completa."""
        if not self.segments:
            return self
        seg = self.segments[0]
        return self.slice(int(seg["start_frame"]), int(seg["end_frame"]))


def _b64(text: str) -> bytes:
    return base64.b64decode(text, validate=True)


def _int16(text: str) -> np.ndarray:
    return np.frombuffer(_b64(text), dtype="<i2").astype(np.float64) * SCALE


def _uint8(text: str) -> np.ndarray:
    return np.frombuffer(_b64(text), dtype=np.uint8).astype(np.float64) / 255


def _bitset(text: str, count: int) -> np.ndarray:
    raw = np.frombuffer(_b64(text), dtype=np.uint8)
    bits = np.unpackbits(raw, bitorder="little")
    return bits[:count].astype(bool)


def decode(doc: dict) -> Take:
    if doc.get("schema") != "lsm-studio/sample":
        raise ValueError(f"schema inesperado: {doc.get('schema')}")
    if not str(doc.get("schema_version", "")).startswith("1."):
        raise ValueError(f"schema_version no soportada: {doc.get('schema_version')}")
    f = int(doc["capture"]["frame_count"])
    lm = doc["landmarks"]
    ts = np.frombuffer(_b64(doc["capture"]["timestamps_ms"]), dtype="<u4").astype(np.float64)
    take = Take(
        timestamps_ms=ts,
        pose=_int16(lm["pose"]).reshape(f, POINTS["pose"], 3),
        pose_visibility=_uint8(lm["pose_visibility"]).reshape(f, POINTS["pose"]),
        left_hand=_int16(lm["left_hand"]).reshape(f, 21, 3),
        right_hand=_int16(lm["right_hand"]).reshape(f, 21, 3),
        blendshapes=_uint8(lm["face_blendshapes"]).reshape(f, BLENDSHAPES),
        mask_face=_bitset(lm["mask"]["face"], f),
        mask_left=_bitset(lm["mask"]["left_hand"], f),
        mask_right=_bitset(lm["mask"]["right_hand"], f),
        entry_id=str(doc["entry"]["entry_id"]),
        extractor=str(doc["capture"]["extractor"]["name"]),
        sample_id=str(doc["sample_id"]),
        segments=list(doc["entry"].get("segments") or []),
    )
    if ts.shape[0] != f:
        raise ValueError("timestamps_ms no coincide con frame_count")
    return take


def read_take(path: Path) -> Take:
    return decode(json.loads(gzip.decompress(path.read_bytes())))


# ---------------------------------------------------------------- escritura (tomas sintéticas)


def _q_int16(values: np.ndarray) -> bytes:
    # Igual que Math.round de JavaScript: redondea .5 hacia arriba.
    q = np.clip(np.floor(values / SCALE + 0.5), -32768, 32767).astype("<i2")
    return q.tobytes()


def _q_uint8(values: np.ndarray) -> bytes:
    return np.clip(np.floor(values * 255 + 0.5), 0, 255).astype(np.uint8).tobytes()


def _bits(flags: np.ndarray) -> bytes:
    return np.packbits(flags.astype(np.uint8), bitorder="little").tobytes()


def _e(raw: bytes) -> str:
    return base64.b64encode(raw).decode("ascii")


def encode(take: Take, gloss: str, captured_at: str = "2026-12-09T00:00:00Z") -> dict:
    f = take.frames
    left = np.where(take.mask_left[:, None, None], take.left_hand, 0.0)
    right = np.where(take.mask_right[:, None, None], take.right_hand, 0.0)
    face = np.zeros((f, POINTS["face"], 3))
    blend = np.where(take.mask_face[:, None], take.blendshapes, 0.0)
    norm = np.zeros((f, 3), dtype="<f4")
    norm[:, 0] = (take.pose[:, 11, 0] + take.pose[:, 12, 0]) / 2
    norm[:, 1] = (take.pose[:, 11, 1] + take.pose[:, 12, 1]) / 2
    norm[:, 2] = np.hypot(take.pose[:, 11, 0] - take.pose[:, 12, 0], take.pose[:, 11, 1] - take.pose[:, 12, 1])
    entry: dict = {"entry_id": take.entry_id, "variant_id": "v1", "kind": "phrase", "gloss": gloss}
    if take.segments:
        entry["segments"] = take.segments
    return {
        "schema": "lsm-studio/sample",
        "schema_version": "1.1.0",
        "sample_id": take.sample_id,
        "provenance": "beta",
        "entry": entry,
        "signer": {
            "signer_id": "sintetico",
            "profile": "autor_beta",
            "region": "MX-BETA",
            "dominant_hand": "right",
            "consent_id": "sintetico",
        },
        "capture": {
            "captured_at": captured_at,
            "extractor": {"name": take.extractor or "sintetico", "version": "0", "fps": 24},
            "frame_count": f,
            "timestamps_ms": _e(np.round(take.timestamps_ms).astype("<u4").tobytes()),
        },
        "landmarks": {
            "encoding": {
                "coords": "int16le-base64",
                "scale": SCALE,
                "unit_values": "uint8-base64/255",
                "mask": "bitset-base64",
            },
            "pose": _e(_q_int16(take.pose)),
            "pose_world": _e(_q_int16(np.zeros_like(take.pose))),
            "pose_visibility": _e(_q_uint8(take.pose_visibility)),
            "face": _e(_q_int16(face)),
            "left_hand": _e(_q_int16(left)),
            "right_hand": _e(_q_int16(right)),
            "face_blendshapes": _e(_q_uint8(blend)),
            "mask": {
                "face": _e(_bits(take.mask_face)),
                "left_hand": _e(_bits(take.mask_left)),
                "right_hand": _e(_bits(take.mask_right)),
            },
        },
        "normalization": {"norm_version": "v1", "per_frame": _e(norm.tobytes())},
        "quality": {},
    }


def write_take(path: Path, take: Take, gloss: str) -> None:
    data = json.dumps(encode(take, gloss), separators=(",", ":")).encode("utf-8")
    # mtime=0: el mismo contenido da los mismos bytes (fixtures reproducibles).
    path.write_bytes(gzip.compress(data, mtime=0))
