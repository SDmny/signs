"""Validador del esquema 1.1.0 con los mismos JSON Schema que usa `@signs/codec`.

Los esquemas viven en `packages/schema/json/` (fuente de verdad única para TypeScript y Python).
"""

from __future__ import annotations

import json
from functools import cache
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

SCHEMA_DIR = Path(__file__).resolve().parents[2] / "packages" / "schema" / "json"
NAMES = ("sample", "package", "model")


class SchemaError(ValueError):
    """El documento no cumple el esquema; `errors` trae un renglón por problema."""

    def __init__(self, name: str, errors: list[str]):
        super().__init__(f"No cumple el esquema {name} 1.1.0:\n- " + "\n- ".join(errors))
        self.errors = errors


@cache
def _validator(name: str) -> Draft202012Validator:
    if name not in NAMES:
        raise ValueError(f"esquema desconocido: {name}")
    schema = json.loads((SCHEMA_DIR / f"{name}.schema.json").read_text(encoding="utf-8"))
    return Draft202012Validator(schema, format_checker=FormatChecker())


def errors(name: str, doc: object) -> list[str]:
    """Errores con la ruta del campo, en el mismo estilo que el validador de TypeScript."""
    out = []
    for e in sorted(_validator(name).iter_errors(doc), key=lambda e: list(e.path)):
        where = "/" + "/".join(str(p) for p in e.path)
        if e.validator == "required":
            missing = e.message.split("'")[1]
            out.append(f"{where if where != '/' else '/'}: falta {missing}")
        else:
            out.append(f"{where}: {e.message}")
    return out


def validate(name: str, doc: object) -> None:
    errs = errors(name, doc)
    if errs:
        raise SchemaError(name, errs)
