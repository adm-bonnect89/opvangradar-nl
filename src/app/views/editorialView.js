/**
 * OpvangRadar NL — Editorial Review Queue (`Redactie`) View
 */

import {
  formatDutchDate,
  formatReadingTime,
  formatTargets,
  getLegalStatusLabel,
} from '../formatters.js';
import { el, safeExternalLink } from '../security.js';

/**
 * Formats Dutch count label for pending concept drafts.
 *
 * @param {number} count
 * @returns {string}
 */
function formatDraftCount(count) {
  return count === 1
    ? '1 conceptbericht ter beoordeling'
    : `${count} conceptberichten ter beoordeling`;
}

/**
 * Renders a single concept draft card with human approve/reject controls.
 *
 * @param {import('../../repositories/articleRepository.js').Article} draft
 * @param {{ onApprove: (id: string) => void, onReject: (id: string) => void }} callbacks
 * @returns {HTMLElement}
 */
function renderDraftCard(draft, { onApprove, onReject }) {
  const statusLabel = getLegalStatusLabel(draft.legalStatusCode, draft.legalStatus);
  const metaChildren = [
    el('span', { className: 'concept-badge' }, ['Concept']),
    el(
      'span',
      { className: `status-badge status-${draft.legalStatusCode}` },
      [statusLabel]
    ),
  ];

  if (draft.isMajorChange) {
    metaChildren.push(
      el('span', { className: 'major-badge' }, ['Belangrijke wijziging'])
    );
  }

  metaChildren.push(
    el('span', { className: 'meta-category' }, [draft.category]),
    el('span', {}, [`· ${formatDutchDate(draft.publishedAt)}`]),
    el('span', {}, [`· ${formatReadingTime(draft.readingTimeMinutes)}`])
  );

  const sourceLink = safeExternalLink(
    draft.sourceUrl,
    `${draft.sourceName} (${draft.sourceDomain}) ↗`,
    {
      className: 'source-link',
      ariaLabel: `Open officiële bron: ${draft.sourceName} op ${draft.sourceDomain} (opent in nieuw tabblad)`,
    }
  );

  const cardChildren = [
    el('div', { className: 'card-meta' }, metaChildren),
    el('h3', { className: 'card-title' }, [draft.title]),
    el('p', { className: 'card-applicability' }, [
      el('strong', {}, ['Voor: ']),
      formatTargets(draft.targets),
      ' · ',
      el('strong', {}, ['Ingangsdatum: ']),
      draft.effectiveLabel,
    ]),
    el('p', { className: 'card-what-changed' }, [
      el('span', { className: 'card-what-changed-label' }, ['Wat is er veranderd? ']),
      draft.whatChanged,
    ]),
  ];

  if (draft.summary && draft.summary.trim() !== draft.whatChanged.trim()) {
    cardChildren.push(el('p', { className: 'card-summary' }, [draft.summary]));
  }

  cardChildren.push(
    el('div', { className: 'action-callout' }, [
      el('strong', { className: 'action-callout-title' }, ['Voorgesteld actiepunt']),
      el('p', {}, [draft.action]),
    ]),
    el('div', { className: 'card-footer' }, [
      el('div', { className: 'source-block' }, [
        sourceLink,
        el('span', { className: 'source-checked' }, [
          `Bron gecontroleerd: ${formatDutchDate(draft.sourceCheckedAt, draft.sourceCheckedAt)}`,
        ]),
      ]),
    ]),
    el('div', { className: 'editorial-actions' }, [
      el(
        'button',
        {
          type: 'button',
          className: 'btn-primary',
          on: { click: () => onApprove(draft.id) },
        },
        ['Goedkeuren & publiceren']
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'btn-danger-subtle',
          on: { click: () => onReject(draft.id) },
        },
        ['Afwijzen']
      ),
    ])
  );

  return el(
    'article',
    {
      className: draft.isMajorChange ? 'card card-major' : 'card',
      dataset: { articleId: draft.id },
    },
    cardChildren
  );
}

/**
 * Renders the Editorial Review Queue (`Redactie`) view.
 *
 * @param {{ store: ReturnType<import('../state.js').createAppState>, actions: Record<string, Function> }} context
 * @returns {HTMLElement}
 */
export function renderEditorialView({ store, actions }) {
  const { drafts, editorialStatusMessage } = store.state;

  const infoBanner = el('div', { className: 'status-banner', role: 'note' }, [
    'Automatisch verzamelde berichten komen standaard als concept binnen en verschijnen pas na menselijke goedkeuring in het nieuwsoverzicht. Lokale goedkeuringen of afwijzingen worden bewaard in deze browser totdat je het bijgewerkte JSON-bestand exporteert.',
  ]);

  const toolbar = el('div', { className: 'editorial-toolbar' }, [
    el('span', { className: 'section-count' }, [formatDraftCount(drafts.length)]),
    el(
      'button',
      {
        type: 'button',
        className: 'btn-primary',
        on: { click: () => actions.exportPublishedJson() },
      },
      ['Exporteer published-articles.json']
    ),
  ]);

  const statusNode = el(
    'p',
    {
      className: editorialStatusMessage ? 'status-banner' : 'quiet',
      role: 'status',
    },
    [
      editorialStatusMessage ||
        'Kies per conceptbericht voor Goedkeuren & publiceren of Afwijzen.',
    ]
  );

  const children = [infoBanner, toolbar, statusNode];

  if (drafts.length === 0) {
    children.push(
      el('div', { className: 'empty-state', role: 'status' }, [
        el('p', {}, [
          'Er staan momenteel geen conceptberichten klaar voor redactionele beoordeling.',
        ]),
      ])
    );
  } else {
    const listEl = el(
      'div',
      { className: 'results-list' },
      drafts.map((draft) =>
        renderDraftCard(draft, {
          onApprove: (id) => actions.approveDraft(id),
          onReject: (id) => actions.rejectDraft(id),
        })
      )
    );
    children.push(listEl);
  }

  return el('div', { className: 'editorial-view' }, children);
}
