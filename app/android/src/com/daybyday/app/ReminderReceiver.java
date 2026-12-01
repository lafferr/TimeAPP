package com.daybyday.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class ReminderReceiver extends BroadcastReceiver {
    private static final String CHANNEL_ID = "important_days";
    private static final String ALARM = "com.daybyday.app.REMINDER";
    private static final int IMMUTABLE_UPDATE = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
    private static LunarBirthdays lunarBirthdays;

    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("reminders", Context.MODE_PRIVATE);
    }

    static boolean enabled(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = manager.getNotificationChannel(CHANNEL_ID);
            return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
        }
        return true;
    }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            manager.createNotificationChannel(new NotificationChannel(CHANNEL_ID, "生日和纪念日", NotificationManager.IMPORTANCE_DEFAULT));
        }
    }

    static void reschedule(Context context) {
        process(context, false);
    }

    @Override public void onReceive(Context context, Intent intent) {
        process(context, ALARM.equals(intent.getAction()));
    }

    private static void process(Context context, boolean deliver) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent operation = PendingIntent.getBroadcast(context, 0,
                new Intent(context, ReminderReceiver.class).setAction(ALARM), IMMUTABLE_UPDATE);
        alarms.cancel(operation);
        if (!enabled(context)) return;

        SharedPreferences prefs = preferences(context);
        long now = System.currentTimeMillis();
        String today = ReminderDates.localDay(now);
        String tomorrow = ReminderDates.addDays(today, 1);
        long morning = ReminderDates.morning(today);
        Set<String> sent = new HashSet<>();
        if (today.equals(prefs.getString("sent_day", ""))) sent.addAll(prefs.getStringSet("sent", sent));
        boolean changed = false;
        String next = null;
        try {
            JSONArray entries = new JSONArray(prefs.getString("entries", "[]"));
            for (int i = 0; i < entries.length(); i++) {
                JSONObject entry = entries.optJSONObject(i);
                if (entry == null) continue;
                String id = entry.optString("id");
                String date = entry.optString("date");
                boolean birthday = "birthday".equals(entry.optString("type"));
                JSONObject lunar = birthday ? entry.optJSONObject("lunar") : null;
                JSONArray rules = entry.optJSONArray("reminders");
                if (id.isEmpty() || rules == null) continue;
                for (int j = 0; j < rules.length(); j++) {
                    String rule = rules.optString(j);
                    String message = message(rule, birthday);
                    if (message == null) continue;
                    String key = id + ":" + rule + ":" + (lunar == null ? date : lunar.toString());
                    String day;
                    try {
                        day = nextDate(context, date, lunar, rule, sent.contains(key) ? tomorrow : today);
                    } catch (IOException | IllegalArgumentException invalidDate) {
                        Log.w("TimeApp", "Could not calculate a reminder date", invalidDate);
                        continue;
                    }
                    if (deliver && today.equals(day) && now >= morning) {
                        notifyReminder(context, key, entry.optString("name"), message);
                        sent.add(key);
                        changed = true;
                        try {
                            day = nextDate(context, date, lunar, rule, tomorrow);
                        } catch (IOException | IllegalArgumentException invalidDate) {
                            day = null;
                        }
                    }
                    if (day != null && (next == null || day.compareTo(next) < 0)) next = day;
                }
            }
        } catch (JSONException error) {
            Log.w("TimeApp", "Could not read reminder settings", error);
        }
        if (changed) prefs.edit().putString("sent_day", today).putStringSet("sent", sent).apply();
        if (next != null) alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,
                Math.max(now + 1000, ReminderDates.morning(next)), operation);
    }

    private static String nextDate(Context context, String date, JSONObject lunar, String rule, String firstDay) throws IOException {
        if (lunar == null) return ReminderDates.next(date, rule, firstDay);
        if (lunarBirthdays == null) {
            try (InputStreamReader source = new InputStreamReader(context.getAssets().open("lunar-months.js"), StandardCharsets.UTF_8)) {
                lunarBirthdays = new LunarBirthdays(source);
            }
        }
        return lunarBirthdays.next(lunar.optInt("month"), lunar.optInt("day"), lunar.optBoolean("leap"), rule, firstDay);
    }

    private static String message(String rule, boolean birthday) {
        if (birthday) {
            if ("day".equals(rule)) return "今天生日";
            if ("one".equals(rule)) return "距离生日还有 1 天";
            if ("week".equals(rule)) return "距离生日还有 7 天";
        } else {
            if ("annual".equals(rule)) return "今天是周年纪念日";
        }
        return null;
    }

    private static void notifyReminder(Context context, String tag, String name, String message) {
        ensureChannel(context);
        PendingIntent open = PendingIntent.getActivity(context, 0,
                new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP),
                IMMUTABLE_UPDATE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, CHANNEL_ID)
                : new Notification.Builder(context).setDefaults(Notification.DEFAULT_ALL);
        Notification notification = builder.setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(name).setContentText(message).setAutoCancel(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(open).build();
        context.getSystemService(NotificationManager.class).notify(tag, 1, notification);
    }
}
