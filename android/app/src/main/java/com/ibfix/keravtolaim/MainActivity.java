package com.ibfix.keravtolaim;

import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.InputDevice;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.RenderProcessGoneDetail;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.util.HashMap;
import java.util.Locale;

/**
 * Fullscreen immersive landscape game activity.
 * Gamepads (DualSense, Xbox, generic) are read here and forwarded to the game as raw button / axis
 * updates (window.__ibpad), because the WebView's own Gamepad API is not reliable on Android TV boxes.
 * TV remotes (D-pad source, not a gamepad) still reach the WebView as arrow / Enter keys.
 */
public class MainActivity extends BridgeActivity {
    private final HashMap<Integer, String> lastAxes = new HashMap<>();

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        WebView wv = getBridge().getWebView();
        wv.getSettings().setMediaPlaybackRequiresUserGesture(false);
        wv.setFocusable(true);
        wv.setFocusableInTouchMode(true);
        wv.requestFocus();
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView webView) { sendInsetsSoon(); }

            /** Low memory can kill the WebView renderer: start fresh instead of crashing / showing a blank page. */
            @Override
            public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                ViewGroup parent = (ViewGroup) webView.getParent();
                if (parent != null) parent.removeView(webView);
                new Handler(Looper.getMainLooper()).post(() -> recreate());
                return true;
            }
        });
        immersive();
    }

    private final Handler ui = new Handler(Looper.getMainLooper());

    private void sendInsetsSoon() {
        ui.postDelayed(this::sendInsets, 300);
        ui.postDelayed(this::sendInsets, 1200);
    }

    /** Display cutout (camera hole) insets, in CSS px, so touch controls stay clear of it. */
    private void sendInsets() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        WindowInsets raw = getWindow().getDecorView().getRootWindowInsets();
        if (raw == null) return;
        Insets c = WindowInsetsCompat.toWindowInsetsCompat(raw).getInsets(WindowInsetsCompat.Type.displayCutout());
        float d = getResources().getDisplayMetrics().density;
        // the cutout itself (a small camera hole): controls can use the rest of that screen edge
        StringBuilder rects = new StringBuilder("[");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && raw.getDisplayCutout() != null) {
            for (android.graphics.Rect r : raw.getDisplayCutout().getBoundingRects()) {
                if (rects.length() > 1) rects.append(',');
                rects.append(String.format(Locale.US, "{x:%.1f,y:%.1f,w:%.1f,h:%.1f}", r.left / d, r.top / d, r.width() / d, r.height() / d));
            }
        }
        rects.append(']');
        send2(String.format(Locale.US, "window.__ibInsets={l:%.1f,r:%.1f,t:%.1f,b:%.1f};window.__ibCutouts=%s;window.dispatchEvent(new Event('resize'))",
            c.left / d, c.right / d, c.top / d, c.bottom / d, rects));
    }

    private void send2(String js) {
        WebView wv = getBridge() == null ? null : getBridge().getWebView();
        if (wv != null) wv.evaluateJavascript(js, null);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) { immersive(); sendInsetsSoon(); }
    }

    @Override
    public void onConfigurationChanged(android.content.res.Configuration c) {
        super.onConfigurationChanged(c);
        sendInsetsSoon();
    }

    @Override
    public void onResume() {
        super.onResume();
        immersive();
        sendInsetsSoon();
    }

    private void immersive() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.hide(WindowInsetsCompat.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }

    private static boolean fromPad(int source) {
        return (source & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
            || (source & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    private static boolean padKey(int k) {
        return KeyEvent.isGamepadButton(k)
            || k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_DPAD_DOWN
            || k == KeyEvent.KEYCODE_DPAD_LEFT || k == KeyEvent.KEYCODE_DPAD_RIGHT
            || k == KeyEvent.KEYCODE_DPAD_CENTER || k == KeyEvent.KEYCODE_BACK;
    }

    private void send(String json) {
        WebView wv = getBridge() == null ? null : getBridge().getWebView();
        if (wv != null) wv.evaluateJavascript("window.__ibpad&&window.__ibpad(" + json + ")", null);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (fromPad(e.getSource()) && padKey(k)) {
            int a = e.getAction();
            if ((a == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) || a == KeyEvent.ACTION_UP) {
                send(String.format(Locale.US, "{\"dev\":\"%d\",\"k\":%d,\"down\":%s}", e.getDeviceId(), k, a == KeyEvent.ACTION_DOWN ? "true" : "false"));
            }
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    private static float axis(MotionEvent e, int a) {
        InputDevice d = e.getDevice();
        if (d == null || d.getMotionRange(a, e.getSource()) == null) return 0f;
        float v = e.getAxisValue(a);
        return Math.abs(v) < 0.12f ? 0f : v;
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if (fromPad(e.getSource()) && e.getAction() == MotionEvent.ACTION_MOVE) {
            float lt = Math.max(axis(e, MotionEvent.AXIS_LTRIGGER), axis(e, MotionEvent.AXIS_BRAKE));
            float rt = Math.max(axis(e, MotionEvent.AXIS_RTRIGGER), axis(e, MotionEvent.AXIS_GAS));
            String ax = String.format(Locale.US, "[%.2f,%.2f,%.2f,%.2f,%.2f,%.2f,%.2f,%.2f]",
                axis(e, MotionEvent.AXIS_X), axis(e, MotionEvent.AXIS_Y),
                axis(e, MotionEvent.AXIS_HAT_X), axis(e, MotionEvent.AXIS_HAT_Y), lt, rt,
                axis(e, MotionEvent.AXIS_Z), axis(e, MotionEvent.AXIS_RZ));
            String prev = lastAxes.get(e.getDeviceId());
            if (!ax.equals(prev)) {
                lastAxes.put(e.getDeviceId(), ax);
                send(String.format(Locale.US, "{\"dev\":\"%d\",\"ax\":%s}", e.getDeviceId(), ax));
            }
            return true;
        }
        return super.dispatchGenericMotionEvent(e);
    }
}
