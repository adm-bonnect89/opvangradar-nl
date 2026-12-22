/**
 * OpvangRadar NL — Legislative Agenda (`Wetgevingsagenda`) View
 */

import { formatArticleCount } from '../formatters.js';
import { el } from '../security.js';
import { renderArticleCard, renderAudienceFilterBar } from './newsView.js';

/**
 * Renders the Legislative Agenda view sorted by legal priority and effective date.
 *
 * @param {{ store: ReturnType<import('../state.js').createAppState>, actions: Record<string, Function> }} context
 * @returns {HTMLElement}
 */
export function renderAgendaView({ store, actions }) {
  const { state } = store;
  const agendaArticles = store.getAgendaArticles();

  const children = [
    renderAudienceFilterBar({
      currentTarget: state.target,
      onSelectTarget: (targetName) => actions.setTarget(targetName),
    }),
    el('div', { className: 'section-head' }, [
      el('h2', {}, ['Wetgevingsagenda']),
      el('span', { className: 'section-count' }, [formatArticleCount(agendaArticles.length)]),
    ]),
    el('p', { className: 'quiet' }, [
      'Overzicht van vastgestelde ingangsdata, wetsvoorstellen, consultaties en geldende regelgeving. Dit zijn algemene overheidsdata en geen persoonlijke wettelijke deadlines.',
    ]),
  ];

  if (agendaArticles.length === 0) {
    children.push(
      el('div', { className: 'empty-state', role: 'status' }, [
        el('p', {}, ['Er zijn momenteel geen agendaberichten voor het gekozen opvangtype.']),
      ])
    );
  } else {
    for (const article of agendaArticles) {
      children.push(
        renderArticleCard(article, {
          isSaved: store.isSaved(article.id),
          onToggleSave: (id) => actions.toggleSaved(id),
          onOpenArticle: (item) => actions.openArticle(item),
        })
      );
    }
  }

  return el('div', { className: 'agenda-view' }, children);
}
