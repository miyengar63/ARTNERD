# ART Pulse — end-to-end Sprint Predictability

## Two isolated modes

| Build | What is displayed | Hosting |
|---|---|---|
| Default GitHub Pages/demo | Original illustrative data and cockpit design; makes no Jira requests | Personal Pages |
| Live application | Jira Story Points and predictability in the Team Performance card, quick look, KPI summary, chart, Sprint Details table; other metrics explicitly illustrative | Local company workstation or company-approved authenticated host |

The live UI is switched on using the non-secret build variable `VITE_JIRA_LIVE=true`.
The live app calls its same-origin Spring Boot API. Never put credentials in Vite variables,
frontend code, generated static JSON, Pages artifacts, chat or repository contents.
The old Pages deployment explicitly builds with `VITE_JIRA_LIVE=false`; it does not use
Jira credentials or data. The separate manually dispatched live workflow is guarded to
private repositories. It produces a credential-free JAR; it does not deploy a public live site.

## Step 1 — Local configuration

Use a company-approved Jira Cloud credential. Consult JIRA-SETUP.md for scoped-token base URL,
authentication and permissions. In PowerShell at the extracted project root, replace the
placeholders with your agreed Jira project and board IDs:

```powershell
$env:JIRA_BASE_URL = "<approved Jira API base URL>"
$env:JIRA_EMAIL = "<approved Atlassian account email>"
$secret = Read-Host "Enter approved Jira API token" -AsSecureString
$env:JIRA_API_TOKEN = [System.Net.NetworkCredential]::new("", $secret).Password
Remove-Variable secret
$env:JIRA_PROJECT_KEY = "<project key>"
$env:JIRA_BOARD_IDS = "<shift-id>,<validation-id>,<kpi-id>"
$env:JIRA_BOARD_MAP_JSON = '{"Shift Planning":111,"Validation Portal":222,"FEPLAS KPI Dashboard":333}'
$env:SPRING_PROFILES_ACTIVE = "jira-local"
```

The numbers above are placeholders only. Board names in the JSON are the exact use-case
names from the UI; replace their values with the confirmed IDs. No Jira company URL, API token,
account email, actual project/board IDs or actual sprint dates have been embedded in the
application or public workflow.

## Step 2 — Automatic PI discovery from Fix Versions

No manual PI calendar, sprint IDs or PI JSON configuration is needed. Create/maintain the
PI Fix Versions in the Jira project Releases panel. Each PI needs a recognizable name,
start date and release date. For example (illustrative dates only):

| Fix Version | Start date | Release date |
|---|---|---|
| PI 26.4 | 2026-10-01 | 2026-12-23 |
| PI 27.1 | 2026-12-24 | 2027-03-17 |

Accepted names are PI 26.4, PI-26.4, PI26.4, PI 2026.4, and bare 26.4.
Use an explicit PI prefix wherever possible to avoid ambiguity with version names that
represent other software releases. This assumes PI-named versions are authoritative PI
calendar records, not per-feature release artifacts. Other version names are ignored.
A matching PI without complete dates, duplicate PI identifiers, or overlapping PI date
ranges is an error; no PI dates are guessed.

The backend calls the project's read-only Fix Versions endpoint
`GET /rest/api/3/project/{projectKey}/versions` and retrieves the three boards' Sprint
metadata. Use company-approved read scopes (including the project-version read scope as
applicable). Dates are treated as calendar dates; the current day defaults to UTC
(optionally set `JIRA_PI_TIME_ZONE` to the ART's IANA time zone, such as Europe/Berlin).

- The most recently started PI version is current. Not-yet-started versions are excluded.
- Before PI 27.1 starts, PI 26.4 remains current; on PI 27.1's start date, PI 27.1 is
  current and PI 26.4 is historical, without modifying the app or GitHub secrets.
- Only existing started PI versions are shown, in date order, up to five. If ARTNERD has
  only one PI, the selector shows exactly that one PI; no fabricated history is created.
- Release dates are inclusive. If two PIs share the handover date, it belongs to the newer
  PI. Overlap beyond a handover date is rejected. A gap leaves the last started PI as current
  until the next starts.
- Sprint membership in a PI uses its actual Jira start date inside the PI date window.
  The PI is expected to contain four roughly aligned sprint slots. To preserve slot identity
  if a sprint is missing, each actual start is matched to the nearest of four nominal start
  dates across the PI's duration. Multiple sprints in one board/slot or a late out-of-cadence
  sprint fail validation rather than shifting sprint numbers. Irregular cadence may need
  an approved calendar correction or a different mapping rule.
- A future slot without a dated Jira sprint is shown as not started; a missing slot whose
  expected date has arrived is marked unmapped, not zero points. State is taken from Jira
  when a real sprint is present. An undated future sprint cannot be assigned by dates.
- On initial load, manual refresh or a periodic five-minute mapping check while the visible
  live page is open, the selector follows a newly started PI if the user was viewing the
  previous current PI. A deliberately selected historical PI is retained while available.

No `JIRA_PI_CONFIG_JSON` secret or `map-pi.ps1` script is required. The three board IDs
and project key still need one-time setup.

## Step 3 — Run local live app

Requires Java 17+ JDK, Maven, Node.js 20+, npm and approved Jira network access.

Single executable application with frontend bundled into Spring Boot:
```powershell
./scripts/build-live.ps1
java -jar backend/target/art-kpi-api-0.1.0.jar
```
Open http://127.0.0.1:8080. The `jira-local` profile binds only to loopback.

Alternatively run the backend (`cd backend; mvn spring-boot:run`), then in another
PowerShell window run `cd frontend; npm install; $env:VITE_JIRA_LIVE="true"; npm run dev`.
The local Vite server proxies /api to the local backend. Open http://127.0.0.1:5173.
Do not expose the dev server or local profile to the network.

In either mode, check http://127.0.0.1:8080/api/jira/check and
http://127.0.0.1:8080/api/jira/live/config before using the dashboard. The app loads one
slot at a time for the selected scope; it may take a while on the first Jira history request.
The refresh button clears cache and re-reads Jira metadata and metrics. The last refreshed
timestamp is based on a successful Jira metric response, not a fake current time.

## Step 4 — GitHub Actions (private company repo only)

Do not configure company Jira credentials in your personal/public repository.
After transferring the code to the approved private company repository, create an
approved GitHub Actions environment named `company-jira` with access restrictions.
In Settings → Secrets and variables → Actions (or environment secrets), configure:

- `JIRA_BASE_URL`
- `JIRA_EMAIL`
- `JIRA_API_TOKEN`
- `JIRA_PROJECT_KEY`
- `JIRA_BOARD_IDS`
- `JIRA_BOARD_MAP_JSON`

Use the company-approved authentication/network policy; if tokens are scoped, use the
Atlassian gateway base URL. The existing local transport is email/API-token authentication,
not OAuth/enterprise SSO.

Run **Build Jira-connected application (private company repository)** from Actions.
It builds both frontend and Spring Boot, runs synthetic data-contract, calculation and PI rollover tests,
and produces a downloadable `art-pulse-live-app` artifact containing the executable JAR.
Select `verify_jira=true` only if approved: a separate job starts the JAR on the runner,
uses environment secrets, verifies connection and one closed sprint, and logs only
success/failure. No data output or credentials are uploaded. If the approved Jira network
is not reachable from GitHub-hosted runners, configure the workflow to use a company-approved
runner before enabling verification. Protect the workflow and environment from unauthorized
edits and restrict who can run it. A private repository alone is not approval for transferring
company data to third-party runners.

The JAR is only a build artifact: GitHub Actions secrets are available during that job,
not automatically at application runtime. On the company host, inject the same configuration
through the organization's approved runtime secret manager and start with `jira-local`
behind an authenticated, authorized, company-managed same-origin reverse proxy on the same
machine. Keep the backend bound to loopback. Real SSO, team-level access control, hosting
target and deployment credentials are company-specific and are not provided by this project.
Do not expose or proxy either /api/jira/ or the app without access control. No live deploy
target has been assumed because your hosting platform has not been specified.

## Data behavior

- Actual Story, Task, Bug Story Points from customfield_10052 and sprint customfield_10020.
- Done category includes Done and Cancelled at sprint closure; cancelled points count by
  agreement. Active sprint completion and predictability remain unavailable.
- Net scope changes include additions/removals and re-estimation. Original/additional
  completion segments and PI ratios use the same calculation.
- No fallback to illustrative Story Points in live mode. Missing permissions, histories,
  mapping, future sprints or API failures render unavailable/blank.
- ART aggregates require every relevant mapped use case. If the same issue appears in
  multiple use cases within a slot, ART aggregation fails instead of double counting.
- Closed sprint results are cached 15 minutes; active results one minute; config two minutes.
  Frontend reads are cached until manual refresh. Cache is in-memory and not persisted.
- The detailed pilot endpoint remains available locally for reconciliation, while the live
  API exposes aggregate metrics only. Cycle Time, Defect Leakage and other dimensions are
  still illustrative, labeled accordingly.
- Historical reconstruction has the same pilot limitations described in
  JIRA-PREDICTABILITY.md: invisible/deleted/moved/archived issues, historical status-category
  changes, unsupported sprint history formats, and current-project candidate scope. Validate
  against a real closed sprint. This implementation assumes each board's origin sprint maps
  to the intended use case; shared boards/filter-specific scope need approved business mapping.
  Net snapshots are not complete add/remove churn. No persistent baseline ingestion yet.

## Tests and validation limits

The Java synthetic transport, calculation, and automatic PI-calendar rollover tests passed, as did the Node synthetic data
source test, synthetic chart/table render checks and JS syntax checks. The new Java service source passed a syntax/type check
with minimal dependency signature stubs; this is not a Maven build. No live credentials
or Jira data were used. The workspace did not have Maven, full Node build dependencies,
or a working Chromium binary, so complete Spring Boot packaging, Vite build and browser
UI execution could not be verified here. The private workflow performs the actual builds
and synthetic tests; run the optional browser fixture test on a machine with Playwright
and Chromium before approving deployment:

```powershell
cd frontend
npm install --no-save playwright
npx playwright install chromium
node tests/check-data-source.mjs
node tests/check-render.mjs
node tests/check-cockpit.mjs
```

This is an end-to-end implementation prepared for real Jira, not a claim that the real
company Jira integration has been connected or its figures validated. No production hosting
or SSO was configured, and the personal demo remains unchanged in its data source.
