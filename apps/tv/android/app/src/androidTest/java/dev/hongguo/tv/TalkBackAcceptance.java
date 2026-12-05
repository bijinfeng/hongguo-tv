package dev.hongguo.tv;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.accessibility.AccessibilityManager;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.function.BooleanSupplier;

/** Real TalkBack coexistence and native semantics; does not assert synthesized speech. */
final class TalkBackAcceptance {
    private final Instrumentation runner;
    private UiAutomation ui;
    private int checks;

    TalkBackAcceptance(Instrumentation runner) { this.runner = runner; }

    private AccessibilityNodeInfo root() {
        ui.clearCache();
        return ui.getRootInActiveWindow();
    }
    private AccessibilityNodeInfo id(AccessibilityNodeInfo node, String id) {
        if (node == null || !node.isVisibleToUser()) return null;
        if (id.equals(node.getViewIdResourceName())) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo found = id(node.getChild(i), id);
            if (found != null) return found;
        }
        return null;
    }
    private AccessibilityNodeInfo button(AccessibilityNodeInfo node, String name) {
        if (node == null || !node.isVisibleToUser()) return null;
        if (node.isClickable() && node.isEnabled()
                && (name.contentEquals(node.getContentDescription() == null ? "" : node.getContentDescription())
                || name.contentEquals(node.getText() == null ? "" : node.getText()))) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo found = button(node.getChild(i), name);
            if (found != null) return found;
        }
        return null;
    }
    private boolean talkBackRunning() {
        AccessibilityManager manager = runner.getTargetContext().getSystemService(AccessibilityManager.class);
        return manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_SPOKEN)
                .stream().anyMatch(service -> service.getId().startsWith("com.google.android.marvin.talkback/"));
    }
    private void check(String name, BooleanSupplier condition) {
        long deadline = SystemClock.uptimeMillis() + 15000;
        while (!condition.getAsBoolean()) {
            if (SystemClock.uptimeMillis() >= deadline) throw new AssertionError(name);
            SystemClock.sleep(100);
        }
        checks++;
        Bundle status = new Bundle(); status.putString("stream", "PASS " + name + "\n"); runner.sendStatus(0, status);
    }
    private void activate(String name) {
        AccessibilityNodeInfo node = button(root(), name);
        if (node == null || !node.performAction(AccessibilityNodeInfo.ACTION_CLICK))
            throw new AssertionError("accessibility activate " + name);
        SystemClock.sleep(300);
    }
    private boolean accessibilityFocused(String id) {
        AccessibilityNodeInfo node = root();
        AccessibilityNodeInfo focused = node == null ? null : node.findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY);
        return focused != null && id.equals(focused.getViewIdResourceName());
    }
    private void focus(String id) {
        AccessibilityNodeInfo node = id(root(), id);
        if (node == null || !node.performAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS))
            throw new AssertionError("accessibility focus " + id);
        check("TalkBack focus reaches " + id, () -> accessibilityFocused(id));
    }
    void run() {
        Bundle result = new Bundle();
        try {
            ui = runner.getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            check("installed spoken-feedback service remains enabled", this::talkBackRunning);
            Intent launch = runner.getTargetContext().getPackageManager()
                    .getLeanbackLaunchIntentForPackage(runner.getTargetContext().getPackageName());
            if (launch == null) throw new AssertionError("missing TV launcher");
            runner.startActivitySync(new Intent(launch).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
            check("native home exposes its named settings action", () -> id(root(), "nav-settings") != null);
            focus("nav-settings");
            activate("设置");
            check("accessibility opens the settings page", () -> id(root(), "settings-page") != null);
            activate("播放");
            for (String key : new String[] { "settings-autoplay", "settings-remember" }) {
                check("native switch exposes checked semantics: " + key, () -> {
                    AccessibilityNodeInfo node = id(root(), key);
                    return node != null && node.isEnabled() && node.isCheckable()
                            && node.getContentDescription() != null && node.getContentDescription().length() > 0;
                });
                focus(key);
            }
            check("previous switch releases accessibility focus", () -> !accessibilityFocused("settings-autoplay"));
            runner.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            check("Back returns to the native home", () -> id(root(), "nav-settings") != null && id(root(), "settings-page") == null);
            focus("nav-settings");
            check("TalkBack remains enabled after navigation", this::talkBackRunning);
            result.putString("stream", "TalkBack native semantics: " + checks + " checks passed; speech and full traversal unverified\n");
            runner.finish(Activity.RESULT_OK, result);
        } catch (Throwable error) {
            result.putString("stream", "FAIL " + error + " after " + checks + " checks\n");
            runner.finish(Activity.RESULT_CANCELED, result);
        }
    }
}
