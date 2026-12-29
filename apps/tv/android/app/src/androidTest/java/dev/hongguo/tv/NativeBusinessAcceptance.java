package dev.hongguo.tv;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.function.BooleanSupplier;
import org.json.JSONArray;
import org.json.JSONObject;

/** Installed native production core, public catalog and actual media; no HTTP fixture. */
@android.annotation.TargetApi(34)
final class NativeBusinessAcceptance {
    private final Instrumentation runner;
    private final String appearance;
    private final String phase;
    private int checks;
    private boolean mediaRetried;
    private Activity activity;
    NativeBusinessAcceptance(Instrumentation runner, String appearance, String phase) {
        this.runner = runner; this.appearance = appearance; this.phase = phase;
    }
    private void check(String name, BooleanSupplier condition) {
        long until = SystemClock.uptimeMillis() + 60000;
        while (!condition.getAsBoolean()) {
            if (SystemClock.uptimeMillis() > until) throw new AssertionError(name);
            SystemClock.sleep(150);
        }
        passed(name);
    }
    private void verify(String name, boolean condition) {
        if (!condition) throw new AssertionError(name);
        passed(name);
    }
    private void passed(String name) {
        checks++;
        Bundle status = new Bundle(); status.putString("stream", "PASS " + name + "\n"); runner.sendStatus(0, status);
    }
    private AccessibilityNodeInfo root() {
        runner.getUiAutomation().clearCache();
        return runner.getUiAutomation().getRootInActiveWindow();
    }
    private AccessibilityNodeInfo find(AccessibilityNodeInfo node, String label) {
        if (node == null || !node.isVisibleToUser()) return null;
        if (label.contentEquals(node.getText() == null ? "" : node.getText())
                || label.contentEquals(node.getContentDescription() == null ? "" : node.getContentDescription())) return node;
        for (int i = 0; i < node.getChildCount(); i++) { AccessibilityNodeInfo found = find(node.getChild(i), label); if (found != null) return found; }
        return null;
    }
    private AccessibilityNodeInfo firstResult(AccessibilityNodeInfo node) {
        if (node == null || !node.isVisibleToUser()) return null;
        String id = node.getViewIdResourceName();
        if (id != null && id.startsWith("drama-") && node.isClickable()) return node;
        for (int i = 0; i < node.getChildCount(); i++) { AccessibilityNodeInfo found = firstResult(node.getChild(i)); if (found != null) return found; }
        return null;
    }
    private AccessibilityNodeInfo findPrefix(AccessibilityNodeInfo node, String prefix) {
        if (node == null || !node.isVisibleToUser()) return null;
        String id = node.getViewIdResourceName();
        if (id != null && id.startsWith(prefix) && node.isClickable()) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo found = findPrefix(node.getChild(i), prefix);
            if (found != null) return found;
        }
        return null;
    }
    private boolean containsText(AccessibilityNodeInfo node, String text) {
        if (node == null || !node.isVisibleToUser()) return false;
        CharSequence value = node.getText();
        CharSequence label = node.getContentDescription();
        if ((value != null && value.toString().contains(text))
                || (label != null && label.toString().contains(text))) return true;
        for (int i = 0; i < node.getChildCount(); i++) {
            if (containsText(node.getChild(i), text)) return true;
        }
        return false;
    }
    private String resultTitle(AccessibilityNodeInfo node) {
        String label = node == null || node.getContentDescription() == null
                ? "" : node.getContentDescription().toString();
        int marker = label.indexOf("，来源");
        if (marker < 0) marker = label.indexOf(", source ");
        return marker >= 0 ? label.substring(0, marker) : label;
    }
    private AccessibilityNodeInfo focusedContinuation(AccessibilityNodeInfo node) {
        if (node == null || !node.isVisibleToUser()) return null;
        String id = node.getViewIdResourceName();
        if (node.isFocused() && id != null && id.matches("home-continue-[0-9]+")) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo found = focusedContinuation(node.getChild(i));
            if (found != null) return found;
        }
        return null;
    }
    private AccessibilityNodeInfo firstHistoryEntry(AccessibilityNodeInfo node) {
        if (node == null || !node.isVisibleToUser()) return null;
        String id = node.getViewIdResourceName();
        if (id != null && id.matches("history-[0-9]+") && node.isClickable()) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo found = firstHistoryEntry(node.getChild(i));
            if (found != null) return found;
        }
        return null;
    }
    private AccessibilityNodeInfo findId(AccessibilityNodeInfo node, String id) {
        if (node == null || !node.isVisibleToUser()) return null;
        if (id.equals(node.getViewIdResourceName())) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo found = findId(node.getChild(i), id);
            if (found != null) return found;
        }
        return null;
    }
    private void clickId(String id) {
        AccessibilityNodeInfo node = findId(root(), id);
        if (node == null || !node.isEnabled() || !node.isClickable()
                || (!node.isFocused() && !node.performAction(AccessibilityNodeInfo.ACTION_FOCUS))
                || !node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) throw new AssertionError("click " + id);
        SystemClock.sleep(300);
    }
    private void confirmId(String id) {
        AccessibilityNodeInfo node = findId(root(), id);
        if (node == null || !node.isEnabled() || !node.isClickable()
                || (!node.isFocused() && !node.performAction(AccessibilityNodeInfo.ACTION_FOCUS))) throw new AssertionError("focus " + id);
        long until = SystemClock.uptimeMillis() + 5000;
        while (true) {
            AccessibilityNodeInfo focused = findId(root(), id);
            if (focused != null && focused.isFocused()) break;
            if (SystemClock.uptimeMillis() > until) throw new AssertionError("actual focus " + id);
            SystemClock.sleep(50);
        }
        // Drain queued focus dispatch without waiting for continuous rendering to become idle.
        runner.runOnMainSync(() -> {});
        confirm();
    }
    private boolean has(String label) { return find(root(), label) != null; }
    private boolean enabled(String label) {
        AccessibilityNodeInfo node = find(root(), label);
        return node != null && node.isEnabled() && node.isClickable();
    }
    private boolean focused(String label) {
        AccessibilityNodeInfo node = find(root(), label);
        while (node != null) { if (node.isFocused()) return true; node = node.getParent(); }
        return false;
    }
    private String clock(AccessibilityNodeInfo node) {
        if (node == null) return "";
        if (node.getText() != null && node.getText().toString().matches("\\d{2}:\\d{2} / \\d{2}:\\d{2}")) return node.getText().toString();
        for (int i = 0; i < node.getChildCount(); i++) { String found = clock(node.getChild(i)); if (!found.isEmpty()) return found; }
        return "";
    }
    private int position() {
        String value = clock(root());
        return value.isEmpty() ? -1 : Integer.parseInt(value.substring(0, 2)) * 60 + Integer.parseInt(value.substring(3, 5));
    }
    private void key(int code) { runner.sendKeyDownUpSync(code); SystemClock.sleep(250); }
    private void confirm() { key(KeyEvent.KEYCODE_DPAD_CENTER); }
    private void click(String label) {
        AccessibilityNodeInfo node = find(root(), label);
        while (node != null && !node.isClickable()) node = node.getParent();
        if (node == null || !node.isEnabled() || !node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) throw new AssertionError("click " + label);
        SystemClock.sleep(300);
    }
    private EditText input(View view) {
        if (view instanceof EditText) return (EditText) view;
        if (view instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) view).getChildCount(); i++) { EditText found = input(((ViewGroup) view).getChildAt(i)); if (found != null) return found; }
        return null;
    }
    private View nativeView(View view, String id) {
        if (!view.isShown()) return null;
        // Search children first so anonymous ancestors need no accessibility subtree construction.
        if (view instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) view).getChildCount(); i++) {
            View found = nativeView(((ViewGroup) view).getChildAt(i), id);
            if (found != null) return found;
        }
        return id.equals(view.createAccessibilityNodeInfo().getViewIdResourceName()) ? view : null;
    }
    private int scrollY(String id) {
        int[] offset = {Integer.MIN_VALUE};
        runner.runOnMainSync(() -> {
            View view = nativeView(activity.getWindow().getDecorView(), id);
            if (view != null) offset[0] = subtreeScrollY(view);
        });
        if (offset[0] == Integer.MIN_VALUE) throw new AssertionError("native scroll view " + id);
        return offset[0];
    }
    private int subtreeScrollY(View view) {
        int offset = view.getScrollY();
        if (view instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) view).getChildCount(); i++)
            offset += subtreeScrollY(((ViewGroup) view).getChildAt(i));
        return offset;
    }
    private void capture(String name) throws Exception {
        File directory = runner.getTargetContext().getExternalFilesDir(null);
        String stem = "native-" + phase + "-" + name + "-" + appearance;
        try (FileOutputStream out = new FileOutputStream(new File(directory, stem + ".png"))) {
            Bitmap image = runner.getUiAutomation().takeScreenshot();
            if (image == null || !image.compress(Bitmap.CompressFormat.PNG, 100, out)) throw new AssertionError("screenshot");
        }
        Files.write(new File(directory, stem + ".json").toPath(), describe(root()).toString(2).getBytes(StandardCharsets.UTF_8));
    }
    private JSONObject describe(AccessibilityNodeInfo node) throws Exception {
        JSONObject result = new JSONObject();
        if (node == null) return result;
        android.graphics.Rect bounds = new android.graphics.Rect(); node.getBoundsInScreen(bounds);
        result.put("text", String.valueOf(node.getText())); result.put("label", String.valueOf(node.getContentDescription()));
        result.put("id", node.getViewIdResourceName()); result.put("class", String.valueOf(node.getClassName()));
        result.put("bounds", bounds.toShortString()); result.put("visible", node.isVisibleToUser());
        result.put("focused", node.isFocused()); result.put("enabled", node.isEnabled()); result.put("clickable", node.isClickable());
        JSONArray children = new JSONArray();
        for (int i = 0; i < node.getChildCount(); i++) children.put(describe(node.getChild(i)));
        result.put("children", children); return result;
    }
    private File stateFile() { return new File(runner.getTargetContext().getExternalFilesDir(null), "native-state-" + appearance + ".json"); }
    private void awaitClock(String title, int episode, int minimum) throws Exception {
        long until = SystemClock.uptimeMillis() + 60000;
        while (!(position() >= minimum && (enabled("播放") || enabled("暂停")) && containsText(root(), title + " · 第 " + episode + " 集"))) {
            // Playback can hide its controls before a slow real-media preparation completes.
            if (enabled("显示播放控制")) confirm();
            if (has("播放遇到问题") && enabled("重试")) {
                capture("playback-error-" + (mediaRetried ? "2" : "1"));
                if (mediaRetried) throw new AssertionError("media failed after one UI retry in this phase");
                Bundle status = new Bundle(); status.putString("stream", "RETRY real playback through visible retry button\n"); runner.sendStatus(0, status);
                mediaRetried = true;
                click("重试");
            }
            if (SystemClock.uptimeMillis() > until) throw new AssertionError("real media clock " + title + " episode " + episode);
            SystemClock.sleep(150);
        }
    }
    private void awaitAdvance(int minimum) {
        long until = SystemClock.uptimeMillis() + 20000;
        while (position() < minimum) {
            if (enabled("显示播放控制")) confirm();
            if (SystemClock.uptimeMillis() > until) throw new AssertionError(
                    "decoder did not reach " + minimum + " within twenty seconds (observed " + position() + ")");
            SystemClock.sleep(150);
        }
    }
    private int seekFromStart() {
        for (int i = 0; i < 60 && position() > 0; i++) key(KeyEvent.KEYCODE_MEDIA_REWIND);
        if (position() != 0) throw new AssertionError("remote rewind to zero");
        key(KeyEvent.KEYCODE_MEDIA_FAST_FORWARD); key(KeyEvent.KEYCODE_MEDIA_FAST_FORWARD);
        if (position() < 20) throw new AssertionError("episode too short for restart acceptance");
        return position();
    }
    private void leavePlayer() {
        key(KeyEvent.KEYCODE_BACK); key(KeyEvent.KEYCODE_BACK);
        check("layered Back returns to detail", () -> has("继续第 2 集"));
    }
    private void openSearchInput() {
        for (int i = 0; i < 10 && !focused("搜索短剧"); i++) key(KeyEvent.KEYCODE_DPAD_RIGHT);
        if (!focused("搜索短剧")) throw new AssertionError("remote search tool unreachable");
        confirm();
        check("remote opens search", () -> has("搜索短剧"));
        check("remote enters native input", () -> activity.getCurrentFocus() instanceof EditText);
    }
    private boolean inputMethodVisible() {
        android.view.WindowInsets insets = activity.getWindow().getDecorView().getRootWindowInsets();
        return insets != null && insets.isVisible(android.view.WindowInsets.Type.ime());
    }
    private void ime() throws Exception {
        openSearchInput();
        runner.runOnMainSync(() -> ((InputMethodManager) activity.getSystemService(Activity.INPUT_METHOD_SERVICE))
                .showSoftInput(activity.getCurrentFocus(), InputMethodManager.SHOW_IMPLICIT));
        check("installed system IME is visible", this::inputMethodVisible);
        capture("opened");
        String before = input(activity.getWindow().getDecorView()).getText().toString();
        key(KeyEvent.KEYCODE_DPAD_DOWN);
        verify("visible IME owns vertical navigation before composing", inputMethodVisible()
                && activity.getCurrentFocus() instanceof EditText);
        verify("IME direction preserves the caller draft", before.contentEquals(input(activity.getWindow().getDecorView()).getText()));
        capture("direction");
        key(KeyEvent.KEYCODE_DPAD_CENTER);
        check("system IME confirmation commits native text", () -> !before.contentEquals(input(activity.getWindow().getDecorView()).getText()));
        String committed = input(activity.getWindow().getDecorView()).getText().toString();
        capture("committed");
        key(KeyEvent.KEYCODE_BACK);
        check("Back first dismisses the system IME", () -> !inputMethodVisible());
        verify("IME Back keeps the search page", findId(root(), "search-input") != null);
        verify("IME Back retains the committed draft", committed.contentEquals(input(activity.getWindow().getDecorView()).getText()));
        key(KeyEvent.KEYCODE_DPAD_DOWN);
        check("hidden IME restores ordinary page navigation", () -> !(activity.getCurrentFocus() instanceof EditText));
        capture("returned");
    }
    private void watch(Intent launch) throws Exception {
        openSearchInput();
        runner.runOnMainSync(() -> {
            EditText edit = input(activity.getWindow().getDecorView());
            InputConnection connection = edit.onCreateInputConnection(new EditorInfo());
            connection.setSelection(0, edit.getText().length()); connection.commitText("重生", 1); connection.finishComposingText();
            ((android.view.inputmethod.InputMethodManager) activity.getSystemService(Activity.INPUT_METHOD_SERVICE))
                    .hideSoftInputFromWindow(edit.getWindowToken(), 0);
        });
        SystemClock.sleep(500);
        key(KeyEvent.KEYCODE_DPAD_DOWN);
        check("native input commits Chinese query", () -> { EditText edit = input(activity.getWindow().getDecorView()); return edit != null && "重生".contentEquals(edit.getText()); });
        clickId("search-submit");
        check("native core returns real catalog results", () -> firstResult(root()) != null);
        AccessibilityNodeInfo result = firstResult(root());
        String title = resultTitle(result);
        String resultLabel = result.getContentDescription().toString();
        String resultIdentity = result.getViewIdResourceName().substring("drama-".length());
        String historyId = "history-" + (resultIdentity.startsWith("hongguo-")
                ? resultIdentity.substring("hongguo-".length()) : resultIdentity);
        capture("search");
        key(KeyEvent.KEYCODE_DPAD_RIGHT);
        key(KeyEvent.KEYCODE_DPAD_DOWN);
        for (int i = 0; i < 8 && !focused(resultLabel); i++) key(KeyEvent.KEYCODE_DPAD_LEFT);
        check("remote focuses first real result", () -> focused(resultLabel));
        confirm();
        check("real detail exposes its watch action", () -> {
            AccessibilityNodeInfo action = findId(root(), "detail-start");
            return action != null && action.isEnabled() && action.isClickable();
        });
        capture("detail");
        // Repeated profiles keep real history; explicitly select episode one instead of resuming it.
        for (int i = 0; i < 40 && !enabled("第 1 集"); i++) key(KeyEvent.KEYCODE_DPAD_DOWN);
        click("第 1 集");
        awaitClock(title, 1, 1); key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        check("actual first episode media clock advances", () -> containsText(root(), title + " · 第 1 集") && position() >= 1 && has("播放"));
        int paused = position(); SystemClock.sleep(1500);
        verify("pause holds actual clock", position() == paused);
        int firstSeek = seekFromStart();
        key(KeyEvent.KEYCODE_MEDIA_PLAY); awaitAdvance(firstSeek + 2); key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        verify("media play resumes actual decoder after seek", position() >= firstSeek + 2);
        capture("paused");
        int beforeHome = position();
        key(KeyEvent.KEYCODE_MEDIA_PLAY); key(KeyEvent.KEYCODE_HOME); SystemClock.sleep(3000);
        runner.getTargetContext().startActivity(launch);
        check("foreground prepares one paused media owner", () -> enabled("播放") && containsText(root(), title + " · 第 1 集"));
        verify("background stops the actual clock", position() >= beforeHome && position() <= beforeHome + 2);
        key(KeyEvent.KEYCODE_MEDIA_PLAY); awaitAdvance(beforeHome + 2); key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        verify("decoder resumes after foreground", position() >= beforeHome + 2);
        key(KeyEvent.KEYCODE_MEDIA_NEXT);
        awaitClock(title, 2, 2); key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        check("media next loads and decodes real second episode", () -> containsText(root(), title + " · 第 2 集") && position() >= 2 && has("播放"));
        int sought = seekFromStart();
        key(KeyEvent.KEYCODE_MEDIA_PLAY); awaitAdvance(sought + 2); key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        verify("seek changes actual second-episode decoding", sought >= 20 && position() >= sought + 2);
        capture("next");
        int saved = position();
        leavePlayer(); capture("return");
        key(KeyEvent.KEYCODE_BACK);
        check("return restores real source focus", () -> focused(resultLabel));
        click("我的");
        click("观看记录");
        String savedTime = String.format(java.util.Locale.ROOT, "%02d:%02d", saved / 60, saved % 60);
        String expectedHistory = title + " · 第 2 集 · " + savedTime;
        check("native history includes committed second episode", () -> {
            AccessibilityNodeInfo entry = findId(root(), historyId);
            if (entry == null || entry.getContentDescription() == null) return false;
            String label = entry.getContentDescription().toString();
            return label.equals(expectedHistory) || label.endsWith(" · " + expectedHistory);
        });
        capture("history");
        JSONObject state = new JSONObject(); state.put("title", title); state.put("episode", 2); state.put("position", saved);
        Files.write(stateFile().toPath(), state.toString(2).getBytes(StandardCharsets.UTF_8));
        SystemClock.sleep(1200); // Allow the acknowledged SQLite worker to finish before external force-stop.
    }
    private void resume() throws Exception {
        JSONObject state = new JSONObject(new String(Files.readAllBytes(stateFile().toPath()), StandardCharsets.UTF_8));
        String title = state.getString("title"); int saved = state.getInt("position");
        click("我的");
        // At large text the card footer is below the viewport; reach it as a remote user does.
        for (int step = 0; step < 12 && !has("选集与详情"); step++) key(KeyEvent.KEYCODE_DPAD_DOWN);
        check("restart retains native continuation", () -> has(title) && has("选集与详情"));
        capture("home"); click("选集与详情");
        check("restart detail retains same episode", () -> has("继续第 2 集"));
        capture("detail"); click("继续第 2 集");
        awaitClock(title, 2, 0);
        verify("restart loads media before measuring seek", enabled("暂停"));
        long started = SystemClock.uptimeMillis();
        awaitAdvance(saved + 2); key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        if (enabled("显示播放控制")) confirm();
        int resumed = position();
        boolean sought = saved >= 20 && SystemClock.uptimeMillis() - started < 10000 && has("播放") && resumed >= saved + 2 && resumed <= saved + 10;
        if (!sought) throw new AssertionError("restart decoder seeks committed position: saved=" + saved + ", observed=" + resumed + ", elapsed=" + (SystemClock.uptimeMillis() - started) + ", paused control=" + has("播放"));
        verify("restart decoder seeks committed position", true);
        int before = position();
        key(KeyEvent.KEYCODE_MEDIA_PLAY); awaitAdvance(before + 2); key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        verify("resumed real media continues advancing", position() >= before + 2);
        capture("paused"); leavePlayer();
    }
    private void enterProviderSearch() throws Exception {
        openSearchInput();
        runner.runOnMainSync(() -> {
            EditText edit = input(activity.getWindow().getDecorView());
            InputConnection connection = edit.onCreateInputConnection(new EditorInfo());
            connection.setSelection(0, edit.getText().length()); connection.commitText("重生", 1); connection.finishComposingText();
            ((android.view.inputmethod.InputMethodManager) activity.getSystemService(Activity.INPUT_METHOD_SERVICE))
                    .hideSoftInputFromWindow(edit.getWindowToken(), 0);
        });
        SystemClock.sleep(500);
        key(KeyEvent.KEYCODE_DPAD_DOWN);
        check("native input commits provider query", () -> {
            EditText edit = input(activity.getWindow().getDecorView());
            return edit != null && "重生".contentEquals(edit.getText());
        });
        clickId("search-submit");
    }
    private int playProviderEpisode(String provider, String title) throws Exception {
        for (int i = 0; i < 40 && !enabled("第 1 集"); i++) key(KeyEvent.KEYCODE_DPAD_DOWN);
        check(provider + " detail exposes real episode one", () -> enabled("第 1 集"));
        click("第 1 集");
        awaitClock(title, 1, 1);
        key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        check(provider + " first episode media clock advances",
                () -> containsText(root(), title + " · 第 1 集") && position() >= 1 && has("播放"));
        int paused = position(); SystemClock.sleep(1500);
        verify(provider + " pause holds actual clock", position() == paused);
        int firstSeek = seekFromStart();
        key(KeyEvent.KEYCODE_MEDIA_PLAY); awaitAdvance(firstSeek + 2); key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        verify(provider + " real media resumes after seek", position() >= firstSeek + 2);
        int saved = position();
        capture(provider + "-paused");
        key(KeyEvent.KEYCODE_BACK); key(KeyEvent.KEYCODE_BACK);
        check(provider + " layered Back returns to detail", () -> has("继续第 1 集"));
        return saved;
    }
    private boolean focusedId(String id) {
        AccessibilityNodeInfo node = findId(root(), id);
        while (node != null) {
            if (node.isFocused()) return true;
            node = node.getParent();
        }
        return false;
    }
    private boolean anyProviderTabFocused() {
        for (String provider : new String[] {"all", "hongguo", "xifan", "hema"}) {
            if (focusedId("search-provider-" + provider)) return true;
        }
        return false;
    }
    private void selectProviderTab(String provider) {
        String[] order = {"all", "hongguo", "xifan", "hema"};
        if (!focusedId("search-provider-" + provider)) {
            if (!anyProviderTabFocused()) {
                key(KeyEvent.KEYCODE_DPAD_RIGHT);
                for (int i = 0; i < 6 && !anyProviderTabFocused(); i++) key(KeyEvent.KEYCODE_DPAD_UP);
            }
            for (int step = 0; step < 8 && !focusedId("search-provider-" + provider); step++) {
                int current = -1;
                int target = -1;
                for (int i = 0; i < order.length; i++) {
                    if (focusedId("search-provider-" + order[i])) current = i;
                    if (order[i].equals(provider)) target = i;
                }
                if (current < 0 || target < 0) throw new AssertionError("remote source tab navigation");
                key(current < target ? KeyEvent.KEYCODE_DPAD_RIGHT : KeyEvent.KEYCODE_DPAD_LEFT);
            }
        }
        if (!focusedId("search-provider-" + provider)) throw new AssertionError("focus source tab " + provider);
        confirm();
    }
    private void providers() throws Exception {
        enterProviderSearch();
        check("native aggregate search returns all three real sources", () -> firstResult(root()) != null
                && findPrefix(root(), "drama-hongguo-") != null
                && findPrefix(root(), "drama-xifan-") != null
                && findPrefix(root(), "drama-hema-") != null);
        SystemClock.sleep(1200);
        capture("all");
        key(KeyEvent.KEYCODE_DPAD_RIGHT);
        check("remote reaches the source tab row", () -> focusedId("search-provider-all"));
        key(KeyEvent.KEYCODE_DPAD_RIGHT);
        key(KeyEvent.KEYCODE_DPAD_RIGHT);
        check("remote focuses xifan source tab", () -> focusedId("search-provider-xifan"));
        confirm();
        check("xifan source tab filters to one grid", () -> {
            AccessibilityNodeInfo card = findPrefix(root(), "drama-xifan-");
            return card != null && findPrefix(root(), "drama-hongguo-") == null
                    && findPrefix(root(), "drama-hema-") == null;
        });
        capture("xifan-tab");
        AccessibilityNodeInfo xifanCard = findPrefix(root(), "drama-xifan-");
        String xifanTitle = resultTitle(xifanCard);
        String xifanLabel = xifanCard.getContentDescription().toString();
        confirmId(xifanCard.getViewIdResourceName());
        check("xifan detail opens from its real search card", () -> findId(root(), "detail-scroll") != null
                && containsText(root(), xifanTitle));
        capture("xifan-detail");
        int xifanSaved = playProviderEpisode("xifan", xifanTitle);
        key(KeyEvent.KEYCODE_BACK);
        check("xifan search restores its source card focus", () -> focused(xifanLabel));

        selectProviderTab("hema");
        check("hema source tab filters to one grid", () -> {
            AccessibilityNodeInfo card = findPrefix(root(), "drama-hema-");
            return card != null && findPrefix(root(), "drama-hongguo-") == null
                    && findPrefix(root(), "drama-xifan-") == null;
        });
        capture("hema-tab");
        AccessibilityNodeInfo hemaCard = findPrefix(root(), "drama-hema-");
        String hemaTitle = resultTitle(hemaCard);
        String hemaLabel = hemaCard.getContentDescription().toString();
        confirmId(hemaCard.getViewIdResourceName());
        check("hema detail opens from its real search card", () -> findId(root(), "detail-scroll") != null
                && containsText(root(), hemaTitle));
        capture("hema-detail");
        int hemaSaved = playProviderEpisode("hema", hemaTitle);
        key(KeyEvent.KEYCODE_BACK);
        check("hema search restores its source card focus", () -> focused(hemaLabel));

        click("我的");
        click("观看记录");
        check("history keeps xifan and hema records separate", () -> findPrefix(root(), "history-xifan-") != null
                && findPrefix(root(), "history-hema-") != null);
        check("history preserves both provider titles", () -> containsText(root(), xifanTitle)
                && containsText(root(), hemaTitle));
        capture("history");
        JSONObject state = new JSONObject();
        state.put("xifanTitle", xifanTitle); state.put("xifanLabel", xifanLabel); state.put("xifanPosition", xifanSaved);
        state.put("hemaTitle", hemaTitle); state.put("hemaLabel", hemaLabel); state.put("hemaPosition", hemaSaved);
        Files.write(new File(runner.getTargetContext().getExternalFilesDir(null),
                "native-state-providers-" + appearance + ".json").toPath(),
                state.toString(2).getBytes(StandardCharsets.UTF_8));
        SystemClock.sleep(1200);
        capture("history-settled");
    }
    private void resumeProvider(String provider, String title, String label, int saved) throws Exception {
        click("我的");
        click("观看记录");
        check(provider + " history row survives restart", () -> findPrefix(root(), "history-" + provider + "-") != null);
        AccessibilityNodeInfo row = findPrefix(root(), "history-" + provider + "-");
        confirmId(row.getViewIdResourceName());
        check(provider + " restart detail keeps episode one", () -> findId(root(), "detail-scroll") != null
                && has("继续第 1 集"));
        capture(provider + "-resume-detail");
        click("继续第 1 集");
        awaitClock(title, 1, 0);
        verify(provider + " restart loads media before measuring seek", enabled("暂停"));
        long started = SystemClock.uptimeMillis();
        awaitAdvance(saved + 2); key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        verify(provider + " restart decoder seeks committed position", saved >= 20
                && SystemClock.uptimeMillis() - started < 10000 && has("播放")
                && position() >= saved + 2 && position() <= saved + 12);
        int before = position();
        key(KeyEvent.KEYCODE_MEDIA_PLAY); awaitAdvance(before + 2); key(KeyEvent.KEYCODE_MEDIA_PAUSE);
        verify(provider + " resumed real media continues advancing", position() >= before + 2);
        capture(provider + "-resume-paused");
        key(KeyEvent.KEYCODE_BACK); key(KeyEvent.KEYCODE_BACK);
        check(provider + " resumed episode keeps detail", () -> has("继续第 1 集") && findId(root(), "detail-scroll") != null);
        key(KeyEvent.KEYCODE_BACK);
        check(provider + " detail Back reaches its history row", () -> findId(root(), "history-page") != null);
    }
    private void providersResume() throws Exception {
        JSONObject state = new JSONObject(new String(Files.readAllBytes(new File(
                runner.getTargetContext().getExternalFilesDir(null),
                "native-state-providers-" + appearance + ".json").toPath()), StandardCharsets.UTF_8));
        resumeProvider("xifan", state.getString("xifanTitle"), state.getString("xifanLabel"),
                state.getInt("xifanPosition"));
        resumeProvider("hema", state.getString("hemaTitle"), state.getString("hemaLabel"),
                state.getInt("hemaPosition"));
        click("我的"); click("观看记录");
        check("provider history keeps both identities after restart", () -> findPrefix(root(), "history-xifan-") != null
                && findPrefix(root(), "history-hema-") != null);
        capture("history");
    }
    private void providerSettings() throws Exception {
        int homeOffset = scrollY("home-scroll");
        if ("provider-settings-accessibility".equals(phase)) clickId("nav-settings");
        else confirmId("nav-settings");
        check("native settings content opens", () -> has("界面主题"));
        confirmId("settings-panel-providers");
        check("built-in content sources are listed", () -> findId(root(), "settings-provider-" + "hong" + "guo" + "-row") != null
                && findId(root(), "settings-provider-xifan-row") != null
                && has("西饭"));
        key(KeyEvent.KEYCODE_DPAD_RIGHT);
        check("remote enters source settings content", () -> focused("添加内容源"));
        capture("providers-top");
        confirm();
        check("source add dialog opens from remote", () -> findId(root(), "settings-provider-install") != null
                && containsText(root(), "插件清单（JSON）"));
        capture("add-dialog");
        key(KeyEvent.KEYCODE_BACK);
        check("closing source dialog returns to the provider panel", () -> findId(root(), "settings-providers") != null
                && focused("添加内容源"));
        for (int i = 0; i < 8 && findId(root(), "settings-provider-hema-row") == null; i++) {
            key(KeyEvent.KEYCODE_DPAD_DOWN);
        }
        check("remote scroll reveals remaining built-in sources", () -> findId(root(), "settings-provider-hema-row") != null
                && containsText(root(), "河马"));
        capture("providers");
        key(KeyEvent.KEYCODE_BACK);
        check("settings Back restores its header source", () -> focused("设置") && has("精选"));
        int returnedOffset = scrollY("home-scroll");
        verify("source settings handoff preserves home position (" + homeOffset + " -> " + returnedOffset + ")",
                returnedOffset == homeOffset);
    }
    private void settings() throws Exception {
        int homeOffset = scrollY("home-scroll");
        if ("settings-accessibility".equals(phase)) clickId("nav-settings");
        else confirmId("nav-settings");
        check("native settings content opens", () -> has("界面主题"));
        confirmId("settings-panel-appearance");
        check("settings sidebar receives focus", () -> focused("外观"));
        for (int i = 0; i < 15 && !focused("关于"); i++) key(KeyEvent.KEYCODE_DPAD_DOWN);
        check("remote reaches the final settings category", () -> focused("关于"));
        confirm();
        check("real product metadata and destinations are readable",
                () -> has("开源许可") && has("MIT") && has("官网") && has("社区") && has("反馈问题"));
        capture("about-top");
        key(KeyEvent.KEYCODE_DPAD_RIGHT);
        check("remote focuses an About action", () -> focused("bijinfeng.github.io/hongguo-tv")
                || focused("MIT") || focused("GitHub") || focused("GitHub Issues"));
        // RIGHT lands on the nearest visible link, not necessarily the final row.
        for (int i = 0; i < 4 && !focused("GitHub Issues"); i++) key(KeyEvent.KEYCODE_DPAD_DOWN);
        check("remote reaches the feedback action", () -> focused("GitHub Issues"));
        check("About action is enabled", () -> enabled("GitHub Issues"));
        key(KeyEvent.KEYCODE_DPAD_UP);
        check("remote reaches the community action", () -> focused("GitHub"));
        key(KeyEvent.KEYCODE_DPAD_UP);
        check("remote reaches the license action", () -> focused("MIT"));
        key(KeyEvent.KEYCODE_DPAD_UP);
        check("remote reaches the website action", () -> focused("bijinfeng.github.io/hongguo-tv"));
        capture("about-end");
        key(KeyEvent.KEYCODE_DPAD_DOWN);
        key(KeyEvent.KEYCODE_DPAD_DOWN);
        key(KeyEvent.KEYCODE_DPAD_DOWN);
        key(KeyEvent.KEYCODE_DPAD_LEFT);
        check("About actions exit back to their category", () -> focused("关于"));
        for (int i = 0; i < 15 && !focused("播放"); i++) key(KeyEvent.KEYCODE_DPAD_UP);
        check("remote returns to playback", () -> focused("播放"));
        confirm();
        check("playback preferences are readable", () -> has("默认倍速"));
        capture("playback");
        key(KeyEvent.KEYCODE_DPAD_UP);
        check("remote returns to appearance", () -> focused("外观"));
        confirm();
        check("appearance preferences are readable", () -> has("界面主题"));
        capture("appearance");
        key(KeyEvent.KEYCODE_BACK);
        check("settings Back restores its header source", () -> focused("设置") && has("精选"));
        int returnedOffset = scrollY("home-scroll");
        verify("settings handoff preserves the home reading position (" + homeOffset + " -> " + returnedOffset + ")", returnedOffset == homeOffset);
        capture("return");
    }

    private void personalPage() {
        for (int i = 0; i < 5 && findId(root(), "mine-account") == null; i++) {
            if (findId(root(), "nav-mine") != null) confirmId("nav-mine");
            else key(KeyEvent.KEYCODE_BACK);
        }
        check("personal page is available", () -> findId(root(), "mine-account") != null);
    }
    private void historyDetail(String source) {
        personalPage();
        confirmId("mine-history");
        check("the same real history entry is available", () -> findId(root(), source) != null);
        confirmId(source);
        check("real detail favorite action is ready", () -> {
            AccessibilityNodeInfo node = findId(root(), "detail-favorite");
            return node != null && node.isEnabled();
        });
    }
    private void favoriteRoundTrip(String source) throws Exception {
        historyDetail(source);
        verify("favorite round trip starts with an unfavorited real drama", has("收藏") && !has("已收藏"));
        boolean restore = false;
        try {
            restore = true;
            confirmId("detail-favorite");
            check("real favorite addition is acknowledged", () -> enabled("已收藏"));
            personalPage();
            confirmId("mine-favorites");
            check("favorite list contains the exact real drama", () -> findId(root(), source) != null);
            capture("favorite-added");
            confirmId(source);
            check("favorite detail retains selected state", () -> enabled("已收藏"));
            confirmId("detail-favorite");
            check("real favorite removal is acknowledged", () -> enabled("收藏") && !has("已收藏"));
            restore = false;
            key(KeyEvent.KEYCODE_BACK);
            check("favorite removal reaches the list", () -> findId(root(), "history-page") != null
                    && findId(root(), "library-pending") == null && findId(root(), source) == null);
            capture("favorite-restored");
        } catch (Exception | AssertionError error) {
            Bundle status = new Bundle(); status.putString("stream", "FAIL favorite round trip: " + error + "\n"); runner.sendStatus(0, status);
            throw error;
        } finally {
            if (restore) {
                historyDetail(source);
                if (has("已收藏")) {
                    confirmId("detail-favorite");
                    check("cleanup restores only the test drama's favorite state", () -> enabled("收藏") && !has("已收藏"));
                }
            }
            personalPage();
        }
    }
    private void account() throws Exception {
        click("我的");
        check("native personal page exposes its account entry", () -> findId(root(), "mine-account") != null);
        confirmId("mine-account");
        check("native account identity settles", () -> findId(root(), "account-logout") != null || enabled("登录账号"));
        capture("identity");
        verify("account acceptance uses an existing signed-in session", findId(root(), "account-logout") != null);
        key(KeyEvent.KEYCODE_BACK);
        check("account Back restores the personal page", () -> findId(root(), "mine-account") != null);

        String historySource = null;
        for (String kind : new String[] { "history", "favorites" }) {
            String source = "mine-" + kind;
            confirmId(source);
            check("native " + kind + " page opens", () -> findId(root(), "history-page") != null);
            check("native " + kind + " read settles", () -> findId(root(), "library-pending") == null
                    && (findId(root(), "library-empty") != null || findId(root(), "history-list") != null)
                    && !has("记录加载失败，请重试"));
            capture(kind);
            if ("history".equals(kind)) {
                AccessibilityNodeInfo entry = firstHistoryEntry(root());
                verify("favorite journey uses an actual visible history entry", entry != null);
                historySource = entry.getViewIdResourceName();
            }
            key(KeyEvent.KEYCODE_BACK);
            check(kind + " Back restores its exact personal source", () -> {
                AccessibilityNodeInfo node = findId(root(), source);
                return node != null && node.isFocused();
            });
        }

        confirmId("mine-following");
        check("signed-in following page opens", () -> findId(root(), "following-refresh") != null
                && findId(root(), "following-signed-out") == null);
        confirmId("following-refresh");
        check("real following read completes", () -> findId(root(), "following-pending") == null
                && findId(root(), "following-state") == null
                && !has("上次读取时没有追更")
                && (has("还没有追更的剧") || findId(root(), "following-list") != null));
        capture("following");
        key(KeyEvent.KEYCODE_BACK);
        check("following Back restores its exact personal source", () -> {
            AccessibilityNodeInfo node = findId(root(), "mine-following");
            return node != null && node.isFocused();
        });
        favoriteRoundTrip(historySource);
        for (String section : new String[] { "reservations", "notifications" }) {
            String source = "mine-" + section;
            confirmId(source);
            check("signed-in " + section + " page opens", () -> findId(root(), section + "-refresh") != null
                    && findId(root(), section + "-signed-out") == null);
            confirmId(section + "-refresh");
            check("real " + section + " read completes", () -> findId(root(), section + "-pending") == null
                    && findId(root(), section + "-state") == null && findId(root(), section + "-error") == null
                    && (findId(root(), section + "-list") != null || findId(root(), section + "-empty") != null
                    || findId(root(), "reservations-empty-calendar") != null)
                    && !has("显示上次读取的更新提醒。") && !has("上次读取时没有待上线预约。"));
            capture(section);
            key(KeyEvent.KEYCODE_BACK);
            check(section + " Back restores its exact personal source", () -> {
                AccessibilityNodeInfo node = findId(root(), source);
                return node != null && node.isFocused();
            });
        }
        confirmId("mine-account");
        check("account sync action is ready", () -> {
            AccessibilityNodeInfo node = findId(root(), "account-sync");
            return findId(root(), "account-logout") != null && node != null && node.isEnabled();
        });
        confirmId("account-sync");
        check("explicit account sync settles successfully", () -> {
            AccessibilityNodeInfo node = findId(root(), "account-sync");
            return node != null && node.isEnabled() && has("已同步");
        });
        capture("synced");
        key(KeyEvent.KEYCODE_BACK);
        check("synced account returns to its exact personal source", () -> {
            AccessibilityNodeInfo node = findId(root(), "mine-account");
            return node != null && node.isFocused();
        });
    }

    private void homeSources() throws Exception {
        check("real home exposes the featured detail action", () -> findId(root(), "home-hero-detail") != null);
        confirmId("home-hero-detail");
        check("featured detail opens", () -> findId(root(), "detail-scroll") != null);
        key(KeyEvent.KEYCODE_BACK);
        check("featured detail returns focus to its own action", () -> {
            AccessibilityNodeInfo source = findId(root(), "home-hero-detail");
            return source != null && source.isFocused();
        });
        confirm();
        check("confirm reopens the featured detail", () -> findId(root(), "detail-scroll") != null);
        key(KeyEvent.KEYCODE_BACK);
        clickId("nav-mine");
        check("personal continuation is available", () -> findId(root(), "mine-account") != null);
        for (int step = 0; step < 16 && focusedContinuation(root()) == null; step++) key(KeyEvent.KEYCODE_DPAD_DOWN);
        check("remote reaches a continuation card through scrolling", () -> focusedContinuation(root()) != null);
        capture("continuation-focused");
        String sourceId = focusedContinuation(root()).getViewIdResourceName() + "-detail";
        key(KeyEvent.KEYCODE_DPAD_RIGHT);
        check("Right reaches the same card's detail action", () -> {
            AccessibilityNodeInfo detail = findId(root(), sourceId);
            return detail != null && detail.isFocused();
        });
        confirm();
        check("continuation detail opens", () -> findId(root(), "detail-scroll") != null);
        key(KeyEvent.KEYCODE_BACK);
        check("continuation returns focus to the exact detail source", () -> {
            AccessibilityNodeInfo source = findId(root(), sourceId);
            return source != null && source.isFocused();
        });
        capture("returned");
        confirm();
        check("confirm reopens continuation detail rather than playback", () -> findId(root(), "detail-scroll") != null);
        key(KeyEvent.KEYCODE_BACK);
    }

    void run() {
        Bundle result = new Bundle();
        try {
            if (!"watch".equals(phase) && !"resume".equals(phase) && !"settings".equals(phase)
                    && !"settings-accessibility".equals(phase) && !"account".equals(phase) && !"ime".equals(phase)
                    && !"home-source".equals(phase) && !"providers".equals(phase)
                    && !"providers-resume".equals(phase) && !"provider-settings".equals(phase)
                    && !"provider-settings-accessibility".equals(phase)) throw new IllegalArgumentException("phase watch|resume|settings|settings-accessibility|account|ime|home-source|providers|providers-resume|provider-settings|provider-settings-accessibility required");
            Intent launch = runner.getTargetContext().getPackageManager().getLeanbackLaunchIntentForPackage(runner.getTargetContext().getPackageName());
            if (launch == null) throw new AssertionError("missing TV launcher");
            activity = runner.startActivitySync(new Intent(launch).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
            check("native production home opens", () -> has("精选") && has("找剧"));
            if ("watch".equals(phase)) watch(launch);
            else if ("resume".equals(phase)) resume();
            else if ("account".equals(phase)) account();
            else if ("ime".equals(phase)) ime();
            else if ("home-source".equals(phase)) homeSources();
            else if ("providers".equals(phase)) providers();
            else if ("providers-resume".equals(phase)) providersResume();
            else if ("provider-settings".equals(phase) || "provider-settings-accessibility".equals(phase)) providerSettings();
            else settings();
            result.putString("stream", "TV native business " + phase + ": " + checks + " checks passed\n");
            runner.finish(Activity.RESULT_OK, result);
        } catch (Throwable error) {
            String failure = "FAIL " + error + " after " + checks + " checks\n";
            Bundle status = new Bundle(); status.putString("stream", failure); runner.sendStatus(0, status);
            try { capture("failure"); } catch (Throwable evidenceError) { failure += "Evidence capture failed: " + evidenceError + "\n"; }
            result.putString("stream", failure);
            runner.finish(Activity.RESULT_CANCELED, result);
        }
    }
}
