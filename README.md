# dsh-agent-team-toggle

[![Release](https://img.shields.io/github/v/release/vecyang1/dsh-agent-team-toggle)](https://github.com/vecyang1/dsh-agent-team-toggle/releases/latest)


把 DeepSeek Harness 的「智能体团队协作」开关从模型菜单里请出来，常驻在输入框左下角（`conversation.input.left`，紧挨 `dsh-peak-hours` 的总时长胶囊），一眼看到开/关，一次点击切换。

- 状态读取与原生菜单完全同源：`useProjection('agentTeam')`（有对象 = 开启，`undefined` = 关闭）。
- 状态写入与原生菜单走同一个远端：`remote.agentTeams.setEnabled(sessionId, enabled)`。
- 关闭保护与原生一致：会话里已经选过模型（`useProjection('modelSelection').lastUsed !== null`）时，关闭会丢缓存，所以先弹确认框。
- 子代理会话（subagent）不显示——原生菜单也是这么做的。

## 界面

| 位置 | 组件 | 说明 |
| --- | --- | --- |
| `conversation.input.left`（id `agent-team-toggle`，order 30） | `TeamModePill` | 圆点 + 「团队协作」+ 开/关，`role="switch"`，带 `data-testid="agent-team-toggle"` / `data-state` / `data-pending` |
| `shell.overlay`（id `agent-team-toggle`，order 30） | `TeamOverlay` | 确认对话框（`role="dialog"`，Esc 关闭、Tab 焦点陷阱、关闭后焦点回到胶囊）+ 失败 toast（`role="status"`，8 秒自动消失） |

样式全部内联在一个 `<style>` 块里（页面的 CSP 允许 `unsafe-inline`），只用 DSH 设计 token（`--dsh-*`），没有硬编码颜色，亮/暗主题跟随系统。

## 实现约定（给后来者）

- 这是 **web client 插件**：`client.js` 不是 ESM 模块，而是 `window.__ModuleLoader__.load({ id, factory })` 的经典脚本，`factory(require)` 返回 `{ inject, apply }`；`inject = ['slots', 'locale']`，随后在 `apply` 里 `ctx.inject(['remote', 'remote.agentTeams'], …)` 拿到远端（与原生 `dsh-client-ui-agent-team` 一字不差）。
- 两处注册都用 `scope.slots.inject(slotName, () => scope.slots.register({ … locale: NS … }, Component))`：槽位尚未声明时等它出现，声明 epoch 变化时重挂；`locale: NS` 让组件拿到已绑定 `agent-team-toggle` 命名空间的 `props.t`，所以文案是活的、可随语言切换。
- `ctx.effect(() => ctx.locale.register(NS, LOCALE), label)` 注册中英文案。
- 原生 `dsh-client-ui-agent-team` 用的 `createSnapshotStore` 来自 `@deepseek-ai/dsh-client-store`（前端静态链入、不在磁盘包列表里）。为避免依赖未承诺给第三方的内部模块名，这里自带 15 行 `createStore`（`getSnapshot` / `subscribe` / `set`），配合 `useSyncExternalStore` 使用。
- 错误文案：远端返回 `{ ok: false, error }` 或抛异常 → `messageOf()` 转成字符串 → toast；不会静默吞掉。

## 安装 / 卸载

在 DSH 内通过插件管理安装本目录即可（`plugin_manager` 工具的 `install_bundle`，`target` 填 `link:<本目录绝对路径>`，会写进 `desktop` profile 的 `dsh.profile.bundles`）：

```bash
# 等价命令行（dsh plugin 会把参数原样转给 pnpm；profile 默认名以本机为准）
dsh plugin --profile desktop add link:<本目录路径>
```

也可以直接从 GitHub 安装（已实测：在隔离的 web profile 里 `add` 成功后自动加入 `dsh.profile.bundles`）：

```bash
dsh plugin --profile web add github:vecyang1/dsh-agent-team-toggle
```

`cordis.patch.yml` 在启用时插入一行 `agent-team-toggle → @local/dsh-agent-team-toggle`；停用/卸载即整行移除，无残留。安装后刷新 DSH Web 页面即可看到左下角的开关。

## 验证

```bash
node --check client.js && node --check index.js
npm test    # 4 个用例：模块契约、注册面、远端结果映射、对话框 store 往返
```

`test/client.smoke.test.mjs` 用 Node `vm` 模拟 `window.__ModuleLoader__` 与最小化 `ctx`，不依赖浏览器即可回归 `apply()` 的接线与远端映射；真实浏览器中的渲染效果仍需刷新页面人工确认。

## 维护笔记

- 若原生 `dsh-client-ui-agent-team` 改了 `setEnabled` 的返回形状（现在读 `ok` / `error`）或团队状态的 projection 名，改 `client.js` 里 `selectTeamMode` 与 `TeamModePill` 两处即可。
- 已尝试过的弯路：在客户端插件里写 `export const …` 或 `export function apply` 会直接语法错误（bundle 是经典脚本）；`ctx.slots.register` 对未声明的槽会在加载时报错，所以统一走 `slots.inject`。
