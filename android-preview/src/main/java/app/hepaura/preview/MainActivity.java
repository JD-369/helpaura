package app.hepaura.preview;

import android.app.Activity;
import android.os.Bundle;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.webkit.PermissionRequest;
import android.webkit.GeolocationPermissions;
import android.location.Geocoder;
import android.location.Address;
import java.util.List;
import java.util.Locale;
import org.json.JSONObject;
import android.webkit.ValueCallback;
import android.view.WindowInsets;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.BufferedReader;
import java.io.InputStreamReader;

/** Android host for the same TypeScript bundle used by Capacitor. */
public final class MainActivity extends Activity {
    private static final String PAGE = "https://appassets.androidplatform.net/index.html";
    private WebView web;
    private String authOrigin = "";

    private boolean isAuthEndpoint(Uri uri) {
        if (authOrigin.isEmpty() || !authOrigin.equals(uri.getScheme() + "://" + uri.getAuthority())) return false;
        String path = uri.getPath();
        return "/auth/v1/otp".equals(path) || "/auth/v1/verify".equals(path) || "/auth/v1/logout".equals(path);
    }
    private PermissionRequest pendingMic;
    private ValueCallback<Uri[]> photoCallback;
    private static final int MICROPHONE = 10, PICK_IMAGE = 11, LOCATION = 12;
    private GeolocationPermissions.Callback positionCallback;
    private String positionOrigin;

    private boolean hasLocation() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void resolvePosition(boolean allowed) {
        if (positionCallback != null) {
            positionCallback.invoke(positionOrigin, allowed && PAGE.equals(web.getUrl()), false);
            positionCallback = null;
        }
    }

    // The WebView calls this local endpoint on its interceptor thread, never the UI thread.
    private WebResourceResponse reverseAddress(Uri uri) {
        JSONObject result = new JSONObject();
        if (hasLocation() && Geocoder.isPresent()) {
            try {
                double lat = Double.parseDouble(uri.getQueryParameter("lat"));
                double lon = Double.parseDouble(uri.getQueryParameter("lon"));
                List<Address> matches = new Geocoder(this, Locale.getDefault()).getFromLocation(lat, lon, 1);
                if (matches != null && !matches.isEmpty()) {
                    Address address = matches.get(0);
                    String city = address.getLocality();
                    if (city == null) city = address.getSubAdminArea();
                    result.put("city", city);
                    result.put("state", address.getAdminArea());
                    result.put("address", address.getAddressLine(0));
                }
            } catch (Exception ignored) { /* The form still supports manual entry. */ }
        }
        return new WebResourceResponse("application/json", "utf-8", new ByteArrayInputStream(
            result.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }
    private static final String ORIGIN = "https://appassets.androidplatform.net";

    private boolean trusted(PermissionRequest request) {
        Uri origin = request.getOrigin();
        return ORIGIN.equals(origin.getScheme() + "://" + origin.getAuthority())
            && PAGE.equals(web.getUrl());
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        if (code == LOCATION) {
            resolvePosition(hasLocation());
            return;
        }
        if (code != MICROPHONE || pendingMic == null) return;
        PermissionRequest request = pendingMic;
        pendingMic = null;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED && trusted(request)) {
            request.grant(new String[]{ PermissionRequest.RESOURCE_AUDIO_CAPTURE });
        } else request.deny();
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != PICK_IMAGE || photoCallback == null) return;
        Uri image = result == RESULT_OK && data != null ? data.getData() : null;
        photoCallback.onReceiveValue(image != null && "content".equals(image.getScheme()) ?
            new Uri[]{image} : null);
        photoCallback = null;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        final FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(0xff101a30);
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets pad = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(pad.left, pad.top, pad.right, pad.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        web = new WebView(this);
        web.addJavascriptInterface(new Object() {
            @android.webkit.JavascriptInterface public void alertWorker() {
                runOnUiThread(() -> {
                    if (!hasWindowFocus() || !PAGE.equals(web.getUrl())) return;
                    android.os.Vibrator vibrator = getSystemService(android.os.Vibrator.class);
                    if (vibrator != null && vibrator.hasVibrator()) {
                        vibrator.vibrate(android.os.VibrationEffect.createWaveform(
                            new long[]{0, 130, 80, 160}, -1));
                    }
                });
            }
        }, "HelpAuraPulse");
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(frame);
        WebSettings settings = web.getSettings();
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptEnabled(true);
        settings.setGeolocationEnabled(true);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (!(ORIGIN.equals(origin) || (ORIGIN + "/").equals(origin))
                        || !PAGE.equals(web.getUrl()) || positionCallback != null) {
                    cb.invoke(origin, false, false);
                    return;
                }
                positionCallback = cb;
                positionOrigin = origin;
                if (hasLocation()) resolvePosition(true);
                else requestPermissions(new String[]{ Manifest.permission.ACCESS_COARSE_LOCATION,
                    Manifest.permission.ACCESS_FINE_LOCATION }, LOCATION);
            }
            @Override public void onGeolocationPermissionsHidePrompt() {
                positionCallback = null;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                         FileChooserParams params) {
                if (!PAGE.equals(view.getUrl())) return false;
                if (photoCallback != null) photoCallback.onReceiveValue(null);
                photoCallback = callback;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                boolean proof = false;
                for (String type : params.getAcceptTypes()) {
                    if ("application/pdf".equals(type)) proof = true;
                }
                pick.setType(proof ? "*/*" : "image/*");
                if (proof) pick.putExtra(Intent.EXTRA_MIME_TYPES,
                        new String[]{"image/jpeg", "image/png", "application/pdf"});
                try { startActivityForResult(pick, PICK_IMAGE); }
                catch (android.content.ActivityNotFoundException e) {
                    photoCallback.onReceiveValue(null);
                    photoCallback = null;
                }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request) {
                String[] resources = request.getResources();
                if (!trusted(request) || resources.length != 1 || pendingMic != null
                        || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0])) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{ PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                } else {
                    pendingMic = request;
                    requestPermissions(new String[]{ Manifest.permission.RECORD_AUDIO }, MICROPHONE);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingMic == request) pendingMic = null;
            }
        });
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(getAssets().open("auth-origin.txt")))) {
            String origin = reader.readLine();
            if (origin != null && origin.matches("https://[a-z0-9]+[.]supabase[.]co")) authOrigin = origin;
        } catch (IOException ignored) { /* Offline preview. */ }
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !PAGE.equals(req.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                if (!req.isForMainFrame() && isAuthEndpoint(req.getUrl())) return null;
                if ((ORIGIN + "/reverse").equals(req.getUrl().buildUpon().clearQuery().build().toString()))
                    return reverseAddress(req.getUrl());
                if (PAGE.equals(req.getUrl().toString())) {
                    try {
                        return new WebResourceResponse("text/html", "utf-8", getAssets().open("index.html"));
                    } catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            }
        });
        web.loadUrl(PAGE);
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.hepBack ? window.hepBack() : false", result -> {
            if (!"true".equals(result)) moveTaskToBack(true);
        });
    }

    @Override public void onDestroy() {
        if (photoCallback != null) photoCallback.onReceiveValue(null);
        if (pendingMic != null) pendingMic.deny();
        resolvePosition(false);
        web.destroy();
        super.onDestroy();
    }
}
