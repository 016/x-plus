(() => {
  'use strict';

  const FONT_STACK =
    'TwitterChirp,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
  const SENSITIVE_COLOR = 'rgb(245, 158, 11)';

  function createHeaderMetaModule() {
    return {
      id: 'headerMeta',
      order: 30,

      render(ctx) {
        const { article, meta, rec, baseColor, config, i18n } = ctx;
        const existing = article.querySelector('[data-xplus="header-meta"]');

        if (!meta.timeLink || !rec) {
          if (existing) existing.remove();
          return;
        }

        const items = [];
        if (config.showSource && rec.source) {
          items.push({
            key: `src:${rec.source}`,
            text: rec.source,
            title: rec.source,
            accent: false
          });
        }
        if (config.showFlags) {
          if (typeof rec.editCount === 'number' && rec.editCount > 0) {
            items.push({
              key: `edit:${rec.editCount}`,
              text: `\u270E${rec.editCount}`,
              title: i18n.t('editedTitle', { count: rec.editCount }),
              accent: false
            });
          }
          if (rec.possiblySensitive === true) {
            items.push({
              key: `sens:${i18n.lang}`,
              text: `\u26A0 ${i18n.t('sensitiveLabel')}`,
              title: i18n.t('sensitiveTitle'),
              accent: true
            });
          }
        }

        if (items.length === 0) {
          if (existing) existing.remove();
          return;
        }

        const signature = items.map((item) => item.key).join('|');
        let container = existing;

        if (!container) {
          container = document.createElement('span');
          container.setAttribute('data-xplus', 'header-meta');
          container.style.display = 'inline-flex';
          container.style.alignItems = 'center';
          container.style.gap = '4px';
          container.style.marginLeft = '4px';
          container.style.fontFamily = FONT_STACK;
          container.style.fontSize = '13px';
          container.style.lineHeight = '16px';
          container.style.whiteSpace = 'nowrap';
          container.style.flexShrink = '0';
          meta.timeLink.after(container);
        }

        if (container.style.color !== baseColor) {
          container.style.color = baseColor;
        }

        if (container.getAttribute('data-xplus-sig') !== signature) {
          container.setAttribute('data-xplus-sig', signature);
          while (container.firstChild) container.removeChild(container.firstChild);

          for (const item of items) {
            const sep = document.createElement('span');
            sep.setAttribute('aria-hidden', 'true');
            sep.textContent = '\u00B7';
            container.appendChild(sep);

            const pill = document.createElement('span');
            pill.textContent = item.text;
            pill.setAttribute('title', item.title);
            if (item.accent) {
              pill.style.color = SENSITIVE_COLOR;
              pill.style.fontWeight = '500';
            }
            container.appendChild(pill);
          }
        }
      },

      cleanup(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-xplus="header-meta"]').forEach((el) => el.remove());
      }
    };
  }

  const exported = Object.freeze({ createHeaderMetaModule });

  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  root.__XPlusNS = root.__XPlusNS || {};
  root.__XPlusNS.headerMetaModule = exported;

  if (root.__XPlusNS.kernel) {
    root.__XPlusNS.kernel.registerModule(createHeaderMetaModule());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
