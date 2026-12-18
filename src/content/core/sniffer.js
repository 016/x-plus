(() => {
  'use strict';

  function isTargetApiUrl(url) {
    if (!url || typeof url !== 'string') return false;
    return (
      url.includes('/graphql/') ||
      url.includes('/i/api/') ||
      url.includes('/1.1/') ||
      url.includes('/2/')
    );
  }

  /**
   * Detect a React Router v4/v5 `history` or v6 `navigator` object (excluding native window.history).
   * @param {unknown} candidate
   */
  function isRouterHistory(candidate) {
    if (!candidate || typeof candidate !== 'object') return false;
    if (typeof window !== 'undefined' && candidate === window.history) return false;
    if (typeof candidate.push !== 'function' || typeof candidate.replace !== 'function') {
      return false;
    }
    if (typeof candidate.goBack === 'function') return true;
    const hasLocation = Boolean(candidate.location && typeof candidate.location.pathname === 'string');
    if (
      hasLocation &&
      (typeof candidate.listen === 'function' || typeof candidate.createHref === 'function')
    ) {
      return true;
    }
    if (typeof candidate.go === 'function' && typeof candidate.createHref === 'function') {
      return true;
    }
    return false;
  }

  /**
   * Inspect a single React Fiber node for an attached React Router history/navigator instance.
   * @param {Record<string, any> | null | undefined} fiber
   */
  function extractRouterFromFiber(fiber) {
    if (!fiber || typeof fiber !== 'object') return null;
    try {
      const props = fiber.memoizedProps;
      if (props && typeof props === 'object') {
        if (isRouterHistory(props.history)) return props.history;
        if (isRouterHistory(props.navigator)) return props.navigator;
        if (props.router && isRouterHistory(props.router.history)) return props.router.history;
        if (isRouterHistory(props.router)) return props.router;
        const val = props.value;
        if (val && typeof val === 'object') {
          if (isRouterHistory(val)) return val;
          if (isRouterHistory(val.history)) return val.history;
          if (isRouterHistory(val.navigator)) return val.navigator;
          if (val.router && isRouterHistory(val.router.history)) return val.router.history;
        }
      }
      const sn = fiber.stateNode;
      if (
        sn &&
        typeof sn === 'object' &&
        !(typeof Element !== 'undefined' && sn instanceof Element)
      ) {
        if (isRouterHistory(sn.history)) return sn.history;
        if (sn.props && isRouterHistory(sn.props.history)) return sn.props.history;
        if (sn.context && typeof sn.context === 'object') {
          if (isRouterHistory(sn.context.history)) return sn.context.history;
          if (sn.context.router && isRouterHistory(sn.context.router.history)) {
            return sn.context.router.history;
          }
        }
      }
    } catch (_) {
      // Ignore hostile getters/proxies on host React objects
    }
    return null;
  }

  function getElementFiber(el) {
    if (!el || typeof el !== 'object') return null;
    try {
      const key = Object.keys(el).find(
        (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
      );
      return key ? el[key] : null;
    } catch (_) {
      return null;
    }
  }

  function findRouterWalkingUp(el, maxHops = 300) {
    if (!el || typeof el !== 'object') return null;
    let startFiber = null;
    let domNode = el;
    for (let i = 0; i < 6 && domNode && !startFiber; i++) {
      startFiber = getElementFiber(domNode);
      domNode = domNode.parentElement || null;
    }
    if (!startFiber) return null;

    let curr = startFiber;
    let hops = 0;
    while (curr && hops < maxHops) {
      const found = extractRouterFromFiber(curr);
      if (found) return found;
      curr = curr.return;
      hops++;
    }
    return null;
  }

  /**
   * Locate X's in-memory React Router history/navigator without touching X's DOM.
   * Pass 1 walks up from a React-managed anchor (e.g. tweet article / native Link);
   * Pass 2 falls back to bounded BFS from #react-root.
   * @param {Element | null} [anchorEl]
   */
  function findReactRouterHistory(anchorEl) {
    if (anchorEl && typeof anchorEl === 'object') {
      if (typeof anchorEl.querySelector === 'function') {
        const nativeLink = anchorEl.querySelector('a[href*="/status/"]:not([data-xplus-views])');
        if (nativeLink) {
          const fromLink = findRouterWalkingUp(nativeLink);
          if (fromLink) return fromLink;
        }
      }
      const fromAnchor = findRouterWalkingUp(anchorEl);
      if (fromAnchor) return fromAnchor;
    }

    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') {
      return null;
    }
    const rootEl = document.getElementById('react-root');
    if (!rootEl) return null;

    const key = Object.keys(rootEl).find(
      (k) => k.startsWith('__reactContainer$') || k.startsWith('_reactRootContainer')
    );
    if (!key) return null;

    const container = rootEl[key];
    const startFiber =
      (container && container._internalRoot && container._internalRoot.current) || container;
    if (!startFiber || typeof startFiber !== 'object') return null;

    const queue = [startFiber];
    let head = 0;
    let steps = 0;
    while (head < queue.length && steps < 1500) {
      const fiber = queue[head++];
      if (!fiber) continue;
      steps++;
      const found = extractRouterFromFiber(fiber);
      if (found) return found;
      if (fiber.child) queue.push(fiber.child);
      if (fiber.sibling) queue.push(fiber.sibling);
    }
    return null;
  }

  function getLocationPath(loc) {
    if (!loc || typeof loc.pathname !== 'string') return '';
    return `${loc.pathname}${loc.search || ''}${loc.hash || ''}`;
  }

  function getCurrentWindowPath() {
    if (typeof window === 'undefined' || !window.location) return '';
    return getLocationPath(window.location);
  }

  function normalizeSameOriginPath(rawTarget) {
    if (typeof rawTarget !== 'string') return '';
    const trimmed = rawTarget.trim();
    if (!trimmed) return '';
    try {
      const origin =
        typeof window !== 'undefined' && window.location && window.location.origin
          ? window.location.origin
          : 'https://x.com';
      const u = new URL(trimmed, origin);
      if (u.origin !== origin) return '';
      return `${u.pathname}${u.search}${u.hash}`;
    } catch (_) {
      return trimmed.startsWith('/') ? trimmed : '';
    }
  }

  function runSpaNavigation(targetPath, opts = {}, routerRef) {
    const normalizedTarget = normalizeSameOriginPath(targetPath);
    if (!normalizedTarget) return { ok: false, method: 'none' };

    const anchorEl = opts && opts.anchorEl ? opts.anchorEl : null;
    const winBefore = getCurrentWindowPath();
    if (winBefore && winBefore === normalizedTarget) {
      return { ok: true, method: 'noop' };
    }

    // Strategy 1 (Primary): Call X's React Router history.push with previousPath state
    // so X keeps the timeline mounted underneath and opens the native modal overlay in-place.
    let wasCached = Boolean(routerRef && isRouterHistory(routerRef.current));
    let router = wasCached ? routerRef.current : null;
    if (!router) {
      router = findReactRouterHistory(anchorEl);
      if (router && routerRef) routerRef.current = router;
    }

    const previousPath = (router && getLocationPath(router.location)) || winBefore || '/';

    const tryRouterPush = (candidate) => {
      if (!candidate) return null;
      const routerBefore = getLocationPath(candidate.location);
      if (routerBefore === normalizedTarget) {
        return { ok: true, method: 'noop' };
      }
      try {
        candidate.push(normalizedTarget, { previousPath });
        const winAfter = getCurrentWindowPath();
        const routerAfter = getLocationPath(candidate.location);
        const movedWindow = Boolean(
          winAfter && (winAfter === normalizedTarget || (winBefore && winAfter !== winBefore))
        );
        const movedRouter = Boolean(
          routerAfter &&
            (routerAfter === normalizedTarget || (routerBefore && routerAfter !== routerBefore))
        );
        if (movedWindow || movedRouter) {
          return { ok: true, method: 'react-router' };
        }
      } catch (_) {
        // Ignore and allow fallback
      }
      return null;
    };

    if (router) {
      const firstTry = tryRouterPush(router);
      if (firstTry) return firstTry;
      if (routerRef) routerRef.current = null;
      if (wasCached) {
        const freshRouter = findReactRouterHistory(anchorEl);
        if (freshRouter && freshRouter !== router) {
          if (routerRef) routerRef.current = freshRouter;
          const retryRes = tryRouterPush(freshRouter);
          if (retryRes) return retryRes;
          if (routerRef) routerRef.current = null;
        }
      }
    }

    // Strategy 2 (Fallback): HTML5 pushState + synthetic popstate so history's window listener updates Router
    if (
      typeof window !== 'undefined' &&
      window.history &&
      typeof window.history.pushState === 'function' &&
      typeof window.dispatchEvent === 'function'
    ) {
      try {
        const histState = {
          key: Math.random().toString(36).slice(2, 8),
          state: { previousPath }
        };
        window.history.pushState(histState, '', normalizedTarget);
        const popEvent =
          typeof PopStateEvent === 'function'
            ? new PopStateEvent('popstate', { state: histState })
            : new Event('popstate');
        window.dispatchEvent(popEvent);
        return { ok: true, method: 'popstate-fallback' };
      } catch (_) {
        // Fall through to browser native navigation
      }
    }

    return { ok: false, method: 'none' };
  }

  /**
   * Create the zero-extra-request passive sniffer (XHR + fetch + Redux/Fiber fallback).
   * @param {(payload: unknown, source: 'network' | 'redux' | 'fiber') => void} onPayload
   */
  function createSniffer(onPayload) {
    let installed = false;
    let subscribedStore = null;
    let reduxUnsub = null;
    let reduxSubTimer = null;
    let lastTweetsRef = null;
    let lastUsersRef = null;
    const routerRef = { current: null };

    function resolveUrlString(url) {
      if (typeof url === 'string') return url;
      if (url && typeof url.href === 'string') return url.href;
      return String(url || '');
    }

    function installNetworkSniffer() {
      if (installed || typeof window === 'undefined') return;
      installed = true;

      if (typeof window.XMLHttpRequest === 'function') {
        const origOpen = window.XMLHttpRequest.prototype.open;
        const origSend = window.XMLHttpRequest.prototype.send;

        window.XMLHttpRequest.prototype.open = function xplusOpen(method, url, ...rest) {
          this.__xplusUrl = resolveUrlString(url);
          return origOpen.call(this, method, url, ...rest);
        };

        window.XMLHttpRequest.prototype.send = function xplusSend(...args) {
          if (isTargetApiUrl(this.__xplusUrl)) {
            let handled = false;
            const handleXhrResponse = () => {
              if (handled) return;
              if (this.readyState !== 4) return;
              if (typeof this.status === 'number' && this.status !== 0 && (this.status < 200 || this.status >= 300)) {
                return;
              }
              handled = true;
              try {
                if (this.responseType === 'json' && this.response) {
                  onPayload(this.response, 'network');
                } else if (!this.responseType || this.responseType === 'text') {
                  const txt = this.responseText;
                  if (txt && (txt.charCodeAt(0) === 123 || txt.charCodeAt(0) === 91)) {
                    onPayload(JSON.parse(txt), 'network');
                  }
                }
              } catch (_) {
                // Ignore non-JSON or aborted responses
              }
            };
            this.addEventListener('load', handleXhrResponse);
            this.addEventListener('readystatechange', handleXhrResponse);
          }
          return origSend.apply(this, args);
        };
      }

      const origFetch = window.fetch;
      if (typeof origFetch === 'function') {
        window.fetch = async function xplusFetch(...args) {
          const res = await origFetch.apply(this, args);
          try {
            const input = args[0];
            const url = typeof input === 'string'
              ? input
              : (input && (input.url || input.href)) || '';
            if (isTargetApiUrl(url)) {
              res
                .clone()
                .json()
                .then((data) => {
                  if (data) onPayload(data, 'network');
                })
                .catch(() => {});
            }
          } catch (_) {
            // Never affect host fetch return value
          }
          return res;
        };
      }
    }

    function ingestReduxState(reduxStore, force = false) {
      if (!reduxStore || typeof reduxStore.getState !== 'function') return;
      try {
        const state = reduxStore.getState();
        if (state && state.entities && typeof state.entities === 'object') {
          const tweetsEnt = state.entities.tweets && state.entities.tweets.entities;
          const usersEnt = state.entities.users && state.entities.users.entities;
          if (tweetsEnt || usersEnt) {
            const tweetsChanged = force || tweetsEnt !== lastTweetsRef;
            const usersChanged = force || usersEnt !== lastUsersRef;
            if (!tweetsChanged && !usersChanged) return;
            lastTweetsRef = tweetsEnt || null;
            lastUsersRef = usersEnt || null;
            const targeted = {};
            if (tweetsChanged && tweetsEnt) targeted.tweets = tweetsEnt;
            if (usersChanged && usersEnt) targeted.users = usersEnt;
            onPayload(targeted, 'redux');
            return;
          }
        }
        if (force) {
          onPayload(state, 'redux');
        }
      } catch (_) {}
    }

    function attachReduxSubscription(reduxStore) {
      if (!reduxStore || subscribedStore === reduxStore || typeof reduxStore.subscribe !== 'function') {
        return;
      }
      if (reduxUnsub) {
        try { reduxUnsub(); } catch (_) {}
        reduxUnsub = null;
      }
      subscribedStore = reduxStore;
      try {
        reduxUnsub = reduxStore.subscribe(() => {
          if (reduxSubTimer) return;
          reduxSubTimer = setTimeout(() => {
            reduxSubTimer = null;
            ingestReduxState(reduxStore, false);
          }, 180);
        });
      } catch (_) {
        reduxUnsub = null;
      }
    }

    /**
     * Fallback 1: Read X's in-memory Redux store from #react-root (handles SSR / pre-loaded cards)
     * and attach a lightweight ref-diffed live subscription for SPA detail & reply updates.
     * @param {{ force?: boolean }} [opts]
     */
    function scanReduxStore(opts = {}) {
      const force = Boolean(opts && opts.force);
      if (subscribedStore) {
        ingestReduxState(subscribedStore, force);
        return;
      }
      if (typeof document === 'undefined') return;
      const rootEl = document.getElementById('react-root');
      if (!rootEl) return;

      const key = Object.keys(rootEl).find(
        (k) => k.startsWith('__reactContainer$') || k.startsWith('_reactRootContainer')
      );
      if (!key) return;

      const container = rootEl[key];
      const startFiber = (container && container._internalRoot && container._internalRoot.current) || container;
      if (!startFiber || typeof startFiber !== 'object') return;

      const queue = [startFiber];
      let steps = 0;
      while (queue.length > 0 && steps < 400) {
        const fiber = queue.shift();
        if (!fiber) continue;
        steps++;
        const reduxStore =
          (fiber.memoizedProps && fiber.memoizedProps.store) ||
          (fiber.stateNode && fiber.stateNode.store);
        if (reduxStore && typeof reduxStore.getState === 'function') {
          ingestReduxState(reduxStore, true);
          attachReduxSubscription(reduxStore);
          return;
        }
        if (fiber.child) queue.push(fiber.child);
        if (fiber.sibling) queue.push(fiber.sibling);
      }
    }

    function disconnect() {
      if (reduxSubTimer) {
        clearTimeout(reduxSubTimer);
        reduxSubTimer = null;
      }
      if (reduxUnsub) {
        try { reduxUnsub(); } catch (_) {}
        reduxUnsub = null;
      }
      subscribedStore = null;
      lastTweetsRef = null;
      lastUsersRef = null;
      routerRef.current = null;
    }

    function navigateSpa(targetPath, opts = {}) {
      return runSpaNavigation(targetPath, opts, routerRef);
    }

    /**
     * Fallback 2: Walk up an article's React Fiber tree to recover props for already-mounted cards.
     * @param {Element} article
     */
    function scanArticleFiber(article) {
      if (!article) return;
      const fiberKey = Object.keys(article).find((k) => k.startsWith('__reactFiber$'));
      if (!fiberKey) return;

      let curr = article[fiberKey];
      let depth = 0;
      while (curr && depth < 55) {
        if (curr.memoizedProps) {
          onPayload(curr.memoizedProps, 'fiber');
        }
        if (
          typeof Element !== 'undefined' &&
          curr.stateNode instanceof Element &&
          curr.stateNode.getAttribute('data-testid') === 'primaryColumn'
        ) {
          break;
        }
        curr = curr.return;
        depth++;
      }
    }

    return {
      installNetworkSniffer,
      scanReduxStore,
      scanArticleFiber,
      navigateSpa,
      disconnect
    };
  }

  function navigateSpa(targetPath, opts = {}) {
    return runSpaNavigation(targetPath, opts, null);
  }

  const exported = Object.freeze({
    createSniffer,
    isTargetApiUrl,
    isRouterHistory,
    extractRouterFromFiber,
    findReactRouterHistory,
    navigateSpa
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.sniffer = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
