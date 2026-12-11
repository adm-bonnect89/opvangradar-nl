/**
 * OpvangRadar NL — Sources, Methodology & Honest Source-Status View (`Bronnen`)
 */

import {
  formatDutchDate,
  formatTimestamp,
  getLegalStatusLegend,
} from '../formatters.js';
import { el, safeExternalLink } from '../security.js';

const SOURCE_STATUS_LABELS = Object.freeze({
  ok: 'Bereikbaar',
  error: 'Niet bereikbaar (fout)',
  degraded: 'Beperkt bereikbaar',
  manual_only: 'Handmatige controle',
});

const SOURCE_MODE_LABELS = Object.freeze({
  automated: 'Automatische broncontrole',
  manual_only: 'Handmatige broncontrole',
});

/**
 * Renders the Sources & Methodology view including the 7-tier legal status legend
 * and an honest representation of `data/source-status.json`.
 *
 * @param {{ store: ReturnType<import('../state.js').createAppState> }} context
 * @returns {HTMLElement}
 */
export function renderSourcesView({ store }) {
  const { state } = store;
  const report = state.sourceStatus;

  // 1. Editorial methodology & 7-tier legal status legend
  const legendEntries = getLegalStatusLegend().map(({ code, label, definition }) =>
    el('div', { className: 'legend-item' }, [
      el('dt', {}, [el('span', { className: `status-badge status-${code}` }, [label])]),
      el('dd', {}, [definition]),
    ])
  );

  const methodologyPanel = el('section', { className: 'panel' }, [
    el('h2', {}, ['Bronnen en werkwijze']),
    el('p', {}, [
      'OpvangRadar NL is een onafhankelijk nieuws- en overzichtsplatform van MoTech Solutions voor Nederlandse kinderopvangorganisaties. Ieder gepubliceerd bericht verwijst rechtstreeks naar een officiële bron.',
    ]),
    el('p', {}, [
      'Nieuwe of geïmporteerde berichten komen altijd eerst als concept binnen en worden pas na menselijke redactionele controle gepubliceerd. Samenvattingen en actiepunten zijn bedoeld als praktisch overzicht en vormen geen juridisch advies.',
    ]),
    el('h3', {}, ['Juridische statussen (7 niveaus)']),
    el('dl', { className: 'status-legend' }, legendEntries),
  ]);

  // 2. Honest source-status.json report
  const statusChildren = [el('h2', {}, ['Status van officiële bronnen'])];
  const hasReportError = Boolean(report?.error);
  const sources = Array.isArray(report?.sources) ? report.sources : [];
  const failingSources = sources.filter(
    (src) => src.status === 'error' || src.status === 'degraded'
  );

  if (hasReportError || sources.length === 0) {
    statusChildren.push(
      el('div', { className: 'alert-banner', role: 'alert' }, [
        el('strong', {}, ['Geen actuele automatische bronstatus beschikbaar']),
        el('p', {}, [
          report?.error ||
            'Er is nog geen automatisch bronstatusrapport (data/source-status.json) gevonden. De berichten in deze pilot zijn handmatig gecontroleerd; nieuws wordt niet automatisch bijgewerkt.',
        ]),
      ])
    );
  } else {
    statusChildren.push(
      el('p', { className: 'quiet' }, [
        `Laatste broncontrole: ${formatTimestamp(report.generatedAt)}`,
      ])
    );

    if (failingSources.length > 0) {
      statusChildren.push(
        el('div', { className: 'alert-banner', role: 'alert' }, [
          el('strong', {}, [
            `${failingSources.length} ${
              failingSources.length === 1 ? 'bron is' : 'bronnen zijn'
            } momenteel niet of beperkt bereikbaar`,
          ]),
          el('p', {}, [
            'Controleer de onderstaande status per bron. Niet-bereikbare bronnen worden niet stilzwijgend overgeslagen.',
          ]),
        ])
      );
    }

    statusChildren.push(
      el(
        'ul',
        { className: 'source-status-list' },
        sources.map((src) => {
          const pillLabel = SOURCE_STATUS_LABELS[src.status] || src.status;
          const modeLabel = SOURCE_MODE_LABELS[src.mode] || src.mode;
          const detailParts = [modeLabel];
          if (typeof src.httpStatus === 'number') {
            detailParts.push(`HTTP ${src.httpStatus}`);
          }
          if (src.lastCheckedAt) {
            detailParts.push(`Gecontroleerd: ${formatTimestamp(src.lastCheckedAt)}`);
          }

          const itemChildren = [
            el('div', { className: 'source-status-top' }, [
              safeExternalLink(src.url, `${src.name} (${src.domain}) ↗`, {
                className: 'source-link',
              }),
              el('span', { className: `source-pill source-pill-${src.status}` }, [pillLabel]),
            ]),
            el('p', { className: 'quiet' }, [detailParts.join(' · ')]),
          ];

          if (src.errorMessage) {
            itemChildren.push(
              el('p', { className: 'quiet' }, [`Melding: ${src.errorMessage}`])
            );
          }

          return el('li', { className: 'source-status-item' }, itemChildren);
        })
      )
    );
  }

  const statusPanel = el('section', { className: 'panel' }, statusChildren);

  // 3. Verified official sources referenced by published articles
  const verifiedList =
    state.articles.length === 0
      ? el('p', { className: 'quiet' }, ['Er zijn momenteel geen gepubliceerde bronnen geladen.'])
      : el(
          'ul',
          { className: 'verified-sources-list' },
          state.articles.map((article) =>
            el('li', { className: 'verified-source-row' }, [
              safeExternalLink(
                article.sourceUrl,
                `${article.sourceName} — ${article.title} ↗`,
                { className: 'source-link' }
              ),
              el('div', { className: 'source-checked' }, [
                `${article.sourceDomain} · Gecontroleerd: ${formatDutchDate(
                  article.sourceCheckedAt,
                  article.sourceCheckedAt
                )}`,
              ]),
            ])
          )
        );

  const verifiedPanel = el('section', { className: 'panel' }, [
    el('h2', {}, ['Officiële bronnen in dit overzicht']),
    el('p', { className: 'quiet' }, [
      'Alle onderstaande bronlinks openen rechtstreeks op de officiële bronwebsite (HTTPS).',
    ]),
    verifiedList,
  ]);

  return el('div', { className: 'sources-view' }, [
    methodologyPanel,
    statusPanel,
    verifiedPanel,
  ]);
}
