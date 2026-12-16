package com.example.artkpi.jira;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import static com.example.artkpi.jira.SprintPredictability.*;

/** Phase 2 pilot: reconstruct a single sprint from visible Jira data. */
final class JiraPredictabilityService {
    private static final String SP = "customfield_10052";
    private static final String SPRINT = "customfield_10020";
    private static final int MAX_CANDIDATES = 5000;
    private final JiraReadClient jira;
    private final ObjectMapper json;
    private final String project;

    JiraPredictabilityService(JiraReadClient jira, ObjectMapper json, String project) {
        this.jira = jira;
        this.json = json;
        this.project = project == null ? "" : project.trim().toUpperCase(Locale.ROOT);
    }

    Map<String, Object> calculate(int boardId, long sprintId) {
        if (!project.matches("[A-Z][A-Z0-9_]*")) fail("Set JIRA_PROJECT_KEY to the confirmed Jira project key.");
        JsonNode sprint = get("/rest/agile/1.0/sprint/" + sprintId);
        if (sprint.path("id").asLong(-1) != sprintId || sprint.path("originBoardId").asInt(-1) != boardId) {
            fail("Sprint does not originate on the selected board. Shared sprints need explicit scope mapping.");
        }
        String state = sprint.path("state").asText("");
        boolean closed = "closed".equals(state);
        if (!closed && !"active".equals(state)) fail("Only active or closed sprints can be calculated.");
        Instant readStarted = Instant.now();
        String startSource = sprint.path("activatedDate").isTextual() ? "activatedDate" : "startDate";
        Instant start = parseTime(sprint.path(startSource));
        Instant cutoff = closed ? parseTime(sprint.path("completeDate")) : readStarted;
        if (start.isAfter(cutoff) || cutoff.isAfter(readStarted)) fail("Invalid Jira sprint boundary dates.");

        // Search the entire confirmed project, not just current sprint membership:
        // removed issues may no longer match sprint=ID. The date padding covers Jira user time zones.
        LocalDate lower = start.atOffset(ZoneOffset.UTC).toLocalDate().minusDays(2);
        LocalDate upper = cutoff.atOffset(ZoneOffset.UTC).toLocalDate().plusDays(2);
        String jql = "project = " + project + " AND created < \"" + upper + "\" AND "
                + "(sprint = " + sprintId + " OR updated >= \"" + lower + "\") ORDER BY key ASC";
        Map<String, JsonNode> candidates = search(jql);
        // Exclude issues created after the actual cutoff before requesting histories.
        candidates.entrySet().removeIf(e -> parseTime(e.getValue().path("fields").path("created")).isAfter(cutoff));

        Map<String, List<Change>> histories = histories(new ArrayList<>(candidates.keySet()), start);
        Map<String, String> categories = new HashMap<>(), names = new HashMap<>();
        JsonNode statuses = get("/rest/api/3/status");
        if (!statuses.isArray()) fail("Unexpected Jira status metadata.");
        for (JsonNode status : statuses) addStatus(status, categories, names);

        List<Issue> issues = new ArrayList<>();
        for (var entry : candidates.entrySet()) {
            JsonNode record = entry.getValue(), fields = record.path("fields");
            List<Change> history = histories.getOrDefault(entry.getKey(), List.of());
            // Recent edits can race with fetching history. Fail rather than return inconsistent snapshots.
            Instant updated = parseTime(fields.path("updated"));
            if (updated.isAfter(readStarted) || history.stream().anyMatch(h -> h.at().isAfter(updated))) {
                fail("An issue changed while Jira data was being read. Retry the calculation.");
            }
            String key = requiredText(record.path("key"), "issue key");
            JsonNode currentStatus = fields.path("status");
            addStatus(currentStatus, categories, names);
            State current = new State(sprintIds(fields.path(SPRINT)),
                    decimal(fields.path(SP)), requiredText(fields.path("issuetype").path("name"), "issue type"),
                    requiredText(currentStatus.path("id"), "status ID"));
            Issue issue = new Issue(key, parseTime(fields.path("created")), current, history);
            // A missing field differs from an explicit null estimate. Require fields for relevant issues.
            State original = snapshot(issue, start), revised = snapshot(issue, cutoff);
            if ((original.inScope(sprintId) || revised.inScope(sprintId))
                    && (!fields.has(SP) || !fields.has(SPRINT))) {
                fail("A relevant issue lacks the Sprint or Story Points field. Check field context and access.");
            }
            issues.add(issue);
        }
        Result result = SprintPredictability.calculate(sprintId, start, cutoff, closed, issues, categories, names);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("source", "jira");
        out.put("validationStatus", "pilot-unverified");
        out.put("project", project);
        out.put("boardId", boardId);
        out.put("sprintId", sprintId);
        out.put("sprint", sprint.path("name").asText(""));
        out.put("state", state);
        out.put("startSource", startSource);
        out.put("start", start.toString());
        out.put("asOf", cutoff.toString());
        out.put("readAt", readStarted.toString());
        out.put("candidateIssueCount", candidates.size());
        out.put("includedIssueCount", result.items().size());
        out.put("committed", result.committed());
        out.put("added", result.added());
        out.put("removed", result.removed());
        out.put("revisedTotal", result.revised());
        out.put("originalCompleted", result.originalCompleted());
        out.put("additionalCompleted", result.additionalCompleted());
        out.put("completed", result.completed());
        out.put("predictability", result.predictability());
        out.put("scopeCompletion", result.scopeCompletion());
        BigDecimal p = result.predictability();
        out.put("tone", p == null ? "pending" : p.compareTo(BigDecimal.valueOf(85)) >= 0 ? "good"
                : p.compareTo(BigDecimal.valueOf(80)) >= 0 ? "warn" : "bad");
        out.put("originalUnestimated", result.originalUnestimated());
        out.put("revisedUnestimated", result.revisedUnestimated());
        out.put("issues", result.items());
        out.put("limitations", List.of(
                "Visible issues currently in the configured project only; deleted, archived, moved or inaccessible issues may be missing.",
                "Sprint origin board is validated; board-specific JQL and shared-sprint mappings still need verification.",
                "The current workflow status-category mapping is applied to the historical status ID.",
                "Scope changes are net start/end snapshots, including changes in estimates. Transient add/remove churn is not counted.",
                "Null estimates contribute zero points and are counted separately. No denominator means unavailable.",
                "Validate against a known closed sprint before wiring this into the cockpit."));
        return out;
    }

    private Map<String, JsonNode> search(String jql) {
        Map<String, JsonNode> issues = new LinkedHashMap<>();
        String token = "";
        Set<String> tokens = new HashSet<>();
        for (int page = 0; page < 200; page++) {
            String path = "/rest/api/3/search/jql?jql=" + enc(jql)
                    + "&fields=" + enc(String.join(",", SP, SPRINT, "created", "updated", "issuetype", "status"))
                    + "&maxResults=100";
            if (!token.isEmpty()) path += "&nextPageToken=" + enc(token);
            JsonNode data = get(path), rows = data.path("issues");
            if (!rows.isArray()) fail("Unexpected Jira issue search response.");
            for (JsonNode issue : rows) {
                String id = requiredText(issue.path("id"), "issue ID");
                if (issues.putIfAbsent(id, issue) != null) fail("Duplicate issue in paginated Jira search.");
                if (issues.size() > MAX_CANDIDATES) fail("Pilot candidate limit exceeded. Use a project snapshot ingestion design.");
            }
            token = nextToken(data, tokens);
            if (token.isEmpty()) return issues;
        }
        throw failure("Jira search pagination limit reached.");
    }

    private Map<String, List<Change>> histories(List<String> ids, Instant start) {
        Map<String, List<Change>> result = new HashMap<>();
        Map<String, Set<Long>> seen = new HashMap<>();
        // At most 250 issues per read-only bulk request; paginate each batch.
        for (int i = 0; i < ids.size(); i += 250) {
            List<String> batch = ids.subList(i, Math.min(i + 250, ids.size()));
            Set<String> batchIds = new HashSet<>(batch), tokens = new HashSet<>();
            String token = "";
            boolean finished = false;
            for (int page = 0; page < 500; page++) {
                Map<String, Object> body = new LinkedHashMap<>();
                body.put("issueIdsOrKeys", batch);
                body.put("fieldIds", List.of(SP, SPRINT, "status", "issuetype"));
                body.put("maxResults", 1000);
                if (!token.isEmpty()) body.put("nextPageToken", token);
                JsonNode data;
                try { data = parse(jira.bulkChangelog(json.writeValueAsString(body))); }
                catch (JsonProcessingException e) { throw failure("Could not encode Jira history query."); }
                JsonNode rows = data.path("issueChangeLogs");
                if (!rows.isArray()) fail("Unexpected Jira bulk history response.");
                for (JsonNode row : rows) {
                    String id = requiredText(row.path("issueId"), "history issue ID");
                    if (!batchIds.contains(id)) fail("Unexpected issue ID in Jira history response.");
                    JsonNode changes = row.path("changeHistories");
                    if (!changes.isArray()) fail("Missing Jira change histories.");
                    for (JsonNode change : changes) {
                        long changeId;
                        try { changeId = Long.parseLong(requiredText(change.path("id"), "change ID")); }
                        catch (NumberFormatException e) { throw failure("Invalid Jira change ID."); }
                        if (!seen.computeIfAbsent(id, ignored -> new HashSet<>()).add(changeId)) {
                            fail("Duplicate changelog entry in paginated Jira response.");
                        }
                        Instant changedAt = parseTime(change.path("created"));
                        if (!changedAt.isAfter(start)) continue;
                        JsonNode items = change.path("items");
                        if (!items.isArray()) fail("Missing Jira history items.");
                        List<Delta> deltas = new ArrayList<>();
                        for (JsonNode item : items) {
                            Delta delta = delta(item);
                            if (delta != null) deltas.add(delta);
                        }
                        if (!deltas.isEmpty()) result.computeIfAbsent(id, ignored -> new ArrayList<>())
                                .add(new Change(changedAt, changeId, deltas));
                    }
                }
                token = nextToken(data, tokens);
                if (token.isEmpty()) { finished = true; break; }
            }
            if (!finished) fail("Jira history pagination limit reached.");
        }
        return result;
    }

    private static Delta delta(JsonNode item) {
        String id = item.path("fieldId").asText(""), name = item.path("field").asText("").toLowerCase(Locale.ROOT);
        if (SPRINT.equals(id) || (id.isEmpty() && name.equals("sprint"))) {
            return new Delta(Field.SPRINT, historySprint(item, "from"), historySprint(item, "to"));
        }
        if (SP.equals(id) || (id.isEmpty() && name.equals("story points"))) {
            return new Delta(Field.POINTS, historyDecimal(item, "from"), historyDecimal(item, "to"));
        }
        if ("status".equals(id) || (id.isEmpty() && name.equals("status"))) {
            return new Delta(Field.STATUS, requiredText(item.path("from"), "historical status ID"),
                    requiredText(item.path("to"), "historical status ID"));
        }
        if ("issuetype".equals(id) || (id.isEmpty() && (name.equals("issuetype") || name.equals("issue type")))) {
            return new Delta(Field.TYPE, requiredText(item.path("fromString"), "historical issue type"),
                    requiredText(item.path("toString"), "historical issue type"));
        }
        return null;
    }
    private static Set<Long> sprintIds(JsonNode node) {
        if (node.isMissingNode() || node.isNull()) return Set.of();
        if (!node.isArray()) throw failure("Unexpected Sprint field format.");
        Set<Long> ids = new HashSet<>();
        for (JsonNode row : node) {
            long id = row.path("id").asLong(-1);
            if (id <= 0) throw failure("Sprint field is missing a numeric ID.");
            ids.add(id);
        }
        return ids;
    }
    private static Set<Long> historySprint(JsonNode item, String side) {
        String raw = item.path(side).asText("").trim();
        String label = item.path(side + "String").asText("").trim();
        if (raw.equals("[]")) return Set.of();
        if (raw.isEmpty()) {
            if (!label.isEmpty() && !label.equals("[]")) fail("Jira history contains sprint names without IDs; cannot reliably reconstruct membership.");
            return Set.of();
        }
        String value = raw.startsWith("[") && raw.endsWith("]") ? raw.substring(1, raw.length() - 1).trim() : raw;
        Set<Long> ids = new HashSet<>();
        for (String part : value.split(",", -1)) {
            try {
                long id = Long.parseLong(part.trim());
                if (id <= 0) throw new NumberFormatException();
                ids.add(id);
            } catch (NumberFormatException e) { throw failure("Unsupported sprint history ID format."); }
        }
        return ids;
    }
    private static BigDecimal historyDecimal(JsonNode item, String side) {
        JsonNode value = item.path(side);
        return decimal(value.isMissingNode() || value.isNull() || value.asText("").isBlank()
                ? item.path(side + "String") : value);
    }
    private static BigDecimal decimal(JsonNode value) {
        if (value.isMissingNode() || value.isNull() || value.asText("").isBlank()) return null;
        try {
            BigDecimal points = new BigDecimal(value.asText());
            if (points.signum() < 0) throw new NumberFormatException();
            return points;
        } catch (NumberFormatException e) { throw failure("Invalid Story Points in Jira."); }
    }
    private static void addStatus(JsonNode node, Map<String, String> categories, Map<String, String> names) {
        String id = node.path("id").asText(""), category = node.path("statusCategory").path("key").asText("");
        if (!id.isEmpty() && !category.isEmpty()) categories.put(id, category);
        if (!id.isEmpty() && node.path("name").isTextual()) names.put(id, node.path("name").asText());
    }
    private static Instant parseTime(JsonNode n) {
        try {
            if (n.isIntegralNumber()) {
                long v = n.asLong();
                return v > 100000000000L ? Instant.ofEpochMilli(v) : Instant.ofEpochSecond(v);
            }
            String text = n.asText("").replaceFirst("([+-]\\d{2})(\\d{2})$", "$1:$2");
            return OffsetDateTime.parse(text).toInstant();
        } catch (DateTimeException e) { throw failure("A required Jira timestamp is missing or invalid."); }
    }
    private static String requiredText(JsonNode n, String field) {
        String text = n.asText("");
        if (text.isBlank()) throw failure("Missing " + field + " in Jira response.");
        return text;
    }
    private static String nextToken(JsonNode result, Set<String> seen) {
        String token = result.path("nextPageToken").asText("");
        if (token.isBlank()) {
            if (result.has("isLast") && !result.path("isLast").asBoolean()) fail("Jira response indicates another page without pagination token.");
            return "";
        }
        if (!seen.add(token)) fail("Repeated Jira pagination token.");
        return token;
    }
    private JsonNode get(String path) { return parse(jira.get(path)); }
    private JsonNode parse(String text) {
        try {
            JsonNode result = json.readTree(text);
            if (result == null || result.isNull()) fail("Empty Jira JSON response.");
            return result;
        } catch (JsonProcessingException e) { throw failure("Invalid Jira JSON response."); }
    }
    private static String enc(String value) { return URLEncoder.encode(value, StandardCharsets.UTF_8); }
    private static void fail(String message) { throw failure(message); }
    private static JiraReadClient.JiraFailure failure(String message) { return new JiraReadClient.JiraFailure(0, message); }
}
