# ART Pulse — Jira integration, Phase 1

## What is included

The original Executive Steering Cockpit is unchanged, including all six cards, modernization
pill, filters, animations and illustrative Team Performance charts. GitHub Pages continues to
deploy only the frontend. This stage adds Jira Cloud connectivity to the existing Spring Boot
backend; it does not replace any dashboard data with live data.

| Endpoint on the local backend | Purpose |
|---|---|
| GET /api/jira/check | Verify authenticated Jira access; return only connection status and configured board IDs |
| GET /api/jira/boards | List board IDs explicitly configured by the operator (not a Jira access check) |
| GET /api/jira/boards/{boardId}/sprints | Fetch closed, active and future sprint metadata, with pagination and unique sprint IDs |
| GET /api/jira/fields | Discover relevant visible Jira field names and IDs for mapping (not issue records) |

All new endpoints require the opt-in `jira-local` profile. The profile binds to 127.0.0.1 by
default. It is a single-user local development profile, not an authenticated production API.
Do not expose it over the network or use it for shared access.

## 1. Prerequisites

- Approved access to your company's Jira Cloud and permission to browse the relevant boards.
- An organization-approved authentication method. This local connector supports an Atlassian
  account email and API token via Basic authentication. If your company requires OAuth, a
  different auth flow, or Jira Data Center, stop here and adapt the connector before using it.
- JDK 17 or later and Maven 3.6.3 or later (`java -version`, `mvn -version`).
- Company network/VPN or configured approved proxy, if required.
- Confirm the actual board IDs of Shift Planning, FEPLAS KPI Dashboard and Validation Portal.
  Do not assume that previously used NERD board IDs map to these use cases.

Use approved read-only scopes, short-lived credentials, and least-privilege permissions. For a
scoped token, use the Atlassian gateway with the correct cloud ID:
`https://api.atlassian.com/ex/jira/<cloudId>`. For an approved unscoped Cloud token, use
the Jira site base URL (for example `https://example.atlassian.net`). Do not include
`/rest/api/3`, a board path or a query in the base URL.

Phase 1 read operations are Jira Cloud's current-user, sprint-list and field-list APIs. The Sprint Predictability pilot adds read-only issue search and changelog requests; see JIRA-PREDICTABILITY.md.
Check their official scope requirements when issuing a scoped token:
- https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-myself/#api-rest-api-3-myself-get
- https://developer.atlassian.com/cloud/jira/software/rest/api-group-board/#api-rest-agile-1-0-board-boardid-sprint-get
- https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-fields/#api-rest-api-3-field-get
- https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/

## 2. Connect locally (Windows PowerShell)

Extract this project. In PowerShell, open its backend directory. Configure the values locally;
replace the example URL and email. Leave the board list empty until the correct IDs are known.

```powershell
cd backend
$env:JIRA_BASE_URL = "https://example.atlassian.net"
$env:JIRA_EMAIL = "your-work-email@example.com"
$env:JIRA_BOARD_IDS = ""
$secret = Read-Host "Enter approved Jira API token" -AsSecureString
$env:JIRA_API_TOKEN = [System.Net.NetworkCredential]::new("", $secret).Password
Remove-Variable secret
$env:SPRING_PROFILES_ACTIVE = "jira-local"
mvn spring-boot:run
```

Once board IDs are confirmed, stop the backend, set `JIRA_BOARD_IDS` to their actual
comma-separated positive integers in this same PowerShell session, and restart. (The
allowlist is empty by default, so no board sprint list can be requested until configured.)

Keep credentials only in the local environment or an approved company secret store.
Do not put them in `main.jsx`, Vite variables, GitHub commits, issue comments, chat, logs or
static JSON files. Do not add real Jira data to a personal/public GitHub repository.

## 3. Test in order

While the backend runs, open these addresses locally in a browser, or use
`Invoke-RestMethod` in a separate local PowerShell window:

1. http://127.0.0.1:8080/api/jira/check
   A successful response resembles:
   ```json
   {"connected":true,"mode":"read-only-discovery","checkedAt":"<UTC timestamp>","configuredBoardIds":[]}
   ```
2. http://127.0.0.1:8080/api/jira/fields
   Review the names and IDs of relevant custom fields. A candidate field is not proof that
   it belongs to a particular project or that its values are populated correctly.
3. http://127.0.0.1:8080/api/jira/boards
   Verify the configured allowlist. For each configured ID, open
   `http://127.0.0.1:8080/api/jira/boards/<actual-board-id>/sprints`.
   Review sprint states and start, end and completion dates. Future sprint dates may be null.

The connector reports Jira authentication (401), permission (403), not found (404) and rate
limit (429) errors without dumping upstream responses or credentials. If it fails, check the
approved authentication method, token scopes, site/gateway URL, network and board permissions.
The response uses a local 502/503 status for upstream failures and includes the Jira HTTP
status when available. Do not share raw error logs or company issue data outside approved tools.

To stop, press Ctrl+C in the backend terminal and run:
```powershell
Remove-Item Env:JIRA_API_TOKEN -ErrorAction SilentlyContinue
Remove-Item Env:JIRA_EMAIL -ErrorAction SilentlyContinue
Remove-Item Env:JIRA_BASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:JIRA_BOARD_IDS -ErrorAction SilentlyContinue
Remove-Item Env:JIRA_PROJECT_KEY -ErrorAction SilentlyContinue
Remove-Item Env:SPRING_PROFILES_ACTIVE -ErrorAction SilentlyContinue
```

## 4. Team Performance mapping and later phases

| Mapping | Decision needed |
|---|---|
| Jira location | Jira Cloud API base and approved corporate authentication |
| ART/use cases | Project key, board IDs and board filters/JQL; deduplicate issues across overlapping boards |
| PI history | Source of PI boundaries and mapping of the four sprint slots per PI |
| Cycle Time | Story issue type, first/relevant In Progress transition, Done definition (including whether Waiting for approval counts), sprint attribution and target |
| Defect Leakage | Issue types, severity field (or Priority if approved), High/Critical/Blocker mapped values, INT/UAT environmental labels or field, UAT deployment/measurement cutoff |
| Predictability | Story Points field, commitment snapshot at sprint start, added/removed work and original/additional completion at sprint close, and the approved predictability formula |
| Access | Who may view which project/use case, and approved company hosting and secrets |

For current Jira Cloud releases, inspect the enhanced sprint issue endpoint rather than
building against the legacy board-sprint issue endpoint that Atlassian says is being removed:
https://developer.atlassian.com/cloud/jira/software/rest/api-group-board/

A current Sprint membership field alone cannot reconstruct what was committed at sprint start.
Use issue history or persisted sprint-start snapshots and issue status/points as of sprint
closure, not present-day status. Missing values must be shown as unavailable, not zero.
Defect leakage should remain pending until UAT measurement is possible, even for a closed
sprint. Confirm the approved metric rules before replacing the current mock calculations.

The production plan is a company-hosted backend with approved SSO/access control and
server-side credentials, a same-origin authenticated frontend API, paginated incremental
ingestion/caching and a genuine last-successful-refresh timestamp. No confidential Jira data
should be exposed on the personal GitHub Pages demo. Delivery and Pipeline & Outlook can
follow once the relevant Jira hierarchy, PI baseline and statuses are confirmed. The other
dimensions and modernization pill remain illustrative until approved data sources exist.

## Validation

The JDK-only transport smoke test uses a local fake HTTP server, synthetic data and dummy
credentials. It checks authentication headers, scoped API URL paths, safe handling of errors
and redirect blocking. No actual Jira calls are made by the test.

To run with a full JDK from the project root (PowerShell):
```powershell
New-Item -ItemType Directory -Force backend/target/jira-smoke | Out-Null
javac --release 17 --add-modules jdk.httpserver -d backend/target/jira-smoke backend/src/main/java/com/example/artkpi/jira/JiraReadClient.java backend/src/test/java/com/example/artkpi/jira/JiraReadClientSmokeTest.java
java --add-modules jdk.httpserver -cp backend/target/jira-smoke com.example.artkpi.jira.JiraReadClientSmokeTest
```

The transport smoke test passed in the build workspace on Java 21 using Java 17 source and
target syntax. A full Spring Boot Maven build and live Jira response validation remain to
be performed on the approved company environment; Maven was unavailable in the build workspace.
