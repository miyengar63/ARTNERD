package com.example.artkpi;

import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "http://localhost:5173")
public class DashboardController {

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "ok", "mode", "dummy-data");
    }

    @GetMapping("/dashboard")
    public Map<String, Object> dashboard() {
        List<Map<String, Object>> productsData = List.of(
            product("Vehicle", 6.4, 20, 5, 20, 16),
            product("Valet Parking", 5.8, 14, 2, 18, 16),
            product("TABA", 7.2, 18, 4, 22, 18),
            product("Landing Page", 4.9, 11, 1, 16, 15)
        );
        List<Map<String, Object>> cycleTrend = List.of(
            Map.of("name", "S1", "days", 8.2), Map.of("name", "S2", "days", 7.6),
            Map.of("name", "S3", "days", 7.1), Map.of("name", "S4", "days", 6.8),
            Map.of("name", "S5", "days", 6.4), Map.of("name", "S6", "days", 6.1)
        );
        List<Map<String, Object>> sprintData = List.of(
            Map.of("sprint", "Sprint 1", "committed", 24, "completed", 20),
            Map.of("sprint", "Sprint 2", "committed", 22, "completed", 18),
            Map.of("sprint", "Sprint 3", "committed", 20, "completed", 16),
            Map.of("sprint", "Sprint 4", "committed", 25, "completed", 22),
            Map.of("sprint", "Sprint 5", "committed", 21, "completed", 19)
        );
        return Map.of(
            "products", List.of("Vehicle", "Valet Parking", "TABA", "Landing Page"),
            "pis", List.of("26.4", "26.3", "26.2"),
            "sprints", List.of("Sprint 1", "Sprint 2", "Sprint 3"),
            "productsData", productsData,
            "cycleTrend", cycleTrend,
            "sprintData", sprintData
        );
    }

    private Map<String, Object> product(String name, double cycle, int intDefects, int uatDefects, int committed, int completed) {
        Map<String, Object> row = new HashMap<>();
        row.put("product", name);
        row.put("cycle", cycle);
        row.put("int", intDefects);
        row.put("uat", uatDefects);
        row.put("committed", committed);
        row.put("completed", completed);
        return row;
    }
}
