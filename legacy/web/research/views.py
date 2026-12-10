"""Research view models: overview, companies, themes, and the entity, theme, and thesis pages.

The rules the screens share (House view, forecast conflicts, Home's questions, New evidence and Coming up, and
the mobile Company screen) live in the read service, `services/screens.py`; these models render them."""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import UTC, datetime
from collections.abc import Sequence
from operator import ge, gt, le, lt
from pathlib import Path
from typing import Any

from stock_ontology.i18n import (
    DEFAULT_LANGUAGE,
    translate,
    translate_enum,
    translate_facet_label,
)
from stock_ontology.models import Node, resolve_item_sentiment
from stock_ontology.observations import measurable
from stock_ontology.services import GraphQueries, GraphStore, reconcile_sentiment
from stock_ontology.services.processing import CATALYST_FIELDS, OPERATORS, POLARITIES
# The screens' rules live in the read service; the names stay importable from here.
from stock_ontology.services.screens import (  # noqa: F401 - re-exported for the existing imports
    HOME_WINDOW_DAYS,
    HOUSE_VIEW_ORDER,
    MOBILE_STATUS_GROUPS,
    _MEASURE_SCOPE,
    ChangedRow,
    ComingUpRow,
    HomeEventGroup,
    HomeQuestion,
    HouseViewCount,
    MobileThesisRow,
    NewEvidenceRow,
    NewEvidenceTarget,
    RumorLink,
    SuggestionRow,
    UpcomingRow,
    ViewDifference,
    _accepted,
    _claim_nodes,
    _consensus_records,
    _evidence_sides,
    _forecast_conflicts,
    _forecasts_conflict,
    _home_claims,
    _home_questions,
    _house_view,
    _observation_value,
    _record_date,
    _record_sentiments,
    _text,
    _upcoming,
    _view_differences,
    _within_window,
    is_company_entity,
    past_due,
    unarchived,
)
from stock_ontology.services.screens import company as company_screen
from stock_ontology.vocab import (
    ACCOUNTING_BASIS,
    ACCURACY,
    person_accuracy,
)
from stock_ontology.web.search.views import build_search_filter_options
from stock_ontology.web.shared import (
    EventMark,
    event_marks,
    format_facet_pairs,
    format_source_citation,
    relationship_graph_view,
)

COMPANY_FACET_KEYS = (
    "ticker",
    "sector",
    "industry",
    "exchange",
    "market_cap",
    "headquarters",
)
PERSON_FACET_KEYS = ("role", "organization", "title", "firm")
CONSENSUS_CORE_KEYS = {"sentiment", "support_strength", "conviction", "as_of"}


def _load_entities_split(
    db: GraphStore,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Load and sort company entities separately from non-company entities."""
    all_entities = db.list_nodes(node_type="entity", limit=1000)
    companies: list[dict[str, Any]] = []
    employments = db.employments()
    other_entities: list[dict[str, Any]] = []

    for ent in all_entities:
        etype = str(ent.facets.get("entity_type", "entity"))
        if is_company_entity(etype):
            overview = db.get_entity_overview(ent.id)
            cons = overview["consensus"]
            companies.append(
                {
                    "id": ent.id,
                    "name": ent.name,
                    "summary": ent.summary,
                    "aliases": ent.aliases,
                    "ticker": ent.facets.get("ticker", ""),
                    "sector": ent.facets.get("sector", ""),
                    "facets": ent.facets,
                    "consensus": {
                        "sentiment": cons["facets"].get("sentiment", ""),
                        "conviction": cons["facets"].get("conviction", ""),
                        "support_strength": cons["facets"].get("support_strength", ""),
                        "as_of": cons["facets"].get("as_of", ""),
                        "summary": cons["summary"],
                    }
                    if cons
                    else None,
                    "event_count": len(overview["events"]),
                    "view_count": len(overview["views"]),
                    "theme_count": len(overview["themes"]),
                }
            )
        else:
            employment = employments.get(ent.id, ("", "")) if etype == "person" else ("", "")
            other_entities.append(
                {
                    "id": ent.id,
                    "name": ent.name,
                    "entity_type": etype,
                    "role": employment[0],
                    "organization": employment[1],
                    "summary": ent.summary,
                }
            )

    companies.sort(
        key=lambda c: (
            0 if c["consensus"] else 1,
            -(c["event_count"] + c["view_count"]),
            c["name"].casefold(),
        )
    )
    other_entities.sort(key=lambda e: e["name"].casefold())
    return companies, other_entities


def _load_themes_list(db: GraphStore) -> list[dict[str, Any]]:
    """Load and sort investment themes with their affected-company counts."""
    themes: list[dict[str, Any]] = []
    for thm in db.list_nodes(node_type="theme", limit=500):
        tc = db.find_theme_companies(thm.id)
        neighbor_ids: dict[str, set[str]] = {"view": set(), "event": set()}
        for item in db.get_incident_edges(thm.id):
            nb = item["neighbor"]
            if nb["node_type"] in neighbor_ids:
                neighbor_ids[nb["node_type"]].add(str(nb["id"]))
        themes.append(
            {
                "id": thm.id,
                "name": thm.name,
                "summary": thm.summary,
                "stage": thm.facets.get("stage", ""),
                "company_count": len(tc["companies"]),
                "view_count": len(neighbor_ids["view"]),
                "event_count": len(neighbor_ids["event"]),
            }
        )

    themes.sort(
        key=lambda t: (
            -t["company_count"],
            t["name"].casefold(),
        )
    )
    return themes


def build_home_context(
    db: GraphStore, lang: str = DEFAULT_LANGUAGE, today: str | None = None
) -> dict[str, Any]:
    """Prepare curated 1997 Reading Room home page data, with what needs review, new evidence and what is
    coming up on Watching theses that aren't archived as of `today` (the real UTC day by default)."""
    stats = db.get_stats()
    companies, other_entities = _load_entities_split(db)
    themes = _load_themes_list(db)

    return {
        **_home_claims(db, [str(c["id"]) for c in companies], today or _real_day()),
        "stats": stats,
        "companies": companies,
        "other_entities": other_entities,
        "themes": themes,
        "featured_companies": companies[:5],
        "featured_themes": themes[:5],
        "total_companies": len(companies),
        "total_themes": len(themes),
        "total_other_entities": len(other_entities),
        "search_options": build_search_filter_options(db),
        "page_context": translate("page_context.home", lang=lang),
    }


def build_companies_context(
    db: GraphStore, kind: str = "companies", lang: str = DEFAULT_LANGUAGE
) -> dict[str, Any]:
    """Prepare the full Companies & Catalogued Entities directory context."""
    active_kind = "other" if kind.strip().lower() == "other" else "companies"
    companies, other_entities = _load_entities_split(db)
    return {
        "active_kind": active_kind,
        "companies": companies,
        "other_entities": other_entities,
        "page_context": translate("page_context.companies", lang=lang),
    }


def build_themes_context(
    db: GraphStore, lang: str = DEFAULT_LANGUAGE
) -> dict[str, Any]:
    """Prepare the full Investment Themes directory context."""
    themes = _load_themes_list(db)
    return {
        "themes": themes,
        "page_context": translate("page_context.themes", lang=lang),
    }


def _resolve_source_fields(
    source_obj: Any, data_dir: Path | None
) -> tuple[str | None, str | None, bool]:
    fp = (
        str(source_obj.get("file_path") or "").strip()
        if isinstance(source_obj, dict)
        else ""
    )
    label, exists = format_source_citation(fp, data_dir)
    return (fp or None), (label or None), exists


# ---------------------------------------------------------------------------
# Presentation models
#
# Page templates read only these frozen dataclasses and prepared label/value pairs,
# never raw ontology nodes, `facets`, or `edge_facets`. The mappers below are the one
# place that knows how ontology records are shaped. Enum fields keep the raw code so
# templates translate them with `t_enum` and pick badge classes; everything else is
# display-ready. `tests/test_web_research.py::test_entity_page_templates_only_see_presentation_models`
# and `::test_theme_page_templates_only_see_presentation_models` enforce this for the
# entity and theme pages.
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class SourceCitation:
    """Where an event or view came from, ready to cite."""

    label: str | None = None
    file: str | None = None
    exists: bool = False
    author: str | None = None
    kind: str | None = None


@dataclass(frozen=True)
class EventRow:
    """One row of the events section."""

    id: str
    name: str
    summary: str
    relation: str
    date: str
    event_type: str | None
    status: str | None
    sentiment: str | None
    # None, "entity" (sentiment is this entity's impact), or "overall" (it differs from overall_sentiment).
    impact_note: str | None
    overall_sentiment: str | None
    source: SourceCitation
    marks: tuple[EventMark, ...] = ()


@dataclass(frozen=True)
class ViewRow:
    """One row of the views section."""

    id: str
    name: str
    summary: str
    sentiment: str | None
    support_strength: str | None
    view_type: str | None
    as_of: str | None
    conviction: str | None
    impact_note: str | None
    overall_sentiment: str | None
    source: SourceCitation


@dataclass(frozen=True)
class ObservationRow:
    """One note's number for a metric and period, with the note's words."""

    id: str
    kind: str
    value: str
    words: str
    source: SourceCitation
    accounting_basis: str | None = None


@dataclass(frozen=True)
class ObservationGroup:
    """Every number notes state for one metric, period and `accounting_basis`."""

    metric: str
    period_start: str
    period_end: str
    accounting_basis: str | None
    rows: tuple[ObservationRow, ...]


@dataclass(frozen=True)
class EntityHeader:
    """Title block of an entity page."""

    id: str
    name: str
    summary: str
    aliases: tuple[str, ...]
    ticker: str | None
    entity_type: str


@dataclass(frozen=True)
class ConsensusSummary:
    """The active market consensus card: the active market version, with its market theses' statements."""

    summary: str
    sentiment: str | None
    support_strength: str | None
    conviction: str | None
    as_of: str | None
    market_theses: tuple[str, ...]
    extra_facets: list[dict[str, str]]


@dataclass(frozen=True)
class PriorConsensusRow:
    """One superseded market version in the history list."""

    sentiment: str
    as_of: str
    summary: str


@dataclass(frozen=True)
class ThemeLinkRow:
    """One theme an entity is linked to."""

    id: str
    name: str
    summary: str
    stage: str | None
    relation: str
    direction: str
    exposure_sentiment: str | None
    via: str


@dataclass(frozen=True)
class RelationLink:
    relation: str
    direction: str


@dataclass(frozen=True)
class RelatedEntityRow:
    """One peer entity and the relationships to it."""

    id: str
    name: str
    summary: str
    entity_type: str | None
    relationships: tuple[RelationLink, ...]


@dataclass(frozen=True)
class ThemeHeader:
    """Title block of a theme page."""

    id: str
    name: str
    summary: str
    aliases: tuple[str, ...]


@dataclass(frozen=True)
class ExposureNote:
    """One note's stated exposure of a company to a theme."""

    sentiment: str | None
    source: SourceCitation


@dataclass(frozen=True)
class ThemeEvidenceItem:
    """An event or view about both a company and a theme, linking to its row on the page."""

    id: str
    name: str
    date: str | None
    # Set only from the company's own RELATES_TO edge, never inherited from the event or view.
    sentiment: str | None
    marks: tuple[EventMark, ...] = ()


@dataclass(frozen=True)
class ThemeCompanyRow:
    """One company on a theme page. `is_exposed` means a note states an EXPOSED_TO link.

    `suggested` means no thesis on the theme names the company, so the notes only suggest it as
    a candidate."""

    company: EntityHeader
    is_exposed: bool
    exposure: str | None
    notes: tuple[ExposureNote, ...]
    evidence: tuple[ThemeEvidenceItem, ...]
    suggested: bool


@dataclass(frozen=True)
class EvidenceRow:
    """A record linked to a thesis, and what it says about it; `date` is the record's own."""

    node_id: str
    name: str
    date: str | None
    polarity: str
    evidence_status: str
    marks: tuple[EventMark, ...] = ()


@dataclass(frozen=True)
class RecordOption:
    """A record a form on the thesis page can name."""

    id: str
    name: str
    date: str


@dataclass(frozen=True)
class PredictionTest:
    """A forecast's or trigger's measurable test as stored, and every actual notes state for it."""

    metric: str
    period_start: str
    period_end: str
    operator: str
    threshold: str
    actuals: tuple[ObservationRow, ...]
    accounting_basis: str | None = None


@dataclass(frozen=True)
class CatalystTrigger:
    test: PredictionTest
    status: str


@dataclass(frozen=True)
class ForecastLink:
    catalyst_id: str
    event: str
    event_name: str | None
    occurred: str
    polarity: str
    reason: str
    trigger: CatalystTrigger | None
    source: SourceCitation


@dataclass(frozen=True)
class ForecastRow:
    """A forecast, its actuals and the catalysts that drive it. `followed` is the PM's grade; `gradable` means the
    thesis page offers the grade: the thesis is Watching, not archived, and the forecast's period has ended."""

    id: str
    thesis_id: str
    statement: str
    scenario: str
    test: PredictionTest
    catalysts: tuple[ForecastLink, ...]
    followed: str = "open"
    gradable: bool = False


@dataclass(frozen=True)
class TestChoices:
    """What the add form offers for a test on this company: metrics, each with its unit, operators and currencies."""

    metrics: tuple[tuple[str, str], ...]
    operators: tuple[str, ...]
    currencies: tuple[str, ...]
    accounting_bases: tuple[str, ...]


@dataclass(frozen=True)
class CatalystRow:
    """A watched event that drives the thesis's forecasts, and its one verdict. Computed: `past_due` (Waiting
    past its by date).

    The rest is what the thesis page offers in the catalyst's state: `matches` (events to match),
    `did_not_occur` and `removable`. It also shows its trigger test and its matched event's `marks`."""

    id: str
    event: str
    by_date: str
    polarity: str
    reason: str
    occurred: str
    event_id: str | None
    event_name: str | None
    event_date: str | None
    past_due: bool
    marks: tuple[EventMark, ...] = ()
    matches: tuple[RecordOption, ...] = ()
    did_not_occur: bool = False
    removable: bool = False
    trigger: CatalystTrigger | None = None


@dataclass(frozen=True)
class ThesisLinkRow:
    """One thesis on a theme page: its company, its status, and its catalysts. `new_evidence` holds
    `supports` or `contradicts` for each kind of New evidence on a settled thesis."""

    id: str
    statement: str
    company_id: str
    company: EntityHeader
    sentiment: str
    status: str
    reason: str
    new_evidence: tuple[str, ...]
    catalysts: tuple[CatalystRow, ...]
    archived: bool = False


@dataclass(frozen=True)
class ThesisHeader:
    """Title block of a thesis page: the one company it is about and whether it is settled."""

    id: str
    statement: str
    theme_id: str
    theme_name: str
    company_id: str
    company: EntityHeader
    sentiment: str
    status: str
    reason: str
    new_evidence: tuple[str, ...]
    # The PM the thesis belongs to, or None ("No owner").
    owner: str | None = None
    # Set together when the thesis is archived: it then takes only Unarchive or Remove.
    archived_at: str | None = None
    archive_reason: str | None = None


@dataclass(frozen=True)
class CompanyThesisRow:
    """One of the company's theses, shown on the company page."""

    thesis_id: str
    statement: str
    sentiment: str
    status: str
    reason: str
    theme_id: str
    theme_name: str
    new_evidence: tuple[str, ...]
    catalysts: tuple[CatalystRow, ...]
    # The PM the thesis belongs to, or None ("No owner").
    owner: str | None = None
    # Computed: distinct records for and against the thesis, and how many of its forecasts are graded out of all
    # of them.
    evidence_for: int = 0
    evidence_against: int = 0
    graded: int = 0
    predictions: int = 0
    archived: bool = False


@dataclass(frozen=True)
class ConsensusEvidenceLink:
    """One link a consensus evidence record has to one of our theses."""

    thesis_id: str
    statement: str
    polarity: str


@dataclass(frozen=True)
class ConsensusEvidenceRow:
    """A record linked to a market thesis of the active market version, and its links to our theses."""

    id: str
    name: str
    date: str | None
    node_type: str
    kind: str | None
    side: str
    sentiment: str | None
    source: SourceCitation
    links: tuple[ConsensusEvidenceLink, ...]


@dataclass(frozen=True)
class CompanyOption:
    """A company the thesis form can name."""

    id: str
    name: str


def _source_citation(facets: dict[str, Any], data_dir: Path | None) -> SourceCitation:
    src = facets.get("source")
    fp, label, exists = _resolve_source_fields(src, data_dir)
    src_map = src if isinstance(src, dict) else {}
    return SourceCitation(
        label=label,
        file=fp,
        exists=exists,
        author=_text(src_map.get("author")),
        kind=_text(src_map.get("kind")),
    )


def _sentiment_display(item: dict[str, Any]) -> tuple[str | None, str | None, str | None]:
    """Return (shown sentiment, impact note, overall sentiment) for an event or view row."""
    node_sent = item.get("facets", {}).get("sentiment")
    shown = item.get("effective_sentiment") or node_sent
    if item.get("sentiment_source") != "edge":
        return _text(shown), None, None
    if node_sent and node_sent != shown:
        return _text(shown), "overall", _text(node_sent)
    return _text(shown), "entity", None


def _event_rows(db: GraphStore, items: list[dict[str, Any]], data_dir: Path | None) -> list[EventRow]:
    marks = event_marks(db, [str(item["id"]) for item in items])
    return [replace(_event_row(item, data_dir), marks=marks.get(str(item["id"]), ())) for item in items]


def _event_row(item: dict[str, Any], data_dir: Path | None) -> EventRow:
    facets = item.get("facets", {})
    sentiment, note, overall = _sentiment_display(item)
    event_type = facets.get("event_type", "event")
    return EventRow(
        id=str(item["id"]),
        name=str(item.get("name", "")),
        summary=str(item.get("summary", "")),
        relation=str(item.get("relation", "")),
        date=str(facets.get("event_date", "-")),
        event_type=None if event_type is None else str(event_type),
        status=_text(facets.get("status")),
        sentiment=sentiment,
        impact_note=note,
        overall_sentiment=overall,
        source=_source_citation(facets, data_dir),
    )


def _view_row(item: dict[str, Any], data_dir: Path | None) -> ViewRow:
    facets = item.get("facets", {})
    sentiment, note, overall = _sentiment_display(item)
    view_type = facets.get("view_type", "view")
    return ViewRow(
        id=str(item["id"]),
        name=str(item.get("name", "")),
        summary=str(item.get("summary", "")),
        sentiment=sentiment,
        support_strength=_text(facets.get("support_strength")),
        view_type=None if view_type is None else str(view_type),
        as_of=_text(facets.get("as_of")),
        conviction=_text(facets.get("conviction")),
        impact_note=note,
        overall_sentiment=overall,
        source=_source_citation(facets, data_dir),
    )


def _observation_row(item: dict[str, Any], data_dir: Path | None) -> ObservationRow:
    return ObservationRow(
        id=str(item["id"]), kind=str(item["kind"]), value=_observation_value(item), words=str(item["words"]),
        source=_source_citation({"source": {"file_path": item["file_path"]}}, data_dir),
        accounting_basis=item["accounting_basis"],
    )


_TEST_OPERATORS = {"above": gt, "at_least": ge, "below": lt, "at_most": le}


def _matching_actuals(test: dict[str, Any], observations: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [o for o in observations if o["kind"] == "actual" and all(o[key] == test[key] for key in _MEASURE_SCOPE)]


def _measurement(test: dict[str, Any], actuals: list[dict[str, Any]], data_dir: Path | None) -> PredictionTest:
    threshold = test["threshold"]
    return PredictionTest(
        metric=test["metric"], period_start=test["period_start"], period_end=test["period_end"],
        operator=test["operator"],
        threshold=_observation_value({"low": threshold, "high": threshold, "currency": test["currency"]}),
        actuals=tuple(_observation_row(item, data_dir) for item in actuals),
        accounting_basis=test["accounting_basis"],
    )


def _catalyst_trigger(
    test: dict[str, Any] | None, event: Node | None, observations: list[dict[str, Any]], data_dir: Path | None,
    *, occurred: str = "open",
) -> CatalystTrigger | None:
    """Compare the matched source's numbers, without changing either catalyst verdict."""
    if test is None:
        return None
    doc_id = event.source_doc_id if event is not None else None
    actuals = _matching_actuals(test, [o for o in observations if doc_id and o["source_doc_id"] == doc_id])
    applies = _TEST_OPERATORS[test["operator"]]
    results = {applies(item[end], test["threshold"]) for item in actuals for end in ("low", "high")}
    if results == {True}:
        status = "met"
    elif results == {False}:
        status = "not_met"
    elif results:
        status = "inconclusive"
    elif event is not None:
        status = "missing"
    else:
        status = "no_event" if occurred == "did_not_occur" else "waiting"
    return CatalystTrigger(test=_measurement(test, actuals, data_dir), status=status)


def _forecast_row(
    forecast: dict[str, Any], thesis: dict[str, Any], nodes: dict[str, Any],
    observations: list[dict[str, Any]], data_dir: Path | None,
) -> ForecastRow:
    catalysts = {row["id"]: row for row in thesis["catalysts"]}
    links = []
    for link in forecast["catalysts"]:
        catalyst = catalysts.get(link["catalyst_id"])
        if catalyst is None:
            continue  # A worker may have removed the catalyst after the links were read.
        matched = nodes.get(catalyst["event_id"])
        links.append(ForecastLink(
            catalyst_id=catalyst["id"], event=catalyst["event"], event_name=matched.name if matched is not None else None,
            occurred=catalyst["occurred"], polarity=link["polarity"], reason=link["reason"],
            trigger=_catalyst_trigger(catalyst.get("trigger"), matched, observations, data_dir,
                                      occurred=catalyst["occurred"]),
            source=_source_citation(matched.facets, data_dir) if matched is not None else SourceCitation(),
        ))
    return ForecastRow(
        id=forecast["id"], thesis_id=thesis["id"], statement=thesis["statement"], scenario=forecast["scenario"],
        test=_measurement(forecast, _matching_actuals(forecast, observations), data_dir), catalysts=tuple(links),
        followed=forecast["followed"],
    )


def _conflict_rows(
    theses: list[dict[str, Any]], nodes: dict[str, Any], observations: list[dict[str, Any]], data_dir: Path | None,
) -> list[tuple[ForecastRow, ForecastRow]]:
    """The read service's forecast conflicts, each forecast rendered once."""
    rendered: dict[str, ForecastRow] = {}

    def row(forecast: dict[str, Any], thesis: dict[str, Any]) -> ForecastRow:
        if forecast["id"] not in rendered:
            rendered[forecast["id"]] = _forecast_row(forecast, thesis, nodes, observations, data_dir)
        return rendered[forecast["id"]]

    return [(row(*left), row(*right)) for left, right in _forecast_conflicts(theses)]


def _observation_groups(items: list[dict[str, Any]], data_dir: Path | None) -> list[ObservationGroup]:
    groups: dict[tuple[str, str, str, str | None], list[ObservationRow]] = {}
    for item in items:
        key = (str(item["metric"]), str(item["period_start"]), str(item["period_end"]), item["accounting_basis"])
        groups.setdefault(key, []).append(_observation_row(item, data_dir))
    return [ObservationGroup(*key, rows=tuple(rows)) for key, rows in groups.items()]


def _entity_header(entity: dict[str, Any], entity_type: str) -> EntityHeader:
    return EntityHeader(
        id=str(entity["id"]),
        name=str(entity.get("name", "")),
        summary=str(entity.get("summary", "")),
        aliases=tuple(str(a) for a in entity.get("aliases") or ()),
        ticker=_text(entity.get("facets", {}).get("ticker")),
        entity_type=entity_type,
    )


def _consensus_summary(cons: dict[str, Any], lang: str) -> ConsensusSummary:
    cf = cons.get("facets", {})
    extra_keys = [k for k in sorted(cf.keys()) if k not in CONSENSUS_CORE_KEYS]
    return ConsensusSummary(
        summary=str(cons.get("summary", "")),
        sentiment=_text(cf.get("sentiment")),
        support_strength=_text(cf.get("support_strength")),
        conviction=_text(cf.get("conviction")),
        as_of=_text(cf.get("as_of")),
        market_theses=tuple(str(t["statement"]) for t in cons.get("market_theses", ())),
        extra_facets=format_facet_pairs(cf, extra_keys, lang=lang),
    )


def _prior_consensus_row(cons: dict[str, Any]) -> PriorConsensusRow:
    cf = cons.get("facets", {})
    return PriorConsensusRow(
        sentiment=str(cf.get("sentiment", "unknown")),
        as_of=str(cf.get("as_of", "")),
        summary=str(cons.get("summary", "")),
    )


def _theme_link_row(thm: dict[str, Any]) -> ThemeLinkRow:
    edge_facets = thm.get("edge_facets")
    edge_sent = edge_facets.get("sentiment") if isinstance(edge_facets, dict) else None
    return ThemeLinkRow(
        id=str(thm["id"]),
        name=str(thm.get("name", "")),
        summary=str(thm.get("summary", "")),
        stage=_text(thm.get("facets", {}).get("stage")),
        relation=str(thm.get("relation", "")),
        direction=str(thm.get("direction", "")),
        exposure_sentiment=_text(thm.get("exposure_sentiment") or edge_sent),
        via=str(thm.get("via", "")),
    )


def _related_entity_row(rel: dict[str, Any]) -> RelatedEntityRow:
    links = rel.get("relationships") or [rel]
    entity_type = rel.get("facets", {}).get("entity_type", "entity")
    return RelatedEntityRow(
        id=str(rel["id"]),
        name=str(rel.get("name", "")),
        summary=str(rel.get("summary", "")),
        entity_type=None if entity_type is None else str(entity_type),
        relationships=tuple(
            RelationLink(relation=str(r.get("relation", "")), direction=str(r.get("direction", "")))
            for r in links
        ),
    )


def _theme_header(theme: dict[str, Any]) -> ThemeHeader:
    return ThemeHeader(
        id=str(theme["id"]),
        name=str(theme.get("name", "")),
        summary=str(theme.get("summary", "")),
        aliases=tuple(str(a) for a in theme.get("aliases") or ()),
    )


def _canonical_relation(db: GraphStore, relation: Any) -> str:
    match = db.registry.resolve_relation(str(relation))
    return match.canonical if match is not None else str(relation)


def _exposure_notes(
    db: GraphStore,
    theme_edges: list[dict[str, Any]],
    company_id: str,
    file_by_doc: dict[str, str],
    data_dir: Path | None,
) -> tuple[ExposureNote, ...]:
    """Return one stated exposure per source note, so disagreement between notes stays visible."""
    by_doc: dict[str | None, str | None] = {}
    for item in theme_edges:
        if (
            item["neighbor"]["id"] != company_id
            or _canonical_relation(db, item["relation"]) != "EXPOSED_TO"
        ):
            continue
        doc_id = item.get("source_doc_id")
        by_doc[doc_id] = reconcile_sentiment(by_doc.get(doc_id), (item.get("facets") or {}).get("sentiment"))
    notes = [
        ExposureNote(
            sentiment=sentiment,
            source=_source_citation({"source": {"file_path": file_by_doc.get(doc_id or "", "")}}, data_dir),
        )
        for doc_id, sentiment in by_doc.items()
    ]
    return tuple(sorted(notes, key=lambda note: note.source.label or ""))


def _theme_evidence(
    db: GraphStore,
    row: dict[str, Any],
    edges_by_node: dict[str, list[dict[str, Any]]],
    marks: dict[str, tuple[EventMark, ...]],
) -> tuple[ThemeEvidenceItem, ...]:
    """Return each event or view linking this company to the theme, newest first."""
    company_id = row["company"]["id"]
    items: dict[str, ThemeEvidenceItem] = {}
    for link in row.get("links", ()):
        node_id = link.get("via_node_id")
        if not node_id or node_id in items:
            continue
        if node_id not in edges_by_node:
            edges_by_node[node_id] = db.get_incident_edges(node_id)
        edges = edges_by_node[node_id]
        sentiment = None
        for edge in edges:
            if (
                edge["neighbor"]["id"] == company_id
                and _canonical_relation(db, edge["relation"]) == "RELATES_TO"
            ):
                sentiment = reconcile_sentiment(sentiment, (edge.get("facets") or {}).get("sentiment"))
        facets = link.get("facets") or {}
        items[node_id] = ThemeEvidenceItem(
            id=str(node_id),
            name=str(link.get("via", "")).partition(": ")[2],
            date=_text(facets.get("event_date") or facets.get("as_of")),
            sentiment=sentiment,
            marks=marks.get(node_id, ()),
        )
    return tuple(sorted(items.values(), key=lambda item: (item.date or "", item.name), reverse=True))


def _theme_company_rows(
    db: GraphStore,
    theme_id: str,
    rows: list[dict[str, Any]],
    data_dir: Path | None,
) -> list[ThemeCompanyRow]:
    """Map theme companies to rows, most-documented first."""
    theme_edges = db.get_incident_edges(theme_id)
    covered = db.claims.covered_company_ids(theme_id)
    file_by_doc = {entry["doc_id"]: path for path, entry in db.get_ingestion_log().items()}
    edges_by_node: dict[str, list[dict[str, Any]]] = {}
    marks = event_marks(db, {link["via_node_id"] for row in rows for link in row.get("links", ()) if link.get("via_node_id")})
    out: list[ThemeCompanyRow] = []
    for row in rows:
        exposure_link = next(
            (
                link
                for link in row.get("links", ())
                if link.get("via") == "direct" and link.get("relation") == "EXPOSED_TO"
            ),
            None,
        )
        out.append(
            ThemeCompanyRow(
                company=_entity_header(row["company"], "company"),
                is_exposed=exposure_link is not None,
                exposure=_text(exposure_link.get("exposure_sentiment")) if exposure_link else None,
                notes=(
                    _exposure_notes(db, theme_edges, row["company"]["id"], file_by_doc, data_dir)
                    if exposure_link
                    else ()
                ),
                evidence=_theme_evidence(db, row, edges_by_node, marks),
                suggested=row["company"]["id"] not in covered,
            )
        )
    out.sort(key=lambda r: (-len(r.notes), -len(r.evidence), r.company.name.casefold()))
    return out


def _evidence_rows(
    thesis: dict[str, Any], nodes: dict[str, Any], marks: dict[str, tuple[EventMark, ...]]
) -> tuple[EvidenceRow, ...]:
    """The evidence on one thesis, with new links first."""
    return tuple(
        EvidenceRow(
            node_id=e["node_id"], name=nodes[e["node_id"]].name if e["node_id"] in nodes else e["node_id"],
            date=_record_date(nodes.get(e["node_id"])), polarity=e["polarity"], evidence_status=e["evidence_status"],
            marks=marks.get(e["node_id"], ()),
        )
        for e in sorted(thesis["evidence"], key=lambda link: link["evidence_status"] != "suggested")
    )


def _real_day() -> str:
    return datetime.now(UTC).date().isoformat()


def _catalyst_rows(
    thesis: dict[str, Any], nodes: dict[str, Any], marks: dict[str, tuple[EventMark, ...]], today: str
) -> list[CatalystRow]:
    """`today` decides `past_due`: a date has passed on the day after it."""
    rows = []
    for c in thesis["catalysts"]:
        event = nodes.get(c["event_id"])
        rows.append(CatalystRow(
            **{key: c[key] for key in ("id", *CATALYST_FIELDS, "occurred", "event_id")},
            event_name=event.name if event is not None else c["event_id"], event_date=_record_date(event),
            past_due=past_due(c, today), marks=marks.get(c["event_id"], ()),
        ))
    return rows


def _new_evidence(thesis: dict[str, Any]) -> tuple[str, ...]:
    """Which kinds of New evidence a settled thesis has, on itself."""
    if thesis["status"] in ("draft", "open"):
        return ()
    new = {e["polarity"] for e in thesis["evidence"] if e["evidence_status"] == "suggested"}
    return tuple(polarity for polarity in POLARITIES if polarity in new)


def _company_headers(db: GraphStore, company_ids: list[str]) -> dict[str, EntityHeader]:
    """Company headers by ID; a missing node shows its ID as its name."""
    nodes = {node.id: node for node in db.get_nodes(company_ids)}
    out = {}
    for company_id in company_ids:
        node = nodes.get(company_id)
        entity = {"id": company_id, "name": node.name if node else company_id,
                  "summary": node.summary if node else "", "aliases": node.aliases if node else [],
                  "facets": {"ticker": node.facets.get("ticker")} if node else {}}
        out[company_id] = _entity_header(entity, "company")
    return out


def _company_options(db: GraphStore) -> list[CompanyOption]:
    return sorted(
        (
            CompanyOption(id=node.id, name=node.name)
            for node in db.list_nodes(node_type="entity", limit=1000)
            if is_company_entity(str(node.facets.get("entity_type", "")))
        ),
        key=lambda option: option.name.casefold(),
    )


def _thesis_link_rows(db: GraphStore, theses: list[dict[str, Any]], today: str) -> list[ThesisLinkRow]:
    nodes = _claim_nodes(db, theses)
    marks = event_marks(db, nodes)
    companies = _company_headers(db, [str(t["company_id"]) for t in theses])
    return [
        ThesisLinkRow(
            id=str(t["id"]), statement=str(t["statement"]), company_id=str(t["company_id"]),
            company=companies[str(t["company_id"])], sentiment=str(t["sentiment"]), status=str(t["status"]),
            reason=str(t["reason"]),
            new_evidence=_new_evidence(t), catalysts=tuple(_catalyst_rows(t, nodes, marks, today)),
            archived=bool(t.get("archived_at")),
        )
        for t in theses
    ]


def _consensus_evidence(
    db: GraphStore, consensus: dict[str, Any], theses: list[dict[str, Any]], sentiments: dict[str, str | None],
    data_dir: Path | None,
) -> list[ConsensusEvidenceRow]:
    """The read service's consensus records, in its order, each with its source and its links to our theses."""
    links: dict[str, list[ConsensusEvidenceLink]] = {}
    for t in theses:
        for e in t["evidence"]:
            links.setdefault(e["node_id"], []).append(ConsensusEvidenceLink(
                thesis_id=str(t["id"]), statement=str(t["statement"]), polarity=str(e["polarity"]),
            ))
    records = _consensus_records(db, consensus, sentiments)
    nodes = {node.id: node for node in db.get_nodes(sorted({r.id for r in records}))}
    return [
        ConsensusEvidenceRow(
            id=r.id, name=r.name, date=r.date, node_type=r.node_type, kind=r.kind, side=r.side, sentiment=r.sentiment,
            source=_source_citation(nodes[r.id].facets, data_dir), links=tuple(links.get(r.id, ())),
        )
        for r in records
    ]


def _company_thesis_rows(
    db: GraphStore, theses: list[dict[str, Any]], nodes: dict[str, Any], today: str
) -> list[CompanyThesisRow]:
    marks = event_marks(db, nodes)
    theme_names = {node.id: node.name for node in db.get_nodes([str(t["theme_id"]) for t in theses])}
    return [
        CompanyThesisRow(
            thesis_id=str(t["id"]),
            statement=str(t["statement"]),
            sentiment=str(t["sentiment"]),
            status=str(t["status"]),
            reason=str(t["reason"]),
            theme_id=str(t["theme_id"]),
            theme_name=theme_names.get(str(t["theme_id"]), str(t["theme_id"])),
            new_evidence=_new_evidence(t), catalysts=tuple(_catalyst_rows(t, nodes, marks, today)),
            owner=t.get("owner"),
            evidence_for=len(sides["supports"]), evidence_against=len(sides["contradicts"]),
            graded=sum(f["followed"] != "open" for f in t["forecasts"]), predictions=len(t["forecasts"]),
            archived=bool(t.get("archived_at")),
        )
        for t in theses
        for sides in (_evidence_sides(t),)
    ]


def _options(records: list[dict[str, Any]], skip: tuple[EvidenceRow, ...] = ()) -> tuple[RecordOption, ...]:
    linked = {row.node_id for row in skip}
    return tuple(RecordOption(id=r["id"], name=r["name"], date=r["date"]) for r in records if r["id"] not in linked)


def _with_actions(db: GraphStore, thesis: dict[str, Any], row: CatalystRow, catalyst: dict[str, Any]) -> CatalystRow:
    """Add what the thesis page offers in this catalyst's state; an archived thesis offers nothing. The job checks
    every answer again."""
    if thesis.get("archived_at"):
        return row
    is_open, waiting = thesis["status"] == "open", row.occurred == "open"
    return replace(
        row,
        matches=_options(db.claims.match_events(thesis, catalyst)) if is_open and waiting else (),
        did_not_occur=is_open and row.past_due,
        removable=waiting,
    )


def build_thesis_context(
    db: GraphStore,
    thesis_id: str,
    *,
    data_dir: Path | None = None,
    lang: str = DEFAULT_LANGUAGE,
    today: str | None = None,
) -> dict[str, Any]:
    """Prepare a thesis page: the thesis, its one company, its own evidence, and its catalysts, with the
    actions each state allows.

    Raises KeyError when the thesis does not exist."""
    thesis = db.claims.get_thesis(thesis_id)
    if thesis is None:
        raise KeyError(thesis_id)
    theme = db.get_node(str(thesis["theme_id"]))
    theme_name = theme.name if theme is not None else str(thesis["theme_id"])
    company_id = str(thesis["company_id"])
    company = _company_headers(db, [company_id])[company_id]
    nodes = _claim_nodes(db, [thesis])
    marks = event_marks(db, nodes)
    evidence = _evidence_rows(thesis, nodes, marks)
    observations = db.list_observations(company_id)
    metrics, currencies = measurable(db.registry, db.get_node(company_id))
    day = today or _real_day()
    return {
        "thesis": ThesisHeader(
            id=str(thesis["id"]), statement=str(thesis["statement"]),
            theme_id=str(thesis["theme_id"]), theme_name=theme_name,
            company_id=company_id, company=company, sentiment=str(thesis["sentiment"]),
            status=str(thesis["status"]), reason=str(thesis["reason"]),
            new_evidence=_new_evidence(thesis), owner=thesis.get("owner"),
            archived_at=thesis.get("archived_at"), archive_reason=thesis.get("archive_reason"),
        ),
        "catalysts": [
            replace(_with_actions(db, thesis, row, catalyst),
                    trigger=_catalyst_trigger(catalyst.get("trigger"), nodes.get(catalyst["event_id"]),
                                              observations, data_dir, occurred=catalyst["occurred"]))
            for row, catalyst in zip(_catalyst_rows(thesis, nodes, marks, day), thesis["catalysts"], strict=True)
        ],
        "forecasts": [
            replace(_forecast_row(forecast, thesis, nodes, observations, data_dir),
                    gradable=thesis["status"] == "open" and not thesis.get("archived_at")
                    and forecast["period_end"] < day)
            for forecast in thesis["forecasts"]
        ],
        "evidence": evidence,
        "test_choices": TestChoices(
            metrics=tuple((m.name, m.unit) for m in metrics), operators=OPERATORS, currencies=currencies,
            accounting_bases=ACCOUNTING_BASIS.members,
        ) if metrics else None,
        "forecast_metrics": tuple((m.name, m.unit) for m in metrics if not m.trigger_only),
        "evidence_links": () if thesis.get("archived_at") else _options(db.claims.target_records(thesis), evidence),
        "page_context": translate(
            "page_context.thesis", lang=lang, statement=thesis["statement"], company=company.name, theme=theme_name,
        ),
    }


def build_entity_context(
    db: GraphStore,
    entity_id: str,
    *,
    data_dir: Path | None = None,
    lang: str = DEFAULT_LANGUAGE,
    today: str | None = None,
    pm: str = "",
    team_pms: Sequence[str] = (),
    show_archived: bool = False,
) -> dict[str, Any]:
    """Prepare dynamic facet-driven context for any entity (company, person, etc.).

    `pm` chooses whose theses the PM view lists, at every status; the chooser offers `team_pms` and any
    other owner a thesis here holds. The theses and the PM view leave archived theses out unless
    `show_archived`; the House view, forecast conflicts and consensus links never read them."""
    overview = db.get_entity_overview(entity_id)
    entity = overview["entity"]
    if entity["node_type"] != "entity":
        raise KeyError(f"Node {entity_id} is a {entity['node_type']}, not an entity")  # noqa: TRY003

    facets: dict[str, Any] = entity.get("facets", {})
    entity_type = str(facets.get("entity_type", "entity"))
    is_company = is_company_entity(entity_type)

    company_facets = format_facet_pairs(facets, COMPANY_FACET_KEYS, lang=lang)
    # A person's title and employer come only from their `WORKS_AT` edge, never from person facets.
    role, employer = db.person_employment(entity_id) if entity_type == "person" else ("", "")
    person_view = {**facets, "role": role, "organization": employer}
    person_facets = format_facet_pairs(person_view, PERSON_FACET_KEYS, lang=lang)
    if entity_type == "person":
        # Everyone starts at verify: a person with no stored accuracy shows it.
        person_facets.append({
            "key": ACCURACY.group, "label": translate_facet_label(ACCURACY.group, lang=lang),
            "value": translate_enum(ACCURACY.group, person_accuracy(facets), lang=lang),
        })

    consumed = {"entity_type", ACCURACY.group, *COMPANY_FACET_KEYS, *PERSON_FACET_KEYS}
    extra_keys = [k for k in sorted(facets.keys()) if k not in consumed]
    extra_facets = format_facet_pairs(facets, extra_keys, lang=lang)

    cons_raw = overview["consensus"]
    consensus = _consensus_summary(cons_raw, lang) if cons_raw is not None else None

    events = sorted(
        overview["events"],
        key=lambda ev: str(ev.get("facets", {}).get("event_date", "") or ""),
        reverse=True,
    )
    views = sorted(
        overview["views"],
        key=lambda vw: str(vw.get("facets", {}).get("as_of", "") or ""),
        reverse=True,
    )
    every_thesis = db.claims.company_theses(entity_id)
    theses = unarchived(every_thesis)
    claim_nodes = _claim_nodes(db, every_thesis)
    observations = db.list_observations(entity_id)
    sentiments = _record_sentiments(overview)
    thesis_rows = _company_thesis_rows(db, every_thesis if show_archived else theses, claim_nodes,
                                       today or _real_day())
    owners = [t["owner"] for t in every_thesis if t.get("owner")]

    return {
        "entity": _entity_header(entity, entity_type),
        "entity_type": entity_type,
        "is_company": is_company,
        "is_person": entity_type == "person" or bool(person_facets),
        "company_facets": company_facets,
        "person_facets": person_facets,
        "extra_facets": extra_facets,
        "consensus": consensus,
        "prior_consensuses": [_prior_consensus_row(c) for c in overview["prior_consensuses"]],
        "numbers": _observation_groups(observations, data_dir),
        "events": _event_rows(db, events, data_dir),
        "views": [_view_row(vw, data_dir) for vw in views],
        "themes": [_theme_link_row(thm) for thm in overview["themes"]],
        "related_entities": [_related_entity_row(rel) for rel in overview["related_entities"]],
        "relationship_graph": relationship_graph_view(
            GraphQueries(db).relationship_graph(entity_id), data_dir=data_dir, lang=lang
        ) if is_company else None,
        "theses": thesis_rows,
        "archived_count": len(every_thesis) - len(theses),
        "show_archived": show_archived,
        "pm": pm,
        "pm_choices": tuple(dict.fromkeys([*team_pms, *owners])),
        "pm_theses": [row for row in thesis_rows if pm and row.owner == pm],
        "house_view": _house_view(theses, claim_nodes, sentiments),
        "forecast_conflicts": _conflict_rows(theses, claim_nodes, observations, data_dir),
        "consensus_evidence": _consensus_evidence(db, cons_raw, theses, sentiments, data_dir)
        if cons_raw is not None else [],
        "page_context": translate(
            "page_context.entity",
            lang=lang,
            name=entity["name"],
            entity_type=translate_enum("entity_type", entity_type, lang=lang),
        ),
    }


def build_theme_context(
    db: GraphStore,
    theme_id: str,
    *,
    data_dir: Path | None = None,
    company_id: str = "",
    lang: str = DEFAULT_LANGUAGE,
    today: str | None = None,
    show_archived: bool = False,
) -> dict[str, Any]:
    """Prepare context for an investment theme catalog page.

    `company_id` preselects a company in the thesis form (the suggested-candidate links). The theses leave
    archived ones out unless `show_archived`."""
    theme_data = db.find_theme_companies(theme_id)
    theme = theme_data["theme"]
    facets = theme.get("facets", {})
    extra_keys = [k for k in sorted(facets.keys()) if k != "stage"]

    events_by_id: dict[str, tuple[tuple[int, int], dict[str, Any]]] = {}
    views_by_id: dict[str, tuple[tuple[int, int], dict[str, Any]]] = {}
    for item in db.get_incident_edges(theme_id):
        nb = item["neighbor"]
        nid = str(nb["id"])
        rel = str(item["relation"])
        edge_facets = item.get("facets") or {}
        eff_sent, sent_src = resolve_item_sentiment(nb.get("facets", {}), edge_facets)
        rank = (
            1 if edge_facets.get("sentiment") else 0,
            1 if rel in ("SUPPORTS", "CONTRADICTS", "RELATES_TO") else 0,
        )
        entry = {
            **nb,
            "relation": item["relation"],
            "direction": item["direction"],
            "edge_facets": edge_facets,
            "effective_sentiment": eff_sent,
            "sentiment_source": sent_src,
        }
        if nb["node_type"] == "event":
            if nid not in events_by_id or rank > events_by_id[nid][0]:
                events_by_id[nid] = (rank, entry)
        elif nb["node_type"] == "view":
            if nid not in views_by_id or rank > views_by_id[nid][0]:
                views_by_id[nid] = (rank, entry)

    events = _event_rows(db, [pair[1] for pair in events_by_id.values()], data_dir)
    views = [_view_row(pair[1], data_dir) for pair in views_by_id.values()]
    company_rows = _theme_company_rows(db, theme_id, theme_data["companies"], data_dir)
    options = _company_options(db)
    every_thesis = db.claims.list_theses(theme_id)
    theses = every_thesis if show_archived else unarchived(every_thesis)

    return {
        "theme": _theme_header(theme),
        "stage": facets.get("stage", ""),
        "extra_facets": format_facet_pairs(facets, extra_keys, lang=lang),
        "theses": _thesis_link_rows(db, theses, today or _real_day()),
        "archived_count": len(every_thesis) - len(unarchived(every_thesis)),
        "show_archived": show_archived,
        "company_options": options,
        "selected_company": company_id if any(option.id == company_id for option in options) else "",
        "exposed_companies": [row for row in company_rows if row.is_exposed],
        "mentioned_companies": [row for row in company_rows if not row.is_exposed],
        "events": events,
        "views": views,
        "page_context": translate(
            "page_context.theme",
            lang=lang,
            name=theme["name"],
        ),
    }


# --- Mobile company screen (`/m/company/{id}`): rendered from the read service's Company screen


def build_mobile_company_context(
    db: GraphStore,
    company_id: str,
    *,
    today: str,
    pm: str = "",
    team_pms: Sequence[str] = (),
    lang: str = DEFAULT_LANGUAGE,
    data_dir: Path | None = None,
) -> dict[str, Any]:
    """Prepare the mobile company screen and its See all screens from the read service's Company screen. `pm`
    chooses whose theses lead; with none the Theses panel is the house view. Each note is titled from its file
    under `data_dir`, else from its file name. Reads only.

    Raises KeyError when the company does not exist."""
    screen = company_screen(db, company_id, pm=pm, today=today, team_pms=team_pms, lang=lang)
    market = screen.market
    consensus = None if market is None else ConsensusSummary(
        summary=market.summary, sentiment=market.sentiment, support_strength=market.support_strength,
        conviction=market.conviction, as_of=market.as_of,
        market_theses=tuple(t.statement for t in market.market_theses), extra_facets=[],
    )
    return {
        "entity": screen.company,
        "pm": pm,
        "today": today,
        "lead": list(screen.lead),
        "theses": list(screen.theses),
        "status_counts": list(screen.status_counts),
        "whose": {r.thesis_id: r.whose for r in screen.theses},
        "statements": {r.thesis_id: r.statement for r in screen.theses},
        "consensus": consensus,
        "consensus_recent": any(c.kind == "consensus" for c in screen.changed),
        "consensus_changes": list(market.recent_records) if market is not None else [],
        "prior_consensuses": list(market.earlier_versions) if market is not None else [],
        "changed": list(screen.changed),
        "upcoming": list(screen.upcoming),
        "pm_choices": screen.pm_choices,
        "notes": [(row, format_source_citation(row.file, data_dir)[0]) for row in screen.notes],
    }
