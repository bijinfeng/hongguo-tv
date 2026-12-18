package dev.hongguo.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityManager;
import android.widget.EditText;
import android.view.inputmethod.BaseInputConnection;
import android.view.inputmethod.InputMethodManager;
import android.view.inputmethod.EditorInfo;
import com.longbridge.nsh.NshView;
import java.util.ArrayList;
import java.util.List;

/** Remote navigation over public Android accessibility actions, without NSH internals. */
@android.annotation.SuppressLint("ViewConstructor") // Created only by MainActivity, never XML.
final class TvRemote extends View {
    private final View root;
    private final NshView bridge;
    private final AccessibilityManager accessibility;
    private final AccessibilityManager.TouchExplorationStateChangeListener screenReader = enabled -> invalidate();
    private boolean disposed;
    private boolean cinema;
    private final java.util.Set<View> keyTargets = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
    private final android.view.ViewTreeObserver.OnGlobalLayoutListener layoutListener;
    private final android.view.ViewTreeObserver.OnScrollChangedListener scrollListener;
    private final android.view.ViewTreeObserver.OnGlobalFocusChangeListener focusListener;
    private final android.view.ViewTreeObserver.OnPreDrawListener drawListener;
    private final android.view.ViewTreeObserver.OnWindowFocusChangeListener windowFocusListener;
    private final Paint ring = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint rowSurface = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Rect drawingBounds = new Rect();
    private final int[] drawingOrigin = new int[2];
    private final Rect lastBounds = new Rect();
    private final float radius;
    private final float posterRadius;
    private final float ringOffset;
    private View current;
    private String currentIdentity;
    private int currentPageDepth = -1;
    private View currentPageRoot;
    private boolean currentPageLocal;
    private View currentFocusScope;
    private final List<SavedFocus> coveredFocus = new ArrayList<>();
    private final List<SavedFocus> recentFocus = new ArrayList<>();
    private SavedFocus activatedSource;
    private static final class SavedFocus {
        final View view;
        final String identity;
        final int depth;
        final View pageRoot;
        final long intent;
        final View scope;
        final boolean temporary;
        final boolean pageLocal;
        boolean confirmed;
        SavedFocus(View view, String identity, int depth, View pageRoot, long intent, View scope, boolean temporary, boolean pageLocal) {
            this.view = view; this.identity = identity; this.depth = depth; this.pageRoot = pageRoot; this.intent = intent;
            this.scope = scope;
            this.temporary = temporary;
            this.pageLocal = pageLocal;
        }
    }
    private int previousIndex;
    private boolean selecting;
    private long focusPlaybackUntil;
    private View currentScope;
    private boolean focusSelection;
    private int pageDepth = -1;
    private int observedPageDepth = -1;
    private View pageRoot;
    private View observedPageRoot;
    private boolean restoringPage;
    private View enteringPageRoot;
    private long enteringPageIntent;
    private long focusIntent;
    private String browseSection;
    private View browseSectionRoot;
    private boolean enteringSection;
    private View observedFocusEntry;
    private View activeFocusEntry;
    private View enteringFocusEntry;
    private long enteringFocusEntryIntent;

    TvRemote(Context context, NshView bridge) {
        this(context, bridge, bridge);
    }

    TvRemote(Context context, NshView bridge, View root) {
        super(context);
        this.root = root;
        this.bridge = bridge;
        accessibility = (AccessibilityManager) context.getSystemService(Context.ACCESSIBILITY_SERVICE);
        accessibility.addTouchExplorationStateChangeListener(screenReader);
        float scale = getResources().getDisplayMetrics().widthPixels / 1920f;
        ringOffset = 4 * scale;
        radius = getResources().getDimension(R.dimen.tv_radius) * scale
                / getResources().getDisplayMetrics().density;
        posterRadius = getResources().getDimension(R.dimen.tv_radius_lg);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        setFocusable(false);
        ring.setStyle(Paint.Style.STROKE);
        ring.setStrokeWidth(4 * scale);
        rowSurface.setStyle(Paint.Style.FILL);
        layoutListener = this::restore;
        root.getViewTreeObserver().addOnGlobalLayoutListener(layoutListener);
        scrollListener = () -> {
            if (!disposed) {
                targets();
                invalidate();
            }
        };
        root.getViewTreeObserver().addOnScrollChangedListener(scrollListener);
        focusListener = (oldFocus, newFocus) -> {
            if (!selecting) {
                // Android can focus old content after its source detaches, before the new page is observed.
                if (current != null && !current.isShown()) {
                    if (activatedSource == null) {
                        activatedSource = new SavedFocus(current, currentIdentity, currentPageDepth, currentPageRoot,
                                focusIntent, currentFocusScope, false, currentPageLocal);
                        activatedSource.confirmed = true;
                    }
                    // Pre-draw sees the completed mutation; intermediate focus must not scroll old content.
                    return;
                }
                List<View> targets = targets();
                if (enteringFocusEntry != null && enteringFocusEntryIntent == focusIntent) {
                    restore();
                    return;
                }
                if (targets.contains(newFocus)) select(newFocus, targets);
                else if (current != null && !targets.contains(current)) restore();
            }
        };
        root.getViewTreeObserver().addOnGlobalFocusChangeListener(focusListener);
        drawListener = () -> {
            if ((root.isFocused() && !(current instanceof EditText)) || enteringSection || enteringPageRoot != null || enteringFocusEntry != null || restoringPage || waitingForTemporarySource() || current == null || !current.isAttachedToWindow() || !current.isShown()
                    || !current.createAccessibilityNodeInfo().isEnabled()
                    || android.os.SystemClock.uptimeMillis() < focusPlaybackUntil) restore();
            Rect next = current == null ? new Rect() : bounds(current);
            if (!lastBounds.equals(next)) {
                lastBounds.set(next);
                invalidate();
            }
            return true;
        };
        root.getViewTreeObserver().addOnPreDrawListener(drawListener);
        windowFocusListener = focused -> invalidate();
        root.getViewTreeObserver().addOnWindowFocusChangeListener(windowFocusListener);
    }

    void bindWindowKeys() {
        if (disposed) return;
        List<View> views = targets();
        View focused = root.findFocus();
        if (focused != null) views.add(focused);
        views.add(root);
        keyTargets.removeIf(view -> {
            if (views.contains(view)) return false;
            view.setOnKeyListener(null);
            return true;
        });
        for (View view : views) {
            if (keyTargets.add(view)) view.setOnKeyListener((source, key, event) -> dispatch(event));
        }
    }

    void setCinema(boolean value) { cinema = value; invalidate(); }

    void dispose() {
        disposed = true;
        accessibility.removeTouchExplorationStateChangeListener(screenReader);
        android.view.ViewTreeObserver observer = root.getViewTreeObserver();
        if (observer.isAlive()) {
            observer.removeOnGlobalLayoutListener(layoutListener);
            observer.removeOnScrollChangedListener(scrollListener);
            observer.removeOnGlobalFocusChangeListener(focusListener);
            observer.removeOnPreDrawListener(drawListener);
            observer.removeOnWindowFocusChangeListener(windowFocusListener);
        }
        for (View view : keyTargets) view.setOnKeyListener(null);
        keyTargets.clear();
    }

    private List<View> targets() {
        List<View> targets = new ArrayList<>();
        // A Select list is a portal beside its parent sheet, so resolve it before dialogs.
        View modal = expandedSelect(root) ? scope(root, true) : null;
        if (modal == null) modal = scope(root, false);
        if (currentScope != modal) {
            currentScope = modal;
            focusSelection = modal != null && "android.widget.ListView".equals(
                    String.valueOf(modal.createAccessibilityNodeInfo().getClassName()));
        }
        observedPageDepth = -1;
        observedPageRoot = null;
        observedFocusEntry = null;
        collect(modal == null ? root : modal, targets);
        if (activeFocusEntry != observedFocusEntry) {
            activeFocusEntry = observedFocusEntry;
            enteringFocusEntry = observedFocusEntry;
            enteringFocusEntryIntent = focusIntent;
        }
        if (observedPageDepth >= 0) {
            if (observedPageDepth > pageDepth) {
                if (activatedSource != null && activatedSource.depth == pageDepth
                        && activatedSource.intent == focusIntent) {
                    coveredFocus.add(activatedSource);
                    if (coveredFocus.size() > 32) coveredFocus.remove(0);
                    activatedSource = null;
                }
                enteringPageRoot = observedPageRoot;
                enteringPageIntent = focusIntent;
            }
            if (pageDepth >= 0 && observedPageDepth != pageDepth)
                restoringPage = observedPageDepth < pageDepth;
            pageDepth = observedPageDepth;
            pageRoot = observedPageRoot;
        }
        return targets;
    }

    private View scope(View view, boolean list) {
        if (!view.isShown() || !view.isEnabled() || view.getAlpha() == 0
                || view.getImportantForAccessibility() == IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return null;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = group.getChildCount() - 1; i >= 0; i--) {
                View modal = scope(group.getChildAt(i), list);
                if (modal != null) return modal;
            }
        }
        // Skip anonymous layout containers when locating dialogs; building their
        // accessibility children can block input on a long date rail. Select lists may be unnamed.
        CharSequence description = view.getContentDescription();
        if (!list && (description == null || description.length() == 0)
                && !(view instanceof android.widget.ListView)
                && !(view instanceof android.widget.Spinner)) return null;
        AccessibilityNodeInfo node = view.createAccessibilityNodeInfo();
        if (node == null) return null;
        String role = String.valueOf(node.getExtras().getCharSequence("AccessibilityNodeInfo.roleDescription"));
        String name = String.valueOf(node.getContentDescription());
        // Android <30 lacks NSH's spoken dialog role; keep the shared panel names as its fallback.
        boolean playerPanel = !node.isClickable() && (name.equals("播放设置") || name.equals("选集"));
        boolean matches = list ? "android.widget.ListView".equals(String.valueOf(node.getClassName()))
                : role.equals("dialog") || role.equals("alert dialog") || playerPanel
                    || "android.app.Dialog".equals(String.valueOf(node.getClassName()));
        return matches ? view : null;
    }

    private boolean expandedSelect(View view) {
        if (!view.isShown() || !view.isEnabled() || view.getAlpha() == 0
                || view.getImportantForAccessibility() == IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return false;
        if (view.isClickable()) {
            AccessibilityNodeInfo node = view.createAccessibilityNodeInfo();
            if (node != null && "android.widget.Spinner".equals(String.valueOf(node.getClassName()))
                    && node.getActionList().contains(AccessibilityNodeInfo.AccessibilityAction.ACTION_COLLAPSE)) return true;
        }
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++)
                if (expandedSelect(group.getChildAt(i))) return true;
        }
        return false;
    }

    private void collect(View view, List<View> targets) {
        if (!view.isShown() || !view.isEnabled() || view.getAlpha() == 0
                || view.getImportantForAccessibility() == IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return;
        Rect visible = new Rect();
        if (!view.getGlobalVisibleRect(visible)) return;
        AccessibilityNodeInfo node = view.createAccessibilityNodeInfo();
        String id = node == null ? null : node.getViewIdResourceName();
        if (id != null && id.startsWith("browse-section-")) {
            if (browseSection != null && !browseSection.equals(id)) enteringSection = within(current, view);
            browseSection = id;
            browseSectionRoot = view;
        }
        if (id != null && id.matches("navigation-page-[0-9]{1,3}")) {
            observedPageDepth = Integer.parseInt(id.substring("navigation-page-".length()));
            observedPageRoot = view;
        }
        // Public focus-entry-* IDs opt replacement content into one initial focus handoff.
        // The latest visible entry receives its first actionable child; it is not a modal scope.
        if (id != null && id.startsWith("focus-entry-")) observedFocusEntry = view;
        boolean actionable = node != null && node.isEnabled()
                && (namedAction(node) || adjustable(node) || view instanceof EditText);
        boolean scrollRegion = namedReadingRegion(view, node);
        if (view instanceof EditText) {
            EditText input = (EditText) view;
            input.setImeOptions(input.getImeOptions() | EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_FLAG_NO_FULLSCREEN);
        }
        if (actionable || scrollRegion) {
            view.setFocusable(true);
            view.setFocusableInTouchMode(true);
            targets.add(view);
            if (actionable) return;
        }
        // Public surface IDs opt nonmodal overlays into occlusion, including inter-row gaps.
        if (id != null && id.startsWith("focus-surface-")) {
            Rect surface = bounds(view);
            targets.removeIf(target -> {
                Rect targetBounds = bounds(target);
                return surface.contains(targetBounds.centerX(), targetBounds.centerY());
            });
        }
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) collect(group.getChildAt(i), targets);
        }
    }

    /** Pointer-only backdrops have click handlers but are not remote commands. */
    private boolean namedAction(AccessibilityNodeInfo node) {
        if (!node.isClickable()) return false;
        CharSequence name = node.getContentDescription();
        CharSequence text = node.getText();
        return (name != null && !name.toString().trim().isEmpty()) || (text != null && !text.toString().trim().isEmpty())
                || "android.widget.Button".equals(String.valueOf(node.getClassName()));
    }

    private void select(View view, List<View> targets) {
        if (current != view) {
            if (current != null) {
                recentFocus.removeIf(saved -> saved.view == current);
                recentFocus.add(new SavedFocus(current, currentIdentity, currentPageDepth, currentPageRoot, focusIntent, currentFocusScope, false, currentPageLocal));
                if (recentFocus.size() > 32) recentFocus.remove(0);
            }
            current = view;
            currentIdentity = identity(view);
            currentPageDepth = pageDepth;
            currentPageRoot = pageRoot;
            currentPageLocal = within(view, pageRoot);
            currentFocusScope = currentScope;
            previousIndex = Math.max(0, targets.indexOf(view));
            if (view != null) {
                selecting = true;
                view.setFocusable(true);
                view.requestFocus();
                int inset = Math.round(ring.getStrokeWidth() * 2);
                view.requestRectangleOnScreen(new Rect(-inset, -inset,
                        view.getWidth() + inset, view.getHeight() + inset), true);
                // Returning through the input can reopen the IME before a suggestion remounts.
                if (!(view instanceof EditText))
                    ((InputMethodManager) getContext().getSystemService(Context.INPUT_METHOD_SERVICE))
                            .hideSoftInputFromWindow(view.getWindowToken(), 0);
                bridge.send("focus-identity", focusIdentity(view));
                selecting = false;
                AccessibilityNodeInfo node = view.createAccessibilityNodeInfo();
                Log.i("TVFocus", String.valueOf(node.getText()) + " " + node.getContentDescription());
            }
        }
        invalidate();
    }

    private String focusIdentity(View view) {
        for (View candidate = view; candidate != null;) {
            String id = candidate.createAccessibilityNodeInfo().getViewIdResourceName();
            if (id != null) return id;
            android.view.ViewParent parent = candidate.getParent();
            candidate = parent instanceof View ? (View) parent : null;
        }
        return "outside";
    }

    private void restore() {
        if (disposed || !root.hasWindowFocus()) return;
        if (selecting) return;
        List<View> targets = targets();
        if (enteringPageIntent != focusIntent || enteringPageRoot != pageRoot) enteringPageRoot = null;
        if (enteringPageRoot != null) {
            View primary = primary(enteringPageRoot);
            if (primary == null) enteringPageRoot = null;
            else if (targets.contains(primary)) {
                enteringPageRoot = null;
                select(primary, targets);
                return;
            }
        }
        if (current != null && !targets.contains(current)) {
            // Android press-target refs do not restore native focus; retain the covered source identity.
            // Replacement content covers outside sources even when it shares their modal scope.
            if (coveredFocus.stream().noneMatch(saved -> saved.view == current))
                coveredFocus.add(new SavedFocus(current, currentIdentity, currentPageDepth, currentPageRoot, focusIntent, currentFocusScope,
                        currentFocusScope == currentScope && (activeFocusEntry == null || within(current, activeFocusEntry)), currentPageLocal));
            if (coveredFocus.size() > 32) coveredFocus.remove(0);
        }
        if (enteringFocusEntry != null) {
            if (enteringFocusEntryIntent != focusIntent || enteringFocusEntry != activeFocusEntry)
                enteringFocusEntry = null;
            else for (View target : targets) {
                AccessibilityNodeInfo node = target.createAccessibilityNodeInfo();
                if (within(target, enteringFocusEntry) && node != null
                        && (node.isClickable() || adjustable(node) || target instanceof EditText)) {
                    // A new replacement owns this handoff; only sources still covered may return later.
                    coveredFocus.removeIf(saved -> resurfaced(saved, targets) != null);
                    // Android may temporarily clear/recreate descendants during the entry's first layout.
                    // Keep this initial identity through that layout, until a newer user intent cancels it.
                    if (current != target) select(target, targets);
                    else if (!target.isFocused()) {
                        selecting = true;
                        try { target.requestFocus(); } finally { selecting = false; }
                    }
                    return;
                }
            }
            if (enteringFocusEntry != null) return;
        }
        if (focusSelection) {
            for (View target : targets) {
                if (target.createAccessibilityNodeInfo().isSelected()) {
                    focusSelection = false;
                    coveredFocus.removeIf(saved -> targets.contains(saved.view));
                    select(target, targets);
                    return;
                }
            }
        }
        if (android.os.SystemClock.uptimeMillis() < focusPlaybackUntil) {
            for (View target : targets) {
                String name = String.valueOf(target.createAccessibilityNodeInfo().getContentDescription());
                if (name.equals("播放") || name.equals("暂停")) {
                    focusPlaybackUntil = 0;
                    coveredFocus.removeIf(saved -> targets.contains(saved.view));
                    select(target, targets);
                    return;
                }
            }
        }
        if (root.findFocus() instanceof EditText) enteringSection = false;
        if (enteringSection) {
            // Native focus can jump to chrome before the new content is laid out.
            for (View target : targets) {
                if (within(target, browseSectionRoot) && target.createAccessibilityNodeInfo().isSelected()) {
                    enteringSection = false;
                    select(target, targets);
                    return;
                }
            }
        }
        View focused = root.findFocus();
        View source = null;
        SavedFocus waitingSource = null;
        if (restoringPage) {
            for (int i = coveredFocus.size() - 1; i >= 0; i--) {
                SavedFocus saved = coveredFocus.get(i);
                if (saved.confirmed && saved.pageRoot == pageRoot && saved.depth == pageDepth) {
                    waitingSource = saved;
                    break;
                }
            }
        }
        if (restoringPage && waitingSource == null) {
            for (int i = coveredFocus.size() - 1; i >= 0; i--) {
                SavedFocus saved = coveredFocus.get(i);
                if (saved.pageRoot == pageRoot && saved.depth == pageDepth && saved.identity != null && saved.identity.startsWith("id:")) {
                    if (waitingSource == null) waitingSource = saved;
                    // Native chrome can take focus while a page disappears. Prefer that intent's
                    // page source, captured before its row can detach, over the transient chrome.
                    if (saved.intent == waitingSource.intent && saved.pageLocal) {
                        waitingSource = saved;
                        break;
                    }
                }
            }
        }
        for (int i = coveredFocus.size() - 1; i >= 0; i--) {
            SavedFocus saved = coveredFocus.get(i);
            if (restoringPage && saved.pageRoot != pageRoot) continue;
            if (waitingSource != null && saved != waitingSource) continue;
            source = resurfaced(saved, targets);
            if (source != null) break;
        }
        if (source == null && restoringPage && waitingSource == null) {
            // A pointer/accessibility click can select a return stop without moving Android focus.
            for (View target : targets)
                if (target.createAccessibilityNodeInfo().isSelected()) { source = target; break; }
            restoringPage = false;
        }
        if (source != null) {
            // One resurfaced layer restores once; older sources in that layer must not steal it later.
            coveredFocus.removeIf(saved -> restoringPage && saved.depth == pageDepth || resurfaced(saved, targets) != null);
            restoringPage = false;
            select(source, targets);
        }
        else if (!targets.contains(current)) {
            View selected = null;
            for (int i = recentFocus.size() - 1; i >= 0; i--) {
                SavedFocus saved = recentFocus.get(i);
                if (targets.contains(saved.view) && java.util.Objects.equals(saved.identity, identity(saved.view))) {
                    selected = saved.view;
                    break;
                }
            }
            for (View target : targets)
                if (selected == null && target.createAccessibilityNodeInfo().isSelected()) { selected = target; break; }
            select(targets.contains(focused) ? focused : selected != null ? selected
                    : targets.isEmpty() ? null : targets.get(Math.min(previousIndex, targets.size() - 1)), targets);
        } else if (targets.contains(focused) && focused != current) select(focused, targets);
        // A Select may focus the NSH root after restoration; an input can deliberately blur on submit.
        if (root.isFocused() && !(current instanceof EditText) && targets.contains(current)) {
            selecting = true;
            try { current.requestFocus(); } finally { selecting = false; }
        }
        // Pre-draw owns geometry invalidation. An unresolved source must not schedule a render loop.
    }

    private boolean within(View view, View ancestor) {
        for (View candidate = view; candidate != null;) {
            if (candidate == ancestor) return true;
            android.view.ViewParent parent = candidate.getParent();
            candidate = parent instanceof View ? (View) parent : null;
        }
        return false;
    }

    private View primary(View view) {
        String id = view.createAccessibilityNodeInfo().getViewIdResourceName();
        if (id != null && id.startsWith("navigation-primary-")) return view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                View found = primary(group.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }

    private View resurfaced(SavedFocus saved, List<View> targets) {
        boolean samePage = saved.pageRoot == pageRoot && saved.depth == pageDepth;
        // Same-scope controls may remount; newer input cancels both raw-ref and identity restoration.
        if (!restoringPage && saved.temporary && (!samePage || saved.intent != focusIntent || saved.scope != currentScope)) return null;
        if (targets.contains(saved.view) && java.util.Objects.equals(saved.identity, identity(saved.view)))
            return saved.view;
        // A refetched virtual row may have a new native View. Only a stable public ID can reconnect it.
        if (samePage && (restoringPage || saved.temporary && saved.intent == focusIntent && saved.scope == currentScope)
                && saved.identity != null && saved.identity.startsWith("id:"))
            for (View target : targets)
                if (saved.identity.equals(identity(target))) return target;
        return null;
    }

    private boolean waitingForTemporarySource() {
        for (SavedFocus saved : coveredFocus)
            if (saved.temporary && saved.intent == focusIntent && saved.scope == currentScope
                    && saved.pageRoot == pageRoot && saved.depth == pageDepth) return true;
        return false;
    }

    private String identity(View view) {
        if (view == null) return null;
        AccessibilityNodeInfo node = view.createAccessibilityNodeInfo();
        if (node != null && node.getViewIdResourceName() != null)
            return "id:" + node.getViewIdResourceName();
        return node == null ? null : String.valueOf(node.getContentDescription()) + "|" + node.getText();
    }

    boolean dispatchInputExit(KeyEvent event) {
        View focused = root.findFocus();
        int key = event.getKeyCode();
        if (root != bridge && key == KeyEvent.KEYCODE_ESCAPE && !(root.findFocus() instanceof EditText)) {
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0)
                bridge.handleBack();
            return true;
        }
        if (!inputMethodVisible() && composingInputOwnsKey(event)) return true;
        return focused instanceof EditText
                && !inputMethodVisible()
                && (key == KeyEvent.KEYCODE_DPAD_UP || key == KeyEvent.KEYCODE_DPAD_DOWN)
                && BaseInputConnection.getComposingSpanStart(((EditText) focused).getText()) < 0
                && dispatch(event);
    }

    private boolean inputMethodVisible() {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.R) return false;
        android.view.WindowInsets insets = root.getRootWindowInsets();
        return insets != null && insets.isVisible(android.view.WindowInsets.Type.ime());
    }

    /**
     * Android's single-line EditText treats unconsumed vertical remote keys as focus navigation
     * even while it owns a composing span. Consume them so the editor keeps the input method's
     * pre-edit text and its focus.
     */
    private boolean composingInputOwnsKey(KeyEvent event) {
        View focused = root.findFocus();
        int key = event.getKeyCode();
        return focused instanceof EditText
                && (key == KeyEvent.KEYCODE_DPAD_UP || key == KeyEvent.KEYCODE_DPAD_DOWN)
                && BaseInputConnection.getComposingSpanStart(((EditText) focused).getText()) >= 0;
    }

    boolean dispatch(KeyEvent event) {
        if (disposed) return false;
        if (event.getAction() == KeyEvent.ACTION_DOWN) noteFocusIntent();
        int key = event.getKeyCode();
        // A visible IME owns its directions, including before a composing span exists.
        boolean exitingInput = false;
        View focused = root.findFocus();
        if (focused instanceof EditText) {
            EditText input = (EditText) focused;
            if (composingInputOwnsKey(event)) return true;
            if (inputMethodVisible() || BaseInputConnection.getComposingSpanStart(input.getText()) >= 0
                    || (key != KeyEvent.KEYCODE_DPAD_UP && key != KeyEvent.KEYCODE_DPAD_DOWN)) return false;
            if (event.getAction() != KeyEvent.ACTION_DOWN) return true;
            ((InputMethodManager) getContext().getSystemService(Context.INPUT_METHOD_SERVICE))
                    .hideSoftInputFromWindow(input.getWindowToken(), 0);
            current = input;
            exitingInput = true;
        }
        String mediaCommand = switch (key) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "toggle";
            case KeyEvent.KEYCODE_MEDIA_PLAY -> "play";
            case KeyEvent.KEYCODE_MEDIA_PAUSE, KeyEvent.KEYCODE_MEDIA_STOP -> "pause";
            case KeyEvent.KEYCODE_MEDIA_NEXT -> "next";
            case KeyEvent.KEYCODE_MEDIA_REWIND -> "seek-back";
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "seek-forward";
            default -> null;
        };
        if (mediaCommand != null) {
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                if ((mediaCommand.equals("pause") || mediaCommand.equals("toggle"))
                        && scope(root, false) == null && !expandedSelect(root))
                    focusPlaybackUntil = android.os.SystemClock.uptimeMillis() + 1000;
                bridge.send("player-command", mediaCommand);
            }
            return true;
        }
        if (key != KeyEvent.KEYCODE_DPAD_UP && key != KeyEvent.KEYCODE_DPAD_DOWN
                && key != KeyEvent.KEYCODE_DPAD_LEFT && key != KeyEvent.KEYCODE_DPAD_RIGHT
                && key != KeyEvent.KEYCODE_DPAD_CENTER && key != KeyEvent.KEYCODE_ENTER) return false;
        if (event.getAction() != KeyEvent.ACTION_DOWN) return true;
        // The enabled semantic stage owns hidden controls and uncommitted seek previews.
        // Visible controls keep the ordinary geometric navigation below.
        String stage = playerStage(root);
        if (stage != null && (key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_RIGHT
                || key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER)) {
            String command = key == KeyEvent.KEYCODE_DPAD_LEFT ? "preview-back"
                    : key == KeyEvent.KEYCODE_DPAD_RIGHT ? "preview-forward"
                    : stage.equals("确认播放位置") ? "confirm" : "reveal";
            if (event.getRepeatCount() == 0 || key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_RIGHT) {
                if (command.equals("confirm") || command.equals("reveal"))
                    focusPlaybackUntil = android.os.SystemClock.uptimeMillis() + 1000;
                bridge.send("player-command", command);
            }
            return true;
        }
        List<View> targets = targets();
        cancelPageRestoration(); // This collection may be the first to observe the return.
        if (targets.isEmpty()) {
            Log.w("TVFocus", "No actions in scope " + (currentScope == null ? "root" : currentScope.getClass().getName()
                    + " " + currentScope.createAccessibilityNodeInfo()));
            return false;
        }
        if (focusSelection) restore();
        focusSelection = false; // A user's movement takes precedence over late-mounted selected rows.
        if (!targets.contains(current)) select(targets.get(0), targets);
        AccessibilityNodeInfo currentNode = current.createAccessibilityNodeInfo();
        if (currentNode != null && adjustable(currentNode)
                && (key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_RIGHT)) {
            int action = key == KeyEvent.KEYCODE_DPAD_LEFT ? AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
                    : AccessibilityNodeInfo.ACTION_SCROLL_FORWARD;
            if (current.performAccessibilityAction(action, null)) return true;
        }
        if (key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER) {
            if (event.getRepeatCount() == 0) {
                if (current instanceof EditText) {
                    current.requestFocus();
                    if (((EditText) current).getKeyListener() != null)
                        ((android.view.inputmethod.InputMethodManager) getContext().getSystemService(Context.INPUT_METHOD_SERVICE))
                                .showSoftInput(current, android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);
                } else if (!namedReadingRegion(current, currentNode)) {
                    // Capture the confirmed source before Android auto-focuses a view during removal.
                    activatedSource = new SavedFocus(current, currentIdentity, currentPageDepth, currentPageRoot,
                            focusIntent, currentFocusScope, false, currentPageLocal);
                    activatedSource.confirmed = true;
                    current.performAccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK, null);
                }
            }
            return true;
        }
        // A named reading region is an explicit stop. Its text scrolls before navigation leaves it.
        if (namedReadingRegion(current, currentNode) && scrollRegion(current, key)) return true;
        Rect from = bounds(current);
        View continuationLane = continuationLane(current, key);
        List<View> directionalTargets = targets;
        if (continuationLane != null) {
            directionalTargets = new ArrayList<>();
            for (View target : targets) {
                if (within(target, continuationLane) && followsInLane(from, bounds(target), key))
                    directionalTargets.add(target);
            }
        }
        View best = namedReadingRegion(current, currentNode) ? nearestOutsideRegion(targets, from, key)
                : nearest(directionalTargets, from, key);
        if (best == null && exitingInput && targets.size() > 1) best = targets.get((targets.indexOf(current) + 1) % targets.size());
        if (scrollAtEdge(key, from, best, continuationLane)) return true;
        if (best != null) select(best, targets);
        return true;
    }

    /** Forward moves at the end of a paged collection stay in that collection. */
    private View continuationLane(View from, int key) {
        if (key != KeyEvent.KEYCODE_DPAD_RIGHT && key != KeyEvent.KEYCODE_DPAD_DOWN) return null;
        for (android.view.ViewParent parent = from.getParent(); parent instanceof View; parent = parent.getParent()) {
            View view = (View) parent;
            AccessibilityNodeInfo info = view.createAccessibilityNodeInfo();
            String id = info == null ? null : info.getViewIdResourceName();
            if ("home-catalog-shelf".equals(id))
                return key == KeyEvent.KEYCODE_DPAD_RIGHT ? view : null;
            if ("category-results".equals(id) || "ranking-results".equals(id))
                return key == KeyEvent.KEYCODE_DPAD_DOWN ? view : null;
        }
        return null;
    }

    private boolean followsInLane(Rect from, Rect to, int key) {
        return key == KeyEvent.KEYCODE_DPAD_RIGHT ? to.left >= from.right - 1 : to.top >= from.bottom - 1;
    }

    private void cancelPageRestoration() {
        if (restoringPage) coveredFocus.removeIf(saved -> saved.depth == pageDepth);
        restoringPage = false;
    }

    void noteFocusIntent() {
        activatedSource = null;
        focusIntent++;
        // Observe replacements before cancelling their automatic handoff for this newer intent.
        targets();
        // A user's newer key/pointer intent cancels a still-pending replacement handoff.
        enteringFocusEntry = null;
        enteringSection = false;
        cancelPageRestoration();
        bridge.send("focus-intent", "");
    }

    private String playerStage(View view) {
        if (!view.isShown() || !view.isEnabled() || view.getAlpha() == 0
                || view.getImportantForAccessibility() == IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return null;
        AccessibilityNodeInfo node = view.createAccessibilityNodeInfo();
        String name = node == null || node.getContentDescription() == null ? "" : node.getContentDescription().toString();
        if (node != null && node.isEnabled() && node.isClickable()
                && (name.equals("显示播放控制") || name.equals("确认播放位置"))) return name;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                String stage = playerStage(group.getChildAt(i));
                if (stage != null) return stage;
            }
        }
        return null;
    }

    private boolean adjustable(AccessibilityNodeInfo node) {
        return node.getRangeInfo() != null || "android.widget.SeekBar".equals(String.valueOf(node.getClassName()));
    }

    private boolean namedReadingRegion(View view, AccessibilityNodeInfo node) {
        if (node == null || !node.isEnabled() || node.isClickable()
                || node.getContentDescription() == null || node.getContentDescription().length() == 0) return false;
        String id = node.getViewIdResourceName();
        // NSH Android does not map TSX focusable to View; the explicit marker also opts short text in.
        return readingRegionOptIn(android.os.Build.VERSION.SDK_INT, node)
                && (id != null && id.startsWith("focus-region-")
                || scrollViewport(view, false, -1) != null || scrollViewport(view, false, 1) != null
                || scrollViewport(view, true, -1) != null || scrollViewport(view, true, 1) != null);
    }

    static boolean readingRegionOptIn(int api, AccessibilityNodeInfo node) {
        // Public focus-region-* IDs explicitly opt reading regions in on API26–29, where NSH omits roles.
        // API30+ requires the exact region role; named/accessible media panels never opt in implicitly.
        if (api >= 30)
            return "region".equals(String.valueOf(node.getExtras().getCharSequence("AccessibilityNodeInfo.roleDescription")));
        String id = node.getViewIdResourceName();
        return id != null && id.startsWith("focus-region-");
    }

    private View scrollViewport(View view, boolean horizontal, int direction) {
        if (!view.isShown() || !view.isEnabled() || view.getAlpha() == 0
                || view.getImportantForAccessibility() == IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS) return null;
        if (horizontal ? view.canScrollHorizontally(direction) : view.canScrollVertically(direction)) return view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                View found = scrollViewport(group.getChildAt(i), horizontal, direction);
                if (found != null) return found;
            }
        }
        return null;
    }

    private boolean scrollRegion(View region, int key) {
        boolean horizontal = key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_RIGHT;
        int direction = key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_UP ? -1 : 1;
        View viewport = scrollViewport(region, horizontal, direction);
        if (viewport == null) return false;
        int action = direction > 0 ? AccessibilityNodeInfo.ACTION_SCROLL_FORWARD : AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD;
        return viewport.performAccessibilityAction(action, null);
    }

    private View nearestOutsideRegion(List<View> targets, Rect from, int key) {
        View best = null;
        double score = Double.POSITIVE_INFINITY;
        SavedFocus source = recentFocus.isEmpty() ? null : recentFocus.get(recentFocus.size() - 1);
        boolean horizontal = key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_RIGHT;
        for (View target : targets) {
            if (target == current || within(target, current)) continue;
            Rect to = bounds(target);
            int major = key == KeyEvent.KEYCODE_DPAD_DOWN ? to.top - from.bottom
                    : key == KeyEvent.KEYCODE_DPAD_UP ? from.top - to.bottom
                    : key == KeyEvent.KEYCODE_DPAD_RIGHT ? to.left - from.right : from.left - to.right;
            if (major < 0) continue;
            // A wide reading region exits through its nearest edge, not its distant center point.
            int minor = horizontal ? Math.max(0, Math.max(to.top - from.bottom, from.top - to.bottom))
                    : Math.max(0, Math.max(to.left - from.right, from.left - to.right));
            double distance = major * (double) major + 13 * minor * (double) minor;
            // A full-height reading pane can be equally near every sidebar item; keep its entry source.
            boolean returning = source != null && target == source.view
                    && java.util.Objects.equals(source.identity, identity(target));
            if (distance < score || distance == score && returning) { best = target; score = distance; }
        }
        return best;
    }

    private View nearest(List<View> targets, Rect from, int key) {
        View best = null;
        double bestScore = Double.POSITIVE_INFINITY;
        boolean bestInRow = false;
        for (View target : targets) {
            if (target == current) continue;
            Rect to = bounds(target);
            int dx = to.centerX() - from.centerX(), dy = to.centerY() - from.centerY();
            int major = key == KeyEvent.KEYCODE_DPAD_RIGHT ? dx : key == KeyEvent.KEYCODE_DPAD_LEFT ? -dx
                    : key == KeyEvent.KEYCODE_DPAD_DOWN ? dy : -dy;
            int minor = key == KeyEvent.KEYCODE_DPAD_RIGHT || key == KeyEvent.KEYCODE_DPAD_LEFT ? Math.abs(dy) : Math.abs(dx);
            if (major <= 0) continue;
            boolean inRow = key == KeyEvent.KEYCODE_DPAD_RIGHT || key == KeyEvent.KEYCODE_DPAD_LEFT
                    ? to.bottom > from.top && to.top < from.bottom
                    : to.right > from.left && to.left < from.right;
            // Aligned hit areas share a navigation lane even when their widths differ.
            if (inRow) minor = 0;
            double score = major * (double) major + 13 * minor * (double) minor;
            // Stay in the current row/column before crossing to a distant slider thumb.
            if (best == null || inRow && !bestInRow || inRow == bestInRow && score < bestScore) {
                best = target; bestScore = score; bestInRow = inRow;
            }
        }
        return best;
    }

    /** Move a virtualized viewport when the next target is outside it. */
    private boolean scrollAtEdge(int key, Rect from, View best, View continuationLane) {
        boolean horizontal = key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_RIGHT;
        int direction = key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_UP ? -1 : 1;
        for (android.view.ViewParent parent = current.getParent(); parent instanceof View; parent = parent.getParent()) {
            View viewport = (View) parent;
            if (continuationLane != null && !within(viewport, continuationLane)) break;
            if (!(horizontal ? viewport.canScrollHorizontally(direction) : viewport.canScrollVertically(direction))) continue;
            // Exhaust the current viewport before leaving for an aligned control outside it.
            if (best != null && within(best, viewport)) {
                Rect to = bounds(best);
                boolean overlaps = horizontal ? to.bottom > from.top && to.top < from.bottom
                        : to.right > from.left && to.left < from.right;
                if (overlaps) return false;
            }
            // Advance one full item; accessibility page scrolling skips virtualized rows.
            int gap = Math.round(28 * getWidth() / 1920f);
            View source = current;
            viewport.scrollBy(horizontal ? direction * (current.getWidth() + gap) : 0,
                    horizontal ? 0 : direction * (current.getHeight() + gap));
            // NSH can recycle cells after the native scroll; resolve the new target after layout.
            long ownedIntent = focusIntent;
            root.postDelayed(() -> {
                if (ownedIntent != focusIntent || !viewport.isAttachedToWindow()) return;
                List<View> next = targets();
                View candidate = null;
                double score = Double.POSITIVE_INFINITY;
                for (View target : next) {
                    boolean inside = false;
                    for (android.view.ViewParent ancestor = target.getParent(); ancestor != null; ancestor = ancestor.getParent()) {
                        if (ancestor == viewport) { inside = true; break; }
                    }
                    if (!inside) continue;
                    Rect to = bounds(target);
                    if (continuationLane != null && source.isShown()
                            && (target == source || !followsInLane(bounds(source), to, key))) continue;
                    double distance = Math.abs(to.centerX() - from.centerX()) + 13 * Math.abs(to.centerY() - from.centerY());
                    if (distance < score) { candidate = target; score = distance; }
                }
                if (candidate != null) select(candidate, next);
                else restore();
            }, 160);
            return true;
        }
        return false;
    }

    private Rect bounds(View view) {
        Rect rect = new Rect();
        view.getGlobalVisibleRect(rect);
        return rect;
    }

    /** The setting row around a focused switch, not the switch alone. */
    private View rowFor(View view) {
        Rect switchBounds = bounds(view);
        View candidate = view;
        for (View parent = view.getParent() instanceof View ? (View) view.getParent() : null;
             parent != null;
             parent = parent.getParent() instanceof View ? (View) parent.getParent() : null) {
            Rect parentBounds = bounds(parent);
            if (parentBounds.width() > switchBounds.width() && parentBounds.height() >= switchBounds.height()) {
                candidate = parent;
                if (parentBounds.width() >= root.getWidth() * 0.5f) break;
            }
        }
        return candidate;
    }

    /** A setting row draws its own surface; never a second outline around the switch. */
    private void drawRowFocus(Canvas canvas, View view) {
        Rect rect = bounds(rowFor(view));
        if (rect.isEmpty()) return;
        getLocationOnScreen(drawingOrigin);
        rect.offset(-drawingOrigin[0], -drawingOrigin[1]);
        boolean dark = Color.luminance(getContext().getColor(R.color.tv_background)) < 0.5f;
        rowSurface.setColor(dark ? Color.argb(22, 255, 255, 255) : Color.argb(12, 0, 0, 0));
        canvas.drawRoundRect(rect.left, rect.top, rect.right, rect.bottom, radius, radius, rowSurface);
    }

    @Override protected void onDraw(Canvas canvas) {
        // A screen reader owns the system accessibility indicator while touch exploration is active.
        if (accessibility.isTouchExplorationEnabled()) return;
        if (!root.hasWindowFocus() || current == null || !current.isAttachedToWindow() || !current.isShown()) return;
        AccessibilityNodeInfo focusedNode = current.createAccessibilityNodeInfo();
        String id = focusedNode == null ? null : focusedNode.getViewIdResourceName();
        // Header destinations and tools render their own high-contrast fill.
        if ("nav-home".equals(id) || "nav-discover".equals(id) || "nav-rank".equals(id)
                || "nav-mine".equals(id) || "nav-search".equals(id) || "nav-settings".equals(id)) return;
        View indicator = current;
        boolean poster = false;
        // A split card can frame the primary action with its surface while preserving separate
        // directional bounds and a local indicator for the secondary action.
        View surface = current.getParent() instanceof View ? (View) current.getParent() : null;
        AccessibilityNodeInfo parentNode = surface == null || id == null ? null : surface.createAccessibilityNodeInfo();
        if (parentNode != null && (id + "-focus-surface").equals(parentNode.getViewIdResourceName())) {
            indicator = surface;
        } else if (id != null && current instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) current;
            for (int i = 0; i < group.getChildCount(); i++) {
                View child = group.getChildAt(i);
                AccessibilityNodeInfo node = child.createAccessibilityNodeInfo();
                if (node != null && (id + "-focus-art").equals(node.getViewIdResourceName())) {
                    indicator = child;
                    poster = true;
                    break;
                }
            }
        }
        Rect rect = drawingBounds;
        if (!indicator.getGlobalVisibleRect(rect)) return;
        getLocationOnScreen(drawingOrigin);
        rect.offset(-drawingOrigin[0], -drawingOrigin[1]);
        // This adapter consumes DPAD, so native focus alone does not set NSH's focus-visible mode.
        // Shared controls leave the TV indicator to this one owner. Reading stops stay quieter.
        boolean cinemaSurface = cinema;
        for (View parent = current; !cinemaSurface && parent != null;) {
            AccessibilityNodeInfo node = parent.createAccessibilityNodeInfo();
            cinemaSurface = node != null && "player".equals(node.getViewIdResourceName());
            android.view.ViewParent next = parent.getParent();
            parent = next instanceof View ? (View) next : null;
        }
        int focusColor = getContext().getColor(cinemaSurface ? R.color.tv_cinema_focus : R.color.tv_foreground);
        boolean reading = namedReadingRegion(current, focusedNode);
        if (poster && !reading) return;
        float scale = getResources().getDisplayMetrics().widthPixels / 1920f;
        // The poster stroke starts at the artwork edge and follows the artwork's corner curve.
        float offset = poster ? ring.getStrokeWidth() / 2f : ringOffset;
        float corner = poster ? posterRadius + offset : radius;
        // Product buttons and text fields draw their own focus fill/scale or edge. Drawing here
        // as well would put a second boundary around the control, which is exactly what the TV
        // focus contract forbids.
        boolean button = focusedNode != null
                && "android.widget.Button".equals(String.valueOf(focusedNode.getClassName()))
                && indicator == current;
        boolean editable = focusedNode != null && focusedNode.isEditable();
        boolean range = focusedNode != null && focusedNode.getRangeInfo() != null;
        String focusedClass = focusedNode == null ? "" : String.valueOf(focusedNode.getClassName());
        boolean compound = focusedClass.contains("Switch")
                || focusedClass.contains("CheckBox")
                || focusedClass.contains("RadioButton");
        if (compound && !poster && !reading) {
            drawRowFocus(canvas, current);
            return;
        }
        if ((button || editable || range) && !poster && !reading) return;
        ring.setStrokeWidth(4 * scale);
        ring.setColor(focusColor);
        ring.setAlpha(reading ? 96 : 255);
        canvas.drawRoundRect(rect.left - offset, rect.top - offset, rect.right + offset, rect.bottom + offset,
                corner, corner, ring);
    }
}
