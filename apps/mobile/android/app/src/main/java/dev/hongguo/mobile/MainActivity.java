package dev.hongguo.mobile;

import android.app.Activity;
import android.content.res.Configuration;
import android.os.Bundle;
import android.widget.FrameLayout;
import com.longbridge.nsh.MobileHost;
import com.longbridge.nsh.NshView;

/** Thin phone host: edge-to-edge touch runtime plus Android's update installation boundary. */
public final class MainActivity extends Activity {
    private NshView nsh;
    private UpdateInstaller updates;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        MobileHost.edgeToEdge(this);
        nsh = new NshView(this);
        MobileHost.ownBars(nsh);
        updates = new UpdateInstaller(this, nsh);
        setContentView(nsh);
        if (!nsh.loadAssetBundle("nsh")) throw new IllegalStateException("Missing NSH bundle");
    }

    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        MobileHost.configurationChanged(this, nsh);
    }

    @Override @SuppressWarnings("deprecation") public void onBackPressed() {
        if (nsh == null || !nsh.handleBack()) super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (updates != null) updates.close();
        if (nsh != null) nsh.destroy();
        super.onDestroy();
    }
}
