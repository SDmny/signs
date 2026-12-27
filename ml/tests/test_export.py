"""Exportación de paquetes contra un Supabase falso: un servidor HTTP local con las rutas que usa `lsm_ml.export`."""

import gzip
import hashlib
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

import numpy as np
import pytest

from lsm_ml import export
from lsm_ml.norm import features_f1
from lsm_ml.takes import read_bytes

GOLDEN = Path(__file__).resolve().parents[2] / "fixtures" / "golden"
SLUG, VERSION = "urgencias-primer-contacto", "0.0.1-beta"
MANIFEST = f"packages/{SLUG}/{VERSION}.json"


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _take(sample_id: str, entry_id: str, source: str = "phrase-0001.lsm.json.gz") -> bytes:
    doc = json.loads(gzip.decompress((GOLDEN / source).read_bytes()))
    doc["sample_id"] = sample_id
    doc["entry"]["entry_id"] = entry_id
    return gzip.compress(json.dumps(doc).encode())


class FakeSupabase:
    def __init__(self):
        self.files: dict[str, bytes] = {}
        self.samples: list[dict] = []
        self.manifest_changes: dict = {}
        self.password = "secreta"

    def add(self, sample_id, entry_id, signer="ana", session="s1", kind="phrase", data=None):
        data = data or _take(sample_id, entry_id)
        path = f"samples/{signer}/{sample_id}.lsm.json.gz"
        self.files[path] = data
        self.samples.append(
            {"sample_id": sample_id, "path": path, "sha256": _sha(data), "entry_id": entry_id, "kind": kind, "signer_id": signer, "session_id": session, "provenance": "beta"}
        )

    def publish(self):
        doc = {
            "schema": "lsm-studio/package",
            "schema_version": "1.1.0",
            "package": {"slug": SLUG, "version": VERSION, "notes": ""},
            "norm_version": "v1",
            "published_at": "2026-12-27T00:00:00.000Z",
            "samples": self.samples,
            **self.manifest_changes,
        }
        self.files[MANIFEST] = json.dumps(doc).encode()
        self.sha = _sha(self.files[MANIFEST])


@pytest.fixture
def cloud(monkeypatch, tmp_path):
    fake = FakeSupabase()

    class Handler(BaseHTTPRequestHandler):
        def _send(self, status, body=b"{}"):
            self.send_response(status)
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            login = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            ok = login["password"] == fake.password and self.headers["apikey"] == "llave"
            self._send(200 if ok else 400, b'{"access_token": "token"}')

        def do_GET(self):
            assert self.headers["Authorization"] == "Bearer token"
            url = urlsplit(self.path)
            if url.path == "/rest/v1/package_versions":
                query = parse_qs(url.query)
                found = query["version"] == [f"eq.{VERSION}"] and query["packages.slug"] == [f"eq.{SLUG}"]
                return self._send(200, json.dumps([{"manifest_path": MANIFEST, "manifest_sha256": fake.sha}] if found else []).encode())
            data = fake.files.get(unquote(url.path).removeprefix("/storage/v1/object/authenticated/"))
            return self._send(200, data) if data else self._send(404)

        def log_message(self, *_):
            """Sin ruido en las pruebas."""

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv(export.URL_VAR, f"http://127.0.0.1:{server.server_port}/")
    monkeypatch.setenv(export.KEY_VAR, "llave")
    monkeypatch.setenv("LSM_PASSWORD", "secreta")
    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    monkeypatch.setattr(export, "ENV_FILE", tmp_path / "no-existe")
    yield fake
    server.shutdown()
    server.server_close()


def _run(out: Path, version: str = VERSION) -> int:
    return export.main(["--paquete", SLUG, "--version", version, "--salida", str(out), "--correo", "autor@beta.test"])


def test_exporta_json_npy_y_particiones(cloud, tmp_path):
    cloud.add("t1", "phr_b", signer="ana", session="s1")
    cloud.add("t2", "phr_a", signer="ana", session="s2")
    cloud.add("t3", "phr_a", signer="beto", session="s3")
    cloud.add("t4", "sgn_c", signer="beto", session="s3", kind="sign")
    cloud.publish()
    assert _run(tmp_path) == 0

    out = tmp_path / SLUG / VERSION
    assert sorted(p.name for p in out.iterdir()) == ["json", "manifest.json", "phrase", "sign"]
    assert _sha((out / "manifest.json").read_bytes()) == cloud.sha
    assert json.loads((out / "json" / "t1.json").read_text(encoding="utf-8"))["sample_id"] == "t1"

    x, y = np.load(out / "phrase" / "X.npy"), np.load(out / "phrase" / "y.npy")
    assert x.shape == (3, 64, 381) and x.dtype == np.float32
    np.testing.assert_array_equal(x[0], features_f1(read_bytes(_take("t1", "phr_b"))))  # INV-9
    parts = json.loads((out / "phrase" / "particiones.json").read_text(encoding="utf-8"))
    assert parts["labels"] == ["phr_a", "phr_b"] and y.tolist() == [1, 0, 0]
    assert parts["sample_ids"] == ["t1", "t2", "t3"]
    assert parts["by_signer"] == [{"group": "ana", "test": [0, 1], "train": [2]}, {"group": "beto", "test": [2], "train": [0, 1]}]
    assert [f["group"] for f in parts["by_session"]] == ["s1", "s2", "s3"]
    assert np.load(out / "sign" / "X.npy").shape == (1, 64, 381)


def _fails(cloud, tmp_path, capsys, text: str, version: str = VERSION):
    assert _run(tmp_path, version) == 1
    assert text in capsys.readouterr().err
    assert not (tmp_path / SLUG / VERSION).exists()
    assert not list(tmp_path.glob(f"{SLUG}/.exportando-*"))


def test_hash_distinto_se_detiene_y_nombra_la_toma(cloud, tmp_path, capsys):
    cloud.add("buena", "phr_a")
    cloud.add("alterada", "phr_a")
    cloud.publish()
    cloud.files["samples/ana/alterada.lsm.json.gz"] = _take("alterada", "phr_b")
    _fails(cloud, tmp_path, capsys, "Toma alterada: el archivo no coincide con su sha256")


def test_manifiesto_alterado(cloud, tmp_path, capsys):
    cloud.add("t1", "phr_a")
    cloud.publish()
    cloud.files[MANIFEST] += b" "
    _fails(cloud, tmp_path, capsys, "Manifiesto: el archivo no coincide")


@pytest.mark.parametrize(
    ("changes", "text"),
    [
        ({"norm_version": "v2"}, "normalización v2"),
        ({"package": {"slug": SLUG, "version": "0.0.2-beta"}}, "otra versión"),
        ({"samples": [{}]}, "falta sample_id"),
    ],
)
def test_manifiesto_incompatible(cloud, tmp_path, capsys, changes, text):
    cloud.manifest_changes = changes
    cloud.publish()
    _fails(cloud, tmp_path, capsys, text)


def test_toma_que_no_corresponde(cloud, tmp_path, capsys):
    cloud.add("t1", "phr_a", data=_take("t9", "phr_a"))
    cloud.publish()
    _fails(cloud, tmp_path, capsys, "dice que es la toma t9")


def test_deletreo_llega_despues(cloud, tmp_path, capsys):
    cloud.add("t1", "ltr_a", kind="fingerspelling", data=_take("t1", "ltr_a", "hand-0001.lsm.json.gz"))
    cloud.publish()
    _fails(cloud, tmp_path, capsys, "Historia 1.12")


def test_archivo_que_falta_y_version_sin_publicar(cloud, tmp_path, capsys):
    cloud.add("t1", "phr_a")
    cloud.publish()
    _fails(cloud, tmp_path, capsys, "No hay una versión 0.0.9-beta", version="0.0.9-beta")
    del cloud.files["samples/ana/t1.lsm.json.gz"]
    _fails(cloud, tmp_path, capsys, "No se pudo descargar samples/ana/t1.lsm.json.gz (error 404)")


def test_no_reemplaza_una_exportacion(cloud, tmp_path, capsys):
    cloud.add("t1", "phr_a")
    cloud.publish()
    assert _run(tmp_path) == 0
    assert _run(tmp_path) == 1
    assert "Ya existe" in capsys.readouterr().err


def test_sesion_conexion_y_variables(cloud, tmp_path, capsys, monkeypatch):
    cloud.publish()
    monkeypatch.setenv("LSM_PASSWORD", "otra")
    _fails(cloud, tmp_path, capsys, "Revisa el correo y la contraseña")
    monkeypatch.delenv("LSM_PASSWORD")
    monkeypatch.setattr(export.getpass, "getpass", lambda _: "mala")
    monkeypatch.setattr("builtins.input", lambda _: "autor@beta.test")
    assert export.main(["--paquete", SLUG, "--version", VERSION, "--salida", str(tmp_path)]) == 1
    monkeypatch.setenv(export.URL_VAR, "http://127.0.0.1:1")
    _fails(cloud, tmp_path, capsys, "no hubo conexión")
    monkeypatch.delenv(export.URL_VAR)
    _fails(cloud, tmp_path, capsys, "apps/web/.env.local")


def test_lee_las_variables_de_la_app(tmp_path):
    env = tmp_path / ".env.local"
    env.write_text("# nota=1\nA=uno\n\nB = \"dos=2\"\n", encoding="utf-8")
    assert export.read_env(env) == {"A": "uno", "B": "dos=2"}
