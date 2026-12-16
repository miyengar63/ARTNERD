# ART Pulse — Jira Sprint Predictability pilot

Only Committed vs Completed Story Points is in scope. Cycle Time, UAT Defect Leakage and
the remaining cards are unchanged. This phase adds a **local API validation endpoint**;
the original cockpit frontend has not yet been connected to real Jira data.

## Setup

Use the approved Jira Cloud authentication and local profile from JIRA-SETUP.md.
Before starting the backend, set these environment variables in the same PowerShell window
using the confirmed project and board IDs (replace the placeholders locally):

```powershell
$env:JIRA_PROJECT_KEY = "<confirmed project key>"
$env:JIRA_BOARD_IDS = "<shift-planning-id>,<validation-id>,<kpi-id>"
$env:SPRING_PROFILES_ACTIVE = "jira-local"
mvn spring-boot:run
```

Story Points field: `customfield_10052`. Sprint field: `customfield_10020`.
The code does not embed credentials, company URL, project key or actual board IDs.

## Verify one closed sprint

1. Check `http://127.0.0.1:8080/api/jira/check`.
2. Open `http://127.0.0.1:8080/api/jira/boards/<boardId>/sprints` and select a
   sprint with state `closed`. Use its numeric Jira sprint ID, not its display number.
3. Open:
   `http://127.0.0.1:8080/api/jira/boards/<boardId>/sprints/<sprintId>/predictability`
4. Compare the summary numbers and the issue-level breakdown in `issues` with the Jira
   Sprint Report, using the same definition (including Cancelled). Jira's own chart may
   count work or estimate changes differently, so compare individual issues when needed.

Example response excerpt with synthetic values:

```json
{
  "source": "jira",
  "validationStatus": "pilot-unverified",
  "state": "closed",
  "committed": 23,
  "added": 7,
  "removed": 5,
  "revisedTotal": 25,
  "originalCompleted": 15,
  "additionalCompleted": 7,
  "completed": 22,
  "predictability": 65.2174,
  "scopeCompletion": 88.0000,
  "tone": "bad"
}
```

This does not represent actual Jira data. Active sprints return the original and current
scope numbers, but the completed fields, final predictability and scope completion are
null. Future sprints are not calculated. A zero baseline is N/A, not 0% predictability.

## Calculation rules

- Story, Task and Bug are included if estimated; no fixed Bug points are invented.
- For a closed sprint, the cutoff is Jira's actual completeDate, never today's status.
  Use activatedDate if present, otherwise startDate. Verify the fallback against the
  sprint's actual activation history.
- Reconstruct issue membership, estimate, type and status from field values plus changes
  after each cutoff. The cutoff includes changes recorded at exactly that timestamp.
- Done status category includes Done and Cancelled per the agreed rule.
- Compare membership and estimates at sprint start and closure (or now for an active
  sprint). Removed originals are still included in the baseline denominator.
- Estimate increases contribute to added points, estimate decreases to removed points.
  An issue added and then removed between the two snapshots has zero net effect. This
  measures net scope change, not total churn.
- For a retained completed original issue, its original completed credit is the lower
  of its start and closing estimates; any increase completed is additional completion.
  A wholly added completed issue contributes to additional completion. This keeps
  original and additional completed values consistent with the closing SP total.
- Predictability = original completed / original commitment × 100 (capped at 100).
  Scope completion = completed / revised total × 100.
- Green ≥85%; amber 80% to below 85%; red below 80%. The API returns 4 decimal places,
  allowing the existing chart to round for display.
- Null estimates count as zero points and are reported separately. A relevant issue
  with inaccessible/missing field definitions or an unresolvable history fails validation.

## Pilot boundaries and technical dependencies

The service only uses endpoints that read Jira. It reads the sprint by actual ID, queries
the enhanced JQL API, retrieves paginated filtered changelogs through the read-only bulk
fetch POST and looks up the current status categories. The bulk fetch POST is a data
retrieval operation; the connector does not create, edit or transition issues.

The candidate query includes visible issues in the **current confirmed project** whose
Sprint field matches the requested sprint or whose latest update is on/after the sprint
start date (with a date buffer for time zones), and that were created by the cutoff.
This is deliberately broader than current sprint membership so removed issues can be
found. Deleted, archived, moved-to-another-project or restricted issues may be absent.
The pilot will reject shared sprints that originate on a different board. It does not apply
board-specific JQL or create a PI association yet; validate that sprint IDs are unique to
the use cases and the chosen project's membership is the intended scope. A production
implementation needs project/board scope mapping and persistent sprint-start snapshots.

Historical statuses use today's status category definitions, so a workflow category change
over time cannot be reconstructed from issue history alone. Older/name-only or otherwise
unsupported sprint changelog formats will be rejected rather than guessed. Concurrent
updates, malformed responses, repeated pagination tokens, and candidate/page limits
fail the request instead of returning partial figures. Jira search may also be temporarily
stale. A single request can take some time, depending on issue and history volume.

Do not deploy the local profile to a shared host. The endpoint returns issue keys and
point/status breakdowns for local reconciliation. Do not export real Jira results to the
personal GitHub repository or paste confidential records into chat. The next step is to
validate the numbers against Jira and use the company-hosted authenticated API. The end-to-end build and automatic Fix Version PI discovery are described in JIRA-E2E.md. Other KPIs remain illustrative.

Official API references and token scope requirements:
- https://developer.atlassian.com/cloud/jira/software/rest/api-group-sprint/
- https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/
- https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/
- https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-workflow-statuses/

## Testing

The JDK-only transport and calculation smoke tests are included and can be run from the
repository root. They use only synthetic data.

```powershell
New-Item -ItemType Directory -Force backend/target/jira-smoke | Out-Null
javac --release 17 --add-modules jdk.httpserver -d backend/target/jira-smoke backend/src/main/java/com/example/artkpi/jira/JiraReadClient.java backend/src/main/java/com/example/artkpi/jira/SprintPredictability.java backend/src/test/java/com/example/artkpi/jira/JiraReadClientSmokeTest.java backend/src/test/java/com/example/artkpi/jira/SprintPredictabilitySmokeTest.java
java --add-modules jdk.httpserver -cp backend/target/jira-smoke com.example.artkpi.jira.JiraReadClientSmokeTest
java -cp backend/target/jira-smoke com.example.artkpi.jira.SprintPredictabilitySmokeTest
```

The two tests passed in the build workspace using Java 21 with Java 17 source/target.
The complete Spring Boot Maven build and live Jira calls were not executed; Maven and
company Jira credentials/access are not available in this workspace.
