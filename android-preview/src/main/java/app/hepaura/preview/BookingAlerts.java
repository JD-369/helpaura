package app.hepaura.preview;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.util.concurrent.atomic.AtomicBoolean;

/** Android heads-up alerts for events delivered to the running HelpAura session. */
final class BookingAlerts {
    private static final String UPDATES = "booking_updates";
    private static final String CALLS = "incoming_calls";
    private static final String INBOX = "app.hepaura.preview.INBOX";
    private final Activity activity;
    private final WebView web;
    private final String page;
    private final NotificationManager manager;
    private final AtomicBoolean inbox = new AtomicBoolean();

    BookingAlerts(Activity activity, WebView web, String page) {
        this.activity = activity;
        this.web = web;
        this.page = page;
        manager = activity.getSystemService(NotificationManager.class);
        NotificationChannel updates = new NotificationChannel(UPDATES, "Booking updates", NotificationManager.IMPORTANCE_HIGH);
        updates.enableVibration(true);
        manager.createNotificationChannel(updates);
        NotificationChannel calls = new NotificationChannel(CALLS, "Incoming calls", NotificationManager.IMPORTANCE_HIGH);
        calls.setSound(null, null); // The call dialog plays its own repeating tune.
        calls.enableVibration(true);
        manager.createNotificationChannel(calls);
        handle(activity.getIntent());
    }

    void handle(Intent intent) {
        if (intent != null && INBOX.equals(intent.getAction())) {
            inbox.set(true);
            if (page.equals(web.getUrl())) web.evaluateJavascript("window.dispatchEvent(new Event('helpaura-inbox'))", null);
        }
    }

    @JavascriptInterface public boolean pending() { return inbox.getAndSet(false); }
    @JavascriptInterface public boolean allowed() {
        return manager.areNotificationsEnabled() && (Build.VERSION.SDK_INT < 33 ||
            activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED);
    }
    @JavascriptInterface public void enable() {
        if (Build.VERSION.SDK_INT < 33 || allowed()) return;
        activity.runOnUiThread(() -> {
            if (!page.equals(web.getUrl()) || activity.isFinishing() || activity.isDestroyed()) return;
            android.content.SharedPreferences prefs = activity.getPreferences(Activity.MODE_PRIVATE);
            if (!prefs.getBoolean("askedForNotifications", false)) {
                prefs.edit().putBoolean("askedForNotifications", true).apply();
                activity.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 13);
            }
        });
    }
    @JavascriptInterface public void clear() { manager.cancelAll(); }
    @JavascriptInterface public void stopRing() { manager.cancel(CALLS, 1); }
    @JavascriptInterface public void show(String key, String title, String body, boolean ring) {
        if (key == null || title == null || body == null || !allowed()) return;
        activity.runOnUiThread(() -> {
            if (activity.isDestroyed() || !page.equals(web.getUrl()) || !allowed()) return;
            Intent open = new Intent(activity, MainActivity.class).setAction(ring ? Intent.ACTION_MAIN : INBOX)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent tap = PendingIntent.getActivity(activity, ring ? 2 : 1, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification.Builder note = new Notification.Builder(activity, ring ? CALLS : UPDATES)
                .setSmallIcon(R.drawable.ic_notification).setColor(0xff2563eb)
                .setContentTitle(title).setContentText(body).setContentIntent(tap)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PRIVATE)
                .setCategory(ring ? Notification.CATEGORY_CALL : Notification.CATEGORY_EVENT);
            if (ring) note.setTimeoutAfter(30000);
            try { manager.notify(ring ? CALLS : key, 1, note.build()); }
            catch (SecurityException ignored) { /* Permission changed while the alert was queued. */ }
        });
    }
}
