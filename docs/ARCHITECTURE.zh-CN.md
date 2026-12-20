# XPlus 架构设计与模块开发指南

> [English](ARCHITECTURE.md) | **简体中文** · [返回 README](../README.zh-CN.md) · [产品路线图](ROADMAP.zh-CN.md)

`x-plus` 采用**「微内核底座 + 可插拔模块」**的轻量无依赖 Chrome Manifest V3 架构，专注于以零额外网络请求的方式，被动提取并增强 X 网页端已经下发的数据。

---

## 1. MV3 双世界数据管道

Chrome MV3 默认将内容脚本运行在隔离的 `ISOLATED` V8 世界中。XPlus 在 `document_start` 阶段拆分为两个极薄的层级，兼顾扩展权限与页面数据读取：

```text
Popup 弹窗 (chrome.storage.sync + chrome.tabs.sendMessage)
  │
  ▼
ISOLATED 隔离世界：src/content/bridge.js
  ├─ 配置单向同步：将配置 JSON 写入 <html data-xplus-cfg="..."> 并派发 Event('xplus:config-sync')
  └─ 双向 RPC 通信：基于结构化 window.postMessage (xplus-rpc-v1) 与 MAIN 世界实时交互
  │
  ▼
MAIN 主世界：src/content/core/* + src/content/modules/*
  ├─ sniffer.js   ：document_start 被动旁路 XHR / fetch（覆盖 x.com 与 api.x.com），配合 Redux 订阅与 Relay store.notify 实时钩子
  ├─ extractor.js ：双 Schema 归一化器（兼容旧版 GraphQL/Redux 与新版 x-web Relay __ref/__refs 及 api.x.com JSON）
  ├─ store.js     ：定长 LRU 仓库（3000 推文 / 1500 作者），防止长时挂机内存膨胀
  ├─ events.js    ：错误隔离事件总线（'tweet:ingested'、'user:ingested'、'config:changed'、'render:after'）
  ├─ dom.js       ：共享工具层、引用卡片隔离、三主题色彩采样、Trusted-Types 安全 SVG 工厂
  ├─ adapters.js  ：逐卡片双前端适配器（ClassicAdapter 适配旧版 RNW + NextXDSAdapter 适配新版 x-web Tailwind XDS）
  └─ kernel.js    ：模块注册中心、动态双引擎渲染调度器、SPA 路由监听、window.XPlus 公共与诊断接口
```

### 双前端动态适配架构（v0.6.0+）
X 按路由分批灰度切流至新一代 `x-web` 前端（React + Relay + Tailwind XDS），同一浏览器会话中可能同时并存旧版 Classic RNW（如 `/home`）与新版 `x-web`（如 `/<handle>`、`/status/:id`）。XPlus 通过两层解耦实现无缝热切：
1. **双引擎数据采集**：`sniffer.js` 同时放行 `x.com/i/api/` 与 `api.x.com/graphql/`，兼容旧版 Redux 订阅，并通过有界 React Fiber 回溯（<0.5ms）定位新版 Relay Environment、挂钩 `relayStore.notify`（150ms 节流）直读首屏 SSR 与滚动增量数据；`extractor.js` 提供 O(N) 的 `ingestRelaySource`（基于 `deref`/`derefList` 解包 `__ref`/`__refs`）并在 `ingestPayload` 中同步支持新版原始 JSON Schema。
2. **逐卡片双适配器路由（`adapters.js`）**：每次渲染时由 `queryAllArticles()` 按每张卡片 DOM 特征动态分发给 `ClassicAdapter`（`article[data-testid="tweet"]`）或 `NextXDSAdapter`（非嵌套 `article` 含 `.x-engagement-button` 或广告特征），无需全局锁死模式，实现 SPA 软路由免刷新热切与混合页面 100% 兼容。

### 为什么全量禁止 `innerHTML`？
所有注入到 X 页面的 DOM 与 SVG 节点均通过 `document.createElement`、`document.createElementNS` 与 `textContent` 构建，100% 免疫 XSS 注入与浏览器 Trusted Types 策略拦截。

---

## 2. 归一化实体结构（v0.1 已为 v0.2 / v0.3 全量预采集）

`extractor.js` 在 v0.1 阶段即已打通全部高价值零 API 字段，后续版本新增模块无需改动采集内核：

### 推文实体（`store.tweets`）
| 字段 | 类型 | 对应功能 |
| :--- | :--- | :--- |
| `id` | `string` | 主键（Snowflake ID） |
| `views`、`bookmarks`、`bookmarked` | `number / boolean` | v0.1 曝光量与书签收藏数 |
| `likes`、`replies`、`retweets`、`quotes` | `number` | v0.1 互动率 ER%、v0.2 干货/破圈信号与引用拆分 |
| `source`、`sourceRaw` | `string` | v0.1 发帖客户端来源 |
| `editCount`、`editTweetIds`、`possiblySensitive` | `number / string[] / boolean` | v0.1 编辑次数与敏感限流标记 |
| `createdAt`、`createdAtMs`、`lang` | `string / number` | v0.2 流量增速计算 / v0.3 精确绝对时间 |
| `fullText`、`noteFullText` | `string` | v0.2 免展开一键复制 Markdown / 可选自动展开 |
| `media` | `Array<{ type, origUrl, width, height, durationMs, bestMp4 }>` | v0.2 Markdown 原图链 / v0.3 无损媒体下载 |
| `authorId` | `string` | 关联 `store.users`（v0.2 破圈倍率 / v0.3 作者画像微标） |
| `conversationId`、`inReplyToStatusId` | `string` | v0.2 同作者连续自回复归组 |
| `isRetweet`、`retweetedTweetId`、`quotedTweetId` | `boolean / string` | 转推与引用关系追踪（严格避免数据串号） |
| `isPromoted` | `boolean` | v0.3 信息流广告弱化或折叠 |
| `firstSeenAt`、`lastUpdatedAt` | `number` | v0.2 本地流量变化追踪 |

### 作者实体（`store.users`）
`id`、`screenName`、`name`、`followers`、`following`、`statusesCount`、`createdAt`、`createdAtMs`、`isBlueVerified`、`verifiedType`、`lastUpdatedAt`。

---

## 3. 编写一个新模块

任意界面或功能模块均可通过 `window.XPlus.registerModule(mod)` 挂载：

```js
window.XPlus.registerModule({
  id: 'viral-ratio',
  order: 40, // 渲染顺序（内置模块占用 10、20、30）

  render(ctx) {
    const { article, rec, author, slots, baseColor } = ctx;
    if (!rec?.views || !author?.followers || author.followers <= 0) return;

    const ratio = rec.views / author.followers;
    // 为注入节点标记 data-xplus="<key>"，便于暂停或销毁时自动清理
    let badge = article.querySelector('[data-xplus="viral-ratio"]');
    if (ratio < 5) {
      if (badge) badge.remove();
      return;
    }
    if (!badge && slots.userNameRow) {
      badge = document.createElement('span');
      badge.setAttribute('data-xplus', 'viral-ratio');
      badge.style.marginLeft = '6px';
      badge.style.fontSize = '12px';
      badge.style.color = baseColor;
      slots.userNameRow.appendChild(badge);
    }
    if (badge) badge.textContent = `${ratio.toFixed(1)}x`;
  },

  cleanup(root) {
    root.querySelectorAll('[data-xplus="viral-ratio"]').forEach((el) => el.remove());
  }
});
```

### 订阅被动采集事件（供 v0.2 本地流量监控使用）

```js
window.XPlus.on('tweet:ingested', ({ tweet, prev, isNew, source }) => {
  // 对同帖按最小间隔防抖后，将 { t, v, l, b } 写入 IndexedDB
});
```

---

[GitHub](https://github.com/016/x-plus) · [官网 (dpit.lib00.com)](https://dpit.lib00.com) · [X (@DPIT_HQ)](https://x.com/DPIT_HQ)
