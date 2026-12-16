package com.example.artkpi.jira;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.Pattern;

/** Date-based PI discovery and four-slot alignment, without Jira or Spring dependencies. */
final class PiCalendar {
    private static final Pattern PI_NAME = Pattern.compile("(?i)^(?:PI[ _-]*)?((?:20)?[0-9]{2})[.]([1-9][0-9]?)$");
    record Version(String name, LocalDate start, LocalDate release) {}
    record Window(String id, LocalDate start, LocalDate release, LocalDate endExclusive) {
        boolean contains(LocalDate date) { return !date.isBefore(start) && date.isBefore(endExclusive); }
        long days(){ return ChronoUnit.DAYS.between(start,endExclusive); }
        LocalDate nominalStart(int slot){ return start.plusDays(Math.round((slot-1)*days()/4.0)); }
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
        List<Map.Entry<String,Version>> ordered=new ArrayList<>(recognized.entrySet());
        ordered.sort(Comparator.comparing(e->e.getValue().start()));
        List<Window> windows=new ArrayList<>();
        for(int i=0;i<ordered.size();i++){
            var row=ordered.get(i);Version v=row.getValue();LocalDate end=v.release().plusDays(1);
            if(i+1<ordered.size()){
                LocalDate next=ordered.get(i+1).getValue().start();
                if(!next.isAfter(v.start()))throw new IllegalArgumentException("PI versions cannot have the same start date.");
                // Release dates can overlap the start of the next PI.
                // The next PI start is the exclusive boundary for sprint membership,
                // while the actual release date is retained for display.
                if(next.isBefore(end))end=next;
            }
            if(ChronoUnit.DAYS.between(v.start(),end)<4)throw new IllegalArgumentException("PI date range cannot accommodate four sprint slots.");
            windows.add(new Window(row.getKey(),v.start(),v.release(),end));
        }
        List<Window> started=windows.stream().filter(w->!w.start().isAfter(today))
                .sorted(Comparator.comparing(Window::start).reversed()).limit(5).toList();
        if(started.isEmpty())throw new IllegalArgumentException("No PI Fix Version has started yet.");
        return new Selection(started.get(0).id(),started);
    }

    /**
     * Use actual Jira start dates, matched to the nearest of four nominal slot starts
     * in the PI window. This tolerates small date variations between teams without
     * shifting all later slots when one sprint is missing. Ambiguous slots fail closed.
     */
    static List<Slot> align(Window window, Collection<Sprint> sprints, LocalDate today) {
        Slot[] slots=new Slot[4];
        for(Sprint sprint:sprints){
            if(sprint.start()==null || !window.contains(sprint.start()))continue;
            if(sprint.id()<=0 || !Set.of("closed","active","future").contains(sprint.state()))
                throw new IllegalArgumentException("Invalid Jira sprint metadata.");
            long offset=ChronoUnit.DAYS.between(window.start(),sprint.start());
            double interval=window.days()/4.0;
            int n=(int)Math.round(offset/interval);
            // A very late extra sprint is not silently squeezed into slot 4.
            if(n<0||n>=4)throw new IllegalArgumentException("A sprint starts outside the expected four-slot PI cadence.");
            if(slots[n]!=null)throw new IllegalArgumentException("Multiple board sprints map to the same PI sprint slot.");
            slots[n]=new Slot(sprint.id(),sprint.name(),sprint.state(),sprint.start());
        }
        for(int n=0;n<4;n++)if(slots[n]==null){
            LocalDate expected=window.nominalStart(n+1);
            slots[n]=new Slot(null,"",expected.isAfter(today)?"future":"unmapped",null);
        }
        return List.of(slots);
    }
}
