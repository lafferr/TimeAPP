package com.daybyday.app;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.Reader;
import java.util.HashMap;
import java.util.Map;

final class LunarBirthdays {
    private final Map<Integer, Year> years = new HashMap<>();

    LunarBirthdays(Reader source) throws IOException {
        // The browser and Android read the same generated calendar rows.
        BufferedReader reader = new BufferedReader(source);
        String line;
        while ((line = reader.readLine()) != null) {
            if (line.equals("`;")) break;
            if (!line.matches("[0-9]{4}-[0-9]{2}-[0-9]{2},[0-9]{1,2},[01]{12,13}")) continue;
            String[] columns = line.split(",");
            int year = Integer.parseInt(columns[0].substring(0, 4));
            years.put(year, new Year(columns[0], Integer.parseInt(columns[1]), columns[2]));
        }
        if (years.isEmpty()) throw new IOException("Lunar calendar has no data");
    }

    String next(int month, int day, boolean preferLeap, String rule, String firstDay) {
        if (month < 1 || month > 12 || day < 1 || day > 30) return null;
        int lead = ReminderDates.leadDays(rule);
        if (lead < 0) return null;
        int year = Integer.parseInt(firstDay.substring(0, 4));
        for (int candidate = year - 1; candidate <= year + 1; candidate++) {
            Year lunar = years.get(candidate);
            if (lunar == null) continue;
            int index = month - 1;
            if (lunar.leap > 0 && (month > lunar.leap || (preferLeap && month == lunar.leap))) index++;
            int days = Math.min(day, lunar.daysIn(index)) - 1;
            for (int i = 0; i < index; i++) days += lunar.daysIn(i);
            String occurrence = ReminderDates.addDays(lunar.newYear, days - lead);
            if (occurrence.compareTo(firstDay) >= 0) return occurrence;
        }
        return null;
    }

    private static final class Year {
        final String newYear;
        final int leap;
        final String lengths;

        Year(String newYear, int leap, String lengths) {
            this.newYear = newYear;
            this.leap = leap;
            this.lengths = lengths;
        }

        int daysIn(int monthIndex) {
            return 29 + lengths.charAt(monthIndex) - '0';
        }
    }
}
