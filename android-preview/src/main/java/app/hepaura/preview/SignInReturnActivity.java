package app.hepaura.preview;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/** Always receive VIEW in a fresh activity, even when Android reuses the main task. */
public final class SignInReturnActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            Intent intent = getIntent();
            Uri uri = intent.getData();
            if (!Intent.ACTION_VIEW.equals(intent.getAction()) || uri == null
                || !"in.helpaura.mobile".equals(uri.getScheme())
                || !"auth".equals(uri.getEncodedAuthority()) || !"/finish".equals(uri.getEncodedPath())) return;
            String code = uri.getQueryParameter("code");
            String link = "in.helpaura.mobile://auth/finish";
            if (code != null && code.matches("[a-zA-Z0-9._~-]{16,512}")) link += "?code=" + code;
            getSharedPreferences("auth-return", MODE_PRIVATE).edit().putString("url", link)
                .putLong("until", System.currentTimeMillis() + 300000L).apply();
            startActivity(new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        } finally {
            finish();
        }
    }
}
