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
    private BookingAlerts bookingAlerts;
    private WifiExchange exchange;

    private java.net.InetAddress wifiAddress() {
        android.net.ConnectivityManager cm = getSystemService(android.net.ConnectivityManager.class);
        android.net.Network network = cm.getActiveNetwork();
        android.net.NetworkCapabilities caps = cm.getNetworkCapabilities(network);
        if (caps == null || !caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI)) return null;
        android.net.LinkProperties props = cm.getLinkProperties(network);
        if (props != null) for (android.net.LinkAddress addr : props.getLinkAddresses()) {
            if (addr.getAddress() instanceof java.net.Inet4Address && addr.getAddress().isSiteLocalAddress())
                return addr.getAddress();
        }
        return null;
    }

    private void stopExchange() {
        if (exchange != null) exchange.close();
        exchange = null;
    }

    private final class PairBridge {
        @android.webkit.JavascriptInterface public void command(String op, String id, String value) {
            if (id == null || !id.matches("[a-f0-9]{32}") || value == null || value.length() > 24000) return;
            runOnUiThread(() -> {
                if (isDestroyed() || !PAGE.equals(web.getUrl())) return;
                if ("stop".equals(op)) { stopExchange(); return; }
                if ("reply".equals(op)) { if (exchange != null) exchange.reply(value); return; }
                if (!"host".equals(op) && !"join".equals(op)) return;
                stopExchange();
                WifiExchange.Listener listener = (event, data) -> runOnUiThread(() -> {
                    if (!isDestroyed() && PAGE.equals(web.getUrl())) web.evaluateJavascript(
                        "window.helpAuraPair?.('" + id + "','" + event + "'," + JSONObject.quote(data) + ")", null);
                });
                try {
                    exchange = new WifiExchange(wifiAddress(), listener);
                    exchange.start("host".equals(op), value);
                } catch (RuntimeException e) { listener.send("error", ""); }
            });
        }
    }
    private String authOrigin = "";

    private boolean isAuthEndpoint(Uri uri) {
        if (authOrigin.isEmpty() || !authOrigin.equals(uri.getScheme() + "://" + uri.getAuthority())) return false;
        String path = uri.getPath();
        return "/auth/v1/token".equals(path) || "/auth/v1/otp".equals(path) || "/auth/v1/verify".equals(path) || "/auth/v1/logout".equals(path);
    }
    // The web app supplies only the S256 challenge. No arbitrary URL can be launched.
    private final class GoogleSignIn {
        // The page reads after its module loads and again on resume. An early
        // notification can be lost, but the one-use response stays until handled.
        @android.webkit.JavascriptInterface public String pending() {
            return pendingAuth();
        }
        @android.webkit.JavascriptInterface public void handled(String url) {
            clearAuth(url);
        }
        @android.webkit.JavascriptInterface public void open(String challenge) {
            if (challenge == null || !challenge.matches("[a-zA-Z0-9_-]{43}")) return;
            runOnUiThread(() -> {
                if (isDestroyed() || authOrigin.isEmpty() || !PAGE.equals(web.getUrl())) return;
                clearAuth(null);
                Uri url = Uri.parse(authOrigin + "/auth/v1/authorize").buildUpon()
                    .appendQueryParameter("provider", "google")
                    .appendQueryParameter("redirect_to", "in.helpaura.mobile://auth/finish")
                    .appendQueryParameter("prompt", "select_account")
                    .appendQueryParameter("code_challenge", challenge)
                    .appendQueryParameter("code_challenge_method", "s256").build();
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (android.content.ActivityNotFoundException unavailable) {
                    android.widget.Toast.makeText(MainActivity.this, "Install a browser to continue with Google.",
                        android.widget.Toast.LENGTH_LONG).show();
                }
            });
        }
    }
    private android.content.SharedPreferences authInbox;
    private synchronized String pendingAuth() {
        if (authInbox.getLong("until", 0) <= System.currentTimeMillis()) {
            if (authInbox.contains("url")) clearAuth(null);
            return "";
        }
        return authInbox.getString("url", "");
    }
    private synchronized void clearAuth(String url) {
        if (url == null || url.equals(authInbox.getString("url", ""))) {
            authInbox.edit().clear().apply();
        }
    }

    private void notifyAuth() {
        if (web != null && PAGE.equals(web.getUrl()) && !pendingAuth().isEmpty()) {
            web.evaluateJavascript("window.dispatchEvent(new Event('helpaura-auth'))", null);
        }
    }
    @Override protected void onResume() {
        super.onResume();
        notifyAuth();
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (bookingAlerts != null) bookingAlerts.handle(intent);
        notifyAuth();
    }
    private PermissionRequest pendingCapture;
    private ValueCallback<Uri[]> photoCallback;
    private static final int CAPTURE_PERMISSION = 10, PICK_IMAGE = 11, LOCATION = 12;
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
        if (code != CAPTURE_PERMISSION || pendingCapture == null) return;
        PermissionRequest request = pendingCapture;
        pendingCapture = null;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED && trusted(request)) {
            request.grant(request.getResources());
        } else request.deny();
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != PICK_IMAGE || photoCallback == null) return;
        java.util.ArrayList<Uri> images = new java.util.ArrayList<>();
        if (result == RESULT_OK && data != null) {
            android.content.ClipData clip = data.getClipData();
            int count = clip == null ? 1 : clip.getItemCount();
            for (int i = 0; i < count; i++) {
                Uri uri = clip == null ? data.getData() : clip.getItemAt(i).getUri();
                if (uri != null && "content".equals(uri.getScheme()) && !images.contains(uri)) images.add(uri);
            }
        }
        photoCallback.onReceiveValue(images.isEmpty() ? null : images.toArray(new Uri[0]));
        photoCallback = null;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        authInbox = getSharedPreferences("auth-return", MODE_PRIVATE);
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
        bookingAlerts = new BookingAlerts(this, web, PAGE);
        web.addJavascriptInterface(bookingAlerts, "HelpAuraAlerts");
        web.addJavascriptInterface(new Object() {
            @android.webkit.JavascriptInterface public void alertWorker() {
                runOnUiThread(() -> {
                    if (!hasWindowFocus() || !PAGE.equals(web.getUrl())) return;
                    android.os.Vibrator vibrator = getSystemService(android.os.Vibrator.class);
                    if (vibrator != null && vibrator.hasVibrator()) {
                        vibrator.vibrate(android.os.VibrationEffect.createWaveform(
                            new long[]{0, 220, 100, 220, 100, 320}, -1));
                    }
                });
            }
            @android.webkit.JavascriptInterface public void stopAlert() {
                runOnUiThread(() -> {
                    android.os.Vibrator vibrator = getSystemService(android.os.Vibrator.class);
                    if (vibrator != null) vibrator.cancel();
                });
            }
        }, "HelpAuraPulse");
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(frame);
        WebSettings settings = web.getSettings();
        settings.setUserAgentString(settings.getUserAgentString() + " HelpAuraPilot/1.25 (+https://github.com/JD-369/helpaura)");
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
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, !proof && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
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
                if (!trusted(request) || resources.length != 1 || pendingCapture != null
                        || !(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0])
                            || PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0]))) {
                    request.deny();
                    return;
                }
                String permission = PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0])
                        ? Manifest.permission.CAMERA : Manifest.permission.RECORD_AUDIO;
                if (checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(resources);
                } else {
                    pendingCapture = request;
                    requestPermissions(new String[]{ permission }, CAPTURE_PERMISSION);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingCapture == request) pendingCapture = null;
            }
        });
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(getAssets().open("auth-origin.txt")))) {
            String origin = reader.readLine();
            if (origin != null && origin.matches("https://[a-z0-9]+[.]supabase[.]co")) authOrigin = origin;
        } catch (IOException ignored) { /* Offline preview. */ }
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                if (PAGE.equals(url)) notifyAuth();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (req.hasGesture() && (url.startsWith("https://www.google.com/maps/dir/?api=1&destination=")
                    || "https://www.openstreetmap.org/copyright".equals(url)
                    || "https://www.openstreetmap.org/fixthemap".equals(url))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl())); }
                    catch (android.content.ActivityNotFoundException ignored) { }
                }
                return !PAGE.equals(url);
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                if (!req.isForMainFrame() && isAuthEndpoint(req.getUrl())) return null;
                Uri uri = req.getUrl();
                if (!req.isForMainFrame() && "https".equals(uri.getScheme()) && "GET".equals(req.getMethod())
                        && uri.getPath() != null && (
                    ("tile.openstreetmap.org".equals(uri.getAuthority()) && uri.getPath().matches("/[0-9]+/[0-9]+/[0-9]+[.]png"))
                    || ("routing.openstreetmap.de".equals(uri.getAuthority()) && uri.getPath().startsWith("/routed-car/route/v1/driving/"))
                    || ("photon.komoot.io".equals(uri.getAuthority()) && "/api/".equals(uri.getPath())))) return null;
                if (!req.isForMainFrame() && "https".equals(uri.getScheme()) && uri.getAuthority() != null
                    && uri.getAuthority().matches("[a-z0-9]{3,64}[.]supabase[.]co")
                    && ("/rest/v1/rpc/helpaura_test".equals(uri.getPath())
                        || ("/rest/v1/rpc/helpaura_work".equals(uri.getPath())
                            && authOrigin.equals("https://" + uri.getAuthority())))
                    && ("POST".equals(req.getMethod()) || "OPTIONS".equals(req.getMethod()))) return null;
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
        web.addJavascriptInterface(new PairBridge(), "HelpAuraWifi");
        if (!authOrigin.isEmpty()) web.addJavascriptInterface(new GoogleSignIn(), "HelpAuraGoogle");
        web.loadUrl(PAGE);
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.hepBack ? window.hepBack() : false", result -> {
            if (!"true".equals(result)) moveTaskToBack(true);
        });
    }

    @Override public void onDestroy() {
        if (photoCallback != null) photoCallback.onReceiveValue(null);
        if (pendingCapture != null) pendingCapture.deny();
        resolvePosition(false);
        stopExchange();
        bookingAlerts.stopRing();
        web.destroy();
        super.onDestroy();
    }
}
