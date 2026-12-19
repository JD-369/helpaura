package app.hepaura.preview;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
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
    static final String INBOX = "app.hepaura.preview.INBOX";
    private final String bridgeToken;
    private final Activity activity;
    private final WebView web;
    private final String page;
    private final NotificationManager manager;
    private volatile String destination = "";
    private final AtomicBoolean inbox = new AtomicBoolean();

    BookingAlerts(Activity activity, WebView web, String page, String bridgeToken) {
        this.bridgeToken = bridgeToken;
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
            android.net.Uri uri = intent.getData();
            String key = uri == null ? null : uri.getLastPathSegment();
            destination = key != null && key.matches("[a-zA-Z0-9_-]{1,80}:[a-zA-Z0-9_:-]{1,120}") ? key : "";
            intent.setAction(Intent.ACTION_MAIN).setData(null);
            inbox.set(true);
            if (page.equals(web.getUrl())) web.evaluateJavascript("window.dispatchEvent(new Event('helpaura-inbox'))", null);
        }
    }

    @JavascriptInterface public String destination(String tokenId) {
        if (!bridgeToken.equals(tokenId)) return "";
        return destination;
    }
    @JavascriptInterface public String subscription(String tokenId) {
        if (!bridgeToken.equals(tokenId)) return "";
        return BookingPush.subscription(activity);
    }
    @JavascriptInterface public void unbind(String tokenId) {
        if (!bridgeToken.equals(tokenId)) return;
        BookingPush.unbind(activity);
    }
    @JavascriptInterface public boolean pending(String tokenId) {
        if (!bridgeToken.equals(tokenId)) return false;
        return inbox.getAndSet(false);
    }
    @JavascriptInterface public boolean allowed(String token) { return bridgeToken.equals(token) && allowed(); }
    private boolean allowed() {
        return manager.areNotificationsEnabled() && (Build.VERSION.SDK_INT < 33 ||
            activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED);
    }
    @JavascriptInterface public void enable(String tokenId) {
        if (!bridgeToken.equals(tokenId)) return;
        if (!com.google.firebase.FirebaseApp.getApps(activity).isEmpty()) {
            com.google.firebase.messaging.FirebaseMessaging.getInstance().getToken().addOnSuccessListener(
                token -> BookingPush.remember(activity.getApplicationContext(), token));
        }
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
    @JavascriptInterface public void clear(String tokenId) {
        if (!bridgeToken.equals(tokenId)) return;
        manager.cancelAll();
    }
    @JavascriptInterface public void stopRing(String token) { if (bridgeToken.equals(token)) stopRing(); }
    void stopRing() { manager.cancel(CALLS, 1); }
    @JavascriptInterface public void show(String tokenId, String key, String title, String body, boolean ring) {
        if (!bridgeToken.equals(tokenId)) return;
        if (key == null || title == null || body == null || !allowed()) return;
        activity.runOnUiThread(() -> {
            if (activity.isDestroyed() || !page.equals(web.getUrl()) || !allowed()) return;
            BookingPush.post(activity, key, title, body, ring);
        });
    }
}
