# Ontalpha core journey

This page is the product journey that every Ontalpha screen serves, on desktop
and on a phone. [desktop-demo-journey.md](desktop-demo-journey.md) and the
[mobile epic](../proposals/epics/mobile.md) each say how their screens carry it
and add nothing to it. The stored meaning of each record is in
[claims.md](../architecture/claims.md) and
[thesis-forecasts.md](../architecture/thesis-forecasts.md).

## Two jobs

1. **Log and check.** A PM logs what they read or heard in seconds, and sees at
   once whether it agrees or clashes with what we already hold.
2. **See what changed.** When new information arrives, the PM sees how it
   differs from what we held before, and which forecast or thesis it touches.

## Three points of view

Every company shows the same three, side by side.

| Point of view | What it is | Stored as |
| --- | --- | --- |
| **Market consensus** | What the market believes, synthesized from outside sources. PM views are left out | The active market version (`claim_market_versions`) and its market theses |
| **PM view** | One PM's theses on the company, at any status, with their forecasts | `claim_theses` rows whose owner is that PM. **Not built:** needs the owner field below |
| **House view** | What the team has settled: the Accepted theses and their forecasts | `claim_theses` with status Accept |

**Not built.** Today the House view and its forecast conflicts count every
non-rejected thesis, Undecided included (claims.md rule 7 and
thesis-forecasts.md). Narrowing it to Accepted theses changes those rules and
the House view screens, so it goes through the proposal pipeline with the owner
field.

The PM view and the House view differ when a PM owns a thesis the team hasn't
accepted, or when the PM's forecast and an Accepted forecast can't both hold for
the same metric and period. The forecast comparison rules in
[thesis-forecasts.md](../architecture/thesis-forecasts.md) find the second case.

### Thesis owner

Each thesis has an **owner**: the PM who wrote it. It's a plain field set when
the thesis is added, chosen from the team's PMs. Login comes later and changes
nothing here: it only fills the field for the person signed in. Until then, any
PM can settle any thesis, as today. Settling stays the PM's job: the app never
accepts or rejects anything.

**Not built.** This needs an `owner` column on `claim_theses` and a list of the
team's PMs to choose from. It changes the rule in claims.md that nothing stores
who wrote a thesis, so it goes through the proposal pipeline before any screen
shows it.

## The quarterly loop

A public company's thesis is tested every quarter, at its earnings.

1. **Before the quarter.** A PM writes or updates a thesis with a forecast for
   the coming reporting period, such as "FY27 Q1 revenue growth at least 10%
   year over year", next to market consensus. Catalysts are the dated events that
   drive a forecast; each names the forecasts it drives.
2. **During the quarter.** Notes come in (job 1). Each one shows which theses
   and forecasts it touches. A new event can raise a question about a catalyst's
   event, never about a prediction. An outside view or rumor is shown as evidence
   and never asks anything.
3. **At earnings.** The reported numbers appear beside each forecast for that
   period, with their source. The app shows them and never says whether a
   forecast was met.
4. **The PM decides.** The PM grades the forecasts, Came true or Did not come
   true, once their period has ended, and accepts, rejects or reopens the thesis,
   with a reason. A thesis needs a forecast to be settled. The House view changes
   only here.
5. **Next quarter.** The PM writes forecasts for the next period. Past calls show
   which part of an old call was wrong: the event, the timing or the reasoning.

## What every screen must let the PM do

| Step | The PM can | Shown from |
| --- | --- | --- |
| Log | Paste or dictate a note, and process it | `POST /api/notes`, `POST /api/notes/process` |
| Check | Read a receipt: the theses and forecasts it touches, any question it raised, and whether market consensus moved | Process note output, suggested evidence links |
| Compare | See market consensus, a PM view and the House view on one company | Consensus, `claim_theses`, `claim_forecasts` |
| Watch | See this quarter's forecasts and the next dates that test them | `claim_forecasts`, `claim_catalysts`, upcoming events |
| Decide | Grade a forecast, or settle or reopen a thesis | Claim jobs through the worker |
