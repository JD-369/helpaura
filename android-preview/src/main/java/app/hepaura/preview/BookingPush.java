package app.hepaura.preview;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;
import java.util.UUID;

/** Only identifiers and event descriptions are sent through FCM. */
public final class BookingPush extends FirebaseMessagingService {
    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("booking-push", MODE_PRIVATE);
    }

    static synchronized String subscription(Context context) {
        SharedPreferences prefs = store(context);
        String token = prefs.getString("token", "");
        if (token.isEmpty()) return "";
        String binding = prefs.getString("binding", "");
        if (binding.isEmpty()) {
            binding = UUID.randomUUID().toString();
            prefs.edit().putString("binding", binding).apply();
        }
        return token + "|" + binding;
    }

    static synchronized void unbind(Context context) {
        store(context).edit().remove("binding").remove("seen").apply();
    }

    static synchronized void remember(Context context, String token) {
        if (token != null && !token.isEmpty()) store(context).edit().putString("token", token).apply();
    }

    @Override public void onNewToken(String token) { remember(this, token); }

    @Override public void onMessageReceived(RemoteMessage message) {
        Map<String,String> d = message.getData();
        synchronized (BookingPush.class) {
            String binding = store(this).getString("binding", "");
            if (binding.isEmpty() || !binding.equals(d.get("binding"))) return;
            String key = d.get("key"), title = d.get("title");
            if (key == null || !key.matches("[a-f0-9]{32}:[a-z0-9-]{1,80}") || title == null) return;
            post(this, key, title, "Open HelpAura for details", false);
        }
    }

    static synchronized void post(Context context, String key, String title, String body, boolean ring) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return;
        SharedPreferences prefs = store(context);
        String seen = prefs.getString("seen", "\n");
        if (!ring && seen.contains("\n" + key + "\n")) return;
        Intent open = new Intent(context, MainActivity.class)
            .setAction(ring ? Intent.ACTION_MAIN : BookingAlerts.INBOX)
            .setData(new Uri.Builder().scheme("helpaura").authority("notice").appendPath(key).build())
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, 0, open,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder note = new Notification.Builder(context, ring ? "incoming_calls" : "booking_updates")
            .setSmallIcon(R.drawable.ic_notification).setColor(0xff2563eb)
            .setContentTitle(title).setContentText(body).setContentIntent(tap)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setAutoCancel(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setCategory(ring ? Notification.CATEGORY_CALL : Notification.CATEGORY_EVENT);
        if (ring) note.setTimeoutAfter(30000);
        try {
            manager.notify(ring ? "incoming_calls" : key, 1, note.build());
            if (!ring) prefs.edit().putString("seen", "\n"+key+seen.substring(0,Math.min(16000,seen.length()))).apply();
        } catch (SecurityException ignored) { /* Permission was revoked. */ }
    }
}
