# 官网

在本目录使用 `pnpm install --frozen-lockfile --ignore-scripts`、`pnpm check`、`pnpm test`、`pnpm build`；`pnpm preview --host 127.0.0.1` 预览生产产物。项目 Pages 的构建使用 `BASE_PATH=/hongguo-tv/ pnpm build`。

下载数据沿用已校验的 release 快照；仅预览图标或布局时不运行 `fetch:releases`。本地预览、构建通过不代表线上已经更新，发布需要另外授权。
