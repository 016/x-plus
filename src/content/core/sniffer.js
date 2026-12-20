(() => {
  'use strict';

  function isTargetApiUrl(url) {
    if (!url || typeof url !== 'string') return false;
    return (
      url.includes('/graphql/') ||
      url.includes('/i/api/') ||
      url.includes('api.x.com') ||
      url.includes('api.twitter.com') ||
      url.includes('/1.1/') ||
      url.includes('/2/')
    );
  }

  /**
   * Detect a Relay Environment instance (`env.getStore().getSource()`).
   * @param {unknown} candidate
   */
  function isRelayEnv(candidate) {
    if (!candidate || typeof candidate !== 'object') return false;
    try {
      if (typeof candidate.getStore !== 'function') return false;
      const store = candidate.getStore();
      return Boolean(store && typeof store.getSource === 'function');
    } catch (_) {
      return false;
    }
  }

  /**
   * Bounded Fiber walk (< 0.5ms) to locate x-web's Relay Environment without deep global tree traversal.
   * Checks memoizedProps, dependencies.firstContext, and memoizedState along the Fiber return chain.
   * @param {Element[]} [extraRoots]
   */
  function findRelayEnv(extraRoots) {
    if (typeof document === 'undefined') return null;

    const roots = [];
    if (Array.isArray(extraRoots)) {
      for (const r of extraRoots) {
        if (r) roots.push(r);
      }
    }
    if (typeof document.querySelector === 'function') {
      const art = document.querySelector('article');
      if (art) roots.push(art);
      const main = document.querySelector('main');
      if (main) roots.push(main);
    }
    if (document.body) {
      if (document.body.firstElementChild) {
        roots.push(document.body.firstElementChild);
      }
      if (document.body.children && document.body.children.length > 0) {
        const limit = Math.min(6, document.body.children.length);
        for (let i = 0; i < limit; i++) {
          const child = document.body.children[i];
          const tag = child && child.tagName ? child.tagName.toUpperCase() : '';
          if (child && tag !== 'SCRIPT' && tag !== 'STYLE' && tag !== 'NOSCRIPT') {
            roots.push(child);
          }
        }
      }
    }

    const seenRoots = new Set();
    for (const el of roots) {
      if (!el || seenRoots.has(el)) continue;
      seenRoots.add(el);

      let fiberKey = null;
      try {
        fiberKey = Object.keys(el).find(
          (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactContainer$')
        );
      } catch (_) {
        continue;
      }
      if (!fiberKey) continue;

      let f = el[fiberKey];
      if (f && f._internalRoot && f._internalRoot.current) {
        f = f._internalRoot.current;
      }
      let steps = 0;

      while (f && steps < 400) {
        try {
          const p = f.memoizedProps;
          if (p && typeof p === 'object') {
            if (isRelayEnv(p.environment)) return p.environment;
            if (isRelayEnv(p.value)) return p.value;
            if (p.value && typeof p.value === 'object' && isRelayEnv(p.value.environment)) {
              return p.value.environment;
            }
            for (const v of Object.values(p)) {
              if (isRelayEnv(v)) return v;
              if (v && typeof v === 'object' && isRelayEnv(v.environment)) {
                return v.environment;
              }
            }
          }

          let fc = f.dependencies && f.dependencies.firstContext;
          let fcGuard = 0;
          while (fc && fcGuard < 40) {
            if (isRelayEnv(fc.memoizedValue)) return fc.memoizedValue;
            if (
              fc.memoizedValue &&
              typeof fc.memoizedValue === 'object' &&
              isRelayEnv(fc.memoizedValue.environment)
            ) {
              return fc.memoizedValue.environment;
            }
            fc = fc.next;
            fcGuard++;
          }

          let ms = f.memoizedState;
          let g = 0;
          while (ms && g < 40) {
            const mv = ms.memoizedState;
            if (isRelayEnv(mv)) return mv;
            if (mv && typeof mv === 'object') {
              if (isRelayEnv(mv.environment)) return mv.environment;
              if (isRelayEnv(mv.current)) return mv.current;
            }
            ms = ms.next;
            g++;
          }
        } catch (_) {
          // Ignore hostile getters/proxies on host React fibers
        }
        f = f.return;
        steps++;
      }
    }
    return null;
  }

  /**
   * Detect a TanStack Router instance used by x-web (`router.navigate` + `router.matchRoutes`).
   * @param {unknown} candidate
   */
  function isTanStackRouter(candidate) {
    if (!candidate || typeof candidate !== 'object') return false;
    try {
      return (
        typeof candidate.navigate === 'function' &&
        typeof candidate.matchRoutes === 'function'
      );
    } catch (_) {
      return false;
    }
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

  function inspectSpaRouterCandidate(cand) {
    if (!cand || typeof cand !== 'object') return null;
    try {
      if (isTanStackRouter(cand)) return { type: 'tsr', router: cand };
      if (cand.router && isTanStackRouter(cand.router)) return { type: 'tsr', router: cand.router };
      if (isRouterHistory(cand)) return { type: 'classic', router: cand };
      if (cand.history && isRouterHistory(cand.history)) return { type: 'classic', router: cand.history };
      if (cand.navigator && isRouterHistory(cand.navigator)) return { type: 'classic', router: cand.navigator };
      if (cand.router && cand.router.history && isRouterHistory(cand.router.history)) {
        return { type: 'classic', router: cand.router.history };
      }
    } catch (_) {}
    return null;
  }

  /**
   * Inspect a single React Fiber node for either x-web's TanStack Router (prioritizing
   * `dependencies.firstContext`) or Classic's React Router history/navigator.
   * @param {Record<string, any> | null | undefined} fiber
   */
  function extractSpaRouterFromFiber(fiber) {
    if (!fiber || typeof fiber !== 'object') return null;
    try {
      // 1. Prioritize React Context dependencies chain (x-web TanStack Router hits directly here)
      let fc = fiber.dependencies && fiber.dependencies.firstContext;
      let fcGuard = 0;
      while (fc && fcGuard < 40) {
        const hit = inspectSpaRouterCandidate(fc.memoizedValue);
        if (hit) return hit;
        fc = fc.next;
        fcGuard++;
      }

      // 2. Fallback: Provider memoizedProps
      const props = fiber.memoizedProps;
      if (props && typeof props === 'object') {
        for (const k of ['router', 'history', 'navigator', 'value']) {
          const hit = inspectSpaRouterCandidate(props[k]);
          if (hit) return hit;
        }
      }

      // 3. Fallback: Classic class-component stateNode
      const sn = fiber.stateNode;
      if (
        sn &&
        typeof sn === 'object' &&
        !(typeof Element !== 'undefined' && sn instanceof Element)
      ) {
        const fromSn = inspectSpaRouterCandidate(sn);
        if (fromSn) return fromSn;
        if (sn.props) {
          const fromProps = inspectSpaRouterCandidate(sn.props);
          if (fromProps) return fromProps;
        }
        if (sn.context && typeof sn.context === 'object') {
          const fromCtx = inspectSpaRouterCandidate(sn.context);
          if (fromCtx) return fromCtx;
        }
      }
    } catch (_) {
      // Ignore hostile getters/proxies on host React objects
    }
    return null;
  }

  /**
   * Backward-compatible helper returning a Classic React Router history/navigator from a Fiber.
   * @param {Record<string, any> | null | undefined} fiber
   */
  function extractRouterFromFiber(fiber) {
    const hit = extractSpaRouterFromFiber(fiber);
    return hit && hit.type === 'classic' ? hit.router : null;
  }

  function getElementFiber(el) {
    if (!el || typeof el !== 'object') return null;
    try {
      const key = Object.keys(el).find(
        (k) =>
          k.startsWith('__reactFiber$') ||
          k.startsWith('__reactContainer$') ||
          k.startsWith('__reactInternalInstance$')
      );
      if (!key) return null;
      const val = el[key];
      return (val && val._internalRoot && val._internalRoot.current) || val;
    } catch (_) {
      return null;
    }
  }

  function findSpaRouterWalkingUp(el, maxHops = 400) {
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
      const found = extractSpaRouterFromFiber(curr);
      if (found) return found;
      curr = curr.return;
      hops++;
    }
    return null;
  }

  /**
   * Locate either x-web's TanStack Router (`{ type: 'tsr', router }`) or Classic's
   * React Router (`{ type: 'classic', router }`) via bounded Fiber return walk + #react-root BFS.
   * @param {Element | null} [anchorEl]
   */
  function findSpaRouter(anchorEl) {
    const roots = [];
    if (anchorEl && typeof anchorEl === 'object') {
      if (typeof anchorEl.querySelector === 'function') {
        const nativeLink = anchorEl.querySelector('a[href*="/status/"]:not([data-xplus-views])');
        if (nativeLink) roots.push(nativeLink);
      }
      roots.push(anchorEl);
    }
    if (typeof document !== 'undefined') {
      if (typeof document.querySelector === 'function') {
        const art = document.querySelector('article');
        if (art) roots.push(art);
        const main = document.querySelector('main');
        if (main) roots.push(main);
      }
      if (document.body && document.body.firstElementChild) {
        roots.push(document.body.firstElementChild);
      }
    }

    const seen = new Set();
    for (const el of roots) {
      if (!el || seen.has(el)) continue;
      seen.add(el);
      const found = findSpaRouterWalkingUp(el, 400);
      if (found) return found;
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
      const found = extractSpaRouterFromFiber(fiber);
      if (found) return found;
      if (fiber.child) queue.push(fiber.child);
      if (fiber.sibling) queue.push(fiber.sibling);
    }
    return null;
  }

  /**
   * Locate Classic's in-memory React Router history/navigator without touching X's DOM.
   * @param {Element | null} [anchorEl]
   */
  function findReactRouterHistory(anchorEl) {
    const found = findSpaRouter(anchorEl);
    return found && found.type === 'classic' ? found.router : null;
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

    const isValidCached = (entry) => {
      if (!entry || typeof entry !== 'object') return false;
      if (entry.type === 'tsr') return isTanStackRouter(entry.router);
      if (entry.type === 'classic') return isRouterHistory(entry.router);
      return false;
    };

    const wasCached = Boolean(routerRef && isValidCached(routerRef.current));
    let found = wasCached ? routerRef.current : null;
    if (!found) {
      found = findSpaRouter(anchorEl);
      if (found && routerRef) routerRef.current = found;
    }

    const previousPath =
      (found && found.type === 'classic' && getLocationPath(found.router.location)) ||
      winBefore ||
      '/';

    const tryInvokeRouter = (entry) => {
      if (!entry || !entry.router) return null;

      // Channel 1: x-web TanStack Router — verified in-place Analytics modal overlay
      if (entry.type === 'tsr') {
        try {
          const navRes = entry.router.navigate({ to: normalizedTarget });
          if (navRes && typeof navRes.catch === 'function') {
            navRes.catch(() => {
              try {
                if (entry.router.history && typeof entry.router.history.push === 'function') {
                  entry.router.history.push(normalizedTarget);
                }
              } catch (_) {}
            });
          }
          return { ok: true, method: 'tanstack-router' };
        } catch (_) {
          try {
            if (entry.router.history && typeof entry.router.history.push === 'function') {
              entry.router.history.push(normalizedTarget);
              return { ok: true, method: 'tanstack-history' };
            }
          } catch (_) {}
          return null;
        }
      }

      // Channel 2: Classic RNW React Router history.push with previousPath modal state
      if (entry.type === 'classic') {
        const candidate = entry.router;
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
          // Ignore and allow retry/fallback
        }
      }

      return null;
    };

    if (found) {
      const firstTry = tryInvokeRouter(found);
      if (firstTry) return firstTry;
      if (routerRef) routerRef.current = null;
      if (wasCached) {
        const fresh = findSpaRouter(anchorEl);
        if (fresh && fresh.router !== found.router) {
          if (routerRef) routerRef.current = fresh;
          const retryRes = tryInvokeRouter(fresh);
          if (retryRes) return retryRes;
          if (routerRef) routerRef.current = null;
        }
      }
    }

    // Channel 3: Native HTML5 History pushState + synthetic PopStateEvent fallback (no page reload)
    const allowPopstateFallback = !(opts && opts.allowPopstateFallback === false);
    if (
      allowPopstateFallback &&
      typeof window !== 'undefined' &&
      window.history &&
      typeof window.history.pushState === 'function' &&
      typeof window.dispatchEvent === 'function'
    ) {
      try {
        const baseState =
          window.history.state && typeof window.history.state === 'object'
            ? window.history.state
            : {};
        const histState = {
          ...baseState,
          key: Math.random().toString(36).slice(2, 8),
          previousPath,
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
   * Create the zero-extra-request passive sniffer (XHR + fetch + Redux/Relay/Fiber fallback).
   * @param {(payload: unknown, source: 'network' | 'redux' | 'relay' | 'fiber') => void} onPayload
   */
  function createSniffer(onPayload) {
    let installed = false;
    let subscribedStore = null;
    let reduxUnsub = null;
    let reduxSubTimer = null;
    let lastTweetsRef = null;
    let lastUsersRef = null;
    let hookedRelayStore = null;
    let origRelayNotify = null;
    let relayNotifyTimer = null;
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

    function ingestRelaySnapshot(relayStore) {
      if (!relayStore || typeof relayStore.getSource !== 'function') return false;
      try {
        const sourceObj = relayStore.getSource();
        if (!sourceObj || typeof sourceObj.toJSON !== 'function') return false;
        const src = sourceObj.toJSON();
        if (src && typeof src === 'object') {
          onPayload(src, 'relay');
          return true;
        }
      } catch (_) {}
      return false;
    }

    function unhookRelayStore() {
      if (relayNotifyTimer) {
        clearTimeout(relayNotifyTimer);
        relayNotifyTimer = null;
      }
      if (hookedRelayStore && hookedRelayStore.__xplusHooked) {
        try {
          if (origRelayNotify) {
            hookedRelayStore.notify = origRelayNotify;
          }
          delete hookedRelayStore.__xplusHooked;
        } catch (_) {}
      }
      hookedRelayStore = null;
      origRelayNotify = null;
    }

    /**
     * Discover x-web's Relay Store via React Fiber and attach a 150ms-throttled
     * `store.notify` hook for zero-polling real-time sync (SSR + infinite scroll + optimistic writes).
     * @param {{ force?: boolean, anchorEl?: Element | null }} [opts]
     */
    function scanRelayStore(opts = {}) {
      const force = Boolean(opts && opts.force);
      const anchorEl = opts && opts.anchorEl ? opts.anchorEl : null;

      if (hookedRelayStore && !force) {
        return true;
      }

      const env = findRelayEnv(anchorEl ? [anchorEl] : undefined);
      if (!env) {
        if (hookedRelayStore) {
          ingestRelaySnapshot(hookedRelayStore);
          return true;
        }
        return false;
      }

      let relayStore = null;
      try {
        relayStore = env.getStore();
      } catch (_) {
        return Boolean(hookedRelayStore);
      }
      if (!relayStore || typeof relayStore.getSource !== 'function') {
        return Boolean(hookedRelayStore);
      }

      if (hookedRelayStore === relayStore) {
        ingestRelaySnapshot(relayStore);
        return true;
      }

      if (hookedRelayStore) {
        unhookRelayStore();
      }

      hookedRelayStore = relayStore;
      ingestRelaySnapshot(relayStore);

      if (typeof relayStore.notify === 'function' && !relayStore.__xplusHooked) {
        origRelayNotify = relayStore.notify;
        const boundOrig = relayStore.notify.bind(relayStore);
        relayStore.notify = function xplusRelayNotify(...args) {
          const ret = boundOrig(...args);
          if (!relayNotifyTimer) {
            relayNotifyTimer = setTimeout(() => {
              relayNotifyTimer = null;
              if (hookedRelayStore === relayStore) {
                ingestRelaySnapshot(relayStore);
              }
            }, 150);
          }
          return ret;
        };
        relayStore.__xplusHooked = true;
      }
      return true;
    }

    function isRelayHooked() {
      return Boolean(hookedRelayStore);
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
      unhookRelayStore();
      subscribedStore = null;
      lastTweetsRef = null;
      lastUsersRef = null;
      routerRef.current = null;
    }

    function resetRouterCache() {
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
      scanRelayStore,
      isRelayHooked,
      scanArticleFiber,
      navigateSpa,
      resetRouterCache,
      disconnect
    };
  }

  function navigateSpa(targetPath, opts = {}) {
    return runSpaNavigation(targetPath, opts, null);
  }

  const exported = Object.freeze({
    createSniffer,
    isTargetApiUrl,
    isRelayEnv,
    findRelayEnv,
    isTanStackRouter,
    isRouterHistory,
    extractSpaRouterFromFiber,
    extractRouterFromFiber,
    findSpaRouter,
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
