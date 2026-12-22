/**
 * OpvangRadar NL — News View & Shared Card / Audience Filter Components
 */

import {
  CATEGORIES,
  LEGAL_STATUS_CODES,
  LEGAL_STATUS_MAP,
} from '../../repositories/articleRepository.js';
import {
  formatArticleCount,
  formatDutchDate,
  formatReadingTime,
  formatTargets,
  getLegalStatusLabel,
} from '../formatters.js';
import { clearChildren, el, safeExternalLink } from '../security.js';
import { VALID_TARGET_FILTERS } from '../state.js';

/**
 * Renders the shared audience filter chip bar (`Alles`, `BSO`, `KDV`, `Gastouders`).
 *
 * @param {{ currentTarget: string, onSelectTarget: (target: string) => void }} props
 * @returns {HTMLElement}
 */
export function renderAudienceFilterBar({ currentTarget, onSelectTarget }) {
  return el(
    'div',
    {
      className: 'filter-group',
      role: 'group',
      'aria-label': 'Type opvang',
    },
    VALID_TARGET_FILTERS.map((targetName) =>
      el(
        'button',
        {
          type: 'button',
          className: 'chip',
          'aria-pressed': currentTarget === targetName ? 'true' : 'false',
          on: { click: () => onSelectTarget(targetName) },
        },
        [targetName]
      )
    )
  );
}

/**
 * Renders a 1-Minute Clarity `<article>` card for a published news item.
 *
 * @param {import('../../repositories/articleRepository.js').Article} article
 * @param {{ isSaved: boolean, onToggleSave: (articleId: string) => void }} props
 * @returns {HTMLElement}
 */
export function renderArticleCard(article, { isSaved, onToggleSave, onOpenArticle = null }) {
  const statusLabel = getLegalStatusLabel(article.legalStatusCode, article.legalStatus);
  const metaChildren = [
    el(
      'span',
      { className: `status-badge status-${article.legalStatusCode}` },
      [statusLabel]
    ),
  ];

  if (article.isMajorChange) {
    metaChildren.push(
      el('span', { className: 'major-badge' }, ['Belangrijke wijziging'])
    );
  }

  metaChildren.push(
    el('span', { className: 'meta-category' }, [article.category]),
    el('span', {}, [`· ${formatDutchDate(article.publishedAt)}`]),
    el('span', {}, [`· ${formatReadingTime(article.readingTimeMinutes)}`])
  );

  const sourceLink = safeExternalLink(
    article.sourceUrl,
    `${article.sourceName} (${article.sourceDomain}) ↗`,
    {
      className: 'source-link',
      ariaLabel: `Open officiële bron: ${article.sourceName} op ${article.sourceDomain} (opent in nieuw tabblad)`,
    }
  );

  const saveButton = el(
    'button',
    {
      type: 'button',
      className: 'save-btn',
      'aria-pressed': isSaved ? 'true' : 'false',
      'aria-label': isSaved
        ? `Opgeslagen: ${article.title} (verwijder uit opgeslagen berichten)`
        : `Opslaan: ${article.title}`,
      on: { click: () => onToggleSave(article.id) },
    },
    [isSaved ? '✓ Opgeslagen' : '+ Opslaan']
  );

  const titleNode = onOpenArticle
    ? el('h3', { className: 'card-title' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'card-title-btn',
            on: { click: () => onOpenArticle(article) },
          },
          [article.title]
        ),
      ])
    : el('h3', { className: 'card-title' }, [article.title]);

  const cardChildren = [
    el('div', { className: 'card-meta' }, metaChildren),
    titleNode,
    el('p', { className: 'card-applicability' }, [
      el('strong', {}, ['Voor: ']),
      formatTargets(article.targets),
      ' · ',
      el('strong', {}, ['Ingangsdatum: ']),
      article.effectiveLabel,
    ]),
    el('p', { className: 'card-what-changed' }, [
      el('span', { className: 'card-what-changed-label' }, ['Wat is er veranderd? ']),
      article.whatChanged,
    ]),
  ];

  if (article.summary && article.summary.trim() !== article.whatChanged.trim()) {
    cardChildren.push(el('p', { className: 'card-summary' }, [article.summary]));
  }

  cardChildren.push(
    el('div', { className: 'action-callout' }, [
      el('strong', { className: 'action-callout-title' }, ['Wat kun je doen?']),
      el('p', {}, [article.action]),
    ]),
    el('div', { className: 'card-footer' }, [
      el('div', { className: 'source-block' }, [
        sourceLink,
        el('span', { className: 'source-checked' }, [
          `Bron gecontroleerd: ${formatDutchDate(article.sourceCheckedAt, article.sourceCheckedAt)}`,
        ]),
      ]),
      saveButton,
    ])
  );

  const articleProps = {
    className: [
      'card',
      article.isMajorChange ? 'card-major' : '',
      onOpenArticle ? 'card-clickable' : '',
    ]
      .filter(Boolean)
      .join(' '),
    dataset: { articleId: article.id },
  };

  if (onOpenArticle) {
    articleProps.on = {
      click: (event) => {
        if (event.target && event.target.closest('a, button')) return;
        onOpenArticle(article);
      },
    };
  }

  return el('article', articleProps, cardChildren);
}

/**
 * Renders the primary News (`Nieuws`) view with search, category, legal status,
 * major-changes toggle, and live-updating results.
 *
 * @param {{ store: ReturnType<import('../state.js').createAppState>, actions: Record<string, Function> }} context
 * @returns {HTMLElement}
 */
export function renderNewsView({ store, actions }) {
  const { state } = store;
  const container = el('div', { className: 'news-view' });

  const resultsCountEl = el('span', { className: 'section-count', id: 'news-results-count' });
  const resultsListEl = el('div', { className: 'results-list', id: 'news-results' });
  const clearSlotEl = el('div', { className: 'search-clear-slot' });

  const renderResults = () => {
    const filtered = store.getFilteredNewsArticles();
    resultsCountEl.textContent = formatArticleCount(filtered.length);
    clearChildren(resultsListEl);

    if (filtered.length === 0) {
      resultsListEl.appendChild(
        el('div', { className: 'empty-state', role: 'status' }, [
          el('p', {}, ['Geen berichten gevonden voor de huidige zoekterm of filters.']),
          el(
            'button',
            {
              type: 'button',
              className: 'btn-secondary',
              on: {
                click: () => {
                  actions.resetFilters();
                },
              },
            },
            ['Filters resetten']
          ),
        ])
      );
      return;
    }

    for (const article of filtered) {
      resultsListEl.appendChild(
        renderArticleCard(article, {
          isSaved: store.isSaved(article.id),
          onToggleSave: (id) => actions.toggleSaved(id),
          onOpenArticle: (item) => actions.openArticle(item),
        })
      );
    }
  };

  const searchInput = el('input', {
    id: 'news-search',
    type: 'search',
    className: 'text-input',
    placeholder: 'Zoek op onderwerp, regelgeving of trefwoord…',
    value: state.query,
    on: {
      input: (event) => {
        store.setQuery(event.target.value);
        syncClearButton();
        renderResults();
      },
    },
  });

  const syncClearButton = () => {
    clearChildren(clearSlotEl);
    if (state.query.length > 0) {
      clearSlotEl.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'btn-secondary',
            'aria-label': 'Zoekopdracht wissen',
            on: {
              click: () => {
                store.setQuery('');
                searchInput.value = '';
                syncClearButton();
                renderResults();
                searchInput.focus();
              },
            },
          },
          ['Zoekopdracht wissen']
        )
      );
    }
  };

  const categorySelect = el(
    'select',
    {
      id: 'news-category',
      className: 'select-input',
      on: {
        change: (event) => {
          store.setCategory(event.target.value);
          renderResults();
        },
      },
    },
    [
      el('option', { value: 'Alles', selected: state.category === 'Alles' }, ['Alles']),
      ...CATEGORIES.map((category) =>
        el('option', { value: category, selected: state.category === category }, [category])
      ),
    ]
  );

  const legalStatusSelect = el(
    'select',
    {
      id: 'news-legal-status',
      className: 'select-input',
      on: {
        change: (event) => {
          store.setLegalStatusCode(event.target.value);
          renderResults();
        },
      },
    },
    [
      el('option', { value: 'Alles', selected: state.legalStatusCode === 'Alles' }, [
        'Alles',
      ]),
      ...LEGAL_STATUS_CODES.map((code) =>
        el(
          'option',
          { value: code, selected: state.legalStatusCode === code },
          [LEGAL_STATUS_MAP[code]]
        )
      ),
    ]
  );

  const majorToggleBtn = el(
    'button',
    {
      type: 'button',
      className: 'chip',
      'aria-pressed': state.onlyMajorChanges ? 'true' : 'false',
      on: {
        click: () => {
          store.toggleMajorChanges();
          majorToggleBtn.setAttribute('aria-pressed', state.onlyMajorChanges ? 'true' : 'false');
          renderResults();
        },
      },
    },
    ['Belangrijke wijzigingen']
  );

  const hasActiveFilter = Boolean(
    state.query ||
      state.category !== 'Alles' ||
      state.legalStatusCode !== 'Alles' ||
      state.onlyMajorChanges
  );
  const initialOpen = Boolean(state.isSearchOpen || hasActiveFilter);
  if (initialOpen !== state.isSearchOpen) {
    store.setSearchOpen(initialOpen);
  }

  const controlsPanel = el(
    'section',
    {
      id: 'news-controls-panel',
      className: 'controls-panel',
      'aria-label': 'Zoeken en filteren',
      hidden: !initialOpen,
    },
    [
      el('div', { className: 'control-field control-field-full' }, [
        el('label', { className: 'control-label', htmlFor: 'news-search' }, [
          'Zoek in nieuwsberichten',
        ]),
        el('div', { className: 'search-row' }, [searchInput, clearSlotEl]),
      ]),
      el('div', { className: 'control-field' }, [
        el('label', { className: 'control-label', htmlFor: 'news-category' }, ['Categorie']),
        categorySelect,
      ]),
      el('div', { className: 'control-field' }, [
        el('label', { className: 'control-label', htmlFor: 'news-legal-status' }, [
          'Juridische status',
        ]),
        legalStatusSelect,
      ]),
      el('div', { className: 'controls-footer' }, [majorToggleBtn]),
    ]
  );

  const searchToggleBtn = el(
    'button',
    {
      type: 'button',
      className: 'search-toggle-btn',
      'aria-expanded': initialOpen ? 'true' : 'false',
      'aria-controls': 'news-controls-panel',
      on: {
        click: () => {
          const nextOpen = store.toggleSearchOpen();
          searchToggleBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
          controlsPanel.hidden = !nextOpen;
          if (nextOpen) {
            searchInput.focus();
          }
        },
      },
    },
    ['🔍 Zoeken']
  );

  syncClearButton();
  renderResults();

  container.appendChild(
    el('div', { className: 'news-top-bar' }, [
      renderAudienceFilterBar({
        currentTarget: state.target,
        onSelectTarget: (targetName) => actions.setTarget(targetName),
      }),
      searchToggleBtn,
    ])
  );

  container.appendChild(controlsPanel);

  container.appendChild(
    el('div', { className: 'section-head' }, [
      el('h2', {}, ['Nieuws & kennis']),
      resultsCountEl,
    ])
  );

  container.appendChild(resultsListEl);

  return container;
}
