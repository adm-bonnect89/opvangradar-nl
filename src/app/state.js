/**
 * OpvangRadar NL — Application State & Resilient localStorage Persistence
 */

import {
  CATEGORIES,
  LEGAL_STATUS_CODES,
  STORAGE_KEYS,
  TARGETS,
} from '../repositories/articleRepository.js';

export const VALID_TARGET_FILTERS = Object.freeze(['Alles', ...TARGETS]);

const AGENDA_STATUS_PRIORITY = Object.freeze({
  scheduled_regulation: 0,
  adopted_regulation: 1,
  bill: 2,
  internet_consultation: 3,
  active_regulation: 4,
});

/**
 * Wraps browser Storage with `try/catch` and an in-memory fallback Map
 * so `QuotaExceededError` or disabled storage never crashes the application.
 *
 * @param {Storage | null} [storage]
 * @param {() => void} [onStorageError]
 */
export function createResilientStorage(
  storage = typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null,
  onStorageError = null
) {
  const memory = new Map();
  let degraded = false;

  const markDegraded = () => {
    degraded = true;
    if (typeof onStorageError === 'function') {
      onStorageError();
    }
  };

  return {
    isDegraded() {
      return degraded;
    },

    getJson(key, fallback) {
      if (memory.has(key)) {
        return memory.get(key);
      }
      if (!storage) {
        return fallback;
      }
      try {
        const raw = storage.getItem(key);
        if (raw === null || raw === undefined) {
          return fallback;
        }
        const parsed = JSON.parse(raw);
        memory.set(key, parsed);
        return parsed;
      } catch {
        return fallback;
      }
    },

    setJson(key, value) {
      memory.set(key, value);
      if (!storage) {
        return false;
      }
      try {
        storage.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        markDegraded();
        return false;
      }
    },
  };
}

/**
 * Sanitizes an array of string IDs from persisted storage.
 *
 * @param {unknown} value
 * @returns {string[]}
 */
function sanitizeStringList(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const item of value) {
    if (typeof item === 'string' && item.trim() && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

/**
 * Sanitizes custom tasks loaded from localStorage.
 *
 * @param {unknown} value
 * @returns {Array<{ id: string, title: string, targets: string[] }>}
 */
function sanitizeCustomTasks(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!id || !title || seen.has(id)) continue;
    const rawTargets = Array.isArray(item.targets) ? item.targets : [];
    const targets = rawTargets.filter((t) => TARGETS.includes(t));
    seen.add(id);
    out.push({
      id,
      title: title.slice(0, 200),
      targets: targets.length > 0 ? targets : [...TARGETS],
    });
  }
  return out;
}

/**
 * Creates the central OpvangRadar NL application state store.
 *
 * @param {{ storage?: Storage | null, onStorageError?: () => void }} [options]
 */
export function createAppState({
  storage = typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null,
  onStorageError = null,
} = {}) {
  let storageNotice = null;
  const handleStorageError = () => {
    storageNotice =
      'Browseropslag is beperkt of vol. Wijzigingen blijven actief tijdens deze sessie, maar worden mogelijk niet bewaard na herladen.';
    if (typeof onStorageError === 'function') {
      onStorageError(storageNotice);
    }
  };

  const store = createResilientStorage(storage, handleStorageError);

  const savedTarget = store.getJson(STORAGE_KEYS.target, 'BSO');
  const initialTarget = VALID_TARGET_FILTERS.includes(savedTarget) ? savedTarget : 'BSO';

  const savedFeedback = store.getJson(STORAGE_KEYS.feedback, {});
  const initialFeedback = {
    rating:
      typeof savedFeedback?.rating === 'string' && savedFeedback.rating.trim()
        ? savedFeedback.rating
        : 'Niet beoordeeld',
    text: typeof savedFeedback?.text === 'string' ? savedFeedback.text : '',
  };

  const state = {
    activePage: 'nieuws',
    target: initialTarget,
    query: '',
    category: 'Alles',
    legalStatusCode: 'Alles',
    onlyMajorChanges: false,
    isSearchOpen: false,
    savedIds: sanitizeStringList(store.getJson(STORAGE_KEYS.saved, [])),
    doneTaskIds: sanitizeStringList(store.getJson(STORAGE_KEYS.done, [])),
    customTasks: sanitizeCustomTasks(store.getJson(STORAGE_KEYS.customTasks, [])),
    feedback: initialFeedback,
    articles: [],
    drafts: [],
    editorialStatusMessage: null,
    defaultTasks: [],
    sourceStatus: null,
    loadError: null,
    isLoading: true,
    get storageNotice() {
      return storageNotice;
    },
  };

  const isTargetRelevant = (targets) => {
    if (state.target === 'Alles') return true;
    return Array.isArray(targets) && targets.includes(state.target);
  };

  return {
    state,

    setData({ articles, defaultTasks, sourceStatus, drafts }) {
      state.articles = Array.isArray(articles) ? articles : [];
      state.drafts = Array.isArray(drafts) ? drafts : [];
      state.defaultTasks = Array.isArray(defaultTasks) ? defaultTasks : [];
      state.sourceStatus = sourceStatus || null;
      state.loadError = null;
      state.isLoading = false;
    },

    setArticles(articles) {
      state.articles = Array.isArray(articles) ? articles : [];
    },

    setDrafts(drafts) {
      state.drafts = Array.isArray(drafts) ? drafts : [];
    },

    setEditorialStatusMessage(message) {
      state.editorialStatusMessage = typeof message === 'string' && message.trim() ? message.trim() : null;
    },

    setLoadError(message) {
      state.loadError = message;
      state.isLoading = false;
    },

    setLoading(loading) {
      state.isLoading = Boolean(loading);
    },

    setPage(pageId) {
      state.activePage = pageId;
    },

    setTarget(nextTarget) {
      if (!VALID_TARGET_FILTERS.includes(nextTarget)) return;
      state.target = nextTarget;
      store.setJson(STORAGE_KEYS.target, nextTarget);
    },

    setQuery(nextQuery) {
      state.query = typeof nextQuery === 'string' ? nextQuery : '';
    },

    setCategory(nextCategory) {
      if (nextCategory === 'Alles' || CATEGORIES.includes(nextCategory)) {
        state.category = nextCategory;
      }
    },

    setLegalStatusCode(nextCode) {
      if (nextCode === 'Alles' || LEGAL_STATUS_CODES.includes(nextCode)) {
        state.legalStatusCode = nextCode;
      }
    },

    toggleMajorChanges() {
      state.onlyMajorChanges = !state.onlyMajorChanges;
    },

    toggleSearchOpen() {
      state.isSearchOpen = !state.isSearchOpen;
      return state.isSearchOpen;
    },

    setSearchOpen(open) {
      state.isSearchOpen = Boolean(open);
    },

    resetFilters() {
      state.query = '';
      state.category = 'Alles';
      state.legalStatusCode = 'Alles';
      state.onlyMajorChanges = false;
    },

    isSaved(articleId) {
      return state.savedIds.includes(articleId);
    },

    toggleSaved(articleId) {
      if (typeof articleId !== 'string' || !articleId) return false;
      if (state.savedIds.includes(articleId)) {
        state.savedIds = state.savedIds.filter((id) => id !== articleId);
      } else {
        state.savedIds = [...state.savedIds, articleId];
      }
      store.setJson(STORAGE_KEYS.saved, state.savedIds);
      return state.savedIds.includes(articleId);
    },

    isTaskDone(taskId) {
      return state.doneTaskIds.includes(taskId);
    },

    toggleTaskDone(taskId) {
      if (typeof taskId !== 'string' || !taskId) return false;
      if (state.doneTaskIds.includes(taskId)) {
        state.doneTaskIds = state.doneTaskIds.filter((id) => id !== taskId);
      } else {
        state.doneTaskIds = [...state.doneTaskIds, taskId];
      }
      store.setJson(STORAGE_KEYS.done, state.doneTaskIds);
      return state.doneTaskIds.includes(taskId);
    },

    addCustomTask(rawTitle) {
      const title = typeof rawTitle === 'string' ? rawTitle.trim().slice(0, 200) : '';
      if (!title) return null;

      const targets = state.target === 'Alles' ? [...TARGETS] : [state.target];
      const task = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        targets,
      };
      state.customTasks = [task, ...state.customTasks];
      store.setJson(STORAGE_KEYS.customTasks, state.customTasks);
      return task;
    },

    removeCustomTask(taskId) {
      const before = state.customTasks.length;
      state.customTasks = state.customTasks.filter((t) => t.id !== taskId);
      if (state.customTasks.length === before) return false;

      store.setJson(STORAGE_KEYS.customTasks, state.customTasks);
      if (state.doneTaskIds.includes(taskId)) {
        state.doneTaskIds = state.doneTaskIds.filter((id) => id !== taskId);
        store.setJson(STORAGE_KEYS.done, state.doneTaskIds);
      }
      return true;
    },

    saveFeedback({ rating, text }) {
      state.feedback = {
        rating: typeof rating === 'string' && rating.trim() ? rating.trim() : 'Niet beoordeeld',
        text: typeof text === 'string' ? text : '',
      };
      return store.setJson(STORAGE_KEYS.feedback, state.feedback);
    },

    getRelevantArticles() {
      return state.articles.filter((article) => isTargetRelevant(article.targets));
    },

    getFilteredNewsArticles() {
      const q = state.query.trim().toLowerCase();
      return this.getRelevantArticles().filter((article) => {
        if (state.category !== 'Alles' && article.category !== state.category) {
          return false;
        }
        if (
          state.legalStatusCode !== 'Alles' &&
          article.legalStatusCode !== state.legalStatusCode
        ) {
          return false;
        }
        if (state.onlyMajorChanges && !article.isMajorChange) {
          return false;
        }
        if (q) {
          const haystack = [
            article.title,
            article.whatChanged,
            article.summary,
            article.action,
            article.category,
            article.legalStatus,
            article.sourceName,
            article.effectiveLabel,
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) {
            return false;
          }
        }
        return true;
      });
    },

    getAgendaArticles() {
      return this.getRelevantArticles()
        .filter((article) => Object.prototype.hasOwnProperty.call(AGENDA_STATUS_PRIORITY, article.legalStatusCode))
        .sort((a, b) => {
          const rankDiff =
            AGENDA_STATUS_PRIORITY[a.legalStatusCode] - AGENDA_STATUS_PRIORITY[b.legalStatusCode];
          if (rankDiff !== 0) return rankDiff;
          const dateA = a.effectiveDate || '9999-12-31';
          const dateB = b.effectiveDate || '9999-12-31';
          return dateA.localeCompare(dateB);
        });
    },

    getUpcomingSidebarArticles() {
      return this.getRelevantArticles()
        .filter(
          (article) =>
            article.legalStatusCode === 'scheduled_regulation' ||
            article.legalStatusCode === 'adopted_regulation' ||
            article.legalStatusCode === 'bill' ||
            article.legalStatusCode === 'internet_consultation'
        )
        .sort((a, b) => {
          const dateA = a.effectiveDate || '9999-12-31';
          const dateB = b.effectiveDate || '9999-12-31';
          return dateA.localeCompare(dateB);
        })
        .slice(0, 4);
    },

    getRelevantTasks() {
      const defaultTasks = state.defaultTasks.filter((task) => isTargetRelevant(task.targets));
      const customTasks = state.customTasks.filter((task) => isTargetRelevant(task.targets));
      return { defaultTasks, customTasks };
    },

    getSavedArticles() {
      return state.articles.filter((article) => state.savedIds.includes(article.id));
    },

    getMetrics() {
      const relevant = this.getRelevantArticles();
      const upcomingCount = relevant.filter(
        (article) =>
          article.legalStatusCode === 'scheduled_regulation' ||
          article.legalStatusCode === 'adopted_regulation'
      ).length;
      const { defaultTasks, customTasks } = this.getRelevantTasks();
      const allTasks = [...customTasks, ...defaultTasks];
      const openTasksCount = allTasks.filter((task) => !state.doneTaskIds.includes(task.id)).length;

      return {
        relevantCount: relevant.length,
        upcomingCount,
        openTasksCount,
      };
    },
  };
}
