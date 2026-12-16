package com.example.artkpi.jira;

import java.time.LocalDate;
import java.util.*;
import static com.example.artkpi.jira.PiCalendar.*;

public class PiCalendarSmokeTest {
    static LocalDate d(String s){return LocalDate.parse(s);}
    static Version v(String name,String start,String end){return new Version(name,d(start),d(end));}
    static void require(boolean test,String what){if(!test)throw new AssertionError(what);}
    public static void main(String[] args){
        Version first=v("PI 26.4","2026-10-01","2026-12-23");
        Version next=v("PI 27.1","2026-12-24","2027-03-17");
        List<Version> versions=List.of(first,next,v("Release 1.0","2026-10-01","2026-12-01"));
        Selection firstOnly=select(List.of(first),d("2026-12-16"));
        require(firstOnly.currentPi().equals("26.4")&&firstOnly.visible().size()==1,"First real PI only");
        Selection before=select(versions,d("2026-12-23"));
        require(before.currentPi().equals("26.4")&&before.visible().size()==1,"Future PI not current early");
        Selection rollover=select(versions,d("2026-12-24"));
        require(rollover.currentPi().equals("27.1")&&rollover.visible().get(1).id().equals("26.4"),"Automatic rollover and history");
        Window w=firstOnly.visible().get(0);
        List<Slot> a=align(w,List.of(new Sprint(1,"S1",d("2026-10-02"),"closed"),
                new Sprint(3,"S3",d("2026-11-13"),"active"),new Sprint(4,"S4",d("2026-12-03"),"future")),d("2026-12-01"));
        require(a.get(0).sprintId()==1&&a.get(1).state().equals("unmapped")&&a.get(2).sprintId()==3&&a.get(3).sprintId()==4,"Missing slot must not shift later slots");
        List<Slot> early=align(w,List.of(new Sprint(1,"S1",d("2026-10-01"),"active"),new Sprint(2,"Unscheduled",null,"future")),d("2026-10-05"));
        require(early.get(1).state().equals("future"),"Not-yet-created future slot");
        require(piId("PI-2027.1").equals("27.1")&&piId("26.4").equals("26.4")&&piId("Release 26.4")==null,"PI naming");
        List<Version> many=new ArrayList<>();
        for(int i=1;i<=6;i++)many.add(new Version("PI 27."+i,d("2027-01-01").plusDays(i*84L),d("2027-01-01").plusDays(i*84L+83)));
        require(select(many,d("2028-12-31")).visible().size()==5,"Five PI cap");
        try{align(w,List.of(new Sprint(1,"A",d("2026-10-01"),"closed"),new Sprint(2,"B",d("2026-10-03"),"closed")),d("2026-11-01"));throw new AssertionError("Expected ambiguity");}catch(IllegalArgumentException expected){}
        try{select(List.of(first,v("PI 27.1","2026-12-20","2027-03-17")),d("2026-12-23"));throw new AssertionError("Expected overlap rejection");}catch(IllegalArgumentException expected){}
        require(select(List.of(first,v("PI 27.1","2026-12-23","2027-03-17")),d("2026-12-23")).currentPi().equals("27.1"),"Same-day handover");
        System.out.println("PASS: first PI, future PI exclusion, rollover, last five, automatic dates, missing slots, ambiguity and overlap handling.");
    }
}
