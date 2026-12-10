"""Write mobile-company-data.js for mobile-company.html from the ontology database. Reads only.

    uv run python docs/prototypes/mobile_company_data.py --db <ontology.db> [--today YYYY-MM-DD] \
        [--team-pms "Ana Ruiz, Ben Cho"] [--out docs/prototypes/mobile-company-data.js]

It calls the desktop company page's own view model (`build_entity_context`), so the mockup shows exactly
the records `/entity/{id}` reads. "This quarter" lists each forecast on a non-rejected thesis whose period
contains today, rendered by the same `_forecast_row`. "Differences" mirror the framed rule: for each PM, a
forecast on their non-rejected thesis that can't hold alongside one on an Accepted thesis (the existing
`_forecasts_conflict`), then their non-rejected theses whose sentiment is opposite an Accepted thesis's.
Every value keeps its record's id.
"""

import argparse
import json
from dataclasses import asdict, is_dataclass
from datetime import date
from pathlib import Path

from stock_ontology.db import OntologyDB
from stock_ontology.i18n import translate
from stock_ontology.web.research.views import _claim_nodes, _forecast_row, _forecasts_conflict, _home_claims, build_entity_context


def plain(value):
    if is_dataclass(value):
        return plain(asdict(value))
    if isinstance(value, dict):
        return {k: plain(v) for k, v in value.items() if v not in (None, "", (), [])}
    if isinstance(value, (list, tuple)):
        return [plain(v) for v in value]
    return value


def this_quarter(db, company_id, today):
    theses = db.claims.company_theses(company_id)
    nodes = _claim_nodes(db, theses)
    observations = db.list_observations(company_id)
    rows = [
        _forecast_row({**f, "company_id": company_id}, t, nodes, observations, None)
        for t in theses if t["status"] != "reject"
        for f in t["forecasts"] if f["period_start"] <= today <= f["period_end"]
    ]
    return sorted(rows, key=lambda r: (r.test.period_end, r.test.metric))


def differences(db, company_id, pm):
    theses = db.claims.company_theses(company_id)
    nodes, observations = _claim_nodes(db, theses), db.list_observations(company_id)
    mine = [t for t in theses if t.get("owner") == pm and t["status"] != "reject"]
    house = [t for t in theses if t["status"] == "accept"]
    side = lambda t: {"thesis_id": t["id"], "statement": t["statement"], "owner": t.get("owner"),
                      "status": t["status"], "sentiment": t["sentiment"]}
    out, paired = [], set()
    for p in mine:
        for a in house:
            for f in p["forecasts"]:
                for g in a["forecasts"]:
                    if f["id"] != g["id"] and _forecasts_conflict({**f, "company_id": company_id},
                                                                  {**g, "company_id": company_id}):
                        paired.add((p["id"], a["id"]))
                        out.append({"kind": "forecast",
                                    "pm": {**side(p), "forecast": _forecast_row({**f, "company_id": company_id}, p, nodes, observations, None).test},
                                    "house": {**side(a), "forecast": _forecast_row({**g, "company_id": company_id}, a, nodes, observations, None).test}})
    for p in mine:
        for a in house:
            if p["id"] != a["id"] and p["sentiment"] != a["sentiment"] and (p["id"], a["id"]) not in paired:
                out.append({"kind": "sentiment", "pm": side(p), "house": side(a)})
    return out


def upcoming(db, company_id, today):
    """Next dates on the company's non-rejected theses, with no 30-day limit (Home's Coming up has one and reads
    Undecided theses only): a Waiting event's by date."""
    rows = []
    for t in db.claims.company_theses(company_id):
        if t["status"] == "reject":
            continue
        for c in t["catalysts"]:
            base = {"catalyst_id": c["id"], "thesis_id": t["id"], "statement": t["statement"], "owner": t.get("owner"),
                    "status": t["status"], "polarity": c["polarity"]}
            if c["occurred"] == "open" and c["by_date"] >= today:
                rows.append({**base, "date": c["by_date"], "date_kind": "by_date", "text": c["event"]})
    return sorted(rows, key=lambda r: (r["date"], r["text"]))


def home(db, company_id, today):
    """The home claims, with each new evidence record's stored summary and author for the detail sheet."""
    out = plain(_home_claims(db, [company_id], today))
    for row in out.get("new_evidence", []):
        found = db.conn.execute("SELECT summary, facets_json FROM nodes WHERE id = ?", (row["node_id"],)).fetchone()
        if found:
            facets = json.loads(found[1] or "{}")
            row.update({k: v for k, v in (("summary", found[0]), ("author", facets.get("author"))) if v})
    return out


def thesis_times(db, thesis_id):
    """The thesis's stored creation and last edit times, for the theses list's sort."""
    row = db.conn.execute("SELECT created_at, updated_at FROM claim_theses WHERE id = ?", (thesis_id,)).fetchone()
    return {"created_at": row[0], "updated_at": row[1]} if row else {}


def market_theses(version):
    """The active market version's market theses with their ids and sentiment: the desktop view model keeps
    only the statements, and a row's stance arrow needs the sentiment."""
    return [{"id": t["id"], "statement": t["statement"], "sentiment": t["sentiment"]}
            for t in (version or {}).get("market_theses", [])]


def last_change(version, theses, home_items):
    # Last change = newest of the active market version's as_of, any thesis updated_at on the company, and the dates of its Home items (new evidence, questions).
    dates = [(version or {}).get("facets", {}).get("as_of"), *(t["updated_at"] for t in theses),
             *(r.get("date") for r in home_items.get("new_evidence", [])),
             *(g.get("date") for g in home_items.get("question_groups", [])),
             *(q.get("date") for q in home_items.get("date_questions", []))]
    return max((d[:10] for d in dates if d), default=None)


def company(db, company_id, today, team_pms):
    ctx = build_entity_context(db, company_id, today=today, team_pms=team_pms)
    version = db.claims.market_version(company_id)
    home_items = home(db, company_id, today)
    return plain({
        "id": company_id,
        "header": ctx["entity"],
        "consensus": ctx["consensus"] and {**plain(ctx["consensus"]), "version_id": version and version["id"],
                                           "market_theses": market_theses(version)},
        "last_change": last_change(version, db.claims.company_theses(company_id), home_items),
        "consensus_evidence": [
            {"id": r.id, "name": r.name, "date": r.date, "kind": r.kind, "side": r.side} for r in ctx["consensus_evidence"]
        ],
        "prior_consensuses": ctx["prior_consensuses"],
        "pm_choices": list(ctx["pm_choices"]),
        "theses": [
            {**{k: getattr(r, k) for k in ("thesis_id", "statement", "sentiment", "status", "reason", "owner",
                                            "theme_name", "evidence_for", "evidence_against", "graded", "predictions")},
             **thesis_times(db, r.thesis_id)}
            for r in ctx["theses"]
        ],
        "house_view": ctx["house_view"],
        "conflicts": [list(pair) for pair in ctx["forecast_conflicts"]],
        "this_quarter": this_quarter(db, company_id, today),
        "differences": {pm: differences(db, company_id, pm) for pm in ctx["pm_choices"]},
        "home": home_items,
        "upcoming": upcoming(db, company_id, today),
        "settled_new_evidence": [
            {"thesis_id": r.thesis_id, "statement": r.statement, "owner": r.owner, "kinds": list(r.new_evidence)}
            for r in ctx["theses"] if r.new_evidence
        ],
    })


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", required=True)
    parser.add_argument("--today", default=date.today().isoformat())
    parser.add_argument("--team-pms", default="")
    parser.add_argument("--out", default=str(Path(__file__).with_name("mobile-company-data.js")))
    args = parser.parse_args()
    team_pms = [n.strip() for n in args.team_pms.split(",") if n.strip()]
    db = OntologyDB(args.db, read_only=True)
    try:
        # Every company entity, so each Coverage row opens its Company screen.
        ids = [r[0] for r in db.conn.execute("SELECT id FROM nodes WHERE node_type = 'entity' "
                                              "AND json_extract(facets_json, '$.entity_type') = 'company' ORDER BY id")]
        data = {"today": args.today,
                "labels": {f"question_{n}": translate(f"home.question_{n}", lang="en") for n in range(2, 8)}, "companies": [company(db, i, args.today, team_pms) for i in ids]}
    finally:
        db.close()
    Path(args.out).write_text("window.MOBILE_COMPANY = " + json.dumps(data, indent=1, ensure_ascii=False) + ";\n", encoding="utf-8")
    print(f"wrote {args.out}: {len(ids)} companies")


if __name__ == "__main__":
    main()
