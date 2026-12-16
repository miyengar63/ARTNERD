package com.example.artkpi.jira;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.time.Instant;
import java.util.*;

/**
 * Phase 1: local-only, read-only data-source discovery.
 * Deliberately independent from the existing illustrative dashboard API.
 */
@RestController
@Profile("jira-local")
@RequestMapping("/api/jira")
public class JiraDiscoveryController {
    private final ObjectMapper json;
    private final JiraReadClient jira;

    public JiraDiscoveryController(ObjectMapper json) {
        this.json = json;
        this.jira = JiraReadClient.fromEnvironment(System.getenv());
    }

    @GetMapping("/check")
    public Map<String, Object> check() {
        JsonNode account = getJson("/rest/api/3/myself");
        if (!account.isObject() || account.path("accountId").asText("").isBlank()) {
            throw invalidResponse();
        }
        // Do not expose the account's name, email, account ID or other personal data.
        return Map.of("connected", true, "mode", "read-only-discovery",
                "checkedAt", Instant.now().toString(), "configuredBoardIds", jira.boardIds());
    }

    @GetMapping("/boards")
    public Map<String, Object> boards() {
        return Map.of("configuredBoardIds", jira.boardIds());
    }

    @GetMapping("/boards/{boardId}/sprints")
    public ResponseEntity<?> sprints(@PathVariable("boardId") int boardId) {
        if (!jira.boardIds().contains(boardId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "error", "Board is not configured in JIRA_BOARD_IDS."));
        }
        // Keep identifiers and state from Jira, avoiding assumptions about PI boundaries.
        LinkedHashMap<Long, Map<String, Object>> unique = new LinkedHashMap<>();
        int offset = 0;
        boolean finished = false;
        for (int pageNumber = 0; pageNumber < 1000; pageNumber++) {
            JsonNode page = getJson("/rest/agile/1.0/board/" + boardId
                    + "/sprint?startAt=" + offset + "&maxResults=50&state=closed,active,future");
            JsonNode values = page.path("values");
            if (!values.isArray()) throw invalidResponse();
            if (page.has("startAt") && page.path("startAt").asInt(-1) != offset) throw invalidResponse();
            for (JsonNode row : values) {
                long id = row.path("id").asLong(-1);
                if (id <= 0 || !row.path("name").isTextual() || !row.path("state").isTextual()) {
                    throw invalidResponse();
                }
                Map<String, Object> sprint = new LinkedHashMap<>();
                sprint.put("id", id);
                for (String field : List.of("name", "state", "startDate", "endDate", "completeDate")) {
                    sprint.put(field, row.path(field).isTextual() ? row.path(field).asText() : null);
                }
                JsonNode origin = row.path("originBoardId");
                sprint.put("originBoardId", origin.isIntegralNumber() ? origin.asLong() : null);
                unique.put(id, sprint);
            }
            int next = offset + values.size();
            boolean isLast = page.path("isLast").asBoolean(false);
            boolean reachedTotal = page.path("total").isIntegralNumber() && next >= page.path("total").asInt();
            if (isLast || reachedTotal || (!page.has("isLast") && !page.has("total") && values.isEmpty())) {
                finished = true;
                break;
            }
            if (next <= offset) throw invalidResponse();
            offset = next;
        }
        if (!finished) {
            throw new JiraReadClient.JiraFailure(0, "Jira pagination limit reached; no partial result was returned.");
        }
        return ResponseEntity.ok(Map.of("boardId", boardId, "count", unique.size(),
                "sprints", List.copyOf(unique.values())));
    }

    @GetMapping("/boards/{boardId}/sprints/{sprintId}/predictability")
    public synchronized ResponseEntity<?> predictability(@PathVariable("boardId") int boardId,
                                                         @PathVariable("sprintId") long sprintId) {
        if (!jira.boardIds().contains(boardId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "error", "Board is not configured in JIRA_BOARD_IDS."));
        }
        if (sprintId <= 0) return ResponseEntity.badRequest().body(Map.of("error", "Invalid sprint ID."));
        try {
            return ResponseEntity.ok(new JiraPredictabilityService(jira, json,
                    System.getenv("JIRA_PROJECT_KEY")).calculate(boardId, sprintId));
        } catch (IllegalArgumentException ex) {
            // Accounting and history validation errors contain no issue body or credentials.
            throw new JiraReadClient.JiraFailure(0, ex.getMessage());
        }
    }

    @GetMapping("/fields")
    public Map<String, Object> fields() {
        JsonNode all = getJson("/rest/api/3/field");
        if (!all.isArray()) throw invalidResponse();
        // Metadata only: useful names and IDs for KPI mapping, not issue values.
        List<Map<String, String>> candidates = new ArrayList<>();
        Set<String> exact = Set.of("sprint", "priority", "labels", "status", "issue type",
                "issuetype", "components", "component", "parent", "project", "resolution",
                "created", "updated", "resolved", "team", "pi", "program increment",
                "environment", "severity", "actual outcome", "fix versions", "fix version");
        for (JsonNode field : all) {
            String id = field.path("id").asText("");
            String name = field.path("name").asText("");
            String lower = name.toLowerCase(Locale.ROOT);
            if (id.isBlank() || name.isBlank()) continue;
            if (exact.contains(lower) || lower.contains("story point") || lower.contains("severity")
                    || lower.contains("program increment") || lower.contains("environment")) {
                candidates.add(Map.of("id", id, "name", name,
                        "type", field.path("schema").path("type").asText("unknown")));
            }
        }
        candidates.sort(Comparator.comparing(field -> field.get("name"), String.CASE_INSENSITIVE_ORDER));
        return Map.of("count", candidates.size(), "fields", candidates);
    }

    private JsonNode getJson(String path) {
        try {
            JsonNode result = json.readTree(jira.get(path));
            if (result == null || result.isNull()) throw invalidResponse();
            return result;
        } catch (JsonProcessingException ex) {
            throw invalidResponse();
        }
    }

    private static JiraReadClient.JiraFailure invalidResponse() {
        return new JiraReadClient.JiraFailure(0, "Unexpected Jira response format.");
    }

    @ExceptionHandler(JiraReadClient.JiraFailure.class)
    public ResponseEntity<Map<String, Object>> upstreamFailure(JiraReadClient.JiraFailure ex) {
        HttpStatus status = ex.upstreamStatus() == 429 ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.BAD_GATEWAY;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("connected", false);
        body.put("error", ex.getMessage());
        if (ex.upstreamStatus() != 0) body.put("jiraHttpStatus", ex.upstreamStatus());
        return ResponseEntity.status(status).body(body);
    }
}
