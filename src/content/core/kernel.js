(() => {
  'use strict';

  const ns = (typeof globalThis !== 'undefined' ? globalThis : window).__XPlusNS || {};

  /**
   * Create the XPlus micro-kernel: manages config, module registry, rendering lifecycle,
   * cross-world RPC, and the public window.XPlus developer API.
   */
  function createKernel(deps) {
    const constants = deps.constants || ns.constants;
    const i18nMod = deps.i18n || ns.i18n;
    const eventsMod = deps.events || ns.events;
    const storeMod = deps.store || ns.store;
    const extractorMod = deps.extractor || ns.extractor;
    const snifferMod = deps.sniffer || ns.sniffer;
    const dom = deps.dom || ns.dom;

    const events = eventsMod.createEventBus();
    const store = storeMod.createStore({ tweetLimit: 3000, userLimit: 1500 });
    const extractor = extractorMod.createExtractor(store, events);
    const sniffer = snifferMod.createSniffer((payload, source) => {
      const budget = source === 'redux' ? 90000 : source === 'fiber' ? 3500 : 45000;
      const hits = extractor.ingestPayload(payload, { maxBudget: budget, source });
      if (hits.tweets > 0 || hits.users > 0) {
        scheduleRender();
      }
    });

    /** @type {Map<string, { id: string, order: number, render: Function, cleanup?: Function }>} */
    const modules = new Map();
    let config = constants.sanitizeConfig(constants.DEFAULT_CONFIG);
    let translator = i18nMod.createTranslator(config.language);
    let rafPending = false;
    let observer = null;
    let started = false;
    let booted = false;
    let lastReduxScanAt = 0;

    function syncConfigFromDOM() {
      if (typeof document === 'undefined' || !document.documentElement) return false;
      const raw = document.documentElement.getAttribute(constants.CONFIG_ATTR);
      if (!raw) return false;
      try {
        const parsed = JSON.parse(raw);
        const next = constants.sanitizeConfig(parsed);
        const prevConfig = config;
        config = next;
        translator = i18nMod.createTranslator(config.language);
        events.emit('config:changed', { config, prevConfig });
        return true;
      } catch (_) {
        return false;
      }
    }

    function registerModule(mod) {
      if (!mod || !mod.id || typeof mod.render !== 'function') return false;
      modules.set(String(mod.id), {
        id: String(mod.id),
        order: typeof mod.order === 'number' ? mod.order : 100,
        render: mod.render,
        cleanup: typeof mod.cleanup === 'function' ? mod.cleanup : null
      });
      if (booted) scheduleRender();
      return true;
    }

    function unregisterModule(id) {
      const mod = modules.get(String(id));
      if (!mod) return false;
      modules.delete(String(id));
      if (mod.cleanup && typeof document !== 'undefined') {
        try {
          mod.cleanup(document);
        } catch (_) {}
      }
      if (booted) scheduleRender();
      return true;
    }

    function getOrderedModules() {
      return Array.from(modules.values()).sort((a, b) => a.order - b.order);
    }

    function clearAllInjected() {
      if (typeof document === 'undefined') return;
      for (const mod of modules.values()) {
        if (mod.cleanup) {
          try {
            mod.cleanup(document);
          } catch (_) {}
        }
      }
      document.querySelectorAll('[data-xplus]').forEach((el) => el.remove());
      document
        .querySelectorAll('[data-testid="bookmark"], [data-testid="removeBookmark"]')
        .forEach((btn) => {
          btn.style.marginRight = '';
        });
    }

    function renderTimeline() {
      if (typeof document === 'undefined') return 0;

      if (!config.enabled) {
        clearAllInjected();
        return 0;
      }

      const articles = document.querySelectorAll('article[data-testid="tweet"]');
      if (!articles.length) return 0;

      const theme = dom.detectTheme();
      const orderedModules = getOrderedModules();
      let processedCount = 0;

      for (const article of articles) {
        const meta = dom.getTweetMeta(article);
        if (!meta) continue;

        let rec = store.tweets.get(meta.tweetId);
        if (!rec || rec.views === undefined || rec.bookmarks === undefined) {
          const now = Date.now();
          if (now - lastReduxScanAt > 3000) {
            lastReduxScanAt = now;
            sniffer.scanReduxStore();
            rec = store.tweets.get(meta.tweetId);
          }
        }
        if (!rec || rec.views === undefined || rec.bookmarks === undefined) {
          sniffer.scanArticleFiber(article);
          rec = store.tweets.get(meta.tweetId);
        }

        const slots = dom.findActionSlots(article);
        if (!slots) continue;

        const baseColor = dom.getMutedColor(slots.replyBtn);
        const isFocalDetail = dom.isFocalDetailTweet(article, meta, slots);
        const author = rec ? store.getAuthorForTweet(rec) : undefined;

        const ctx = {
          article,
          meta,
          rec,
          author,
          slots,
          baseColor,
          theme,
          isFocalDetail,
          config,
          store,
          dom,
          i18n: translator
        };

        for (const mod of orderedModules) {
          try {
            mod.render(ctx);
          } catch (_) {
            // Isolate individual module errors
          }
        }
        processedCount++;
      }

      events.emit('render:after', { processedCount });
      return processedCount;
    }

    function scheduleRender() {
      if (rafPending || typeof window === 'undefined') return;
      rafPending = true;
      window.requestAnimationFrame(() => {
        rafPending = false;
        renderTimeline();
      });
    }

    function getStatus() {
      const stats = store.getStats();
      const visibleTweets = typeof document !== 'undefined'
        ? document.querySelectorAll('article[data-testid="tweet"]').length
        : 0;
      return {
        version: constants.VERSION,
        enabled: config.enabled,
        tweetCount: stats.tweetCount,
        userCount: stats.userCount,
        visibleTweets,
        modules: Array.from(modules.keys())
      };
    }

    function installRpcResponder() {
      if (typeof window === 'undefined') return;
      window.addEventListener('message', (event) => {
        if (event.source !== window) return;
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.__xplus !== constants.RPC_MAGIC || msg.dir !== 'iso->main') return;

        let ok = true;
        let data = null;
        let error = null;

        try {
          if (msg.type === 'get-stats') {
            data = getStatus();
          } else if (msg.type === 'refresh') {
            sniffer.scanReduxStore();
            clearAllInjected();
            renderTimeline();
            data = getStatus();
          } else {
            ok = false;
            error = 'unknown_rpc_type';
          }
        } catch (err) {
          ok = false;
          error = err && err.message ? err.message : 'rpc_error';
        }

        window.postMessage(
          {
            __xplus: constants.RPC_MAGIC,
            dir: 'main->iso',
            id: msg.id,
            ok,
            data,
            error
          },
          '*'
        );
      });
    }

    /**
     * Developer console diagnostic: inspect all currently visible tweets and captured hidden fields.
     */
    function inspectPage() {
      if (typeof document === 'undefined') return [];
      const rows = [];
      document.querySelectorAll('article[data-testid="tweet"]').forEach((article) => {
        const meta = dom.getTweetMeta(article);
        if (!meta) return;
        const t = store.tweets.peek(meta.tweetId) || {};
        const u = t.authorId ? (store.users.peek(t.authorId) || {}) : {};
        const { rate } = dom.calculateEngagement(t);
        rows.push({
          tweetId: meta.tweetId,
          author: `@${meta.handle}`,
          followers: u.followers,
          views: t.views,
          likes: t.likes,
          replies: t.replies,
          retweets: t.retweets,
          quotes: t.quotes,
          bookmarks: t.bookmarks,
          erPct: rate !== null ? Number(rate.toFixed(2)) : undefined,
          source: t.source,
          edited: t.editCount,
          sensitive: t.possiblySensitive,
          hasNoteFullText: Boolean(t.noteFullText),
          mediaCount: t.media ? t.media.length : 0,
          promoted: Boolean(t.isPromoted)
        });
      });
      if (typeof console !== 'undefined') {
        if (typeof console.table === 'function') console.table(rows);
        console.log('[XPlus] Status:', getStatus(), 'Store:', store);
      }
      return rows;
    }

    /**
     * Phase 1 (document_start): Immediately hook network before X's first GraphQL call.
     */
    function initEarly() {
      if (started) return;
      started = true;
      sniffer.installNetworkSniffer();
      installRpcResponder();
      syncConfigFromDOM();

      if (typeof window !== 'undefined') {
        window.addEventListener(constants.CONFIG_EVENT, () => {
          syncConfigFromDOM();
          clearAllInjected();
          renderTimeline();
        });
      }
    }

    /**
     * Phase 2 (DOM ready): Scan Redux fallback, attach MutationObserver, render modules.
     */
    function boot() {
      initEarly();
      if (booted || typeof document === 'undefined') return;
      booted = true;

      const mountObserver = () => {
        syncConfigFromDOM();
        sniffer.scanReduxStore();
        renderTimeline();
        if (typeof MutationObserver === 'function' && document.documentElement) {
          observer = new MutationObserver(() => scheduleRender());
          observer.observe(document.documentElement, { childList: true, subtree: true });
        }
      };

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mountObserver, { once: true });
      } else {
        mountObserver();
      }
    }

    function destroy() {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      clearAllInjected();
      events.clear();
      booted = false;
    }

    const publicApi = {
      version: constants.VERSION,
      store,
      events,
      dom,
      on: events.on,
      once: events.once,
      off: events.off,
      registerModule,
      unregisterModule,
      getModules: () => Array.from(modules.keys()),
      getConfig: () => ({ ...config }),
      getStatus,
      inspectPage,
      refresh: () => {
        sniffer.scanReduxStore();
        clearAllInjected();
        return renderTimeline();
      },
      destroy
    };

    return {
      initEarly,
      boot,
      renderTimeline,
      scheduleRender,
      clearAllInjected,
      registerModule,
      unregisterModule,
      publicApi
    };
  }

  const exported = Object.freeze({ createKernel });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.kernelFactory = exported;

  // Create singleton kernel immediately in browser MAIN world so sniffer hooks at document_start
  if (typeof window !== 'undefined' && !window.XPlus) {
    const required = ['constants', 'i18n', 'events', 'store', 'extractor', 'sniffer', 'dom'];
    const missing = required.filter((k) => !root.__XPlusNS[k]);
    if (missing.length === 0) {
      const kernel = createKernel(root.__XPlusNS);
      kernel.initEarly();
      root.__XPlusNS.kernel = kernel;
      window.XPlus = kernel.publicApi;
    } else if (typeof console !== 'undefined' && typeof console.warn === 'function') {
      console.warn('[XPlus] Kernel boot skipped, missing modules:', missing.join(', '));
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
