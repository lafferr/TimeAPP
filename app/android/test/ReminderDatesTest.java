package com.daybyday.app;

public class ReminderDatesTest {
    public static void main(String[] args) {
        expect("2026-12-26", ReminderDates.next("2000-01-02", "week", "2026-12-20"));
        expect("2026-01-01", ReminderDates.next("2000-01-02", "one", "2025-12-31"));
        expect("2025-02-28", ReminderDates.next("2000-02-29", "day", "2025-02-28"));
        expect("2028-02-29", ReminderDates.next("2024-02-29", "annual", "2028-02-28"));
        expect("2025-02-28", ReminderDates.next("2024-02-29", "annual", "2024-02-29"));
        expect("2025-02-28", ReminderDates.next("2024-11-20", "hundred", "2024-11-20"));
        expect(null, ReminderDates.next("2024-11-20", "hundred", "2025-03-01"));
        System.out.println("7 reminder scheduling checks passed");
    }

    private static void expect(String expected, String actual) {
        if (!java.util.Objects.equals(expected, actual)) {
            throw new AssertionError("Expected " + expected + ", got " + actual);
        }
    }
}
