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
    const loggerMod = deps.logger || ns.logger;
    const storeMod = deps.store || ns.store;
    const trafficDBMod = deps.trafficDB || ns.trafficDB;
    const extractorMod = deps.extractor || ns.extractor;
    const snifferMod = deps.sniffer || ns.sniffer;
    const dom = deps.dom || ns.dom;
    const adaptersMod =
      deps.adapters ||
      ns.adapters ||
      (typeof module !== 'undefined' && module.exports ? require('./adapters.js') : null);
    const adapters = adaptersMod && typeof adaptersMod.createDualAdapters === 'function'
      ? adaptersMod.createDualAdapters(dom)
      : null;

    const events = eventsMod.createEventBus();
    const logger = loggerMod
      ? loggerMod.createLogger({ limit: 200, verbose: false })
      : {
          debug() {},
          info() {},
          warn() {},
          error() {},
          getEntries: () => [],
          formatText: () => '',
          clear() {},
          setVerbose() {},
          isVerbose: () => false,
          size: 0
        };
    const store = storeMod.createStore({ tweetLimit: 3000, userLimit: 1500 });
    const trafficDB = trafficDBMod
      ? trafficDBMod.createTrafficDB({
          logger,
          onHydrated: () => scheduleRender()
        })
      : null;
    const extractor = extractorMod.createExtractor(store, events);
    const sniffer = snifferMod.createSniffer((payload, source) => {
      let hits;
      if (source === 'relay' && typeof extractor.ingestRelaySource === 'function') {
        hits = extractor.ingestRelaySource(payload, { source });
      } else {
        const budget = source === 'redux' ? 120000 : source === 'fiber' ? 6000 : 150000;
        hits = extractor.ingestPayload(payload, { maxBudget: budget, source });
      }
      if (hits && (hits.tweets > 0 || hits.users > 0)) {
        logger.debug('ingest', `${source} payload ingested`, hits);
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
    let lastRelayScanAt = 0;
    let lastFrontendEngine = 'none';
    let lastHref = typeof window !== 'undefined' && window.location ? window.location.href : '';
    let routeTimers = [];
    let routeCleanup = null;

    function scanLiveStores(opts = {}) {
      if (typeof sniffer.scanReduxStore === 'function') {
        sniffer.scanReduxStore(opts);
      }
      if (typeof sniffer.scanRelayStore === 'function') {
        sniffer.scanRelayStore(opts);
      }
    }

    function queryArticles() {
      if (typeof document === 'undefined') {
        return { items: [], classicCount: 0, nextCount: 0, engine: 'none' };
      }
      if (adapters) {
        return adapters.queryAllArticles(document);
      }
      const list = Array.from(document.querySelectorAll('article[data-testid="tweet"]') || []);
      return {
        items: list.map((article) => ({ article, adapter: null })),
        classicCount: list.length,
        nextCount: 0,
        engine: list.length > 0 ? 'classic' : 'none'
      };
    }

    function clearRouteTimers() {
      for (const id of routeTimers) clearTimeout(id);
      routeTimers = [];
    }

    function navigateSpa(targetPath, opts = {}) {
      if (typeof sniffer.navigateSpa === 'function') {
        const res = sniffer.navigateSpa(targetPath, opts);
        logger.debug('route', 'SPA navigate', { targetPath, ok: res.ok, method: res.method });
        return res;
      }
      return { ok: false, method: 'none' };
    }

    function handleRouteChange() {
      if (typeof window === 'undefined' || !window.location) return;
      const nextHref = window.location.href;
      if (nextHref === lastHref) return;
      lastHref = nextHref;
      lastReduxScanAt = 0;
      lastRelayScanAt = 0;
      if (typeof sniffer.resetRouterCache === 'function') {
        sniffer.resetRouterCache();
      }
      logger.debug('route', 'SPA route changed', { path: window.location.pathname });
      clearRouteTimers();
      scanLiveStores({ force: true });
      scheduleRender();
      routeTimers.push(
        setTimeout(() => {
          scanLiveStores({ force: true });
          scheduleRender();
        }, 150),
        setTimeout(() => {
          scanLiveStores({ force: true });
          scheduleRender();
        }, 450)
      );
    }

    function installRouteWatcher() {
      if (routeCleanup || typeof window === 'undefined') return;
      lastHref = window.location ? window.location.href : '';

      const origPush = window.history && typeof window.history.pushState === 'function'
        ? window.history.pushState
        : null;
      const origReplace = window.history && typeof window.history.replaceState === 'function'
        ? window.history.replaceState
        : null;

      if (origPush && !origPush.__xplusWrapped) {
        const wrappedPush = function xplusPushState(...args) {
          const ret = origPush.apply(this, args);
          handleRouteChange();
          return ret;
        };
        wrappedPush.__xplusWrapped = true;
        window.history.pushState = wrappedPush;
      }

      if (origReplace && !origReplace.__xplusWrapped) {
        const wrappedReplace = function xplusReplaceState(...args) {
          const ret = origReplace.apply(this, args);
          handleRouteChange();
          return ret;
        };
        wrappedReplace.__xplusWrapped = true;
        window.history.replaceState = wrappedReplace;
      }

      const onPopState = () => handleRouteChange();
      window.addEventListener('popstate', onPopState);

      routeCleanup = () => {
        window.removeEventListener('popstate', onPopState);
        if (origPush && window.history && window.history.pushState && window.history.pushState.__xplusWrapped) {
          window.history.pushState = origPush;
        }
        if (origReplace && window.history && window.history.replaceState && window.history.replaceState.__xplusWrapped) {
          window.history.replaceState = origReplace;
        }
        clearRouteTimers();
      };
    }

    if (trafficDB) {
      events.on('tweet:ingested', ({ tweet }) => {
        if (config.enabled && config.enableTrafficMonitor && tweet) {
          trafficDB.observeTweet(tweet);
        }
      });
    }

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
        logger.info('config', 'Config synced', { enabled: config.enabled, layout: config.viewsLayout, lang: config.language });
        if (trafficDB && prevConfig.trafficRetentionHours !== config.trafficRetentionHours) {
          trafficDB.prune(config.trafficRetentionHours);
        }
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
        supportsUnlinkedAds: Boolean(mod.supportsUnlinkedAds),
        render: mod.render,
        renderGlobal: typeof mod.renderGlobal === 'function' ? mod.renderGlobal : null,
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

    function resetArticleInjections(article) {
      if (!article || typeof article.querySelectorAll !== 'function') return;
      article.querySelectorAll('[data-xplus]').forEach((el) => {
        if (el.__xplusTimer) clearTimeout(el.__xplusTimer);
        el.remove();
      });
      article.querySelectorAll('[data-xplus-time-hidden="1"]').forEach((el) => {
        el.style.display = '';
        el.removeAttribute('data-xplus-time-hidden');
      });
      article.querySelectorAll('[data-xplus-time-font-zero="1"]').forEach((el) => {
        el.style.fontSize = '';
        el.removeAttribute('data-xplus-time-font-zero');
      });
      article.querySelectorAll('[data-xplus-ad-hidden="1"]').forEach((el) => {
        el.style.display = '';
        el.removeAttribute('data-xplus-ad-hidden');
      });
      article.removeAttribute('data-xplus-ad-expanded');
      article.querySelectorAll('[data-xplus-grok-hidden="1"]').forEach((el) => {
        if (typeof el.style.removeProperty === 'function') el.style.removeProperty('display');
        else el.style.display = '';
        el.removeAttribute('data-xplus-grok-hidden');
      });
      article.querySelectorAll('[data-xplus-bar-tuned="1"]').forEach((el) => {
        el.style.justifyContent = '';
        el.style.columnGap = '';
        el.removeAttribute('data-xplus-bar-tuned');
      });
      article.querySelectorAll('[data-xplus-next-bar-tuned="1"]').forEach((el) => {
        if (typeof el.style.removeProperty === 'function') {
          el.style.removeProperty('display');
          el.style.removeProperty('align-items');
          el.style.removeProperty('justify-content');
          el.style.removeProperty('column-gap');
        } else {
          el.style.display = '';
          el.style.alignItems = '';
          el.style.justifyContent = '';
          el.style.columnGap = '';
        }
        el.removeAttribute('data-xplus-next-bar-tuned');
      });
      article.querySelectorAll('[data-xplus-flex-tuned="1"]').forEach((el) => {
        el.style.flex = '';
        el.removeAttribute('data-xplus-flex-tuned');
      });
      article.querySelectorAll('[data-xplus-next-slot-tuned="1"]').forEach((el) => {
        if (typeof el.style.removeProperty === 'function') {
          el.style.removeProperty('flex');
          el.style.removeProperty('width');
          el.style.removeProperty('min-width');
          el.style.removeProperty('padding-right');
          el.style.removeProperty('display');
          el.style.removeProperty('align-items');
        } else {
          el.style.flex = '';
          el.style.width = '';
          el.style.minWidth = '';
          el.style.paddingRight = '';
          el.style.display = '';
          el.style.alignItems = '';
        }
        el.removeAttribute('data-xplus-next-slot-tuned');
      });
      article.querySelectorAll('[data-xplus-next-btn-tuned="1"]').forEach((el) => {
        if (typeof el.style.removeProperty === 'function') {
          el.style.removeProperty('padding-left');
          el.style.removeProperty('padding-right');
        } else {
          el.style.paddingLeft = '';
          el.style.paddingRight = '';
        }
        el.removeAttribute('data-xplus-next-btn-tuned');
      });
      article.querySelectorAll('[data-xplus-focal-row="1"]').forEach((el) => {
        el.style.flexWrap = '';
        el.style.rowGap = '';
        el.removeAttribute('data-xplus-focal-row');
      });
      article.querySelectorAll('[data-xplus-handle-row="1"]').forEach((el) => {
        el.style.display = '';
        el.style.flexDirection = '';
        el.style.alignItems = '';
        el.style.flexWrap = '';
        el.removeAttribute('data-xplus-handle-row');
      });
      article.querySelectorAll('[data-xplus-delta-row="1"]').forEach((el) => {
        el.style.display = '';
        el.style.alignItems = '';
        el.removeAttribute('data-xplus-delta-row');
      });
      article.querySelectorAll('[data-xplus-count-flex="1"]').forEach((el) => {
        el.style.display = '';
        el.style.alignItems = '';
        el.style.whiteSpace = '';
        el.removeAttribute('data-xplus-count-flex');
      });
      article.querySelectorAll('[data-xplus-overflow-tuned="1"]').forEach((el) => {
        if (typeof el.style.removeProperty === 'function') el.style.removeProperty('overflow');
        else el.style.overflow = '';
        el.removeAttribute('data-xplus-overflow-tuned');
      });
      article
        .querySelectorAll('[data-testid="bookmark"], [data-testid="removeBookmark"], [data-xplus-bm-tuned="1"]')
        .forEach((btn) => {
          if (typeof btn.style.removeProperty === 'function') {
            btn.style.removeProperty('display');
            btn.style.removeProperty('align-items');
            btn.style.removeProperty('width');
            btn.style.removeProperty('min-width');
          } else {
            btn.style.display = '';
            btn.style.alignItems = '';
            btn.style.width = '';
            btn.style.minWidth = '';
          }
          btn.style.marginRight = '';
          btn.removeAttribute('data-xplus-bm-tuned');
        });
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
      document.querySelectorAll('[data-xplus-article-tid]').forEach((el) => {
        el.removeAttribute('data-xplus-article-tid');
      });
      document.querySelectorAll('[data-xplus-time-font-zero="1"]').forEach((el) => {
        el.style.fontSize = '';
        el.removeAttribute('data-xplus-time-font-zero');
      });
      document.querySelectorAll('[data-xplus-focal-row="1"]').forEach((el) => {
        el.style.flexWrap = '';
        el.style.rowGap = '';
        el.removeAttribute('data-xplus-focal-row');
      });
      document.querySelectorAll('[data-xplus-next-bar-tuned="1"]').forEach((el) => {
        if (typeof el.style.removeProperty === 'function') {
          el.style.removeProperty('display');
          el.style.removeProperty('align-items');
          el.style.removeProperty('justify-content');
          el.style.removeProperty('column-gap');
        } else {
          el.style.display = '';
          el.style.alignItems = '';
          el.style.justifyContent = '';
          el.style.columnGap = '';
        }
        el.removeAttribute('data-xplus-next-bar-tuned');
      });
      document.querySelectorAll('[data-xplus-next-slot-tuned="1"]').forEach((el) => {
        if (typeof el.style.removeProperty === 'function') {
          el.style.removeProperty('flex');
          el.style.removeProperty('width');
          el.style.removeProperty('min-width');
          el.style.removeProperty('padding-right');
          el.style.removeProperty('display');
          el.style.removeProperty('align-items');
        } else {
          el.style.flex = '';
          el.style.width = '';
          el.style.minWidth = '';
          el.style.paddingRight = '';
          el.style.display = '';
          el.style.alignItems = '';
        }
        el.removeAttribute('data-xplus-next-slot-tuned');
      });
      document.querySelectorAll('[data-xplus-next-btn-tuned="1"]').forEach((el) => {
        if (typeof el.style.removeProperty === 'function') {
          el.style.removeProperty('padding-left');
          el.style.removeProperty('padding-right');
        } else {
          el.style.paddingLeft = '';
          el.style.paddingRight = '';
        }
        el.removeAttribute('data-xplus-next-btn-tuned');
      });
      document.querySelectorAll('[data-xplus-delta-row="1"]').forEach((el) => {
        el.style.display = '';
        el.style.alignItems = '';
        el.removeAttribute('data-xplus-delta-row');
      });
      document.querySelectorAll('[data-xplus-count-flex="1"]').forEach((el) => {
        el.style.display = '';
        el.style.alignItems = '';
        el.style.whiteSpace = '';
        el.removeAttribute('data-xplus-count-flex');
      });
      document.querySelectorAll('[data-xplus-overflow-tuned="1"]').forEach((el) => {
        if (typeof el.style.removeProperty === 'function') el.style.removeProperty('overflow');
        else el.style.overflow = '';
        el.removeAttribute('data-xplus-overflow-tuned');
      });
      document.querySelectorAll('[data-xplus-grok-global-hidden="1"]').forEach((el) => {
        if (typeof el.style.removeProperty === 'function') el.style.removeProperty('display');
        else el.style.display = '';
        el.removeAttribute('data-xplus-grok-global-hidden');
      });
      document
        .querySelectorAll('[data-testid="bookmark"], [data-testid="removeBookmark"], [data-xplus-bm-tuned="1"]')
        .forEach((btn) => {
          if (typeof btn.style.removeProperty === 'function') {
            btn.style.removeProperty('display');
            btn.style.removeProperty('align-items');
            btn.style.removeProperty('width');
            btn.style.removeProperty('min-width');
          } else {
            btn.style.display = '';
            btn.style.alignItems = '';
            btn.style.width = '';
            btn.style.minWidth = '';
          }
          btn.style.marginRight = '';
          btn.removeAttribute('data-xplus-bm-tuned');
        });
    }

    function renderTimeline() {
      if (typeof document === 'undefined') return 0;

      if (!config.enabled) {
        clearAllInjected();
        return 0;
      }

      const orderedModules = getOrderedModules();
      const globalCtx = { document, config, dom, adapters, i18n: translator };
      for (const mod of orderedModules) {
        if (!mod.renderGlobal) continue;
        try {
          mod.renderGlobal(globalCtx);
        } catch (err) {
          logger.error('module', `${mod.id} renderGlobal failed`, err && err.message ? err.message : String(err));
        }
      }

      const scan = queryArticles();
      if (scan.engine !== 'none' && scan.engine !== lastFrontendEngine) {
        if (lastFrontendEngine !== 'none' && typeof sniffer.resetRouterCache === 'function') {
          sniffer.resetRouterCache();
        }
        lastFrontendEngine = scan.engine;
      }
      if (!scan.items.length) return 0;

      const theme = dom.detectTheme();
      let processedCount = 0;

      for (const { article, adapter } of scan.items) {
        const frontendMode = adapter ? adapter.mode : 'classic';
        const meta = adapter ? adapter.getTweetMeta(article) : dom.getTweetMeta(article);
        const prevArticleTid = article.getAttribute('data-xplus-article-tid');
        const nextArticleTid = `${frontendMode}:${meta ? meta.tweetId : '__ad__'}`;
        if (prevArticleTid && prevArticleTid !== nextArticleTid) {
          resetArticleInjections(article);
        }
        article.setAttribute('data-xplus-article-tid', nextArticleTid);

        if (!meta) {
          const isUnlinkedAd = adapter ? adapter.isAdArticle(article) : dom.isAdArticle(article);
          if (isUnlinkedAd) {
            const adSlots = adapter ? adapter.findActionSlots(article) : dom.findActionSlots(article);
            const adBaseColor = adSlots
              ? (adapter ? adapter.getMutedColor(adSlots.replyBtn) : dom.getMutedColor(adSlots.replyBtn))
              : 'rgb(113, 118, 123)';
            const adCtx = {
              article,
              adapter,
              frontendMode,
              meta: null,
              rec: null,
              author: undefined,
              slots: adSlots,
              baseColor: adBaseColor,
              theme,
              isAd: true,
              isFocalDetail: false,
              config,
              store,
              dom,
              i18n: translator
            };
            for (const mod of orderedModules) {
              if (!mod.supportsUnlinkedAds) continue;
              try {
                mod.render(adCtx);
              } catch (err) {
                logger.error('module', `${mod.id} render failed`, err && err.message ? err.message : String(err));
              }
            }
            processedCount++;
          }
          continue;
        }

        let rec = store.tweets.get(meta.tweetId);
        let author = store.getAuthorForTweet(rec, meta.handle);
        const needsStoreBackfill =
          !rec ||
          rec.views === undefined ||
          rec.bookmarks === undefined ||
          !author ||
          author.followers === undefined;

        if (needsStoreBackfill) {
          const now = Date.now();
          if (frontendMode === 'next') {
            const hooked = typeof sniffer.isRelayHooked === 'function' && sniffer.isRelayHooked();
            if ((!hooked || now - lastRelayScanAt > 3000) && typeof sniffer.scanRelayStore === 'function') {
              lastRelayScanAt = now;
              sniffer.scanRelayStore({ force: true, anchorEl: article });
              rec = store.tweets.get(meta.tweetId);
              author = store.getAuthorForTweet(rec, meta.handle);
            }
          } else {
            if (now - lastReduxScanAt > 3000) {
              lastReduxScanAt = now;
              sniffer.scanReduxStore();
              rec = store.tweets.get(meta.tweetId);
              author = store.getAuthorForTweet(rec, meta.handle);
            }
            if (!rec || rec.views === undefined || rec.bookmarks === undefined || !author || author.followers === undefined) {
              sniffer.scanArticleFiber(article);
              rec = store.tweets.get(meta.tweetId);
              author = store.getAuthorForTweet(rec, meta.handle);
            }
          }
        }

        const slots = adapter ? adapter.findActionSlots(article) : dom.findActionSlots(article);
        if (!slots) continue;

        const baseColor = adapter
          ? adapter.getMutedColor(slots.replyBtn)
          : dom.getMutedColor(slots.replyBtn);
        const isFocalDetail = adapter
          ? adapter.isFocalDetailTweet(article, meta, slots)
          : dom.isFocalDetailTweet(article, meta, slots);
        const focalMeta = isFocalDetail
          ? (adapter
              ? adapter.findFocalMetaRow(article, meta, slots)
              : (typeof dom.findFocalMetaRow === 'function' ? dom.findFocalMetaRow(article, meta, slots) : null))
          : null;
        const isAd = Boolean(
          (rec && rec.isPromoted) ||
          (adapter ? adapter.isAdArticle(article) : dom.isAdArticle(article))
        );

        const ctx = {
          article,
          adapter,
          frontendMode,
          meta,
          rec,
          author,
          slots,
          baseColor,
          theme,
          isAd,
          isFocalDetail,
          focalMeta,
          config,
          store,
          trafficDB,
          dom,
          i18n: translator,
          navigateSpa
        };

        for (const mod of orderedModules) {
          try {
            mod.render(ctx);
          } catch (err) {
            logger.error('module', `${mod.id} render failed`, err && err.message ? err.message : String(err));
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
      const scan = queryArticles();
      return {
        version: constants.VERSION,
        enabled: config.enabled,
        tweetCount: stats.tweetCount,
        userCount: stats.userCount,
        visibleTweets: scan.items.length,
        frontendEngine: scan.engine,
        classicTweets: scan.classicCount,
        nextTweets: scan.nextCount,
        relayHooked: typeof sniffer.isRelayHooked === 'function' ? sniffer.isRelayHooked() : false,
        modules: Array.from(modules.keys())
      };
    }

    function installRpcResponder() {
      if (typeof window === 'undefined') return;
      window.addEventListener('message', async (event) => {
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
            scanLiveStores({ force: true });
            clearAllInjected();
            renderTimeline();
            data = getStatus();
          } else if (msg.type === 'export-report') {
            const fmt = msg.payload && msg.payload.format === 'json' ? 'json' : 'markdown';
            data = {
              format: fmt,
              content: exportReport(fmt),
              status: getStatus()
            };
          } else if (msg.type === 'export-dataset') {
            const fmt = msg.payload && msg.payload.format === 'json' ? 'json' : 'csv';
            data = exportDataset(fmt);
          } else if (msg.type === 'traffic-stats') {
            data = trafficDB
              ? await trafficDB.getStats()
              : { tweetCount: 0, sampleCount: 0, estimatedSize: '0 B' };
          } else if (msg.type === 'traffic-clear') {
            data = trafficDB ? await trafficDB.clear() : { cleared: true };
            clearAllInjected();
            renderTimeline();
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

    function collectVisibleRows(maxRows = 25) {
      if (typeof document === 'undefined') return [];
      const rows = [];
      const scan = queryArticles();
      for (const { article, adapter } of scan.items) {
        if (rows.length >= maxRows) break;
        const meta = adapter ? adapter.getTweetMeta(article) : dom.getTweetMeta(article);
        if (!meta) continue;
        const t = store.tweets.peek(meta.tweetId) || {};
        const u = store.getAuthorForTweet(t, meta.handle) || {};
        const { rate } = dom.calculateEngagement(t);
        rows.push({
          tweetId: meta.tweetId,
          engine: adapter ? adapter.mode : 'classic',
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
      }
      return rows;
    }

    function computeFieldCoverage(rows) {
      const total = rows.length;
      const countPresent = (pred) => rows.reduce((acc, r) => acc + (pred(r) ? 1 : 0), 0);
      return {
        total,
        views: countPresent((r) => r.views !== undefined),
        bookmarks: countPresent((r) => r.bookmarks !== undefined),
        likes: countPresent((r) => r.likes !== undefined),
        quotes: countPresent((r) => r.quotes !== undefined),
        followers: countPresent((r) => r.followers !== undefined),
        source: countPresent((r) => Boolean(r.source)),
        edited: countPresent((r) => typeof r.edited === 'number' && r.edited > 0),
        sensitive: countPresent((r) => r.sensitive === true),
        noteFullText: countPresent((r) => r.hasNoteFullText),
        media: countPresent((r) => r.mediaCount > 0)
      };
    }

    function cell(v) {
      if (v === undefined || v === null || v === '') return '-';
      return String(v).replace(/\|/g, '\\|');
    }

    /**
     * Export a clean, paste-ready diagnostic report in Markdown or JSON.
     * @param {'markdown' | 'json'} [format='markdown']
     * @param {{ maxRows?: number, maxLogs?: number }} [opts]
     */
    function exportReport(format = 'markdown', opts = {}) {
      const status = getStatus();
      const rows = collectVisibleRows(opts.maxRows || 25);
      const coverage = computeFieldCoverage(rows);
      const urlPath = typeof window !== 'undefined' && window.location
        ? `${window.location.pathname}${window.location.search || ''}`
        : '/';
      const theme = dom.detectTheme();
      const recentLogs = logger.getEntries(opts.maxLogs || 30);

      if (format === 'json') {
        return JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            version: status.version,
            urlPath,
            theme,
            status,
            config,
            fieldCoverage: coverage,
            visibleTweets: rows,
            recentLogs
          },
          null,
          2
        );
      }

      const lines = [
        `# XPlus Diagnostic Report (v${status.version})`,
        '',
        `- **Time**: ${new Date().toISOString()}`,
        `- **Page**: \`${urlPath}\` (Theme: \`${theme}\`)`,
        `- **Engine**: \`${status.frontendEngine}\` (classic=\`${status.classicTweets}\`, x-web=\`${status.nextTweets}\`, relayHooked=\`${status.relayHooked}\`)`,
        `- **Status**: enabled=\`${status.enabled}\` · cached=\`${status.tweetCount} tweets / ${status.userCount} users\` · visible=\`${status.visibleTweets}\``,
        `- **Modules**: ${status.modules.map((m) => `\`${m}\``).join(', ') || '-'}`,
        `- **Config**: \`${JSON.stringify(config)}\``,
        '',
        `## Field Coverage (${coverage.total} visible tweets)`,
        '',
        `- views: ${coverage.views}/${coverage.total} | bookmarks: ${coverage.bookmarks}/${coverage.total} | likes: ${coverage.likes}/${coverage.total} | quotes: ${coverage.quotes}/${coverage.total}`,
        `- followers: ${coverage.followers}/${coverage.total} | source: ${coverage.source}/${coverage.total} | noteFullText: ${coverage.noteFullText}/${coverage.total} | media: ${coverage.media}/${coverage.total}`,
        `- edited (>0): ${coverage.edited}/${coverage.total} | sensitive (true): ${coverage.sensitive}/${coverage.total}`,
        '',
        '## Visible Tweets',
        ''
      ];

      if (rows.length === 0) {
        lines.push('_No tweet articles currently matched on screen._');
      } else {
        lines.push('| Tweet ID | Author | Followers | Views | Likes | BM | Quotes | ER% | Source | Edit | Sens | Note | Media |');
        lines.push('| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- | ---: | :---: | :---: | ---: |');
        for (const r of rows) {
          lines.push(
            `| ${cell(r.tweetId)} | ${cell(r.author)} | ${cell(r.followers)} | ${cell(r.views)} | ${cell(r.likes)} | ${cell(r.bookmarks)} | ${cell(r.quotes)} | ${r.erPct !== undefined ? `${r.erPct}%` : '-'} | ${cell(r.source)} | ${cell(r.edited)} | ${r.sensitive ? 'Y' : '-'} | ${r.hasNoteFullText ? 'Y' : '-'} | ${r.mediaCount} |`
          );
        }
      }

      const logText = logger.formatText(opts.maxLogs || 30);
      lines.push('', `## Recent Logs (${recentLogs.length})`, '');
      if (logText) {
        lines.push('```text', logText, '```');
      } else {
        lines.push('_No logs recorded yet._');
      }

      return lines.join('\n');
    }

    async function copyReport(format = 'markdown', opts = {}) {
      const text = exportReport(format, opts);
      let copied = false;
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
          copied = true;
        }
      } catch (_) {
        copied = false;
      }
      if (!copied && typeof document !== 'undefined' && document.body) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          copied = document.execCommand('copy');
          ta.remove();
        } catch (_) {
          copied = false;
        }
      }
      if (typeof console !== 'undefined') {
        console.log(
          copied
            ? `[XPlus] Copied ${format} diagnostic report (${text.length} chars) to clipboard.`
            : `[XPlus] Clipboard unavailable; report returned below:\n\n${text}`
        );
      }
      return text;
    }

    function csvCell(val, neutralizeFormula = false) {
      if (val === undefined || val === null) return '';
      let s = String(val);
      if (neutralizeFormula && /^[=+\-@\t\r]/.test(s)) {
        s = `'${s}`;
      }
      if (/[",\n\r]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    }

    function buildTimestampTag() {
      const d = new Date();
      const p2 = (n) => String(n).padStart(2, '0');
      const p3 = (n) => String(n).padStart(3, '0');
      return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}-${p3(d.getMilliseconds())}`;
    }

    /**
     * Export all cached tweets in the current session as CSV (UTF-8 BOM) or JSON.
     * @param {'csv' | 'json'} [format='csv']
     */
    function exportDataset(format = 'csv') {
      const records = Array.from(store.tweets.values()).sort(
        (a, b) => (b.createdAtMs || b.lastUpdatedAt || 0) - (a.createdAtMs || a.lastUpdatedAt || 0)
      );

      const rows = records.map((t) => {
        const u = t.authorId ? (store.users.peek(t.authorId) || {}) : {};
        const { rate } = dom.calculateEngagement(t);
        const saveRatioPct =
          typeof t.likes === 'number' && t.likes > 0 && typeof t.bookmarks === 'number'
            ? Number(((t.bookmarks / t.likes) * 100).toFixed(1))
            : null;
        const breakoutMult =
          typeof u.followers === 'number' && u.followers > 0 && typeof t.views === 'number'
            ? Number((t.views / u.followers).toFixed(2))
            : null;
        const handle = u.screenName || '';
        const url = handle
          ? `https://x.com/${handle}/status/${t.id}`
          : `https://x.com/i/status/${t.id}`;
        const mediaUrls = Array.isArray(t.media)
          ? t.media.map((m) => m.bestMp4 || m.origUrl).filter(Boolean)
          : [];

        return {
          tweetId: t.id,
          author: handle,
          authorName: u.name || '',
          followers: u.followers ?? null,
          accountCreated: u.createdAtMs ? new Date(u.createdAtMs).toISOString().slice(0, 10) : '',
          createdAt: t.createdAtMs ? new Date(t.createdAtMs).toISOString() : '',
          views: t.views ?? null,
          likes: t.likes ?? null,
          replies: t.replies ?? null,
          retweets: t.retweets ?? null,
          quotes: t.quotes ?? null,
          bookmarks: t.bookmarks ?? null,
          erPct: rate !== null ? Number(rate.toFixed(2)) : null,
          saveRatioPct,
          breakoutMult,
          isPromoted: Boolean(t.isPromoted),
          url,
          text: t.noteFullText || t.fullText || '',
          mediaUrls
        };
      });

      const stamp = buildTimestampTag();
      if (format === 'json') {
        return {
          format: 'json',
          count: rows.length,
          filename: `xplus-tweets-${stamp}.json`,
          mimeType: 'application/json;charset=utf-8',
          content: JSON.stringify(
            {
              exportedAt: new Date().toISOString(),
              version: constants.VERSION,
              count: rows.length,
              tweets: rows
            },
            null,
            2
          )
        };
      }

      const headers = [
        'tweetId',
        'author',
        'authorName',
        'followers',
        'accountCreated',
        'createdAt',
        'views',
        'likes',
        'replies',
        'retweets',
        'quotes',
        'bookmarks',
        'erPct',
        'saveRatioPct',
        'breakoutMult',
        'isPromoted',
        'url',
        'text',
        'mediaUrls'
      ];

      const csvLines = [headers.join(',')];
      for (const r of rows) {
        csvLines.push([
          csvCell(r.tweetId),
          csvCell(r.author),
          csvCell(r.authorName, true),
          csvCell(r.followers),
          csvCell(r.accountCreated),
          csvCell(r.createdAt),
          csvCell(r.views),
          csvCell(r.likes),
          csvCell(r.replies),
          csvCell(r.retweets),
          csvCell(r.quotes),
          csvCell(r.bookmarks),
          csvCell(r.erPct),
          csvCell(r.saveRatioPct),
          csvCell(r.breakoutMult),
          csvCell(r.isPromoted),
          csvCell(r.url),
          csvCell(r.text, true),
          csvCell(r.mediaUrls.join(' | '))
        ].join(','));
      }

      return {
        format: 'csv',
        count: rows.length,
        filename: `xplus-tweets-${stamp}.csv`,
        mimeType: 'text/csv;charset=utf-8',
        content: `\uFEFF${csvLines.join('\r\n')}`
      };
    }

    /**
     * Developer console diagnostic: inspect visible tweets as table, markdown, or json.
     * @param {'table' | 'markdown' | 'json'} [format='table']
     */
    function inspectPage(format = 'table') {
      if (format === 'markdown' || format === 'json') {
        const out = exportReport(format);
        if (typeof console !== 'undefined') console.log(out);
        return out;
      }
      const rows = collectVisibleRows(50);
      if (typeof console !== 'undefined') {
        if (typeof console.table === 'function') console.table(rows);
        console.log('[XPlus] Status:', getStatus(), '| Tip: run XPlus.copyReport() or click Copy in Popup for Markdown.');
      }
      return rows;
    }

    /**
     * Phase 1 (document_start): Immediately hook network before X's first GraphQL call.
     */
    function initEarly() {
      if (started) return;
      started = true;
      logger.info('kernel', `Init early v${constants.VERSION}`);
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
        installRouteWatcher();
        scanLiveStores({ force: true });
        const rendered = renderTimeline();
        logger.info('kernel', 'Booted observer', { modules: Array.from(modules.keys()), rendered });
        if (trafficDB) {
          trafficDB.scheduleMaintenance(() => config.trafficRetentionHours);
        }
        if (typeof MutationObserver === 'function' && document.documentElement) {
          observer = new MutationObserver(() => {
            handleRouteChange();
            scheduleRender();
          });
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
      if (routeCleanup) {
        routeCleanup();
        routeCleanup = null;
      }
      if (typeof sniffer.disconnect === 'function') {
        sniffer.disconnect();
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
      exportReport,
      copyReport,
      exportDataset,
      traffic: {
        stats: async () => {
          const s = trafficDB ? await trafficDB.getStats() : null;
          if (typeof console !== 'undefined') console.log('[XPlus] Traffic stats:', s);
          return s;
        },
        clear: async () => (trafficDB ? trafficDB.clear() : null),
        prune: async (hours) => (trafficDB ? trafficDB.prune(hours || config.trafficRetentionHours) : null),
        getHistory: (tweetId) => (trafficDB ? trafficDB.getRecordSync(tweetId) : null),
        seedDemo: async (tweetId) => {
          if (!trafficDB) return null;
          let targetTweet = tweetId ? store.tweets.peek(tweetId) : null;
          if (!targetTweet && typeof document !== 'undefined') {
            const scan = queryArticles();
            for (const { article: art, adapter } of scan.items) {
              const m = adapter ? adapter.getTweetMeta(art) : dom.getTweetMeta(art);
              if (m && store.tweets.peek(m.tweetId)) {
                targetTweet = store.tweets.peek(m.tweetId);
                break;
              }
            }
          }
          if (!targetTweet) return null;
          const seeded = await trafficDB.seedDemo(targetTweet);
          scheduleRender();
          if (typeof console !== 'undefined') {
            console.log('[XPlus] Seeded demo 3.5h traffic curve for tweet:', targetTweet.id, seeded);
          }
          return seeded;
        }
      },
      logs: {
        get: (limit) => logger.getEntries(limit),
        text: (limit) => logger.formatText(limit),
        print: (limit) => {
          const out = logger.formatText(limit);
          if (typeof console !== 'undefined') console.log(out || '[XPlus] No logs yet.');
          return out;
        },
        clear: () => logger.clear(),
        enableConsole: () => logger.setVerbose(true),
        disableConsole: () => logger.setVerbose(false)
      },
      refresh: () => {
        scanLiveStores({ force: true });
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
    const required = ['constants', 'i18n', 'events', 'logger', 'store', 'trafficDB', 'extractor', 'sniffer', 'dom', 'adapters'];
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
