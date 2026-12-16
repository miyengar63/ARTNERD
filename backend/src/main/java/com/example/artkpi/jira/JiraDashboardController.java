package com.example.artkpi.jira;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

/** Aggregate-only API for the same-origin live cockpit. */
@RestController
@Profile("jira-local")
@RequestMapping("/api/jira/live")
public class JiraDashboardController {
    private final JiraDashboardService service;
    public JiraDashboardController(ObjectMapper mapper) {
        var env = System.getenv();
        service = new JiraDashboardService(JiraReadClient.fromEnvironment(env), mapper, env);
    }
    @GetMapping("/config")
    public ResponseEntity<?> config(@RequestParam(name="refresh",defaultValue="false") boolean refresh) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.config(refresh));
    }
    @GetMapping("/sprint")
    public ResponseEntity<?> sprint(@RequestParam("pi") String pi, @RequestParam("slot") int slot,
                                     @RequestParam("scope") String scope) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.sprint(pi, slot, scope));
    }
    @ExceptionHandler({JiraReadClient.JiraFailure.class, IllegalArgumentException.class})
    ResponseEntity<?> error(RuntimeException error) {
        int upstream = error instanceof JiraReadClient.JiraFailure f ? f.upstreamStatus() : 0;
        // Never return raw upstream response bodies or credentials.
        String message = error instanceof JiraReadClient.JiraFailure ? error.getMessage()
                : "Jira history or PI mapping could not be validated.";
        return ResponseEntity.status(upstream == 429 ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.BAD_GATEWAY)
                .cacheControl(CacheControl.noStore()).body(Map.of("dataStatus","unavailable","message",message));
    }
}
