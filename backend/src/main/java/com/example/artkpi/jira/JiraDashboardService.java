package com.example.artkpi.jira;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.util.*;

/** Validated PI mapping, per-sprint read-through cache, complete-scope aggregate metrics. */
final class JiraDashboardService {
    static final List<String> TEAMS = List.of("Shift Planning", "FEPLAS KPI Dashboard", "Validation Portal");
    private final JiraReadClient jira;
    private final ObjectMapper json;
    private final Map<String,String> env;
    private final Map<Long, Cached> cache = new HashMap<>();
    private Manifest manifest;
    private Instant configAt = Instant.EPOCH;
    record Slot(Integer boardId, Long sprintId, String name, String state) {}
    record Pi(String id, LocalDate startDate, LocalDate releaseDate, Map<String,List<Slot>> teams) {}
    record Manifest(String currentPi, List<Pi> pis, LocalDate dateChecked) {}
    record Cached(Instant read, Map<String,Object> data) {}

    JiraDashboardService(JiraReadClient jira, ObjectMapper json, Map<String,String> env) {
        this.jira = jira; this.json = json; this.env = env;
    }
    synchronized Map<String,Object> config(boolean refresh) {
        if (refresh) { manifest = null; cache.clear(); }
        Manifest m = ensureManifest();
        List<Map<String,Object>> pis = new ArrayList<>();
        for (Pi p : m.pis()) {
            Map<String,List<String>> states = new LinkedHashMap<>();
            for (String team : TEAMS) states.put(team, p.teams().get(team).stream().map(Slot::state).toList());
            List<String> art = new ArrayList<>();
            for (int n=0;n<4;n++) art.add(combinedState(p.teams(), n));
            states.put("overview",art);
            pis.add(Map.of("id",p.id(),"startDate",p.startDate().toString(),"releaseDate",p.releaseDate().toString(),"states",states));
        }
        return Map.of("mode","jira","currentPi",m.currentPi(),"pis",pis, "piSource","fixVersions",
                "mappingRevision",Integer.toHexString(Objects.hash(m.currentPi(),m.pis())), "configuredAt",configAt.toString());
    }

    synchronized Map<String,Object> sprint(String pi, int slot, String scope) {
        if (slot < 1 || slot > 4 || (!TEAMS.contains(scope) && !"overview".equals(scope))) throw fail("Invalid sprint selection.");
        Pi p = ensureManifest().pis().stream().filter(x->x.id().equals(pi)).findFirst()
                .orElseThrow(()->fail("PI is not configured."));
        List<Slot> selections = ("overview".equals(scope)?TEAMS:List.of(scope)).stream()
                .map(t->p.teams().get(t).get(slot-1)).toList();
        String state = "overview".equals(scope) ? combinedState(p.teams(),slot-1) : selections.get(0).state();
        Map<String,Object> result = new LinkedHashMap<>();
        result.put("pi",pi); result.put("slot",slot); result.put("state",state); result.put("source","jira");
        if (state.equals("unmapped") || state.equals("future") || selections.stream().anyMatch(s->s.sprintId()==null || "future".equals(s.state()))) {
            result.put("dataStatus", state.equals("future")?"future":"unavailable");
            result.put("message", state.equals("future")?"Sprint has not started.":"Sprint mapping or complete ART scope is unavailable.");
            return result;
        }
        List<Map<String,Object>> data = new ArrayList<>();
        Set<String> issueKeys = new HashSet<>();
        for (Slot selection : selections) {
            Map<String,Object> record = getMetrics(selection);
            if (!Objects.equals(record.get("state"),selection.state())) { manifest=null; throw fail("Sprint state changed; refresh PI mapping."); }
            // A shared issue between use cases must not silently inflate ART totals.
            Object items = record.get("issues");
            if (!(items instanceof List<?> list)) throw fail("Missing issue validation data.");
            for (Object o : list) {
                if (!(o instanceof SprintPredictability.Item item)) throw fail("Unexpected issue validation data.");
                if (!issueKeys.add(item.key())) throw fail("Overlapping issues across use cases; validate board filters before ART aggregation.");
            }
            data.add(record);
        }
        for (String key : List.of("committed","added","removed","revisedTotal","originalUnestimated","revisedUnestimated")) result.put(key,total(data,key));
        boolean closed=state.equals("closed");
        for (String key : List.of("completed","originalCompleted","additionalCompleted")) result.put(key,closed?total(data,key):null);
        result.put("predictability",closed?percentage((BigDecimal) result.get("originalCompleted"),(BigDecimal)result.get("committed")):null);
        result.put("scopeCompletion",closed?percentage((BigDecimal) result.get("completed"),(BigDecimal)result.get("revisedTotal")):null);
        result.put("dataStatus","ready");
        // Oldest read time: all contributing data was retrieved no more recently than this.
        result.put("readAt", data.stream().map(d->Instant.parse((String)d.get("readAt"))).min(Instant::compareTo).orElseThrow().toString());
        return result;
    }
    private Map<String,Object> getMetrics(Slot slot) {
        Cached old = cache.get(slot.sprintId());
        Duration ttl=Duration.ofMinutes(slot.state().equals("closed")?15:1);
        if(old!=null && old.read().plus(ttl).isAfter(Instant.now())
                && Objects.equals(old.data().get("state"),slot.state())) return old.data();
        var calculated = new JiraPredictabilityService(jira,json,env.get("JIRA_PROJECT_KEY")).calculate(slot.boardId(),slot.sprintId());
        cache.put(slot.sprintId(),new Cached(Instant.now(),calculated)); return calculated;
    }
    private static BigDecimal total(List<Map<String,Object>> data,String key) {
        BigDecimal result=BigDecimal.ZERO;
        for (Map<String,Object> row:data) {
            Object v=row.get(key); if(!(v instanceof Number)) throw fail("Expected numeric aggregate from Jira.");
            result=result.add(new BigDecimal(v.toString()));
        }
        return result;
    }
    private static BigDecimal percentage(BigDecimal n,BigDecimal d) {
        return d.signum()==0?null:n.multiply(BigDecimal.valueOf(100)).divide(d,4,RoundingMode.HALF_UP).min(BigDecimal.valueOf(100));
    }
    static String combinedState(Map<String,List<Slot>> teams,int n) {
        List<String> states=TEAMS.stream().map(t->teams.get(t).get(n).state()).toList();
        if(states.contains("unmapped"))return "unmapped";
        if(states.stream().allMatch("closed"::equals))return "closed";
        if(states.stream().allMatch("future"::equals))return "future";
        return "active";
    }

    private Manifest ensureManifest() {
        ZoneId zone;
        try { zone=ZoneId.of(env.getOrDefault("JIRA_PI_TIME_ZONE","UTC")); }
        catch(DateTimeException e){throw fail("Invalid JIRA_PI_TIME_ZONE.");}
        LocalDate today=LocalDate.now(zone);
        if (manifest!=null && manifest.dateChecked().equals(today) &&
                configAt.plus(Duration.ofMinutes(2)).isAfter(Instant.now())) return manifest;
        JsonNode boardConfig=parse(env.getOrDefault("JIRA_BOARD_MAP_JSON",""));
        if(!boardConfig.isObject())throw fail("Configure the Jira use-case board map.");
        String project=env.getOrDefault("JIRA_PROJECT_KEY","").trim().toUpperCase(Locale.ROOT);
        if(!project.matches("[A-Z][A-Z0-9_]*"))throw fail("Set JIRA_PROJECT_KEY to the project key.");
        JsonNode versions=parse(jira.get("/rest/api/3/project/"+project+"/versions"));
        if(!versions.isArray())throw fail("Unexpected Jira Fix Versions response.");
        List<PiCalendar.Version> known=new ArrayList<>();
        for(JsonNode version:versions){
            String name=version.path("name").asText("");
            if(PiCalendar.piId(name)==null)continue;
            known.add(new PiCalendar.Version(name,versionDate(version.path("startDate")),versionDate(version.path("releaseDate"))));
        }
        PiCalendar.Selection selection;
        try {selection=PiCalendar.select(known,today);}
        catch(IllegalArgumentException e){throw fail(e.getMessage());}
        Map<String,Integer> boards=new LinkedHashMap<>();
        Map<String,List<PiCalendar.Sprint>> discovered=new LinkedHashMap<>();
        Set<Integer> boardIds=new HashSet<>();
        for(String team:TEAMS){
            int id=boardConfig.path(team).asInt(-1);
            if(id<=0||!jira.boardIds().contains(id)||!boardIds.add(id))throw fail("Board map must contain distinct, allowed board IDs for all use cases.");
            boards.put(team,id);
            List<PiCalendar.Sprint> entries=new ArrayList<>();
            for(JsonNode sprint:boardSprints(id)){
                String date=sprint.path("startDate").asText("");
                entries.add(new PiCalendar.Sprint(sprint.path("id").asLong(-1),sprint.path("name").asText(""),
                        date.isBlank()?null:date(date.length()>=10?date.substring(0,10):date),sprint.path("state").asText("")));
            }
            discovered.put(team,entries);
        }
        List<Pi> pis=new ArrayList<>();
        for(PiCalendar.Window window:selection.visible()){
            // The same Sprint may be in two PI date windows. Only guard against
            // duplicate Sprints within one PI's aggregated use-case scope.
            Set<Long> used=new HashSet<>();
            Map<String,List<Slot>> teamSlots=new LinkedHashMap<>();
            for(String team:TEAMS){
                List<PiCalendar.Slot> aligned;
                try{aligned=PiCalendar.align(window,discovered.get(team),today);}
                catch(IllegalArgumentException e){throw fail("PI "+window.id()+" / "+team+": "+e.getMessage());}
                List<Slot> slots=new ArrayList<>();
                for(PiCalendar.Slot slot:aligned){
                    if(slot.sprintId()!=null&&!used.add(slot.sprintId()))throw fail("Duplicate sprint within a PI across use cases.");
                    slots.add(new Slot(boards.get(team),slot.sprintId(),slot.name(),slot.state()));
                }
                teamSlots.put(team,List.copyOf(slots));
            }
            pis.add(new Pi(window.id(),window.start(),window.release(),Collections.unmodifiableMap(teamSlots)));
        }
        manifest=new Manifest(selection.currentPi(),List.copyOf(pis),today);configAt=Instant.now();
        return manifest;
    }
    private static LocalDate versionDate(JsonNode node){
        if(node.isNull()||node.isMissingNode()||node.asText("").isBlank())return null;
        if(node.isIntegralNumber()){
            try{return Instant.ofEpochMilli(node.asLong()).atZone(ZoneOffset.UTC).toLocalDate();}
            catch(DateTimeException e){throw fail("Invalid Fix Version date.");}
        }
        return date(node.asText(""));
    }
    private List<JsonNode> boardSprints(int board){
        List<JsonNode> result=new ArrayList<>();Set<Long> seen=new HashSet<>();int offset=0;
        for(int page=0;page<1000;page++){
            JsonNode root=parse(jira.get("/rest/agile/1.0/board/"+board+"/sprint?startAt="+offset+"&maxResults=50&state=closed,active,future"));
            JsonNode values=root.path("values");if(!values.isArray())throw fail("Invalid board sprint response.");
            if(root.has("startAt")&&root.path("startAt").asInt(-1)!=offset)throw fail("Board sprint pagination mismatch.");
            for(JsonNode row:values){
                if(row.path("originBoardId").asInt(-1)!=board)continue;
                long id=row.path("id").asLong(-1);if(id<=0||!seen.add(id))throw fail("Invalid or duplicate Jira sprint ID.");
                result.add(row);
            }
            int next=offset+values.size();
            if(root.path("isLast").asBoolean(false)||(root.path("total").isIntegralNumber()&&next>=root.path("total").asInt())
                ||(!root.has("isLast")&&!root.has("total")&&values.isEmpty()))return result;
            if(next<=offset)throw fail("Incomplete sprint pagination.");offset=next;
        }
        throw fail("Sprint pagination limit reached.");
    }
    private static LocalDate date(String value){try{return LocalDate.parse(value);}catch(DateTimeException e){throw fail("Invalid PI calendar date.");}}
    private JsonNode parse(String value){try{JsonNode n=json.readTree(value);if(n==null||n.isNull())throw fail("Jira configuration or response is empty.");return n;}catch(JsonProcessingException e){throw fail("Invalid JSON in Jira configuration or response.");}}
    private static JiraReadClient.JiraFailure fail(String message){return new JiraReadClient.JiraFailure(0,message);}
}
