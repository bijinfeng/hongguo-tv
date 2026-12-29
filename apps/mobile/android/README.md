# Mobile Android host

Custom Android phone host for the NSH runtime. It owns the touch activity, edge-to-edge safe
areas, system bar appearance, and the PackageInstaller update bridge (`update.info`,
`update.permission`, `update.install`, `update.allocate`) used by `MobileUpdater`.

`cargo xtask package --target mobile` builds this host around the freshly packaged NSH bundle.
Release builds require `MOBILE_RELEASE_STORE_FILE`, `MOBILE_RELEASE_STORE_PASSWORD`,
`MOBILE_RELEASE_KEY_ALIAS`, and `MOBILE_RELEASE_KEY_PASSWORD`; local builds default to debug.
Debug builds use the `.debug` application ID suffix and a development app label, so installation
never replaces the release app or its data. Keep `nsh.json` bound to the release identity; do not
temporarily rewrite it for acceptance builds. Run with `HONGGUO_MOBILE_BUILD_TYPE=debug` when
building a local acceptance APK; release builds keep the original identity and signing policy.
`HONGGUO_MOBILE_ABI` selects `arm64-v8a` (default) or `x86_64` for an emulator.
