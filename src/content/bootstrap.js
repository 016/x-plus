(() => {
  'use strict';

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  const kernel = root.__XPlusNS && root.__XPlusNS.kernel;
  if (kernel && typeof kernel.boot === 'function') {
    kernel.boot();
  }
})();
