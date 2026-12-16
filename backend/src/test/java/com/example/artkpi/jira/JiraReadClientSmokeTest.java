package com.example.artkpi.jira;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

/** Dependency-free transport test. Run via javac/java; uses dummy credentials only. */
public class JiraReadClientSmokeTest {
    public static void main(String[] args) throws Exception {
        String auth = "Basic " + Base64.getEncoder().encodeToString(
                "tester@example.invalid:fake-token".getBytes(StandardCharsets.UTF_8));
        AtomicInteger unexpectedRedirect = new AtomicInteger();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/ex/jira/example/rest/api/3/myself", exchange -> {
            boolean ok = "GET".equals(exchange.getRequestMethod())
                    && auth.equals(exchange.getRequestHeaders().getFirst("Authorization"));
            byte[] body = (ok ? "{\"accountId\":\"dummy\"}" : "bad").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(ok ? 200 : 401, body.length);
            try (var output = exchange.getResponseBody()) { output.write(body); }
        });
        server.createContext("/ex/jira/example/rest/api/3/changelog/bulkfetch", exchange -> {
            String requestBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            boolean ok = "POST".equals(exchange.getRequestMethod())
                    && auth.equals(exchange.getRequestHeaders().getFirst("Authorization"))
                    && requestBody.contains("issueIdsOrKeys");
            byte[] body = (ok ? "{\"issueChangeLogs\":[]}" : "bad").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(ok ? 200 : 401, body.length);
            try (var output = exchange.getResponseBody()) { output.write(body); }
        });
        server.createContext("/ex/jira/example/rest/api/3/denied", exchange -> {
            byte[] body = "sensitive-response-body".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(403, body.length);
            try (var output = exchange.getResponseBody()) { output.write(body); }
        });
        server.createContext("/ex/jira/example/rest/api/3/auth", exchange -> {
            exchange.sendResponseHeaders(401, -1); exchange.close();
        });
        server.createContext("/ex/jira/example/rest/api/3/limited", exchange -> {
            exchange.sendResponseHeaders(429, -1); exchange.close();
        });
        server.createContext("/ex/jira/example/rest/api/3/html", exchange -> {
            exchange.getResponseHeaders().set("Content-Type", "text/html");
            exchange.sendResponseHeaders(200, -1); exchange.close();
        });
        server.createContext("/ex/jira/example/rest/api/3/redirect", exchange -> {
            exchange.getResponseHeaders().set("Location", "/would-leak");
            exchange.sendResponseHeaders(302, -1); exchange.close();
        });
        server.createContext("/would-leak", exchange -> {
            unexpectedRedirect.incrementAndGet();
            exchange.sendResponseHeaders(200, -1); exchange.close();
        });
        server.start();
        try {
            URI base = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/ex/jira/example");
            JiraReadClient client = new JiraReadClient(base, "tester@example.invalid", "fake-token", List.of(1));
            require(client.get("/rest/api/3/myself").contains("dummy"), "GET + auth + base path");
            require(client.bulkChangelog("{\"issueIdsOrKeys\":[\"123\"]}").contains("issueChangeLogs"), "Read-only bulk history POST");
            expectFailure(client, "/rest/api/3/denied", 403);
            expectFailure(client, "/rest/api/3/auth", 401);
            expectFailure(client, "/rest/api/3/limited", 429);
            expectFailure(client, "/rest/api/3/html", 0);
            expectFailure(client, "/rest/api/3/redirect", 302);
            require(unexpectedRedirect.get() == 0, "No redirects followed");
            expectConfigFailure(Map.of("JIRA_BASE_URL", "http://example.invalid", "JIRA_EMAIL",
                    "tester@example.invalid", "JIRA_API_TOKEN", "fake-token"));
            expectConfigFailure(Map.of("JIRA_BASE_URL", "https://example.invalid", "JIRA_EMAIL",
                    "tester@example.invalid", "JIRA_API_TOKEN", "fake-token", "JIRA_BOARD_IDS", "invalid"));
            expectConfigFailure(Map.of("JIRA_BASE_URL", "https://example.invalid", "JIRA_EMAIL",
                    "tester@example.invalid"));
            JiraReadClient configured = JiraReadClient.fromEnvironment(Map.of(
                    "JIRA_BASE_URL", "https://example.invalid", "JIRA_EMAIL", "tester@example.invalid",
                    "JIRA_API_TOKEN", "fake-token", "JIRA_BOARD_IDS", "2, 1, 2"));
            require(configured.boardIds().equals(List.of(2, 1)), "Board allowlist parsing");
            System.out.println("PASS: authentication, scoped base path, errors, redirect safety, HTTPS and board configuration.");
        } finally {
            server.stop(0);
        }
    }
    private static void expectFailure(JiraReadClient client, String path, int code) {
        try { client.get(path); throw new AssertionError("Expected Jira failure: " + code); }
        catch (JiraReadClient.JiraFailure ex) {
            require(ex.upstreamStatus() == code, "Upstream status");
            require(!ex.getMessage().contains("fake-token"), "Token not disclosed");
            require(!ex.getMessage().contains("sensitive-response-body"), "Raw body not disclosed");
        }
    }
    private static void expectConfigFailure(Map<String, String> env) {
        try { JiraReadClient.fromEnvironment(env); throw new AssertionError("Expected invalid config"); }
        catch (IllegalArgumentException expected) {
            require(!expected.getMessage().contains("fake-token"), "No credential in config error");
        }
    }
    private static void require(boolean value, String description) {
        if (!value) throw new AssertionError(description);
    }
}
