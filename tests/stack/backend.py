"""The backend side of the front end's test stack. Runs inside the backend's environment:

    uv run --project "$ONTALPHA_BE_DIR" python tests/stack/backend.py <command>

Commands:
    reset            Drop and recreate the test database (ontalpha_fe_test) and create the ontology schema in it.
    serve            Start the backend's API on the test port, over the test database and an empty SQLite library.
    seed             Store the baseline test data: two notes (through the API), six review items, and FMP fixture A.
    propose SOURCE   Stand-in for the notes-extraction producer (not built yet): queue the entities and the
                     classification it would propose for SOURCE. Prints the item ids as JSON.
    fmp a|b|c        Stand-in for an FMP pull: load the backend's recorded ZZPF fixture (quarter a, b or c, with
                     annual a) through the real pull, offline.

Every value is test data, fabricated and marked "(test)". The database is the one named by ONTOLOGY_TEST_DATABASE_URL
(an admin login on a local Postgres 17 + pgvector server, the same variable the backend's own tests use), with its
database name replaced by ontalpha_fe_test. Nothing here prints that URL.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

TEST_DB = "ontalpha_fe_test"
WORKSPACE = "dev_user"  # the backend's workspace when IAM is off
API_PORT = int(os.environ.get("API_PORT", "18700"))
FE_ORIGIN = os.environ.get("FE_ORIGIN", "http://127.0.0.1:18701")
API_URL = f"http://127.0.0.1:{API_PORT}"
BE_DIR = Path(os.environ.get("ONTALPHA_BE_DIR", "")).resolve()


def admin_url() -> str:
    url = os.environ.get("ONTOLOGY_TEST_DATABASE_URL", "")
    if not url:
        sys.exit("ONTOLOGY_TEST_DATABASE_URL is not set: name a local Postgres 17 + pgvector server (an admin login).")
    return url


def test_url() -> str:
    parts = urlsplit(admin_url())
    return urlunsplit(parts._replace(path=f"/{TEST_DB}"))


def reset() -> None:
    import psycopg

    with psycopg.connect(admin_url(), autocommit=True) as conn:
        conn.execute(f"DROP DATABASE IF EXISTS {TEST_DB} WITH (FORCE)")
        conn.execute(f"CREATE DATABASE {TEST_DB}")
    env = {**os.environ, "ONTOLOGY_DATABASE_URL": test_url()}
    subprocess.run(["stock-ontology", "pg-init"], env=env, check=True, cwd=tempfile.gettempdir())


def serve() -> None:
    from stock_ontology.db.storage import OntologyDB

    home = Path(tempfile.mkdtemp(prefix="ontalpha-fe-test-"))
    (home / "notes").mkdir()
    OntologyDB(home / "library.db").close()  # an empty SQLite library: the /api pages show their empty states
    env = {k: v for k, v in os.environ.items() if not k.startswith(("IAM_", "FMP_")) and k != "ONTOLOGY_TEST_DATABASE_URL"}
    env.update(ONTOLOGY_DATABASE_URL=test_url(), CORS_ORIGINS=FE_ORIGIN)
    # Run from the empty folder, so the backend reads no .env of the developer's.
    os.chdir(home)
    exe = shutil.which("stock-ontology") or sys.exit("stock-ontology is not on PATH: run this through `uv run --project`.")
    os.execve(exe, [exe, "serve", "--host", "127.0.0.1", "--port", str(API_PORT), "--db", str(home / "library.db"),
                    "--data-dir", str(home / "notes")], env)


def ingest(title: str, content: str) -> dict:
    import httpx

    r = httpx.post(f"{API_URL}/v1/documents/ingest", json={"title": title, "content": content}, timeout=30)
    r.raise_for_status()
    return r.json()


def _entity(name: str):
    from ontalpha.ontology.v1.common_pb2 import OBJECT_TYPE_COMPANY
    from ontalpha.ontology.v1.entities_pb2 import Entity

    return Entity(object_type=OBJECT_TYPE_COMPANY, canonical_name=name)


def _classification(domain: str):
    from ontalpha.ontology.v1 import taxonomy_pb2
    from ontalpha.ontology.v1.containers_pb2 import Source

    return Source(origin_domain=getattr(taxonomy_pb2, f"ORIGIN_DOMAIN_{domain}"))


def queue(source_id: str, kind: str, message, proposed_by: str, needs_analyst: str = "") -> str:
    from stock_ontology.db.pg.review import queue_item

    return queue_item(test_url(), WORKSPACE, kind=kind, message=message, source_id=source_id, span_id=None,
                      proposed_by=proposed_by, needs_analyst=bool(needs_analyst), analyst_reason=needs_analyst)


def seed() -> None:
    a = ingest("Seed note A (test data)", "Seed Optics Co (test) raised its lens orders.\n\nSeed Lens Co (test) may lose share.")
    b = ingest("Seed note B (test data)", "Seed Stale Co (test) and Seed Glass Co (test) were mentioned.\n\nNothing else.")
    by = "seed (test data)"
    items = {
        "optics": queue(a["source_id"], "record", _entity("Seed Optics Co (test)"), by),
        "lens": queue(a["source_id"], "record", _entity("Seed Lens Co (test)"), by,
                      needs_analyst="Seed: the note may name a subsidiary (test)"),
        "classification_a": queue(a["source_id"], "classification", _classification("O6_INDUSTRY_EXPERT_FIELD"), by),
        "stale": queue(b["source_id"], "record", _entity("Seed Stale Co (test)"), by),
        "glass": queue(b["source_id"], "record", _entity("Seed Glass Co (test)"), by),
        "filler": queue(b["source_id"], "record", _entity("Seed Filler Co (test)"), by),
    }
    fmp("a")
    print(json.dumps({"sources": {"a": a["source_id"], "b": b["source_id"]}, "items": items}))


def propose(source_id: str) -> None:
    by = "stand-in for notes-extraction (test)"
    print(json.dumps({
        "optics": queue(source_id, "record", _entity("Journey Optics Co (test)"), by),
        "glass": queue(source_id, "record", _entity("Journey Glass Co (test)"), by,
                       needs_analyst="Stand-in: two companies share this name (test)"),
        "classification": queue(source_id, "classification", _classification("O6_INDUSTRY_EXPERT_FIELD"), by),
    }))


def fmp(which: str) -> None:
    import httpx

    from stock_ontology.db.pg import fmp as pull

    fixtures = BE_DIR / "tests" / "fixtures" / "fmp"
    quarter = (fixtures / f"proof_ZZPF_income_statement_quarter_{which}.json").read_text()
    annual = (fixtures / "proof_ZZPF_income_statement_annual_a.json").read_text()

    def answer(request: httpx.Request) -> httpx.Response:
        period = request.url.params.get("period", "annual")
        if request.url.params.get("symbol") != "ZZPF":
            text = "[]"
        else:
            text = quarter if period == "quarter" else annual if period in ("annual", "FY") else "[]"
        return httpx.Response(200, text=text, headers={"content-type": "application/json"})

    os.environ[pull.KEY_VARIABLE] = "offline-fixture"  # the mock answers every request; no key leaves this process
    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        result = pull.pull_financials(test_url(), WORKSPACE, ["ZZPF"], http_client=client)
    print(json.dumps({"fixture": which, "held": len(result.held)}), file=sys.stderr)


if __name__ == "__main__":
    command, *args = sys.argv[1:] or ["help"]
    commands = {"reset": reset, "serve": serve, "seed": seed, "propose": propose, "fmp": fmp}
    if command not in commands:
        sys.exit(__doc__)
    commands[command](*args)
