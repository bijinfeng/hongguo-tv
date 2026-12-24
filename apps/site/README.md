# 官网

在本目录使用 `pnpm install --frozen-lockfile --ignore-scripts`、`pnpm check`、`pnpm test`、`pnpm build`；`pnpm preview --host 127.0.0.1` 预览生产产物。项目 Pages 的构建使用 `BASE_PATH=/hongguo-tv/ pnpm build`。

公开品牌授权尚未确认，站点默认只显示文字字标，不发布应用图标或把它用于 favicon、社交分享图。客户端现有资产不代表公开使用授权；确认授权前不要把 `packages/ui/assets/brand/app-icon.png` 复制到 `public/`。`pnpm build` 会检查所有产出页面和文件，防止待授权图标意外随站点发布。

下载数据沿用已校验的 release 快照；仅预览字标或布局时不运行 `fetch:releases`。本地预览、构建通过不代表线上已经更新，发布需要另外授权。
