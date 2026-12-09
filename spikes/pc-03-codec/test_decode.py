"""Pruebas del lector de Python de PC-03 (pytest)."""

import base64
import copy
import gzip
import json

import pytest

import decode


def test_golden_parity_with_typescript():
    take, sha256 = decode.read_take_file(decode.GOLDEN_FILE)
    expected = json.loads(decode.EXPECTED_FILE.read_text(encoding="utf-8"))
    assert decode.compare(take, sha256, expected) <= decode.TOLERANCE


def test_main_prints_parity(capsys):
    assert decode.main(["decode.py"]) == 0
    assert "Paridad TypeScript-Python: sí" in capsys.readouterr().out


def test_unpackers():
    assert decode.unpack_int16(base64.b64encode(b"\x01\x00\xff\xff").decode()) == pytest.approx([0.0001, -0.0001])
    assert decode.unpack_uint8_unit(base64.b64encode(bytes([0, 255])).decode()) == [0, 1]
    assert decode.unpack_uint32(base64.b64encode(b"\x21\x00\x00\x00").decode()) == [33]
    assert decode.unpack_float32(base64.b64encode(b"\x00\x00\x00\x3f").decode()) == [0.5]
    assert decode.unpack_bitset(base64.b64encode(bytes([0b101])).decode(), 3) == [True, False, True]


def _golden_doc():
    return json.loads(gzip.decompress(decode.GOLDEN_FILE.read_bytes()))


def test_rejects_foreign_schema_and_short_arrays():
    doc = _golden_doc()
    with pytest.raises(ValueError, match="schema inesperado"):
        decode.decode_take({**doc, "schema": "otra"})
    with pytest.raises(ValueError, match="no soportada"):
        decode.decode_take({**doc, "schema_version": "2.0.0"})
    short = copy.deepcopy(doc)
    short["landmarks"]["face"] = base64.b64encode(bytes(4)).decode()
    with pytest.raises(ValueError, match="face: 2 valores"):
        decode.decode_take(short)


def test_compare_detects_differences():
    take, sha256 = decode.read_take_file(decode.GOLDEN_FILE)
    expected = json.loads(decode.EXPECTED_FILE.read_text(encoding="utf-8"))
    with pytest.raises(AssertionError, match="sha256"):
        decode.compare(take, "0" * 64, expected)
    changed = copy.deepcopy(take)
    changed["face"][0] += 0.001
    with pytest.raises(AssertionError, match="diferencia máxima"):
        decode.compare(changed, sha256, expected)
