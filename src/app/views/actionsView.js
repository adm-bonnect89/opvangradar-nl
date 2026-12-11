/**
 * OpvangRadar NL — Action Points (`Actiepunten`) View
 */

import { formatTargets } from '../formatters.js';
import { el, safeExternalLink } from '../security.js';
import { renderAudienceFilterBar } from './newsView.js';

/**
 * Renders the Action Points checklist view with default & custom tasks.
 *
 * @param {{ store: ReturnType<import('../state.js').createAppState>, actions: Record<string, Function> }} context
 * @returns {HTMLElement}
 */
export function renderActionsView({ store, actions }) {
  const { state } = store;
  const { defaultTasks, customTasks } = store.getRelevantTasks();
  const articleById = new Map(state.articles.map((article) => [article.id, article]));

  const inputEl = el('input', {
    id: 'custom-task-input',
    type: 'text',
    className: 'text-input',
    maxlength: '200',
    placeholder: 'Bijvoorbeeld: Ouderbrief tarieven 2027 nakijken',
  });

  const formStatusEl = el('p', {
    className: 'quiet',
    role: 'status',
  });

  const formEl = el(
    'form',
    {
      className: 'task-form',
      on: {
        submit: (event) => {
          event.preventDefault();
          const title = inputEl.value.trim();
          if (!title) {
            formStatusEl.textContent = 'Vul eerst een omschrijving voor het actiepunt in.';
            inputEl.focus();
            return;
          }
          actions.addCustomTask(title);
        },
      },
    },
    [
      el('label', { className: 'control-label', htmlFor: 'custom-task-input' }, [
        'Nieuw actiepunt toevoegen',
      ]),
      el('div', { className: 'task-form-row' }, [
        inputEl,
        el('button', { type: 'submit', className: 'btn-primary' }, ['Toevoegen']),
      ]),
      formStatusEl,
    ]
  );

  const listItems = [];

  for (const task of defaultTasks) {
    const done = store.isTaskDone(task.id);
    const checkboxId = `task-${task.id}`;
    const linkedArticle = articleById.get(task.articleId);
    const metaChildren = [el('span', {}, [`Voor: ${formatTargets(task.targets)}`])];

    if (linkedArticle) {
      metaChildren.push(
        safeExternalLink(linkedArticle.sourceUrl, `Bekijk bron (${linkedArticle.sourceName}) ↗`, {
          className: 'source-link',
        })
      );
    }

    listItems.push(
      el('li', { className: done ? 'task-item is-done' : 'task-item' }, [
        el('div', { className: 'task-main' }, [
          el('input', {
            type: 'checkbox',
            id: checkboxId,
            className: 'task-checkbox',
            checked: done,
            on: { change: () => actions.toggleTaskDone(task.id) },
          }),
          el('div', { className: 'task-body' }, [
            el('label', { className: 'task-label', htmlFor: checkboxId }, [task.title]),
            el('div', { className: 'task-meta' }, metaChildren),
          ]),
        ]),
      ])
    );
  }

  for (const task of customTasks) {
    const done = store.isTaskDone(task.id);
    const checkboxId = `task-${task.id}`;
    listItems.push(
      el('li', { className: done ? 'task-item is-done' : 'task-item' }, [
        el('div', { className: 'task-main' }, [
          el('input', {
            type: 'checkbox',
            id: checkboxId,
            className: 'task-checkbox',
            checked: done,
            on: { change: () => actions.toggleTaskDone(task.id) },
          }),
          el('div', { className: 'task-body' }, [
            el('label', { className: 'task-label', htmlFor: checkboxId }, [task.title]),
            el('div', { className: 'task-meta' }, [
              el('span', { className: 'task-badge' }, ['Eigen actiepunt']),
              el('span', {}, [`Voor: ${formatTargets(task.targets)}`]),
            ]),
          ]),
        ]),
        el(
          'button',
          {
            type: 'button',
            className: 'btn-danger-subtle',
            'aria-label': `Verwijder eigen actiepunt: ${task.title}`,
            on: { click: () => actions.removeCustomTask(task.id) },
          },
          ['Verwijder']
        ),
      ])
    );
  }

  const panelChildren = [
    el('h2', {}, ['Mijn actiepunten']),
    el('p', { className: 'quiet' }, [
      'Aanbevolen controlepunten en eigen taken voor jouw opvangorganisatie. Dit is geen volledige compliance-audit.',
    ]),
    el('div', { className: 'status-banner', role: 'note' }, [
      'Privacy: voer geen persoonsgegevens van kinderen, ouders of medewerkers in. Afvinken en eigen actiepunten blijven uitsluitend lokaal in deze browser.',
    ]),
    formEl,
  ];

  if (listItems.length === 0) {
    panelChildren.push(
      el('div', { className: 'empty-state', role: 'status' }, [
        el('p', {}, ['Geen actiepunten gevonden voor het gekozen opvangtype.']),
      ])
    );
  } else {
    panelChildren.push(el('ul', { className: 'task-list' }, listItems));
  }

  return el('div', { className: 'actions-view' }, [
    renderAudienceFilterBar({
      currentTarget: state.target,
      onSelectTarget: (targetName) => actions.setTarget(targetName),
    }),
    el('section', { className: 'panel' }, panelChildren),
  ]);
}
