package app.hepaura.preview;

import android.app.Activity;
import android.os.Bundle;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.webkit.PermissionRequest;
import android.webkit.GeolocationPermissions;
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
        @android.webkit.JavascriptInterface public void command(String token, String op, String id, String value) {
            if (!bridgeToken.equals(token)) return;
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
        @android.webkit.JavascriptInterface public String pending(String token) {
            if (!bridgeToken.equals(token)) return "";
            return pendingAuth();
        }
        @android.webkit.JavascriptInterface public void handled(String token, String url) {
            if (!bridgeToken.equals(token)) return;
            clearAuth(url);
        }
        @android.webkit.JavascriptInterface public void open(String token, String challenge) {
            if (!bridgeToken.equals(token)) return;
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

    private static final String MAP = "https://maps.appassets.androidplatform.net/map.html";
    // Android exposes Java interfaces to every frame. Only the top-level app
    // receives this per-WebView capability. The map runs on a separate origin.
    private final String bridgeToken = java.util.UUID.randomUUID().toString();

    private WebResourceResponse appPage() throws IOException {
        String shim = "<script>(()=>{const t='" + bridgeToken + "';"
            + "for(const name of ['HelpAuraGoogle','HelpAuraWifi','HelpAuraPulse','HelpAuraAlerts']){"
            + "const native=window[name+'Native'];if(!native)continue;"
            + "window[name]=new Proxy({},{get:(_,method)=>(...args)=>native[method](t,...args)})"
            + "}})()</script>";
        try (java.io.InputStream in = getAssets().open("index.html");
             java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream()) {
            byte[] bytes = new byte[16384];
            int size;
            while ((size = in.read(bytes)) != -1) out.write(bytes, 0, size);
            String html = out.toString("UTF-8").replace("<head>", "<head>" + shim);
            return new WebResourceResponse("text/html", "utf-8", new ByteArrayInputStream(
                html.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        }
    }

    private boolean mapResource(Uri uri, String method) {
        if (!"https".equals(uri.getScheme()) || uri.getPath() == null) return false;
        String host = uri.getAuthority(), path = uri.getPath();
        if ("GET".equals(method) && ("maps.gstatic.com".equals(host) || "fonts.gstatic.com".equals(host)
                || "fonts.googleapis.com".equals(host))) return true;
        if (!"GET".equals(method) && !"POST".equals(method) && !"OPTIONS".equals(method)) return false;
        return "maps.googleapis.com".equals(host)
            || ("places.googleapis.com".equals(host) && "/v1/places:searchText".equals(path))
            || ("geocode.googleapis.com".equals(host) && path.startsWith("/v4/geocode/location/"))
            || ("routes.googleapis.com".equals(host) && "/directions/v2:computeRoutes".equals(path));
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
        bookingAlerts = new BookingAlerts(this, web, PAGE, bridgeToken);
        web.addJavascriptInterface(bookingAlerts, "HelpAuraAlertsNative");
        web.addJavascriptInterface(new Object() {
            @android.webkit.JavascriptInterface public void alertWorker(String token) {
                if (!bridgeToken.equals(token)) return;
                runOnUiThread(() -> {
                    if (!hasWindowFocus() || !PAGE.equals(web.getUrl())) return;
                    android.os.Vibrator vibrator = getSystemService(android.os.Vibrator.class);
                    if (vibrator != null && vibrator.hasVibrator()) {
                        vibrator.vibrate(android.os.VibrationEffect.createWaveform(
                            new long[]{0, 220, 100, 220, 100, 320}, -1));
                    }
                });
            }
            @android.webkit.JavascriptInterface public void stopAlert(String token) {
                if (!bridgeToken.equals(token)) return;
                runOnUiThread(() -> {
                    android.os.Vibrator vibrator = getSystemService(android.os.Vibrator.class);
                    if (vibrator != null) vibrator.cancel();
                });
            }
        }, "HelpAuraPulseNative");
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(frame);
        WebSettings settings = web.getSettings();
        settings.setUserAgentString(settings.getUserAgentString() + " HelpAuraPilot/1.26 (+https://github.com/JD-369/helpaura)");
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
                if (MAP.equals(url) && !req.isForMainFrame()) return false;
                if (req.hasGesture() && (url.startsWith("https://www.google.com/maps/")
                        || url.startsWith("https://maps.google.com/") || url.startsWith("https://www.google.com/intl/"))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, req.getUrl())); }
                    catch (android.content.ActivityNotFoundException ignored) { }
                }
                return !PAGE.equals(url);
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                if (!req.isForMainFrame() && isAuthEndpoint(req.getUrl())) return null;
                Uri uri = req.getUrl();
                if (!req.isForMainFrame() && MAP.equals(uri.toString())) {
                    try { return new WebResourceResponse("text/html", "utf-8", getAssets().open("map.html")); }
                    catch (IOException ignored) { }
                }
                if (!req.isForMainFrame() && mapResource(uri, req.getMethod())) return null;
                if (!req.isForMainFrame() && "https".equals(uri.getScheme()) && uri.getAuthority() != null
                    && uri.getAuthority().matches("[a-z0-9]{3,64}[.]supabase[.]co")
                    && ("/rest/v1/rpc/helpaura_test".equals(uri.getPath())
                        || ("/rest/v1/rpc/helpaura_work".equals(uri.getPath())
                            && authOrigin.equals("https://" + uri.getAuthority())))
                    && ("POST".equals(req.getMethod()) || "OPTIONS".equals(req.getMethod()))) return null;
                if (req.isForMainFrame() && PAGE.equals(uri.toString())) {
                    try {
                        return appPage();
                    } catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
            }
        });
        web.addJavascriptInterface(new PairBridge(), "HelpAuraWifiNative");
        if (!authOrigin.isEmpty()) web.addJavascriptInterface(new GoogleSignIn(), "HelpAuraGoogleNative");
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
