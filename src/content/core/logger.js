(() => {
  'use strict';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function pad3(n) {
    return String(n).padStart(3, '0');
  }

  function formatClock(ms) {
    const d = new Date(ms);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${pad3(d.getMilliseconds())}`;
  }

  function summarizeData(data) {
    if (data === undefined || data === null) return '';
    if (typeof data === 'string') return data;
    try {
      const s = JSON.stringify(data);
      return s.length > 240 ? `${s.slice(0, 237)}...` : s;
    } catch (_) {
      return String(data);
    }
  }

  /**
   * Create a bounded ring-buffer logger that stays silent in console by default
   * while capturing structured diagnostics and caught module errors.
   * @param {{ limit?: number, verbose?: boolean }} [opts]
   */
  function createLogger(opts = {}) {
    const maxEntries = Math.max(10, Number(opts.limit) || 200);
    let verbose = Boolean(opts.verbose);
    const buffer = [];

    function record(level, tag, msg, data, nowMs = Date.now()) {
      const entry = {
        ts: nowMs,
        time: formatClock(nowMs),
        level,
        tag: String(tag || 'core'),
        msg: String(msg || ''),
        data: data !== undefined ? data : undefined
      };
      buffer.push(entry);
      if (buffer.length > maxEntries) {
        buffer.shift();
      }
      if (verbose && typeof console !== 'undefined') {
        const fn =
          level === 'error'
            ? console.error
            : level === 'warn'
              ? console.warn
              : console.log;
        if (typeof fn === 'function') {
          if (data !== undefined) {
            fn(`[XPlus][${entry.tag}] ${entry.msg}`, data);
          } else {
            fn(`[XPlus][${entry.tag}] ${entry.msg}`);
          }
        }
      }
      return entry;
    }

    function getEntries(limit) {
      if (typeof limit === 'number' && limit > 0 && limit < buffer.length) {
        return buffer.slice(buffer.length - limit);
      }
      return buffer.slice();
    }

    function formatText(limit) {
      return getEntries(limit)
        .map((e) => {
          const tail = e.data !== undefined ? ` ${summarizeData(e.data)}` : '';
          return `[${e.time}] [${e.level.toUpperCase()}] [${e.tag}] ${e.msg}${tail}`;
        })
        .join('\n');
    }

    return {
      debug: (tag, msg, data) => record('debug', tag, msg, data),
      info: (tag, msg, data) => record('info', tag, msg, data),
      warn: (tag, msg, data) => record('warn', tag, msg, data),
      error: (tag, msg, data) => record('error', tag, msg, data),
      getEntries,
      formatText,
      clear: () => {
        buffer.length = 0;
      },
      setVerbose: (flag) => {
        verbose = Boolean(flag);
      },
      isVerbose: () => verbose,
      get size() {
        return buffer.length;
      },
      get limit() {
        return maxEntries;
      }
    };
  }

  const exported = Object.freeze({ createLogger });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.logger = exported;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
