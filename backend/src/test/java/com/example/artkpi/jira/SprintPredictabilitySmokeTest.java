package com.example.artkpi.jira;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import static com.example.artkpi.jira.SprintPredictability.*;

public class SprintPredictabilitySmokeTest {
    static final long SID = 101;
    static final Set<Long> IN = Set.of(SID), OUT = Set.of();
    static final Instant START = Instant.parse("2026-11-01T09:00:00Z");
    static final Instant MID = START.plusSeconds(100);
    static final Instant CLOSE = START.plusSeconds(1000);
    static final Instant LATER = CLOSE.plusSeconds(100);
    static final Instant CREATED = START.minusSeconds(1000);
    static final Map<String,String> CATEGORY = Map.of("1","indeterminate","2","done","3","done");
    static final Map<String,String> STATUS = Map.of("1","In Progress","2","Done","3","Cancelled");
    static long sequence = 0;

    public static void main(String[] args) {
        // Story 8 done; Task 5 cancelled; Bug 3 only done after closure;
        // originally planned 5 removed; added 4 done; original estimate 2 increased to 3+done.
        List<Issue> issues = List.of(
                issue("TEST-1","Story",IN,8,"2",change(MID,Field.STATUS,"1","2")),
                issue("TEST-2","Task",IN,5,"3",change(MID,Field.STATUS,"1","3")),
                issue("TEST-3","Bug",IN,3,"2",change(LATER,Field.STATUS,"1","2")),
                issue("TEST-4","Story",OUT,5,"1",change(MID,Field.SPRINT,IN,OUT)),
                issue("TEST-5","Task",IN,4,"2",change(MID,Field.SPRINT,OUT,IN),change(MID.plusSeconds(1),Field.STATUS,"1","2")),
                issue("TEST-6","Bug",IN,3,"2",change(MID,Field.POINTS,bd(2),bd(3)),change(MID.plusSeconds(1),Field.STATUS,"1","2")),
                issue("TEST-7","Epic",IN,99,"2"),
                new Issue("TEST-8", MID, new State(IN,bd(2),"Story","2"),List.of())
        );
        Result closed = calculate(SID,START,CLOSE,true,issues,CATEGORY,STATUS);
        eq(closed.committed(),23,"original");
        eq(closed.added(),7,"added incl. estimate change, new issue");
        eq(closed.removed(),5,"removed");
        eq(closed.revised(),25,"revised");
        eq(closed.originalCompleted(),15,"original completed, includes cancelled");
        eq(closed.additionalCompleted(),7,"added completed");
        eq(closed.completed(),22,"completed, excludes Done after closure");
        eq(closed.predictability(),new BigDecimal("65.2174"),"predictability");
        require(closed.items().size()==7,"Epic excluded");
        require(closed.items().stream().anyMatch(i->"Cancelled".equals(i.closingStatus()) && i.completed().compareTo(bd(5))==0),"Cancelled included");

        Result active = calculate(SID,START,MID.plusSeconds(10),false,
                issues.stream().filter(i->!i.created().isAfter(MID.plusSeconds(10))).toList(),CATEGORY,STATUS);
        require(active.completed()==null && active.predictability()==null && active.originalCompleted()==null,"Active unknown completion");
        Result noBaseline = calculate(SID,START,CLOSE,true,List.of(
                new Issue("TEST-9",MID,new State(IN,bd(3),"Story","2"),List.of())),CATEGORY,STATUS);
        require(noBaseline.predictability()==null,"No baseline is N/A");
        eq(noBaseline.completed(),3,"Added completion");
        Result unestimated = calculate(SID,START,CLOSE,true,List.of(
                new Issue("TEST-10",CREATED,new State(IN,null,"Story","2"),List.of())),CATEGORY,STATUS);
        require(unestimated.originalUnestimated()==1 && unestimated.revisedUnestimated()==1,"Unestimated explicit");
        Result reduced = calculate(SID,START,CLOSE,true,List.of(
                issue("TEST-11","Task",IN,2,"2",change(MID,Field.POINTS,bd(5),bd(2)))),CATEGORY,STATUS);
        eq(reduced.removed(),3,"Decreased estimate is removed scope");
        eq(reduced.originalCompleted(),2,"Completed uses retained points");
        Result removedAfterClose = calculate(SID,START,CLOSE,true,List.of(
                issue("TEST-12","Story",OUT,4,"2",change(LATER,Field.SPRINT,IN,OUT))),CATEGORY,STATUS);
        eq(removedAfterClose.completed(),4,"Post-close sprint removal does not change history");
        try {
            calculate(SID,START,CLOSE,true,List.of(issue("TEST-13","Story",IN,4,"2",
                    change(MID,Field.POINTS,bd(2),bd(3)))),CATEGORY,STATUS);
            throw new AssertionError("Expected mismatch failure");
        } catch (IllegalArgumentException expected) { /* history inconsistency must not fabricate KPI */ }

        System.out.println("PASS: snapshots, original/additional scope, Story/Task/Bug, Done/Cancelled, historical closure, active sprint, no baseline, estimate changes and missing estimates.");
    }
    static Issue issue(String key,String type,Set<Long> ids,int points,String status,Change... history) {
        return new Issue(key,CREATED,new State(ids,bd(points),type,status),List.of(history));
    }
    static Change change(Instant at,Field field,Object before,Object after) {
        return new Change(at,++sequence,List.of(new Delta(field,before,after)));
    }
    static BigDecimal bd(int n) { return BigDecimal.valueOf(n); }
    static void eq(BigDecimal actual,int expected,String label) { eq(actual,bd(expected),label); }
    static void eq(BigDecimal actual,BigDecimal expected,String label) {
        require(actual!=null && actual.compareTo(expected)==0,label+": "+actual+" != "+expected);
    }
    static void require(boolean condition,String label) { if(!condition)throw new AssertionError(label); }
}
