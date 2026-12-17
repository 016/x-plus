# XPlus (`x-plus`)

**X 开源数据增强底座** —— 零额外网络请求、零账号风控隐患的轻量级 Chrome 扩展，原位恢复被隐藏的时间线曝光量、书签收藏数与帖子元信息，并提供模块化底座方便自由定制与扩展。

> [English](README.md) | **简体中文**
>
> [GitHub](https://github.com/016/x-plus) · [官网 (dpit.lib00.com)](https://dpit.lib00.com) · [X (@DPIT_HQ)](https://x.com/DPIT_HQ)

---

## 核心特点

- **零额外请求 · 零风控隐患**
  不发起任何后台网络请求、不读取 Cookie 或 CSRF 令牌、不主动轮询私有接口。所有数据均被动提取自 X 页面本身已经下发的 GraphQL 响应流与内存 React/Redux 状态。
- **极简权限原则**
  `manifest.json` 仅申请单一 `storage` 权限 —— 无 `host_permissions`、无 `tabs`、无 `cookies`，无任何数据上报或埋点。
- **免编译原生 JS · 完全透明可审**
  纯原生 JavaScript 编写，零运行时依赖。克隆仓库后无需编译，可直接在 Chrome 中加载已解压扩展程序。
- **模块化底座设计**
  清晰的底座分层：归一化实体仓（`tweets` + `users`）、事件总线（`tweet:ingested`）、DOM 锚点解析器与插件注册接口（`window.XPlus.registerModule`），方便持续横向扩展新模块。
- **克制原生质感**
  自动适配 X 三套主题（纯黑 Lights Out / 暗蓝 Dim / 亮白 Light），恢复四列等距对齐，全量代码零 `innerHTML`（兼容 Trusted Types），内置中英文一键切换。

---

## v0.4.0 内置功能

| 模块 | 默认状态 | 说明 |
| :--- | :---: | :--- |
| **时间线曝光量 (Views)** | 默认开启 | 原位恢复四列等距曝光数（支持 `四列等距` / `置于最左` / `靠右紧凑`）；点击直达 `/analytics`；悬停气泡查看精确曝光数与互动率。 |
| **书签收藏数 (Bookmarks)** | 默认开启 | 原位注入原生书签按钮旁，点击收藏/取消即时乐观 `+1 / -1`；默认隐藏 `0` 值以贴近原生计数习惯。 |
| **综合互动率 (ER%)** | 悬停可见 | 按 `(点赞 + 回复 + 转推 + 引用 + 收藏) ÷ 曝光 × 100%` 计算；悬停曝光量默认可见，可在 Popup 按需开启常驻显示。 |
| **本地流量增量监控** | 默认开启 | 纯客户端 IndexedDB 被动记录曝光、点赞、收藏与转推快照（`24h`–`28d` 六档保留 + 三层低频优先淘汰），在 4 项指标旁展示极简 `+N` 微标，悬停/点击弹出 SVG 趋势折线浮窗。 |
| **干货 / 破圈信号灯** | 默认开启 | 在发布时间右侧展示极简跨语种图标微标（书签 SVG + `XX%`、趋势上升 SVG + `XXx`），自动识别高收藏比干货与破圈爆款。 |
| **引用与纯转推拆分** | 默认开启 | 转推旁展示跨语种紧凑引用标注（`(N)`），悬停气泡显示总数、纯转推与带评引用拆分明细。 |
| **一键复制净版 Markdown** | 默认开启 | 无需点击 `Show more`，直接从内存复制完整长文、指标快照、引用帖内容与 `?name=orig` 无损原图 / 高清 MP4 链接。 |
| **无损媒体一键下载** | 默认开启 | 零新增权限直取原图与最高清 `.mp4` 视频（优先无感落盘，遇跨域受限自动新标签打开无损源文件）。 |
| **作者粉丝与新号识别** | 默认关闭 | 紧跟 `@账号` 右侧按需展示作者粉丝量级，并自动高亮注册不满 180 天的新号，快速辨别评论区营销水军。 |
| **精确时间 / 来源 / 标记** | 按需开关 | 精致副标题式精确时间（支持原位替换原生相对时间）、客户端来源、编辑次数（`✎N`）与敏感标记（`⚠ 敏感`）。 |
| **信息流降噪** | 默认关闭 | 支持柔和折叠 `Ad` 广告卡片（可单条点击展开、不跳屏）及隐藏操作栏 Grok 按钮腾出横向空间。 |
| **CSV / JSON 数据导出与诊断** | 默认开启 | Popup 一键将当前已捕获推文导出为带 UTF-8 BOM 的 Excel 友好 CSV 或 JSON，并支持一键复制 Markdown 诊断报告。 |

---

## 本地安装（Chrome / Edge / Brave / Arc）

无需任何编译步骤：

1. 克隆本仓库：
   ```bash
   git clone https://github.com/016/x-plus.git
   ```
2. 在浏览器地址栏打开 `chrome://extensions/`，开启右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择 `x-plus` 仓库根目录。
4. 打开或刷新 `https://x.com/`，点击浏览器工具栏中的 **XPlus** 图标即可实时调节开关与布局。

---

## 开发者控制台与测试验证

在任意 `x.com` 页面打开开发者工具控制台（DevTools Console），运行：

```js
// 以表格打印当前屏幕所有推文及其提取到的隐藏字段
window.XPlus.inspectPage();

// 查看当前底座运行状态与已注册模块
window.XPlus.getStatus();
```

运行零依赖单元测试（需要 Node.js 18+）：

```bash
node --test tests/*.test.mjs
```

生成用于上架 Chrome 商店的干净压缩包（`dist/x-plus-v0.4.0.zip`）：

```bash
./scripts/pack.sh
```

---

## 相关文档

- [架构设计与模块开发指南](docs/ARCHITECTURE.zh-CN.md)
- [产品演进路线图 (v0.1 → v0.9)](docs/ROADMAP.zh-CN.md)

---

## 官方链接与开源协议

- GitHub 仓库：[github.com/016/x-plus](https://github.com/016/x-plus)
- 官方网站：[dpit.lib00.com](https://dpit.lib00.com)
- X 官方账号：[@DPIT_HQ](https://x.com/DPIT_HQ)

MIT © 2026 [DP_IT](https://dpit.lib00.com) · [@DPIT_HQ](https://x.com/DPIT_HQ)
