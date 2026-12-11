/**
 * OpvangRadar NL — Pilot Feedback (`Feedback`) View
 */

import { el } from '../security.js';

const RATING_OPTIONS = Object.freeze([
  'Niet beoordeeld',
  'Heel bruikbaar',
  'Redelijk bruikbaar',
  'Nog onvoldoende',
]);

/**
 * Exports feedback as a plain-text `.txt` download using a temporary Blob URL.
 *
 * @param {{ rating: string, text: string }} feedback
 * @param {Document} [doc]
 */
function downloadFeedbackFile(feedback, doc = globalThis.document) {
  const lines = [
    'OpvangRadar NL — Pilotfeedback (BSO AlShams)',
    `Beoordeling: ${feedback.rating}`,
    '',
    'Opmerkingen:',
    feedback.text || '(geen opmerkingen ingevuld)',
    '',
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = doc.createElement('a');
  link.href = url;
  link.download = 'opvangradar-feedback.txt';
  doc.body.appendChild(link);
  link.click();
  doc.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Renders the Feedback view with local persistence and `.txt` export.
 *
 * @param {{ store: ReturnType<import('../state.js').createAppState> }} context
 * @returns {HTMLElement}
 */
export function renderFeedbackView({ store }) {
  const { feedback } = store.state;

  const ratingSelect = el(
    'select',
    {
      id: 'feedback-rating',
      className: 'select-input',
    },
    RATING_OPTIONS.map((option) =>
      el('option', { value: option, selected: feedback.rating === option }, [option])
    )
  );

  const textareaEl = el('textarea', {
    id: 'feedback-text',
    className: 'textarea-input',
    rows: '5',
    placeholder: 'Bijvoorbeeld: welke informatie kost je nu veel tijd of welke bron mis je nog?',
    value: feedback.text,
  });

  const statusEl = el('p', { className: 'quiet', role: 'status' }, [
    'Feedback wordt niet automatisch verstuurd.',
  ]);

  const collect = () => ({
    rating: ratingSelect.value,
    text: textareaEl.value,
  });

  const saveBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn-primary',
      on: {
        click: () => {
          const savedOk = store.saveFeedback(collect());
          statusEl.textContent = savedOk
            ? 'Feedback lokaal bewaard in deze browser.'
            : 'Feedback bewaard voor deze sessie (browseropslag is momenteel beperkt).';
        },
      },
    },
    ['Bewaar lokaal']
  );

  const exportBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn-secondary',
      on: {
        click: () => {
          const current = collect();
          store.saveFeedback(current);
          downloadFeedbackFile(current);
          statusEl.textContent = 'Feedback geëxporteerd als opvangradar-feedback.txt.';
        },
      },
    },
    ['Exporteer feedback']
  );

  return el('div', { className: 'feedback-view' }, [
    el('section', { className: 'panel' }, [
      el('h2', {}, ['Feedback op de pilot']),
      el('p', { className: 'quiet' }, [
        'Test OpvangRadar NL met je team. Wat werkt goed en welke informatie of actiepunten mis je nog?',
      ]),
      el('div', { className: 'status-banner', role: 'note' }, [
        'Privacy: vul geen persoonsgegevens van kinderen, ouders of medewerkers in. Feedback wordt uitsluitend lokaal opgeslagen of op jouw verzoek geëxporteerd.',
      ]),
      el('div', { className: 'feedback-form' }, [
        el('div', { className: 'control-field' }, [
          el('label', { className: 'control-label', htmlFor: 'feedback-rating' }, [
            'Hoe bruikbaar is dit overzicht?',
          ]),
          ratingSelect,
        ]),
        el('div', { className: 'control-field' }, [
          el('label', { className: 'control-label', htmlFor: 'feedback-text' }, [
            'Jouw opmerkingen',
          ]),
          textareaEl,
        ]),
        el('div', { className: 'feedback-actions' }, [saveBtn, exportBtn]),
        statusEl,
      ]),
    ]),
  ]);
}
