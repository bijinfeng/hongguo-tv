# 应用品牌资源

`app-icon.png` 是当前启用的品牌标志：红果橙（#FA7705）实心播放三角，右上角一个小圆点，浅色底，圆角方块以外为透明；文件为 1024×1024 的 8 位 RGBA PNG。Desktop、TV 与验收宿主的 `nsh.json#icon` 均指向此文件；NSH 生成各入口安装图标。各入口的 `assets/hongguo-logo.png` 保持同一份字节，供正式页面及显式验收入口导入；品牌回归检查其一致性。

图形先在本地设计画布选定后导出，圆角与透明外沿随导出生成；浅色底属于图形本身，不是外接底板。品牌回归 `tooling/test/app-branding.test.mjs` 校验四角透明、方块中心与上沿中点不透明，防止白底或透明中心混入。

Android TV 自定义宿主由 `tooling/src/tv-host.mjs` 将同一文件复制到生成资源目录作为启动图标；应用名称直接读取 `apps/tv/nsh.json#name`。TV 启动器横幅是另一份独立素材（`apps/tv/android/app/src/main/res/drawable-*/tv_banner.png`，宽 320／480／640／960），用同一标志加字标组合，不修改应用 ID，保留原数据目录与升级身份。

后续替换品牌资源时同步更新源图与各入口页面副本，保留同一图形；各安装尺寸由打包器生成，不将放大图当作更高分辨率原稿。品牌标识属于 DESIGN 的 Lucide 规则例外。

本次包内资源检查与未验范围见[品牌配置检查记录](../../../../docs/history/2026-11-15/app-branding.md)。
