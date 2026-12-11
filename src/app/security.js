/**
 * OpvangRadar NL — Safe DOM & URL Security Helpers
 * Strictly avoids innerHTML, inline style attributes, and inline event handlers
 * to enforce XSS safety and strict CSP (`script-src 'self'; style-src 'self'`).
 */

import { sanitizeHttpsUrl } from '../repositories/articleRepository.js';

export { sanitizeHttpsUrl };

/**
 * Creates a DOM text node. Always treats input as plain text.
 *
 * @param {unknown} value
 * @param {Document} [doc]
 * @returns {Text}
 */
export function text(value, doc = globalThis.document) {
  return doc.createTextNode(value == null ? '' : String(value));
}

/**
 * Removes all child nodes from a container without using innerHTML.
 *
 * @param {Element} node
 */
export function clearChildren(node) {
  if (typeof node.replaceChildren === 'function') {
    node.replaceChildren();
    return;
  }
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

/**
 * Safely constructs a DOM element with attributes, event listeners, and children.
 * Explicitly blocks inline `style` attributes and `on*` string event handlers.
 *
 * @param {string} tag
 * @param {Record<string, unknown>} [attrs]
 * @param {Array<Node | string | number | null | undefined | false>} [children]
 * @param {Document} [doc]
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, children = [], doc = globalThis.document) {
  const node = doc.createElement(tag);

  if (attrs && typeof attrs === 'object') {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;

      if (key === 'on' && typeof value === 'object') {
        for (const [eventName, handler] of Object.entries(value)) {
          if (typeof handler === 'function') {
            node.addEventListener(eventName, handler);
          }
        }
        continue;
      }

      if (key === 'dataset' && typeof value === 'object') {
        for (const [dataKey, dataVal] of Object.entries(value)) {
          if (dataVal !== undefined && dataVal !== null) {
            node.setAttribute(`data-${dataKey}`, String(dataVal));
          }
        }
        continue;
      }

      const lower = key.toLowerCase();
      if (lower === 'style' || lower.startsWith('on')) {
        // Strict CSP & security guard: never allow inline styles or on* attributes
        continue;
      }

      if (key === 'className') {
        node.setAttribute('class', String(value));
      } else if (key === 'htmlFor') {
        node.setAttribute('for', String(value));
      } else if (key === 'value' && ('value' in node)) {
        node.value = String(value);
      } else if (key === 'checked' && ('checked' in node)) {
        node.checked = Boolean(value);
      } else if (key === 'selected' && ('selected' in node)) {
        node.selected = Boolean(value);
      } else if (key === 'disabled' && ('disabled' in node)) {
        node.disabled = Boolean(value);
      } else if (value === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }

  const childList = Array.isArray(children) ? children : [children];
  for (const child of childList) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(text(child, doc));
    } else {
      node.appendChild(child);
    }
  }

  return node;
}

/**
 * Creates a safe external link element after strict HTTPS URL validation.
 * Always applies `target="_blank"` and `rel="noopener noreferrer"`.
 * Falls back to a non-clickable `<span>` when the URL fails validation.
 *
 * @param {unknown} rawUrl
 * @param {string} label
 * @param {{ className?: string, ariaLabel?: string, doc?: Document }} [options]
 * @returns {HTMLElement}
 */
export function safeExternalLink(
  rawUrl,
  label,
  { className = '', ariaLabel = '', doc = globalThis.document } = {}
) {
  const safeHref = sanitizeHttpsUrl(rawUrl);
  if (!safeHref) {
    return el(
      'span',
      { className: className ? `${className} invalid-link` : 'invalid-link' },
      [`${label} (ongeldige bronlink)`],
      doc
    );
  }

  const attrs = {
    href: safeHref,
    target: '_blank',
    rel: 'noopener noreferrer',
  };
  if (className) attrs.className = className;
  if (ariaLabel) attrs['aria-label'] = ariaLabel;

  return el('a', attrs, [label], doc);
}
