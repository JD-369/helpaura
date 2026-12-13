package app.hepaura.preview;

import android.app.Activity;
import android.os.Bundle;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.webkit.PermissionRequest;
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

/** Android host for the same TypeScript bundle used by Capacitor. */
public final class MainActivity extends Activity {
    private static final String PAGE = "https://appassets.androidplatform.net/index.html";
    private WebView web;
    private PermissionRequest pendingMic;
    private ValueCallback<Uri[]> photoCallback;
    private static final int MICROPHONE = 10, PICK_IMAGE = 11;
    private static final String ORIGIN = "https://appassets.androidplatform.net";

    private boolean trusted(PermissionRequest request) {
        Uri origin = request.getOrigin();
        return ORIGIN.equals(origin.getScheme() + "://" + origin.getAuthority())
            && PAGE.equals(web.getUrl());
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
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
                return insets;
            });
        }
        web = new WebView(this);
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(frame);
        WebSettings settings = web.getSettings();
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptEnabled(true);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                         FileChooserParams params) {
                if (!PAGE.equals(view.getUrl())) return false;
                if (photoCallback != null) photoCallback.onReceiveValue(null);
                photoCallback = callback;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("image/*");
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
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !PAGE.equals(req.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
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
        web.destroy();
        super.onDestroy();
    }
}
