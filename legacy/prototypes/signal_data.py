"""Write signal-data.js for ontolog-signal.html from the ontology database. Reads only.

    uv run python docs/prototypes/signal_data.py [--db ontology.db] [--out docs/prototypes/signal-data.js]

Every value is a stored row or computed from one, and keeps its record's id. Empty fields are left out.
"""

import argparse
import json
from datetime import date, datetime
from pathlib import Path

from stock_ontology.db import OntologyDB

STATUS = {"open": "Undecided", "accept": "Accept", "reject": "Reject"}
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


def day(value):
    """A stored YYYY-MM-DD date as the page writes it, or "" when it isn't a full date."""
    try:
        d = date.fromisoformat((value or "")[:10])
    except ValueError:
        return ""
    return f"{d.day} {MONTHS[d.month - 1]} {d.year}"


def load_nodes(db):
    return {
        r["id"]: {"id": r["id"], "type": r["node_type"], "name": r["name"], "summary": r["summary"] or "",
                  "facets": json.loads(r["facets_json"] or "{}"), "created": r["created_at"]}
        for r in db.conn.execute("SELECT id, node_type, name, summary, facets_json, created_at FROM nodes ORDER BY id")
    }


def load_edges(db):
    out = {}
    for r in db.conn.execute("SELECT from_id, to_id, relation, facets_json FROM edges ORDER BY id"):
        out.setdefault(r["relation"], []).append((r["from_id"], r["to_id"]))
    return out


def is_record(node):
    return node["type"] in ("event", "view")


def author(node):
    accuracy = node["facets"].get("accuracy")
    return f"{node['name']}, accuracy {accuracy}" if accuracy else node["name"]


def load_records(nodes, edges, companies):
    about, authors, backed, against = {}, {}, {}, {}
    for a, b in edges.get("ABOUT", []):
        if b in companies and b not in about.setdefault(a, []):
            about[a].append(b)
    for a, b in edges.get("AUTHORED_BY", []):
        if nodes[b]["type"] == "entity" and author(nodes[b]) not in authors.setdefault(a, []):
            authors[a].append(author(nodes[b]))
    for relation, into in (("SUPPORTS", backed), ("CONTRADICTS", against)):
        for a, b in edges.get(relation, []):
            if is_record(nodes[a]) and is_record(nodes[b]):
                into.setdefault(b, []).append(a)
    out = []
    for n in nodes.values():
        if not is_record(n):
            continue
        f, source = n["facets"], n["facets"].get("source")
        # An event's `period` is the shared Period: `{start, end}`, each a year, a month or a day as the note wrote it.
        stored = f.get("period") if isinstance(f.get("period"), dict) else {}
        period = [day(stored.get(end)) or (stored.get(end) or "") for end in ("start", "end")]
        record = {
            "id": n["id"], "title": n["name"], "text": n["summary"],
            "rec": f"{n['type']}:{f.get('event_type') or f.get('view_type')}",
            "date": day(f.get("event_date") or f.get("as_of")), "added": day(n["created"]),
            "cos": about.get(n["id"], []), "status": f.get("status") if n["type"] == "event" else "occurred",
            "sentiment": f.get("sentiment"), "who": "; ".join(authors.get(n["id"], [])),
            "note": source.get("file_path") if isinstance(source, dict) else "",
            "period": period if all(period) else None,
            "backed": sorted(set(backed.get(n["id"], []))), "against": sorted(set(against.get(n["id"], []))),
        }
        out.append({k: v for k, v in record.items() if v or k in ("date", "cos", "backed", "against", "text")})
    return out


def load_consensus(db, companies):
    """Each company's market consensus versions, oldest first, the active one last, while one is active. Each
    version's market theses keep their own sentiment and evidence; `sup` and `con` are the union of them."""
    versions, chains = {}, {}
    for co in companies:
        history = list(reversed(db.claims.market_versions(co)))
        if not history or history[-1]["status"] != "active":
            continue
        chains[co] = [v["id"] for v in history]
        for v in history:
            f, links = v["facets"], [e for t in v["market_theses"] for e in t["evidence"]]
            versions[v["id"]] = {
                "co": co, "stance": f["sentiment"].capitalize(), "text": v["summary"],
                "strength": f["support_strength"], "conviction": f["conviction"], "as_of": day(f["as_of"]),
                "pillars": [t["statement"] for t in v["market_theses"]],
                "theses": [{"id": t["id"], "text": t["statement"], "sentiment": t["sentiment"]} for t in v["market_theses"]],
                "sup": sorted({e["node_id"] for e in links if e["polarity"] == "supports"}),
                "con": sorted({e["node_id"] for e in links if e["polarity"] == "contradicts"}),
            }
    return versions, chains


def load_themes(nodes, edges, records, theses):
    related = {}
    for a, b in edges.get("RELATES_TO", []):
        related.setdefault(b, set()).add(a)
    out = {}
    for n in nodes.values():
        if n["type"] != "theme":
            continue
        members = [a for a, b in edges.get("EXPOSED_TO", [])
                   if b == n["id"] and nodes[a]["facets"].get("entity_type") == "company"]
        members += [t["co"] for t in theses if t["theme"] == n["id"]]
        latest = [r for r in records if r["id"] in related.get(n["id"], ()) and r["date"]]
        latest.sort(key=lambda r: (nodes[r["id"]]["facets"].get("event_date") or nodes[r["id"]]["facets"].get("as_of"), r["id"]))
        out[n["id"]] = {
            "name": n["name"], "stage": n["facets"].get("stage") or "", "view": n["summary"],
            "companies": sorted(set(members), key=lambda i: nodes[i]["name"].casefold()),
            "latest": latest[-1]["title"] if latest else "",
        }
    return dict(sorted(out.items(), key=lambda x: x[1]["name"].casefold()))


def load_claims(db):
    theses, evidence = [], []
    for company in [r[0] for r in db.conn.execute("SELECT DISTINCT company_id FROM claim_theses ORDER BY 1")]:
        for t in db.claims.company_theses(company):
            theses.append({
                "id": t["id"], "co": t["company_id"], "theme": t["theme_id"], "text": t["statement"],
                "sentiment": t["sentiment"], "status": STATUS[t["status"]], "reason": t["reason"], "upd": day(t["updated_at"]),
                "cats": [{
                    "id": c["id"], "p": c["polarity"], "name": c["event"], "event": c["event"], "by": day(c["by_date"]),
                    "why": c["reason"], "occ": c["occurred"], "evt": c["event_id"], "added": day(c["created_at"]),
                    "upd": day(c["updated_at"]),
                } for c in t["catalysts"]],
            })
    if any(r[0] == "claim_evidence" for r in db.conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")):
        # Evidence bears on a thesis only; the second place, once a catalyst, stays empty for the page's row shape.
        evidence = [[r["thesis_id"], None, r["node_id"], r["polarity"], r["evidence_status"]] for r in db.conn.execute(
            "SELECT thesis_id, node_id, polarity, evidence_status FROM claim_evidence "
            "WHERE thesis_id IS NOT NULL ORDER BY rowid")]
    return theses, evidence


def main():
    here = Path(__file__).resolve()
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", default=str(here.parents[2] / "ontology.db"))
    parser.add_argument("--out", default=str(here.parent / "signal-data.js"))
    args = parser.parse_args()
    db = OntologyDB(args.db, read_only=True)
    try:
        nodes, edges = load_nodes(db), load_edges(db)
        companies = {
            i: {"name": n["name"], "sector": n["facets"].get("sector") or "", "ticker": n["facets"].get("ticker") or ""}
            for i, n in nodes.items() if n["facets"].get("entity_type") == "company"
        }
        records = load_records(nodes, edges, companies)
        theses, evidence = load_claims(db)
        versions, chains = load_consensus(db, companies)
        themes = load_themes(nodes, edges, records, theses)
    finally:
        db.close()
    today = datetime.now().date()
    covered = list(dict.fromkeys(t["co"] for t in theses))
    data = {
        "db": Path(args.db).name, "today": day(today.isoformat()), "companies": companies, "themes": themes,
        "sources": records, "versions": versions, "cons": chains, "theses": theses, "ev": evidence,
        "favs": [["companies", c] for c in covered],
    }
    Path(args.out).write_text("window.SIGNAL_DATA = " + json.dumps(data, ensure_ascii=False).replace("</", "<\\/") + ";\n", encoding="utf-8")
    print(f"{len(companies)} companies, {len(themes)} themes, {len(records)} records, {len(chains)} with consensus, "
          f"{len(theses)} theses, {len(evidence)} evidence links -> {args.out}")


if __name__ == "__main__":
    main()
