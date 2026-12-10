"""Mobile routes under `/m`. Read only: every page renders stored records and writes nothing."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse

from stock_ontology.i18n import translate
from stock_ontology.web.research.views import build_mobile_company_context
from stock_ontology.web.shell import WebShell


def build_router(shell: WebShell) -> APIRouter:
    router = APIRouter()
    settings = shell.settings

    @router.get("/m/company/{entity_id}", response_class=HTMLResponse)
    def company(request: Request, entity_id: str, pm: str = "") -> HTMLResponse:
        lang = shell.lang(request)
        with shell.open_db(lang) as db:
            try:
                ctx = build_mobile_company_context(
                    db, entity_id, today=settings.current_day(), pm=pm.strip(), team_pms=settings.team_pms, lang=lang,
                    data_dir=settings.data_dir,
                )
            except KeyError as exc:
                raise HTTPException(
                    status_code=404,
                    detail=translate("api.entity_not_found", lang=lang, entity_id=entity_id),
                ) from exc
        return shell.render_mobile(request, "company.html", ctx, lang)

    return router
