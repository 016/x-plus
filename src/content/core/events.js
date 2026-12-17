(() => {
  'use strict';

  /**
   * Create a lightweight, error-isolated pub/sub event bus for XPlus modules.
   * Reserved events:
   * - 'tweet:ingested' ({ tweet, prev, isNew, source })
   * - 'user:ingested'  ({ user, prev, isNew, source })
   * - 'config:changed' ({ config, prevConfig })
   * - 'render:after'   ({ processedCount })
   */
  function createEventBus() {
    /** @type {Map<string, Set<Function>>} */
    const listeners = new Map();

    function on(eventName, handler) {
      if (!eventName || typeof handler !== 'function') return () => {};
      let set = listeners.get(eventName);
      if (!set) {
        set = new Set();
        listeners.set(eventName, set);
      }
      set.add(handler);
      return () => off(eventName, handler);
    }

    function once(eventName, handler) {
      if (!eventName || typeof handler !== 'function') return () => {};
      const wrapper = (payload) => {
        off(eventName, wrapper);
        handler(payload);
      };
      return on(eventName, wrapper);
    }

    function off(eventName, handler) {
      const set = listeners.get(eventName);
      if (!set) return;
      set.delete(handler);
      if (set.size === 0) listeners.delete(eventName);
    }

    function emit(eventName, payload) {
      const set = listeners.get(eventName);
      if (!set || set.size === 0) return;
      // Snapshot to allow safe unsubscribe during emit
      for (const fn of Array.from(set)) {
        try {
          fn(payload);
        } catch (_) {
          // Isolate listener errors so one faulty module never breaks the kernel
        }
      }
    }

    function listenerCount(eventName) {
      const set = listeners.get(eventName);
      return set ? set.size : 0;
    }

    function clear() {
      listeners.clear();
    }

    return { on, once, off, emit, listenerCount, clear };
  }

  const exported = Object.freeze({ createEventBus });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.events = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
