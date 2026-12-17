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
      disconnect
    };
  }

  const exported = Object.freeze({
    createSniffer,
    isTargetApiUrl
  });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.sniffer = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
