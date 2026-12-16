package com.example.artkpi.jira;

import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;

/** Date-based PI discovery and four-slot alignment, without Jira or Spring dependencies. */
final class PiCalendar {
    private static final Pattern PI_NAME = Pattern.compile("(?i)^(?:PI[ _-]*)?((?:20)?[0-9]{2})[.]([1-9][0-9]?)$");
    record Version(String name, LocalDate start, LocalDate release) {}
    record Window(String id, LocalDate start, LocalDate release) {
        boolean contains(LocalDate date) { return !date.isBefore(start) && !date.isAfter(release); }
    }
    record Selection(String currentPi, List<Window> visible) {}
    record Sprint(long id, String name, LocalDate start, String state) {}
    record Slot(Long sprintId, String name, String state, LocalDate start) {}

    static String piId(String name) {
        if (name==null) return null;
        var matcher=PI_NAME.matcher(name.trim());
        if(!matcher.matches())return null;
        String year=matcher.group(1);
        if(year.length()==4)year=year.substring(2);
        return year+"."+matcher.group(2);
    }

    /** Most recently started version is current; future versions do not replace it early. */
    static Selection select(Collection<Version> all, LocalDate today) {
        Map<String,Version> recognized = new HashMap<>();
        for(Version version:all) {
            String id=piId(version.name());
            if(id==null)continue;
            if(version.start()==null || version.release()==null)throw new IllegalArgumentException("Maintain start and release dates on PI "+id+".");
            if(version.release().isBefore(version.start()))throw new IllegalArgumentException("Invalid date range for PI "+id+".");
            if(recognized.putIfAbsent(id,version)!=null)throw new IllegalArgumentException("Duplicate Fix Version for PI "+id+".");
        }
        if(recognized.isEmpty())throw new IllegalArgumentException("No PI Fix Versions found. Use PI 26.4 or 26.4 naming with dates.");
        // Every version keeps its exact Jira date window, independent of all other versions.
        // Sorting chooses the current PI; it never changes or compares one PI's end
        // date against another PI's start date.
        List<Window> started=recognized.entrySet().stream()
                .map(row->new Window(row.getKey(),row.getValue().start(),row.getValue().release()))
                .filter(w->!w.start().isAfter(today))
                .sorted(Comparator.comparing(Window::start)
                    .thenComparingInt(w->Integer.parseInt(w.id().split("[.]")[0]))
                    .thenComparingInt(w->Integer.parseInt(w.id().split("[.]")[1])).reversed())
                .limit(5).toList();
        if(started.isEmpty())throw new IllegalArgumentException("No PI Fix Version has started yet.");
        return new Selection(started.get(0).id(),started);
    }

    /**
     * Map the first four actual Jira Sprints starting inside this PI's inclusive date range.
     * Each PI is evaluated independently; overlapping Fix Version windows are allowed.
     * Sort actual start dates instead of estimating a cadence or rejecting overlapping dates.
     * The cockpit retains four slots. Unscheduled Sprints are not assigned made-up dates.
     */
    static List<Slot> align(Window window, Collection<Sprint> sprints, LocalDate today) {
        List<Sprint> dated=new ArrayList<>();
        Set<Long> seen=new HashSet<>();
        for(Sprint sprint:sprints) {
            if(sprint.start()==null || !window.contains(sprint.start()))continue;
            if(sprint.id()<=0 || !Set.of("closed","active","future").contains(sprint.state()))
                throw new IllegalArgumentException("Invalid Jira sprint metadata.");
            if(seen.add(sprint.id()))dated.add(sprint);
        }
        dated.sort(Comparator.comparing(Sprint::start).thenComparingLong(Sprint::id));
        List<Slot> slots=new ArrayList<>(4);
        for(Sprint sprint:dated.stream().limit(4).toList())
            slots.add(new Slot(sprint.id(),sprint.name(),sprint.state(),sprint.start()));
        String missing=today.isAfter(window.release())?"unmapped":"future";
        while(slots.size()<4)slots.add(new Slot(null,"",missing,null));
        return List.copyOf(slots);
    }
}
