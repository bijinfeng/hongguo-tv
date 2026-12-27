package com.longbridge.nsh;

import android.app.Activity;

/**
 * Phone-host access to NSH's package-private window/safe-area helpers. The official AppActivity
 * applies the same setup; this bridge keeps that behavior while our Activity also registers the
 * update host channels.
 */
public final class MobileHost {
    private MobileHost() {}

    public static void edgeToEdge(Activity activity) {
        DevActivity.edgeToEdge(activity);
    }

    public static void ownBars(NshView view) {
        view.useStandaloneLimits();
        view.ownSystemBars();
    }

    public static void configurationChanged(Activity activity, NshView view) {
        DevActivity.systemBars(activity);
        if (view != null) view.mounter().applySystemBars();
    }
}
