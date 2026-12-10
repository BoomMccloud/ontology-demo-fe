"""The JSON read API for the screens: `GET /api/home`, `GET /api/coverage` and `GET /api/companies/{id}`.

A front end that never imports Python reads the Home, Coverage and Company screens here. Each route renders the
read service (`services/screens.py`) as JSON and adds no rule of its own. Every value keeps the `id` of the record
it comes from. A missing value is left out, and an empty list stays `[]`. The response models publish the contract
in `/openapi.json`. Read only: nothing here writes or queues a job.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from stock_ontology.i18n import translate
from stock_ontology.services import screens
from stock_ontology.types import Period
from stock_ontology.web.shell import WebShell


class CompanyRef(BaseModel):
    id: str
    name: str
    ticker: str | None = None


class Forecast(BaseModel):
    """A forecast's stored test. `threshold` is the number with its currency, as printed; `period` is the shared
    `{start, end}`."""

    id: str
    metric: str
    operator: str
    threshold: str
    period: Period
    accounting_basis: str | None = None


class Difference(BaseModel):
    """How the thesis differs from the Accepted thesis `house_thesis_id`: by forecasts that can't both hold
    (`forecast`), or by opposite sentiment (`sentiment`)."""

    kind: str
    house_thesis_id: str
    pm_forecast: Forecast | None = None
    house_forecast: Forecast | None = None


class Thesis(BaseModel):
    """`kind` is its color and icon for the PM (`alert`, `pm`, `house`, `none`), `group` its status filter
    (`alert`, `draft`, `open`, `accept`, `reject` or `archived`), and `whose` its dot (`pm`, `house`, `none`).
    `archived` marks a thesis a front end hides by default; an archived thesis is never in `lead`."""

    id: str
    statement: str
    sentiment: str
    status: str
    owner: str | None = None
    created_at: str
    updated_at: str
    kind: str
    group: str
    whose: str
    mine: bool
    difference: Difference | None = None
    archived: bool = False


class MarketThesis(BaseModel):
    id: str
    statement: str
    sentiment: str


class MarketRecord(BaseModel):
    """A record linked to a market thesis in the last 30 days, on one `side`."""

    id: str
    name: str
    date: str | None = None
    kind: str | None = None
    side: str


class EarlierVersion(BaseModel):
    id: str
    as_of: str
    sentiment: str
    summary: str


class Market(BaseModel):
    """The active market version."""

    id: str
    sentiment: str
    summary: str
    support_strength: str | None = None
    conviction: str | None = None
    as_of: str | None = None
    market_theses: list[MarketThesis]
    recent_records: list[MarketRecord]
    earlier_versions: list[EarlierVersion]


class Question(BaseModel):
    """A question on a catalyst's event; its wording is `labels["question_<number>"]`."""

    number: int
    catalyst_id: str
    thesis_id: str
    event_id: str | None = None
    subject: str
    polarity: str


class Target(BaseModel):
    """A thesis that a New evidence record bears on."""

    thesis_id: str
    polarity: str


class Suggestion(BaseModel):
    id: str
    name: str
    date: str
    summary: str | None = None
    author: str | None = None
    targets: list[Target]


class Changed(BaseModel):
    """A `question`, a `suggestion` (`record`) or the `consensus` rebuilt (`market_version_id`)."""

    kind: str
    date: str | None = None
    question: Question | None = None
    record: Suggestion | None = None
    market_version_id: str | None = None


class Upcoming(BaseModel):
    date: str
    date_kind: str
    catalyst_id: str
    thesis_id: str
    text: str
    polarity: str


class Note(BaseModel):
    """A logged note about the company: `primary` when it was written from the company's page, else a note whose
    extraction recorded the company (Mentioned in). `date` is its publish date, else the day it was ingested."""

    file: str
    doc_id: str
    primary: bool
    date: str
    ingested_at: str
    publish_date: str | None = None


class CompanyResponse(BaseModel):
    """The Company screen and its See all screens. `lead` lists the Theses panel's thesis ids in order; `theses`
    is every thesis, last edited first."""

    today: str
    pm: str | None = None
    pm_choices: list[str]
    labels: dict[str, str]
    company: CompanyRef
    lead: list[str]
    theses: list[Thesis]
    market: Market | None = None
    changed: list[Changed]
    upcoming: list[Upcoming]
    # Primary notes first, then Mentioned in, each newest first.
    notes: list[Note] = []


class HomeChanged(BaseModel):
    company: CompanyRef
    last: str | None = None
    questions: int
    new_evidence: int
    consensus_rebuilt: bool


class HomeUpcoming(Upcoming):
    company: CompanyRef


class HomeResponse(BaseModel):
    """Home for one PM: What changed on their companies and Coming up on their own theses."""

    today: str
    pm: str | None = None
    pm_choices: list[str]
    changed: list[HomeChanged]
    upcoming: list[HomeUpcoming]


class MarketRef(BaseModel):
    id: str
    sentiment: str | None = None


class CoverageCompany(BaseModel):
    id: str
    name: str
    ticker: str | None = None
    mine: bool
    status: str | None = None
    market: MarketRef | None = None
    last_change: str | None = None


class CoverageResponse(BaseModel):
    """Every company, newest last change first, each marked Mine or not."""

    pm: str | None = None
    companies: list[CoverageCompany]


def _ref(ref: screens.CompanyRef) -> CompanyRef:
    return CompanyRef(id=ref.id, name=ref.name, ticker=ref.ticker)


def _forecast(test: screens.ForecastTest | None) -> Forecast | None:
    if test is None:
        return None
    return Forecast(id=test.id, metric=test.metric, operator=test.operator, threshold=test.threshold,
                    period=Period.model_validate({"start": test.period_start, "end": test.period_end}),
                    accounting_basis=test.accounting_basis)


def _thesis(row: screens.MobileThesisRow) -> Thesis:
    d = row.difference
    return Thesis(
        id=row.thesis_id, statement=row.statement, sentiment=row.sentiment, status=row.status, owner=row.owner,
        created_at=row.created_at, updated_at=row.updated_at, kind=row.kind, group=row.group, whose=row.whose,
        mine=row.mine, archived=row.archived,
        difference=None if d is None else Difference(kind=d.kind, house_thesis_id=d.house_thesis_id,
                                                      pm_forecast=_forecast(d.pm_test),
                                                      house_forecast=_forecast(d.house_test)),
    )


def _market(m: screens.MarketConsensus | None) -> Market | None:
    if m is None:
        return None
    return Market(
        id=m.id, sentiment=m.sentiment, summary=m.summary, support_strength=m.support_strength,
        conviction=m.conviction, as_of=m.as_of,
        market_theses=[MarketThesis(id=t.id, statement=t.statement, sentiment=t.sentiment) for t in m.market_theses],
        recent_records=[MarketRecord(id=r.id, name=r.name, date=r.date, kind=r.kind, side=r.side)
                        for r in m.recent_records],
        earlier_versions=[EarlierVersion(id=v.id, as_of=v.as_of, sentiment=v.sentiment, summary=v.summary)
                          for v in m.earlier_versions],
    )


def _changed(row: screens.ChangedRow) -> Changed:
    q, s = row.question, row.suggestion
    return Changed(
        kind=row.kind, date=row.date, market_version_id=row.market_version_id,
        question=None if q is None else Question(number=q.number, catalyst_id=q.catalyst_id, thesis_id=q.thesis_id,
                                                 event_id=q.event_id, subject=q.subject, polarity=q.polarity),
        record=None if s is None else Suggestion(
            id=s.node_id, name=s.name, date=s.date, summary=s.summary, author=s.author,
            targets=[Target(thesis_id=t.thesis_id, polarity=t.polarity) for t in s.targets],
        ),
    )


def _upcoming(row: screens.UpcomingRow) -> Upcoming:
    return Upcoming(date=row.date, date_kind=row.date_kind, catalyst_id=row.catalyst_id, thesis_id=row.thesis_id,
                    text=row.text, polarity=row.polarity)


def build_router(shell: WebShell) -> APIRouter:
    router = APIRouter()
    settings = shell.settings

    @router.get("/api/home", response_model=HomeResponse, response_model_exclude_none=True)
    def home(request: Request, pm: str = "") -> HomeResponse:
        lang = shell.lang(request)
        with shell.open_db(lang) as db:
            screen = screens.home(db, pm.strip(), settings.current_day(), settings.team_pms)
        return HomeResponse(
            today=screen.today, pm=screen.pm or None, pm_choices=list(screen.pm_choices),
            changed=[HomeChanged(company=_ref(r.company), last=r.last, questions=r.questions,
                                 new_evidence=r.new_evidence, consensus_rebuilt=r.consensus_rebuilt)
                     for r in screen.changed],
            upcoming=[HomeUpcoming(company=_ref(r.company), **_upcoming(r.row).model_dump()) for r in screen.upcoming],
        )

    @router.get("/api/coverage", response_model=CoverageResponse, response_model_exclude_none=True)
    def coverage(request: Request, pm: str = "") -> CoverageResponse:
        lang = shell.lang(request)
        with shell.open_db(lang) as db:
            screen = screens.coverage(db, pm.strip(), settings.current_day())
        return CoverageResponse(pm=screen.pm or None, companies=[
            CoverageCompany(
                id=r.company.id, name=r.company.name, ticker=r.company.ticker, mine=r.mine, status=r.status,
                market=None if r.market_version_id is None else MarketRef(id=r.market_version_id,
                                                                          sentiment=r.market_sentiment),
                last_change=r.last_change,
            )
            for r in screen.companies
        ])

    @router.get("/api/companies/{company_id}", response_model=CompanyResponse, response_model_exclude_none=True)
    def company(request: Request, company_id: str, pm: str = "") -> CompanyResponse:
        lang = shell.lang(request)
        with shell.open_db(lang) as db:
            try:
                screen = screens.company(db, company_id, pm=pm.strip(), today=settings.current_day(),
                                         team_pms=settings.team_pms, lang=lang)
            except KeyError as exc:
                raise HTTPException(
                    status_code=404,
                    detail=translate("api.entity_not_found", lang=lang, entity_id=company_id),
                ) from exc
        return CompanyResponse(
            today=screen.today, pm=screen.pm or None, pm_choices=list(screen.pm_choices), labels=screen.labels,
            company=_ref(screen.company), lead=[r.thesis_id for r in screen.lead],
            theses=[_thesis(r) for r in screen.theses], market=_market(screen.market),
            changed=[_changed(r) for r in screen.changed], upcoming=[_upcoming(r) for r in screen.upcoming],
            notes=[Note(file=r.file, doc_id=r.doc_id, primary=r.primary, date=r.date, ingested_at=r.ingested_at,
                        publish_date=r.publish_date) for r in screen.notes],
        )

    return router
