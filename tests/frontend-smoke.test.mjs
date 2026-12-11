import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildDist } from '../scripts/build.mjs';
import {
  formatArticleCount,
  formatDutchDate,
  formatReadingTime,
  formatShortDateParts,
  getLegalStatusLegend,
} from '../src/app/formatters.js';
import {
  clearChildren,
  el,
  safeExternalLink,
  sanitizeHttpsUrl,
  text,
} from '../src/app/security.js';
import { createAppState } from '../src/app/state.js';
import { LEGAL_STATUS_CODES, STORAGE_KEYS } from '../src/repositories/articleRepository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Minimal DOM stub for Node.js unit testing of `security.js` without third-party dependencies.
 */
function createFakeDocument() {
  class FakeNode {
    constructor(nodeType, nodeName) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
      this.children = [];
      this.attributes = new Map();
      this.listeners = new Map();
      this.textContent = '';
    }
    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    }
    getAttribute(name) {
      return this.attributes.has(name) ? this.attributes.get(name) : null;
    }
    addEventListener(name, fn) {
      const list = this.listeners.get(name) || [];
      list.push(fn);
      this.listeners.set(name, list);
    }
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    replaceChildren(...nodes) {
      this.children = [...nodes];
    }
  }

  return {
    createElement(tag) {
      return new FakeNode(1, tag.toLowerCase());
    },
    createTextNode(val) {
      const node = new FakeNode(3, '#text');
      node.textContent = String(val);
      return node;
    },
  };
}

function createMemoryStorage({ failWrites = false } = {}) {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      if (failWrites) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

test('security.js: sanitizeHttpsUrl & safeExternalLink block unsafe schemes and escape XSS payloads', () => {
  const doc = createFakeDocument();

  assert.equal(sanitizeHttpsUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpsUrl('http://rijksoverheid.nl'), null);
  assert.equal(sanitizeHttpsUrl('https://user:pass@rijksoverheid.nl'), null);
  assert.equal(
    sanitizeHttpsUrl('https://www.rijksoverheid.nl/onderwerpen/kinderopvang'),
    'https://www.rijksoverheid.nl/onderwerpen/kinderopvang'
  );

  const safeLink = safeExternalLink(
    'https://www.rijksoverheid.nl/onderwerpen/kinderopvang',
    'Rijksoverheid',
    { doc }
  );
  assert.equal(safeLink.nodeName, 'a');
  assert.equal(safeLink.getAttribute('target'), '_blank');
  assert.equal(safeLink.getAttribute('rel'), 'noopener noreferrer');

  const blockedLink = safeExternalLink('javascript:alert(1)', 'Kwaadaardige link', { doc });
  assert.equal(blockedLink.nodeName, 'span');
  assert.equal(blockedLink.getAttribute('href'), null);

  const payload = '<img src=x onerror=alert(1)>';
  const card = el(
    'div',
    {
      className: 'card',
      onclick: 'alert(1)',
      style: 'color:red',
    },
    [payload, text('<script>evil()</script>', doc)],
    doc
  );

  assert.equal(card.getAttribute('onclick'), null);
  assert.equal(card.getAttribute('style'), null);
  assert.equal(card.children.length, 2);
  assert.equal(card.children[0].nodeType, 3);
  assert.equal(card.children[0].textContent, payload);
  assert.equal(card.children[1].textContent, '<script>evil()</script>');

  clearChildren(card);
  assert.equal(card.children.length, 0);
});

test('formatters.js: Dutch dates, null fallback, reading time, pluralization, and 7 legal statuses', () => {
  assert.equal(formatDutchDate('2026-11-19'), '19 november 2026');
  assert.equal(formatDutchDate(null), 'Doorlopende informatie');
  assert.equal(formatDutchDate(''), 'Doorlopende informatie');
  assert.equal(formatDutchDate('not-a-date'), 'Doorlopende informatie');

  assert.deepEqual(formatShortDateParts('2027-01-01'), { day: '01', monthYear: 'JAN 2027' });
  assert.equal(formatShortDateParts(null), null);

  assert.equal(formatReadingTime(1), '1 min leestijd');
  assert.equal(formatReadingTime(4), '4 min leestijd');
  assert.equal(formatReadingTime(0), '1 min leestijd');

  assert.equal(formatArticleCount(0), '0 berichten');
  assert.equal(formatArticleCount(1), '1 bericht');
  assert.equal(formatArticleCount(6), '6 berichten');

  const legend = getLegalStatusLegend();
  assert.equal(legend.length, LEGAL_STATUS_CODES.length);
  assert.equal(legend.length, 7);
  for (const item of legend) {
    assert.ok(item.label.length > 0);
    assert.ok(item.definition.length > 20);
  }
});

test('state.js: defaults to BSO, persists to localStorage, supports custom tasks & saved toggle', () => {
  const storage = createMemoryStorage();
  const store = createAppState({ storage });

  assert.equal(store.state.target, 'BSO');

  store.setTarget('KDV');
  assert.equal(store.state.target, 'KDV');
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEYS.target)), 'KDV');

  const added = store.addCustomTask('Ouderbrief 2027 nakijken');
  assert.ok(added);
  assert.deepEqual(added.targets, ['KDV']);
  assert.equal(store.state.customTasks.length, 1);

  store.toggleTaskDone(added.id);
  assert.equal(store.isTaskDone(added.id), true);

  store.toggleSaved('toeslag');
  assert.equal(store.isSaved('toeslag'), true);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEYS.saved)), ['toeslag']);

  // Reloading from same storage restores persisted state
  const reloaded = createAppState({ storage });
  assert.equal(reloaded.state.target, 'KDV');
  assert.equal(reloaded.isSaved('toeslag'), true);
  assert.equal(reloaded.state.customTasks.length, 1);
  assert.equal(reloaded.isTaskDone(added.id), true);

  // Removing custom task also cleans up doneTaskIds
  assert.equal(reloaded.removeCustomTask(added.id), true);
  assert.equal(reloaded.state.customTasks.length, 0);
  assert.equal(reloaded.isTaskDone(added.id), false);
});

test('state.js: degrades gracefully in-memory when localStorage throws QuotaExceededError', () => {
  const failingStorage = createMemoryStorage({ failWrites: true });
  let notified = false;
  const store = createAppState({
    storage: failingStorage,
    onStorageError: () => {
      notified = true;
    },
  });

  store.setTarget('Gastouders');
  assert.equal(store.state.target, 'Gastouders');
  assert.equal(notified, true);
  assert.ok(store.state.storageNotice && store.state.storageNotice.includes('Browseropslag'));

  const task = store.addCustomTask('Testtaak zonder opslag');
  assert.ok(task);
  assert.equal(store.state.customTasks.length, 1);
});

test('scripts/build.mjs: produces verified dist/ with byte-identical fallback and zero inline/innerHTML violations', async () => {
  const result = await buildDist({ rootDir: ROOT_DIR, distDir: path.join(ROOT_DIR, 'dist') });
  assert.ok(result.appJsCount >= 10);

  const [distIndex, origFallback, distFallback, publishedJson, tasksJson] = await Promise.all([
    readFile(path.join(ROOT_DIR, 'dist', 'index.html'), 'utf8'),
    readFile(path.join(ROOT_DIR, 'fallback', 'index.html')),
    readFile(path.join(ROOT_DIR, 'dist', 'fallback', 'index.html')),
    readFile(path.join(ROOT_DIR, 'dist', 'data', 'published-articles.json'), 'utf8'),
    readFile(path.join(ROOT_DIR, 'dist', 'data', 'default-tasks.json'), 'utf8'),
  ]);

  assert.equal(Buffer.compare(origFallback, distFallback), 0);
  assert.equal(/\son[a-z]+\s*=/i.test(distIndex), false);
  assert.equal(/\sstyle\s*=/i.test(distIndex), false);
  assert.ok(Array.isArray(JSON.parse(publishedJson)));
  assert.ok(Array.isArray(JSON.parse(tasksJson)));

  const appEntries = await readdir(path.join(ROOT_DIR, 'dist', 'app'), {
    recursive: true,
    withFileTypes: true,
  });
  for (const entry of appEntries) {
    if (entry.isFile() && entry.name.endsWith('.js')) {
      const content = await readFile(path.join(entry.parentPath, entry.name), 'utf8');
      assert.equal(/\binnerHTML\s*=/.test(content), false, `Found innerHTML in ${entry.name}`);
    }
  }
});
