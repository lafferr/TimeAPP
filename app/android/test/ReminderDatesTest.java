package com.daybyday.app;

import java.io.FileReader;

public class ReminderDatesTest {
    public static void main(String[] args) throws Exception {
        expect("2026-12-26", ReminderDates.next("2000-01-02", "week", "2026-12-20"));
        expect("2026-01-01", ReminderDates.next("2000-01-02", "one", "2025-12-31"));
        expect("2025-02-28", ReminderDates.next("2000-02-29", "day", "2025-02-28"));
        expect("2028-02-29", ReminderDates.next("2024-02-29", "annual", "2028-02-28"));
        expect("2025-02-28", ReminderDates.next("2024-02-29", "annual", "2024-02-29"));
        expect(null, ReminderDates.next("2024-11-20", "hundred", "2024-11-20"));
        try (FileReader source = new FileReader("lunar-months.js")) {
            LunarBirthdays lunar = new LunarBirthdays(source);
            expect("2027-02-06", lunar.next(1, 1, false, "day", "2026-12-01"));
            expect("2027-01-30", lunar.next(1, 1, false, "week", "2026-12-01"));
            expect("2027-02-05", lunar.next(12, 30, false, "day", "2027-01-01"));
            expect("2025-07-25", lunar.next(6, 1, true, "day", "2025-01-01"));
            expect("2026-07-14", lunar.next(6, 1, true, "day", "2026-01-01"));
            expect("2033-12-22", lunar.next(11, 1, true, "day", "2033-01-01"));
            expect(null, lunar.next(1, 1, false, "day", "2102-01-01"));
        }
        System.out.println("13 reminder scheduling checks passed");
    }

    private static void expect(String expected, String actual) {
        if (!java.util.Objects.equals(expected, actual)) {
            throw new AssertionError("Expected " + expected + ", got " + actual);
        }
    }
}
