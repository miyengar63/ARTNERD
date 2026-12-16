package com.example.artkpi.jira;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.*;

/** Pure snapshot reconstruction and Story Point accounting; no Jira or Spring dependencies. */
final class SprintPredictability {
    private static final BigDecimal ZERO = BigDecimal.ZERO;
    private static final Set<String> TYPES = Set.of("story", "task", "bug");

    enum Field { SPRINT, POINTS, TYPE, STATUS }
    record State(Set<Long> sprintIds, BigDecimal points, String type, String statusId) {
        State {
            sprintIds = Set.copyOf(sprintIds);
            if (points != null && points.signum() < 0) throw new IllegalArgumentException("Negative Story Points.");
        }
        boolean inScope(long sprintId) {
            return sprintIds.contains(sprintId) && type != null && TYPES.contains(type.toLowerCase(Locale.ROOT));
        }
    }
    record Delta(Field field, Object before, Object after) {}
    record Change(Instant at, long id, List<Delta> items) {}
    record Issue(String key, Instant created, State current, List<Change> history) {}
    record Item(String key, BigDecimal original, BigDecimal added, BigDecimal removed,
                BigDecimal revised, BigDecimal originalDone, BigDecimal additionalDone,
                BigDecimal completed, boolean originalMember, boolean revisedMember,
                boolean unestimatedOriginal, boolean unestimatedRevised, String closingStatus) {}
    record Result(BigDecimal committed, BigDecimal added, BigDecimal removed, BigDecimal revised,
                  BigDecimal originalCompleted, BigDecimal additionalCompleted,
                  BigDecimal completed, BigDecimal predictability, BigDecimal scopeCompletion,
                  int originalUnestimated, int revisedUnestimated, List<Item> items) {}

    /** Snapshot immediately at cutoff: changes strictly after it are undone. */
    static State snapshot(Issue issue, Instant cutoff) {
        State s = issue.current();
        if (issue.created().isAfter(cutoff)) return new State(Set.of(), null, null, null);
        List<Change> changes = new ArrayList<>(issue.history());
        changes.sort(Comparator.comparing(Change::at).thenComparingLong(Change::id).reversed());
        for (Change change : changes) {
            if (!change.at().isAfter(cutoff)) break;
            List<Delta> items = change.items();
            for (int i = items.size() - 1; i >= 0; i--) s = undo(s, items.get(i));
        }
        return s;
    }

    @SuppressWarnings("unchecked")
    private static State undo(State s, Delta d) {
        Object current = switch (d.field()) {
            case SPRINT -> s.sprintIds();
            case POINTS -> s.points();
            case TYPE -> s.type();
            case STATUS -> s.statusId();
        };
        if (!equivalent(current, d.after())) {
            throw new IllegalArgumentException("History does not reconcile with current issue fields; retry and verify field history.");
        }
        return switch (d.field()) {
            case SPRINT -> new State((Set<Long>) d.before(), s.points(), s.type(), s.statusId());
            case POINTS -> new State(s.sprintIds(), (BigDecimal) d.before(), s.type(), s.statusId());
            case TYPE -> new State(s.sprintIds(), s.points(), (String) d.before(), s.statusId());
            case STATUS -> new State(s.sprintIds(), s.points(), s.type(), (String) d.before());
        };
    }
    private static boolean equivalent(Object a, Object b) {
        if (a instanceof BigDecimal x && b instanceof BigDecimal y) return x.compareTo(y) == 0;
        if (a instanceof String x && b instanceof String y) return x.equalsIgnoreCase(y);
        return Objects.equals(a, b);
    }

    static Result calculate(long sprintId, Instant start, Instant cutoff, boolean closed,
                            Collection<Issue> issues, Map<String, String> categories,
                            Map<String, String> statusNames) {
        if (cutoff.isBefore(start)) throw new IllegalArgumentException("Sprint cutoff precedes its start.");
        BigDecimal c = ZERO, a = ZERO, r = ZERO, total = ZERO, origDone = ZERO, extraDone = ZERO;
        int noOriginal = 0, noRevised = 0;
        List<Item> details = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (Issue issue : issues) {
            if (!seen.add(issue.key())) throw new IllegalArgumentException("Duplicate issue in sprint data.");
            State before = snapshot(issue, start), after = snapshot(issue, cutoff);
            boolean original = before.inScope(sprintId), revised = after.inScope(sprintId);
            if (!original && !revised) continue;
            BigDecimal p0 = original && before.points() != null ? before.points() : ZERO;
            BigDecimal p1 = revised && after.points() != null ? after.points() : ZERO;
            boolean missing0 = original && before.points() == null, missing1 = revised && after.points() == null;
            if (missing0) noOriginal++;
            if (missing1) noRevised++;
            // Endpoint snapshot differences: added/removed issues and estimate increases/decreases.
            BigDecimal add = p1.subtract(p0).max(ZERO), rem = p0.subtract(p1).max(ZERO);
            BigDecimal od = null, ed = null, done = null;
            String statusName = null;
            if (closed) {
                boolean isDone = false;
                if (revised) {
                    String category = categories.get(after.statusId());
                    if (category == null) throw new IllegalArgumentException("A closing status category is not available.");
                    isDone = "done".equalsIgnoreCase(category);
                    statusName = statusNames.get(after.statusId());
                }
                od = isDone ? p0.min(p1) : ZERO;
                ed = isDone ? p1.subtract(od) : ZERO;
                done = od.add(ed);
                origDone = origDone.add(od);
                extraDone = extraDone.add(ed);
            }
            c = c.add(p0);
            a = a.add(add);
            r = r.add(rem);
            total = total.add(p1);
            details.add(new Item(issue.key(), p0, add, rem, p1, od, ed, done, original, revised,
                    missing0, missing1, statusName));
        }
        BigDecimal completed = closed ? origDone.add(extraDone) : null;
        BigDecimal predictability = closed ? percentage(origDone, c) : null;
        BigDecimal scopeCompletion = closed ? percentage(completed, total) : null;
        if (predictability != null) predictability = predictability.min(BigDecimal.valueOf(100));
        details.sort(Comparator.comparing(Item::key));
        return new Result(c, a, r, total, closed ? origDone : null, closed ? extraDone : null,
                completed, predictability, scopeCompletion, noOriginal, noRevised, List.copyOf(details));
    }
    private static BigDecimal percentage(BigDecimal n, BigDecimal d) {
        return d.signum() == 0 ? null : n.multiply(BigDecimal.valueOf(100)).divide(d, 4, RoundingMode.HALF_UP);
    }
}
