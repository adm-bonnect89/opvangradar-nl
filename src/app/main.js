/**
 * OpvangRadar NL — Main Application Bootstrapper & Modular View Registry
 */

import { StaticJsonRepository } from '../repositories/staticJsonRepository.js';
import {
  formatDutchDate,
  formatReadingTime,
  formatShortDateParts,
  formatTargets,
  getLegalStatusLabel,
} from './formatters.js';
import { clearChildren, el, safeExternalLink } from './security.js';
import { createAppState } from './state.js';
import { initThemeToggle } from './theme.js';
import { fetchCurrentUser, openAccountModal } from './views/accountModal.js';
import { renderActionsView } from './views/actionsView.js';
import { renderAgendaView } from './views/agendaView.js';
import { renderEditorialView } from './views/editorialView.js';
import { renderFeedbackView } from './views/feedbackView.js';
import { renderNewsView } from './views/newsView.js';
import { renderSavedView } from './views/savedView.js';
import { renderSourcesView } from './views/sourcesView.js';

/**
 * Modular view registry. Future milestones (e.g. M4 Redactie) can register
 * additional views cleanly via `registerView()`.
 */
export const VIEW_REGISTRY = [
  {
    id: 'nieuws',
    label: 'Nieuws',
    heading: 'Goed voorbereid op verandering.',
    intro:
      'Overheidsnieuws, wetgeving en praktische actiepunten. Alles wat je als kinderopvangorganisatie moet weten, overzichtelijk op één plek.',
    render: renderNewsView,
  },
  {
    id: 'agenda',
    label: 'Wetgevingsagenda',
    heading: 'Wetgevingsagenda kinderopvang',
    intro:
      'Alle vastgestelde ingangsdata, wetsvoorstellen, consultaties en geldende regels voor jouw opvangtype in één overzicht.',
    render: renderAgendaView,
  },
  {
    id: 'acties',
    label: 'Actiepunten',
    heading: 'Praktische actiepunten',
    intro:
      'Werk stap voor stap aan voorbereiding op nieuwe regels en voeg eigen controlepunten voor jouw locatie toe.',
    render: renderActionsView,
  },
  {
    id: 'opgeslagen',
    label: 'Opgeslagen',
    heading: 'Opgeslagen berichten',
    intro:
      'Bewaar belangrijke berichten om later met je team, pedagogisch beleidsmedewerker of directie te bespreken.',
    render: renderSavedView,
  },
  {
    id: 'bronnen',
    label: 'Bronnen',
    heading: 'Bronnen en transparantie',
    intro:
      'Inzicht in onze redactionele werkwijze, de 7 juridische statussen en de actuele bereikbaarheid van officiële bronnen.',
    render: renderSourcesView,
  },
  {
    id: 'feedback',
    label: 'Feedback',
    heading: 'Help OpvangRadar NL verbeteren',
    intro:
      'Deel jouw ervaringen met OpvangRadar NL. Zonder persoonsgegevens en volledig onder eigen controle.',
    render: renderFeedbackView,
  },
];

/**
 * Registers an additional view definition if its `id` is not already present.
 *
 * @param {{ id: string, label: string, heading: string, intro: string, render: Function }} viewDef
 */
export function registerView(viewDef) {
  if (!viewDef || !viewDef.id || typeof viewDef.render !== 'function') return;
  if (VIEW_REGISTRY.some((existing) => existing.id === viewDef.id)) return;
  VIEW_REGISTRY.push(viewDef);
}

function getViewById(pageId) {
  return VIEW_REGISTRY.find((v) => v.id === pageId) || VIEW_REGISTRY[0];
}

/**
 * Boots the OpvangRadar NL frontend application.
 *
 * @param {{ repository?: StaticJsonRepository, doc?: Document }} [options]
 */
export async function bootApp({
  repository = new StaticJsonRepository({ basePath: './data' }),
  doc = globalThis.document,
} = {}) {
  const navEl = doc.getElementById('primary-nav');
  const headingEl = doc.getElementById('page-heading');
  const introEl = doc.getElementById('page-intro');
  const bannerEl = doc.getElementById('app-status-banner');
  const metricsEl = doc.getElementById('metrics-bar');
  const viewRootEl = doc.getElementById('view-root');
  const sidebarEl = doc.getElementById('context-sidebar');
  const themeToggleBtn = doc.getElementById('theme-toggle');
  const authBtn = doc.getElementById('auth-btn');

  let renderBanners = () => {};

  const store = createAppState({
    onStorageError: () => {
      renderBanners();
    },
  });

  initThemeToggle(themeToggleBtn, {
    doc,
    onStorageError: () => {
      renderBanners();
    },
  });

  let currentAuthUser = null;
  const syncAuthButton = () => {
    if (!authBtn) return;
    authBtn.textContent = currentAuthUser
      ? currentAuthUser.role === 'admin'
        ? `Beheer (${currentAuthUser.name})`
        : currentAuthUser.name
      : 'Inloggen';
  };
  if (authBtn) {
    authBtn.addEventListener('click', () => {
      openAccountModal({
        doc,
        initialUser: currentAuthUser,
        onAuthChange: (user) => {
          currentAuthUser = user;
          syncAuthButton();
        },
      });
    });
    fetchCurrentUser().then((user) => {
      if (user) {
        currentAuthUser = user;
        syncAuthButton();
      }
    });
  }

  let activeModalCleanup = null;

  function closeArticleModal() {
    if (typeof activeModalCleanup === 'function') {
      activeModalCleanup();
      activeModalCleanup = null;
    }
  }

  function openArticleModal(article) {
    if (!article || !doc || !doc.body) return;
    closeArticleModal();

    const previousFocus = doc.activeElement;
    const statusLabel = getLegalStatusLabel(article.legalStatusCode, article.legalStatus);
    const metaNodes = [
      el('span', { className: `status-badge status-${article.legalStatusCode}` }, [statusLabel]),
    ];
    if (article.isMajorChange) {
      metaNodes.push(el('span', { className: 'major-badge' }, ['Belangrijke wijziging']));
    }
    metaNodes.push(
      el('span', { className: 'meta-category' }, [article.category]),
      el('span', {}, [`· ${formatDutchDate(article.publishedAt)}`]),
      el('span', {}, [`· ${formatReadingTime(article.readingTimeMinutes)}`])
    );

    let saveBtnRef = null;
    const syncSaveButton = () => {
      if (!saveBtnRef) return;
      const saved = store.isSaved(article.id);
      saveBtnRef.setAttribute('aria-pressed', saved ? 'true' : 'false');
      saveBtnRef.textContent = saved ? '✓ Opgeslagen' : '+ Opslaan';
    };

    saveBtnRef = el(
      'button',
      {
        type: 'button',
        className: 'save-btn',
        on: {
          click: () => {
            actions.toggleSaved(article.id);
            syncSaveButton();
          },
        },
      },
      ['+ Opslaan']
    );
    syncSaveButton();

    const closeBtn = el(
      'button',
      {
        type: 'button',
        className: 'modal-close-btn',
        'aria-label': 'Sluit artikel',
        on: { click: closeArticleModal },
      },
      ['Sluiten ✕']
    );

    const bodyNodes = [
      el('div', { className: 'modal-header' }, [
        el('div', { className: 'card-meta' }, metaNodes),
        closeBtn,
      ]),
      el('h2', { id: 'article-modal-title', className: 'modal-title' }, [article.title]),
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
      bodyNodes.push(el('p', { className: 'card-summary' }, [article.summary]));
    }

    bodyNodes.push(
      el('div', { className: 'action-callout' }, [
        el('strong', { className: 'action-callout-title' }, ['Wat kun je doen?']),
        el('p', {}, [article.action]),
      ]),
      el('div', { className: 'card-footer' }, [
        el('div', { className: 'source-block' }, [
          safeExternalLink(
            article.sourceUrl,
            `${article.sourceName} (${article.sourceDomain}) ↗`,
            { className: 'source-link' }
          ),
          el('span', { className: 'source-checked' }, [
            `Bron gecontroleerd: ${formatDutchDate(article.sourceCheckedAt, article.sourceCheckedAt)}`,
          ]),
        ]),
        el('div', { className: 'modal-footer-actions' }, [
          saveBtnRef,
          el(
            'button',
            {
              type: 'button',
              className: 'btn-secondary',
              on: { click: closeArticleModal },
            },
            ['Sluiten']
          ),
        ]),
      ])
    );

    const dialogEl = el(
      'div',
      {
        className: 'modal-dialog',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'article-modal-title',
      },
      bodyNodes
    );

    const backdropEl = el(
      'div',
      {
        className: 'modal-backdrop',
        on: {
          click: (event) => {
            if (event.target === backdropEl) closeArticleModal();
          },
        },
      },
      [dialogEl]
    );

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        closeArticleModal();
      }
    };

    doc.addEventListener('keydown', onKeyDown);
    doc.body.appendChild(backdropEl);
    closeBtn.focus();

    activeModalCleanup = () => {
      doc.removeEventListener('keydown', onKeyDown);
      if (backdropEl.parentNode) {
        backdropEl.parentNode.removeChild(backdropEl);
      }
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    };
  }

  const actions = {
    navigate(pageId) {
      closeArticleModal();
      store.setPage(pageId);
      renderAll();
      if (typeof globalThis.scrollTo === 'function') {
        globalThis.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    openArticle(article) {
      openArticleModal(article);
    },
    setTarget(nextTarget) {
      store.setTarget(nextTarget);
      renderAll();
    },
    resetFilters() {
      store.resetFilters();
      renderAll();
    },
    toggleSaved(articleId) {
      store.toggleSaved(articleId);
      renderNav();
      renderActiveView();
    },
    toggleTaskDone(taskId) {
      store.toggleTaskDone(taskId);
      renderMetrics();
      renderActiveView();
    },
    addCustomTask(title) {
      store.addCustomTask(title);
      renderMetrics();
      renderActiveView();
    },
    removeCustomTask(taskId) {
      store.removeCustomTask(taskId);
      renderMetrics();
      renderActiveView();
    },
    async approveDraft(id) {
      const approved = await repository.approveDraft(id);
      const [articles, drafts] = await Promise.all([
        repository.getPublishedArticles(),
        repository.getDraftArticles().catch(() => []),
      ]);
      store.setArticles(articles);
      store.setDrafts(drafts);
      store.setEditorialStatusMessage(
        approved
          ? `Bericht "${approved.title}" is goedgekeurd en gepubliceerd in Nieuws.`
          : 'Conceptbericht kon niet worden goedgekeurd.'
      );
      renderNav();
      renderMetrics();
      renderActiveView();
      renderSidebar();
    },
    async rejectDraft(id) {
      const rejected = await repository.rejectDraft(id);
      const drafts = await repository.getDraftArticles().catch(() => []);
      store.setDrafts(drafts);
      store.setEditorialStatusMessage(
        rejected
          ? 'Conceptbericht is afgewezen en uit de wachtrij verwijderd.'
          : 'Conceptbericht kon niet worden afgewezen.'
      );
      renderNav();
      renderActiveView();
    },
    async exportPublishedJson() {
      const jsonText = await repository.exportPublishedJson();
      if (
        typeof Blob === 'function' &&
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function'
      ) {
        const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
        const objectUrl = URL.createObjectURL(blob);
        const link = doc.createElement('a');
        link.href = objectUrl;
        link.download = 'published-articles.json';
        doc.body.appendChild(link);
        link.click();
        doc.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      }
      store.setEditorialStatusMessage(
        'Gepubliceerde artikelen geëxporteerd als published-articles.json.'
      );
      renderActiveView();
    },
    retryLoad() {
      loadData();
    },
  };

  function renderNav() {
    if (!navEl) return;
    clearChildren(navEl);

    for (const view of VIEW_REGISTRY) {
      const isActive = store.state.activePage === view.id;
      const savedCount = store.state.savedIds.length;
      const draftCount = store.state.drafts.length;
      let label = view.label;
      if (view.id === 'opgeslagen' && savedCount > 0) {
        label = `${view.label} (${savedCount})`;
      } else if (view.id === 'redactie' && draftCount > 0) {
        label = `${view.label} (${draftCount})`;
      }

      navEl.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'nav-tab',
            'aria-current': isActive ? 'page' : null,
            on: { click: () => actions.navigate(view.id) },
          },
          [label]
        )
      );
    }
  }

  function renderHero() {
    const view = getViewById(store.state.activePage);
    if (headingEl) headingEl.textContent = view.heading;
    if (introEl) introEl.textContent = view.intro;
  }

  renderBanners = () => {
    if (!bannerEl) return;
    clearChildren(bannerEl);

    if (store.state.loadError) {
      bannerEl.appendChild(
        el('div', { className: 'alert-banner', role: 'alert' }, [
          el('strong', {}, ['Fout: laden van gegevens mislukt']),
          el('p', {}, [store.state.loadError]),
          el('div', { className: 'alert-actions' }, [
            el(
              'button',
              {
                type: 'button',
                className: 'btn-primary',
                on: { click: () => actions.retryLoad() },
              },
              ['Opnieuw proberen']
            ),
            el(
              'a',
              {
                href: './fallback/index.html',
                className: 'source-link',
              },
              ['Open Pilot v0.1 terugvalversie']
            ),
          ]),
        ])
      );
    }

    if (store.state.storageNotice) {
      bannerEl.appendChild(
        el('div', { className: 'status-banner', role: 'status' }, [
          store.state.storageNotice,
        ])
      );
    }
  };

  function renderMetrics() {
    if (!metricsEl) return;
    clearChildren(metricsEl);
    const { relevantCount, upcomingCount, openTasksCount } = store.getMetrics();

    const items = [
      {
        value: String(relevantCount),
        label: 'Relevante berichten',
        onClick: () => {
          store.resetFilters();
          actions.navigate('nieuws');
        },
      },
      {
        value: String(upcomingCount),
        label:
          upcomingCount === 1
            ? 'Aankomende vastgestelde wijziging'
            : 'Aankomende vastgestelde wijzigingen',
        onClick: () => actions.navigate('agenda'),
      },
      {
        value: String(openTasksCount),
        label: openTasksCount === 1 ? 'Open actiepunt' : 'Open actiepunten',
        onClick: () => actions.navigate('acties'),
      },
    ];

    for (const item of items) {
      metricsEl.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'metric metric-btn',
            on: { click: item.onClick },
          },
          [
            el('strong', { className: 'metric-value' }, [item.value]),
            el('span', { className: 'metric-label' }, [item.label]),
          ]
        )
      );
    }
  }

  function renderSidebar() {
    if (!sidebarEl) return;
    clearChildren(sidebarEl);

    const upcoming = store.getUpcomingSidebarArticles();
    const upcomingChildren = [
      el('h2', { className: 'sidebar-title' }, ['Binnenkort']),
    ];

    if (upcoming.length === 0) {
      upcomingChildren.push(
        el('p', { className: 'quiet' }, [
          'Geen aankomende wijzigingen gevonden voor dit opvangtype.',
        ])
      );
    } else {
      for (const article of upcoming) {
        const parts = formatShortDateParts(article.effectiveDate);
        upcomingChildren.push(
          el(
            'button',
            {
              type: 'button',
              className: 'date-row date-row-btn',
              on: { click: () => actions.openArticle(article) },
            },
            [
              el('div', { className: 'date-block', 'aria-hidden': 'true' }, [
                el('strong', {}, [parts ? parts.day : '—']),
                el('small', {}, [parts ? parts.monthYear : 'ONBEKEND']),
              ]),
              el('div', { className: 'date-row-content' }, [
                el('p', { className: 'date-row-title' }, [article.title]),
                el('p', { className: 'date-row-meta' }, [
                  `${article.legalStatus} · ${article.effectiveLabel}`,
                ]),
              ]),
            ]
          )
        );
      }
    }

    upcomingChildren.push(
      el(
        'button',
        {
          type: 'button',
          className: 'btn-secondary sidebar-btn',
          on: { click: () => actions.navigate('agenda') },
        },
        ['Bekijk wetgevingsagenda →']
      )
    );

    sidebarEl.appendChild(el('section', { className: 'panel' }, upcomingChildren));

    sidebarEl.appendChild(
      el('section', { className: 'panel' }, [
        el('h2', { className: 'sidebar-title' }, ['Onafhankelijk en transparant']),
        el('p', { className: 'quiet' }, [
          'Ieder bericht verwijst naar een officiële bron. Wetsvoorstellen en consultaties zijn duidelijk gescheiden van geldende regels.',
        ]),
        el('p', { className: 'quiet' }, [
          'Onafhankelijk initiatief van MoTech Solutions; geen overheidswebsite en geen juridisch advies.',
        ]),
        el(
          'button',
          {
            type: 'button',
            className: 'btn-secondary sidebar-btn',
            on: { click: () => actions.navigate('bronnen') },
          },
          ['Over onze bronnen →']
        ),
      ])
    );

    sidebarEl.appendChild(
      el('section', { className: 'panel' }, [
        el('h2', { className: 'sidebar-title' }, ['Help ons verbeteren']),
        el('p', { className: 'quiet' }, [
          'Test OpvangRadar NL met jouw team. Welke informatie of actie mis je nog?',
        ]),
        el(
          'button',
          {
            type: 'button',
            className: 'btn-secondary sidebar-btn',
            on: { click: () => actions.navigate('feedback') },
          },
          ['Geef feedback →']
        ),
      ])
    );
  }

  function renderActiveView() {
    if (!viewRootEl) return;
    clearChildren(viewRootEl);

    if (store.state.isLoading) {
      viewRootEl.appendChild(
        el('div', { className: 'empty-state', role: 'status' }, [
          el('p', {}, ['Berichten en actiepunten worden geladen…']),
        ])
      );
      return;
    }

    const view = getViewById(store.state.activePage);
    viewRootEl.appendChild(view.render({ store, actions, repository }));
  }

  function renderAll() {
    renderNav();
    renderHero();
    renderBanners();
    renderMetrics();
    renderActiveView();
    renderSidebar();
  }

  async function loadData() {
    store.setLoading(true);
    renderAll();

    try {
      const [articles, defaultTasks, sourceStatus, drafts] = await Promise.all([
        repository.getPublishedArticles(),
        repository.getDefaultTasks(),
        repository.getSourceStatus(),
        repository.getDraftArticles().catch(() => []),
      ]);
      store.setData({ articles, defaultTasks, sourceStatus, drafts });
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Onbekende netwerkfout';
      store.setLoadError(
        `De nieuws- en actiegegevens konden niet worden opgehaald (${detail}). Controleer je verbinding, probeer opnieuw of gebruik de Pilot v0.1 terugvalversie.`
      );
    }

    renderAll();
  }

  await loadData();
  return { store, actions, repository };
}

function registerServiceWorker() {
  if (typeof globalThis.navigator === 'undefined' || !('serviceWorker' in globalThis.navigator)) {
    return;
  }
  const loc = globalThis.location;
  if (!loc) return;
  const isLocal = loc.hostname === 'localhost' || loc.hostname === '127.0.0.1';
  if (loc.protocol !== 'https:' && !isLocal) {
    return;
  }
  globalThis.navigator.serviceWorker.register('./sw.js').catch(() => {});
}

if (typeof globalThis.document !== 'undefined') {
  const start = () => {
    bootApp().finally(() => {
      registerServiceWorker();
    });
  };
  if (globalThis.document.readyState === 'loading') {
    globalThis.document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
}
