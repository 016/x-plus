(() => {
  'use strict';

  const ns = (typeof globalThis !== 'undefined' ? globalThis : window).__XPlusNS;
  if (!ns || !ns.constants) return;

  const {
    STORAGE_KEY,
    CONFIG_ATTR,
    CONFIG_EVENT,
    RPC_MAGIC,
    DEFAULT_CONFIG,
    sanitizeConfig
  } = ns.constants;

  let latestConfig = sanitizeConfig(DEFAULT_CONFIG);

  function writeConfigToDOM(cfg) {
    latestConfig = sanitizeConfig(cfg);
    const root = document.documentElement;
    if (!root) return false;
    root.setAttribute(CONFIG_ATTR, JSON.stringify(latestConfig));
    window.dispatchEvent(new Event(CONFIG_EVENT));
    return true;
  }

  function publishConfig(cfg) {
    if (writeConfigToDOM(cfg)) return;
    // Fallback if documentElement is not mounted yet at document_start
    const onReady = () => {
      writeConfigToDOM(latestConfig);
    };
    document.addEventListener('DOMContentLoaded', onReady, { once: true });
  }

  // 1. Initial sync from chrome.storage.sync
  chrome.storage.sync.get({ [STORAGE_KEY]: DEFAULT_CONFIG }, (res) => {
    if (chrome.runtime && chrome.runtime.lastError) {
      publishConfig(DEFAULT_CONFIG);
      return;
    }
    publishConfig(res ? res[STORAGE_KEY] : DEFAULT_CONFIG);
  });

  // 2. Live config updates from Popup / other synced devices
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes[STORAGE_KEY]) {
      publishConfig(changes[STORAGE_KEY].newValue);
    }
  });

  // 3. Bidirectional RPC bridge: Popup <-> ISOLATED <-> MAIN (zero extra permissions)
  let rpcSeq = 0;
  const pendingRpc = new Map();

  function callMainWorld(type, payload, timeoutMs = 800) {
    return new Promise((resolve) => {
      const id = `xprpc_${Date.now()}_${++rpcSeq}`;
      const timer = setTimeout(() => {
        pendingRpc.delete(id);
        resolve({ ok: false, error: 'timeout' });
      }, timeoutMs);

      pendingRpc.set(id, (resp) => {
        clearTimeout(timer);
        pendingRpc.delete(id);
        resolve(resp);
      });

      window.postMessage(
        {
          __xplus: RPC_MAGIC,
          dir: 'iso->main',
          id,
          type,
          payload: payload || null
        },
        '*'
      );
    });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.__xplus !== RPC_MAGIC || msg.dir !== 'main->iso') return;

    if (msg.id && pendingRpc.has(msg.id)) {
      const resolver = pendingRpc.get(msg.id);
      resolver({
        ok: Boolean(msg.ok),
        data: msg.data,
        error: msg.error
      });
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.type === 'xplus:get-stats') {
      callMainWorld('get-stats').then(sendResponse);
      return true;
    }
    if (message.type === 'xplus:refresh') {
      callMainWorld('refresh').then(sendResponse);
      return true;
    }
    return false;
  });
})();
