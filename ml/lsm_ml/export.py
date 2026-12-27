"""Exporta una versión publicada de paquete para entrenar (Historia 1.6).

    python -m lsm_ml.export --paquete urgencias-primer-contacto --version 0.1.0-beta

Descarga el manifiesto y sus tomas de Supabase, verifica cada sha256 y escribe en
`datos/<paquete>/<versión>/`:

    manifest.json              el manifiesto publicado, sin cambios
    json/<toma>.json           cada toma descomprimida
    phrase/  sign/             una carpeta por tipo de entrada, porque cada tipo entrena su propio modelo:
      X.npy                    (tomas, 64, 381) float32, rasgos f1 con la normalización v1
      y.npy                    (tomas,) número de la entrada en `labels`
      particiones.json         etiquetas, tomas en orden y particiones por señante y por sesión

Una partición aparta todas las tomas de una persona (o de una sesión) para probar: si la misma persona
está en entrenamiento y prueba, la exactitud sale más alta de lo que será con gente nueva.
"""

from __future__ import annotations

import argparse
import getpass
import gzip
import hashlib
import json
import os
import shutil
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from pathlib import Path

import numpy as np

from .norm import FEATURE_VERSION, NORM_VERSION, features_f1
from .schema import validate
from .takes import HandTake, Take, read_bytes

ROOT = Path(__file__).resolve().parents[2]
ENV_FILE = ROOT / "apps" / "web" / ".env.local"
DEFAULT_OUT = ROOT / "ml" / "datos"
URL_VAR = "NEXT_PUBLIC_SUPABASE_URL"
KEY_VAR = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"


class ExportError(Exception):
    """Problema que se explica a la persona, sin rastro de Python."""


class Supabase:
    """Lo mínimo de la API de Supabase, con la cuenta de la persona: las políticas de la base deciden qué puede leer."""

    def __init__(self, url: str, key: str, email: str, password: str):
        self.url = url.rstrip("/")
        self.headers = {"apikey": key}
        body = json.dumps({"email": email, "password": password}).encode()
        try:
            session = json.loads(self._get("/auth/v1/token?grant_type=password", body))
        except urllib.error.HTTPError as e:
            raise ExportError("No se pudo iniciar sesión. Revisa el correo y la contraseña.") from e
        self.headers["Authorization"] = f"Bearer {session['access_token']}"

    def _get(self, path: str, body: bytes | None = None) -> bytes:
        headers = {**self.headers, "Content-Type": "application/json"}
        request = urllib.request.Request(self.url + path, data=body, headers=headers)
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read()

    def published(self, slug: str, version: str) -> tuple[str, str]:
        """Ruta y sha256 del manifiesto, según la base."""
        query = urllib.parse.urlencode(
            {"select": "manifest_path,manifest_sha256,packages!inner(slug)", "packages.slug": f"eq.{slug}", "version": f"eq.{version}"}
        )
        rows = json.loads(self._get(f"/rest/v1/package_versions?{query}"))
        if not rows:
            raise ExportError(f"No hay una versión {version} publicada de {slug}, o tu cuenta no puede verla.")
        return rows[0]["manifest_path"], rows[0]["manifest_sha256"]

    def file(self, path: str) -> bytes:
        try:
            return self._get(f"/storage/v1/object/authenticated/{urllib.parse.quote(path)}")
        except urllib.error.HTTPError as e:
            raise ExportError(f"No se pudo descargar {path} (error {e.code}).") from e


def _check_hash(data: bytes, expected: str, what: str) -> None:
    if hashlib.sha256(data).hexdigest() != expected:
        raise ExportError(f"{what}: el archivo no coincide con su sha256. No se exportó nada.")


def load_manifest(data: bytes, slug: str, version: str) -> dict:
    manifest = json.loads(data)
    validate("package", manifest)
    if (manifest["package"]["slug"], manifest["package"]["version"]) != (slug, version):
        raise ExportError("El manifiesto es de otro paquete o de otra versión.")
    if manifest["norm_version"] != NORM_VERSION:
        raise ExportError(f"El paquete usa la normalización {manifest['norm_version']} y este código la {NORM_VERSION}.")
    return manifest


def read_sample(sample: dict, data: bytes) -> Take:
    """Verifica una toma contra su renglón del manifiesto y la decodifica."""
    name = f"Toma {sample['sample_id']}"
    _check_hash(data, sample["sha256"], name)
    take = read_bytes(data)
    if (take.sample_id, take.entry_id) != (sample["sample_id"], sample["entry_id"]):
        raise ExportError(f"{name}: el archivo dice que es la toma {take.sample_id} de {take.entry_id}.")
    if isinstance(take, HandTake):
        raise ExportError(f"{name}: las tomas de letras y números se exportan a partir de la Historia 1.12.")
    return take


def folds(groups: list[str]) -> list[dict]:
    """Una partición por grupo: sus tomas quedan en `test` y todas las demás en `train` (índices de X)."""
    return [
        {
            "group": group,
            "test": [i for i, g in enumerate(groups) if g == group],
            "train": [i for i, g in enumerate(groups) if g != group],
        }
        for group in sorted(set(groups))
    ]


def _write_json(path: Path, doc: dict) -> None:
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_arrays(out: Path, samples: list[dict], features: list[np.ndarray]) -> None:
    out.mkdir()
    labels = sorted({s["entry_id"] for s in samples})
    np.save(out / "X.npy", np.stack(features))
    np.save(out / "y.npy", np.array([labels.index(s["entry_id"]) for s in samples], dtype=np.int64))
    _write_json(
        out / "particiones.json",
        {
            "norm_version": NORM_VERSION,
            "feature_version": FEATURE_VERSION,
            "labels": labels,
            "sample_ids": [s["sample_id"] for s in samples],
            "by_signer": folds([s["signer_id"] for s in samples]),
            "by_session": folds([s["session_id"] for s in samples]),
        },
    )


def export_package(source: Supabase, slug: str, version: str, out: Path, log: Callable[[str], None] = print) -> Path:
    """Deja la versión en `out/slug/version`, o nada si algo falla."""
    target = out / slug / version
    if target.exists():
        raise ExportError(f"Ya existe {target}. Una versión publicada no cambia; si quieres repetir la exportación, borra esa carpeta.")
    path, sha256 = source.published(slug, version)
    raw = source.file(path)
    _check_hash(raw, sha256, "Manifiesto")
    manifest = load_manifest(raw, slug, version)

    target.parent.mkdir(parents=True, exist_ok=True)
    # Se escribe aparte y se renombra al final: así nunca queda una exportación a medias con el nombre bueno.
    work = Path(tempfile.mkdtemp(prefix=".exportando-", dir=target.parent))
    try:
        (work / "json").mkdir()
        (work / "manifest.json").write_bytes(raw)
        by_kind: dict[str, tuple[list[dict], list[np.ndarray]]] = {}
        for n, sample in enumerate(manifest["samples"], start=1):
            data = source.file(sample["path"])
            take = read_sample(sample, data)
            # Si el servidor ya lo descomprimió no hubiera pasado el sha256: siempre es gzip.
            (work / "json" / f"{take.sample_id}.json").write_bytes(gzip.decompress(data))
            samples, features = by_kind.setdefault(sample["kind"], ([], []))
            samples.append(sample)
            features.append(features_f1(take))
            log(f"{n} de {len(manifest['samples'])}: {sample['entry_id']} {sample['sample_id']} verificada")
        for kind, (samples, features) in by_kind.items():
            write_arrays(work / kind, samples, features)
        work.rename(target)
    except BaseException:
        shutil.rmtree(work, ignore_errors=True)
        raise
    return target


def read_env(path: Path) -> dict[str, str]:
    """Variables de `.env.local`, para no pedir otra vez lo que la app ya tiene."""
    if not path.exists():
        return {}
    pairs = (line.split("=", 1) for line in path.read_text(encoding="utf-8").splitlines() if "=" in line and not line.lstrip().startswith("#"))
    return {name.strip(): value.strip().strip("\"'") for name, value in pairs}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m lsm_ml.export", description="Descarga una versión publicada, la verifica y la convierte a NumPy.")
    parser.add_argument("--paquete", required=True, help="por ejemplo urgencias-primer-contacto")
    parser.add_argument("--version", required=True, help="por ejemplo 0.1.0-beta")
    parser.add_argument("--salida", type=Path, default=DEFAULT_OUT, help="carpeta de salida (ml/datos)")
    parser.add_argument("--correo", help="tu cuenta del Studio; si falta, se pregunta")
    args = parser.parse_args(argv)

    env = {**read_env(ENV_FILE), **os.environ}
    try:
        if not env.get(URL_VAR) or not env.get(KEY_VAR):
            raise ExportError(f"Faltan {URL_VAR} y {KEY_VAR}: ponlas en apps/web/.env.local (README).")
        email = args.correo or input("Correo: ")
        # La contraseña no va como argumento: quedaría en el historial de la terminal.
        password = env.get("LSM_PASSWORD") or getpass.getpass("Contraseña: ")
        source = Supabase(env[URL_VAR], env[KEY_VAR], email, password)
        target = export_package(source, args.paquete, args.version, args.salida)
    except (ExportError, ValueError) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1
    except urllib.error.URLError as e:
        print(f"Error: no hubo conexión con Supabase ({e.reason}).", file=sys.stderr)
        return 1
    print(f"Listo: {target}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
