/**
 * OpvangRadar NL — Saved Articles (`Opgeslagen`) View
 */

import { formatArticleCount } from '../formatters.js';
import { el } from '../security.js';
import { renderArticleCard } from './newsView.js';

/**
 * Renders the Saved Articles view with live removal and empty state.
 *
 * @param {{ store: ReturnType<import('../state.js').createAppState>, actions: Record<string, Function> }} context
 * @returns {HTMLElement}
 */
export function renderSavedView({ store, actions }) {
  const savedArticles = store.getSavedArticles();

  const children = [
    el('div', { className: 'section-head' }, [
      el('h2', {}, ['Opgeslagen berichten']),
      el('span', { className: 'section-count' }, [formatArticleCount(savedArticles.length)]),
    ]),
    el('p', { className: 'quiet' }, [
      'Berichten die je hebt bewaard om later met je team te bespreken. Bewaard in de lokale opslag van deze browser.',
    ]),
  ];

  if (savedArticles.length === 0) {
    children.push(
      el('div', { className: 'empty-state', role: 'status' }, [
        el('p', {}, ['Je hebt nog geen berichten opgeslagen.']),
        el(
          'button',
          {
            type: 'button',
            className: 'btn-secondary',
            on: { click: () => actions.navigate('nieuws') },
          },
          ['Ga naar Nieuws']
        ),
      ])
    );
  } else {
    for (const article of savedArticles) {
      children.push(
        renderArticleCard(article, {
          isSaved: true,
          onToggleSave: (id) => actions.toggleSaved(id),
          onOpenArticle: (item) => actions.openArticle(item),
        })
      );
    }
  }

  return el('div', { className: 'saved-view' }, children);
}
