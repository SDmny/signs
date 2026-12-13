"""Lectura de tomas `.lsm.json.gz` (AD-05) con numpy, igual que `@signs/codec`.

int16 × 0.0001, uint8 / 255, máscaras en bitset, todo en base64 y comprimido con gzip.
Acepta el archivo ya descomprimido (si un servidor lo mandó con Content-Encoding: gzip).
"""

from __future__ import annotations

import base64
import gzip
import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .schema import validate

SCALE = 0.0001
BLENDSHAPES = 52


@dataclass
class Device:
    width: int
    height: int

    @property
    def aspect(self) -> float:
        if self.width <= 0 or self.height <= 0:
            raise ValueError("capture.device necesita width y height positivos")
        return self.width / self.height


@dataclass
class Take:
    """Toma de frase o seña suelta (Holistic). Coordenadas de imagen (0 a 1) como las da MediaPipe."""

    timestamps_ms: np.ndarray  # (F,)
    pose: np.ndarray  # (F, 33, 3)
    pose_visibility: np.ndarray  # (F, 33)
    face: np.ndarray  # (F, 478, 3)
    left_hand: np.ndarray  # (F, 21, 3)
    right_hand: np.ndarray  # (F, 21, 3)
    blendshapes: np.ndarray  # (F, 52)
    mask_face: np.ndarray  # (F,) bool
    mask_left: np.ndarray
    mask_right: np.ndarray
    device: Device
    sample_id: str = ""
    entry_id: str = ""
    session_id: str = ""
    segments: list[dict] = field(default_factory=list)

    @property
    def frames(self) -> int:
        return int(self.timestamps_ms.shape[0])


@dataclass
class HandTake:
    """Toma de deletreo o número: solo la mano dominante (AD-12)."""

    timestamps_ms: np.ndarray
    hand: np.ndarray  # (F, 21, 3)
    mask: np.ndarray  # (F,) bool
    device: Device
    dominant_hand: str = "right"
    sample_id: str = ""
    entry_id: str = ""
    session_id: str = ""
    segments: list[dict] = field(default_factory=list)

    @property
    def frames(self) -> int:
        return int(self.timestamps_ms.shape[0])


def _b64(text: str) -> bytes:
    return base64.b64decode(text, validate=True)


def _int16(text: str, shape: tuple[int, ...]) -> np.ndarray:
    return (np.frombuffer(_b64(text), dtype="<i2").astype(np.float64) * SCALE).reshape(shape)


def _uint8(text: str, shape: tuple[int, ...]) -> np.ndarray:
    return (np.frombuffer(_b64(text), dtype=np.uint8).astype(np.float64) / 255).reshape(shape)


def _bitset(text: str, count: int) -> np.ndarray:
    bits = np.unpackbits(np.frombuffer(_b64(text), dtype=np.uint8), bitorder="little")
    return bits[:count].astype(bool)


def decode(doc: dict) -> Take | HandTake:
    """Documento ya validado → toma. `reshape` falla si un arreglo no tiene el tamaño esperado."""
    validate("sample", doc)
    cap = doc["capture"]
    f = int(cap["frame_count"])
    ts = np.frombuffer(_b64(cap["timestamps_ms"]), dtype="<u4").astype(np.float64)
    if ts.shape[0] != f:
        raise ValueError(f"timestamps_ms: {ts.shape[0]} valores, se esperaban {f}")
    lm = doc["landmarks"]
    common = {
        "device": Device(int(cap["device"]["width"]), int(cap["device"]["height"])),
        "sample_id": str(doc["sample_id"]),
        "entry_id": str(doc["entry"]["entry_id"]),
        "session_id": str(cap["session_id"]),
        "segments": list(doc["entry"].get("segments") or []),
    }
    if doc["entry"]["kind"] == "fingerspelling":
        return HandTake(
            timestamps_ms=ts,
            hand=_int16(lm["dominant_hand"], (f, 21, 3)),
            mask=_bitset(lm["mask"]["dominant_hand"], f),
            dominant_hand=str(doc["signer"]["dominant_hand"]),
            **common,
        )
    return Take(
        timestamps_ms=ts,
        pose=_int16(lm["pose"], (f, 33, 3)),
        pose_visibility=_uint8(lm["pose_visibility"], (f, 33)),
        face=_int16(lm["face"], (f, 478, 3)),
        left_hand=_int16(lm["left_hand"], (f, 21, 3)),
        right_hand=_int16(lm["right_hand"], (f, 21, 3)),
        blendshapes=_uint8(lm["face_blendshapes"], (f, BLENDSHAPES)),
        mask_face=_bitset(lm["mask"]["face"], f),
        mask_left=_bitset(lm["mask"]["left_hand"], f),
        mask_right=_bitset(lm["mask"]["right_hand"], f),
        **common,
    )


def read_bytes(data: bytes) -> Take | HandTake:
    raw = gzip.decompress(data) if data[:2] == b"\x1f\x8b" else data
    return decode(json.loads(raw))


def read_take(path: Path) -> Take | HandTake:
    return read_bytes(path.read_bytes())
