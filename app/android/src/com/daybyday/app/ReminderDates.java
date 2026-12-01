package com.daybyday.app;

import java.util.Calendar;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.Locale;
import java.util.TimeZone;

final class ReminderDates {
    private static final TimeZone UTC = TimeZone.getTimeZone("UTC");

    private ReminderDates() {}

    private static Calendar calendar(TimeZone zone) {
        GregorianCalendar value = new GregorianCalendar(zone, Locale.ROOT);
        value.setGregorianChange(new Date(Long.MIN_VALUE));
        value.clear();
        return value;
    }

    private static Calendar parse(String date, TimeZone zone, int hour) {
        Calendar value = calendar(zone);
        value.setLenient(false);
        value.set(Integer.parseInt(date.substring(0, 4)), Integer.parseInt(date.substring(5, 7)) - 1,
                Integer.parseInt(date.substring(8, 10)), hour, 0);
        value.getTimeInMillis();
        return value;
    }

    private static String format(Calendar value) {
        return String.format(Locale.ROOT, "%04d-%02d-%02d",
                value.get(Calendar.YEAR), value.get(Calendar.MONTH) + 1, value.get(Calendar.DAY_OF_MONTH));
    }

    static String localDay(long time) {
        Calendar value = calendar(TimeZone.getDefault());
        value.setTimeInMillis(time);
        return format(value);
    }

    static long morning(String date) {
        Calendar local = parse(date, TimeZone.getDefault(), 9);
        return local.getTimeInMillis();
    }

    static String addDays(String date, int days) {
        Calendar value = parse(date, UTC, 12);
        value.add(Calendar.DATE, days);
        return format(value);
    }

    static int leadDays(String rule) {
        switch (rule) {
            case "day": return 0;
            case "one": return 1;
            case "week": return 7;
            default: return -1;
        }
    }

    static String next(String date, String rule, String firstDay) {
        if (!date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) return null;
        Calendar original = parse(date, UTC, 12);
        boolean annual = "annual".equals(rule);
        int offset = annual ? 0 : leadDays(rule);
        if (offset < 0) return null;
        int minYear = original.get(Calendar.YEAR) + (annual ? 1 : 0);
        int year = Math.max(minYear, Integer.parseInt(firstDay.substring(0, 4)));
        int month = original.get(Calendar.MONTH);
        int day = original.get(Calendar.DAY_OF_MONTH);
        for (int candidate = year; candidate <= year + 1 && candidate <= 9999; candidate++) {
            Calendar value = calendar(UTC);
            value.set(candidate, month, 1, 12, 0);
            value.set(Calendar.DAY_OF_MONTH, Math.min(day, value.getActualMaximum(Calendar.DAY_OF_MONTH)));
            value.add(Calendar.DATE, -offset);
            String occurrence = format(value);
            if (occurrence.compareTo(firstDay) >= 0) return occurrence;
        }
        return null;
    }
}
