# Spec Delta

## MODIFIED Requirements

### Requirement: Both themes and both surfaces are checked

本契约 SHALL 在浅色与深色两种主题下都成立，并在桌面、TV 与移动端三个主题源中保持同义；各端的数值可以不同，但表面阶梯、浮层与描边规则 MUST 一致。移动端的悬浮液态玻璃层 MUST 按 `liquid-glass-material` 使用平台玻璃材质或诚实回退，MUST NOT 被当作普通内容表面或与其它端共享不一致的半透明填充。

#### Scenario: Token regeneration stays consistent

- **WHEN** 修改 `DESIGN.md` 中的颜色、排版或间距
- **THEN** 生成的 token 文件与设计源一致，漂移检查通过

#### Scenario: TV keeps desktop semantics

- **WHEN** TV 目标渲染同一组件
- **THEN** 表面阶梯与浮层深度规则与桌面相同，仅尺寸档位按 TV 主题取值

#### Scenario: Mobile keeps the surface ladder and isolates glass

- **WHEN** 移动端目标在浅色或深色外观下渲染普通内容与悬浮玻璃层
- **THEN** 普通内容表面继续遵守同一表面阶梯与不投影规则，悬浮玻璃层只在支持材质或回退出现的地方使用 `liquid-glass-material` 的规则
