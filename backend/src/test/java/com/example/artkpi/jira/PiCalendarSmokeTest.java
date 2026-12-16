package com.example.artkpi.jira;

import java.time.LocalDate;
import java.util.*;
import static com.example.artkpi.jira.PiCalendar.*;

public class PiCalendarSmokeTest {
    static LocalDate d(String s){return LocalDate.parse(s);}
    static Version v(String name,String start,String end){return new Version(name,d(start),d(end));}
    static Sprint s(long id,String start,String state){return new Sprint(id,"Sprint "+id,start==null?null:d(start),state);}
    static void require(boolean test,String what){if(!test)throw new AssertionError(what);}
    public static void main(String[] args){
        Version first=v("PI26.4","2026-10-12","2027-01-17");
        Version next=v("PI27.1","2027-01-04","2027-03-28");
        List<Version> versions=List.of(first,next,v("Release 1.0","2026-10-01","2026-12-01"));
        Selection before=select(versions,d("2026-12-16"));
        require(before.currentPi().equals("26.4")&&before.visible().size()==1,"Future PI not current early");
        Window earlier=before.visible().get(0);
        require(earlier.start().equals(d("2026-10-12"))&&earlier.release().equals(d("2027-01-17")),"Preserve exactly both Jira dates");
        Selection after=select(versions,d("2027-01-04"));
        require(after.currentPi().equals("27.1")&&after.visible().get(1).id().equals("26.4"),"Automatic rollover and history");
        Window later=after.visible().get(0), history=after.visible().get(1);
        require(history.equals(earlier),"PI range unchanged after rollover");
        require(history.contains(d("2027-01-17"))&&!history.contains(d("2027-01-18")),"Release date inclusive");
        require(history.contains(d("2027-01-04"))&&later.contains(d("2027-01-04")),"Overlap accepted without trimming");

        Sprint shared=s(4,"2027-01-04","active");
        List<Sprint> board=List.of(s(3,"2026-12-02","closed"),s(1,"2026-10-12","closed"),
                shared,s(2,"2026-11-02","closed"),s(5,"2027-01-18","future"),s(9,null,"future"));
        List<Slot> oldSlots=align(history,board,d("2027-01-04"));
        List<Slot> newSlots=align(later,board,d("2027-01-04"));
        require(oldSlots.size()==4&&newSlots.size()==4,"Four slots per PI");
        require(oldSlots.stream().map(Slot::sprintId).toList().equals(List.of(1L,2L,3L,4L)),"Map actual chronologically sorted Sprint dates");
        require(Objects.equals(newSlots.get(0).sprintId(),4L)&&Objects.equals(newSlots.get(1).sprintId(),5L),"Overlapping Sprint may be visible independently in both PI views");
        require(newSlots.get(2).state().equals("future")&&newSlots.get(2).start()==null,"Missing future slot has no invented date");
        require(align(history,List.of(s(1,"2026-10-12","closed")),d("2027-02-01")).get(1).state().equals("unmapped"),"Missing historical slot cannot become zero");

        List<Slot> manySlots=align(history,List.of(s(1,"2026-10-12","closed"),s(2,"2026-10-20","closed"),
                s(3,"2026-11-01","closed"),s(4,"2026-12-01","closed"),s(5,"2027-01-01","active")),d("2027-01-04"));
        require(manySlots.stream().map(Slot::sprintId).toList().equals(List.of(1L,2L,3L,4L)),"First four actual Sprints in date order");
        require(align(history,List.of(s(7,"2026-10-12","closed"),s(8,"2026-10-12","closed")),d("2026-12-16"))
                .get(1).sprintId()==8L,"Same-date Sprint starts sorted deterministically, not rejected");
        Selection tied=select(List.of(first,v("PI27.1","2026-10-12","2027-03-28")),d("2026-12-16"));
        require(tied.currentPi().equals("27.1")&&tied.visible().size()==2,"Same PI start date does not cause rejection");
        require(select(List.of(first),d("2026-12-16")).visible().size()==1,"No fabricated history");
        require(piId("PI-2027.1").equals("27.1")&&piId("26.4").equals("26.4")&&piId("Release 26.4")==null,"PI naming");
        List<Version> many=new ArrayList<>();
        for(int i=1;i<=6;i++)many.add(v("PI 27."+i,"2027-01-01","2027-12-31"));
        require(select(many,d("2028-12-31")).visible().size()==5,"Five PI cap even with identical date windows");
        System.out.println("PASS: raw Jira PI dates, overlapping windows, chronological Sprint mapping, independent PI views, future slots and automatic PI rollover.");
    }
}
