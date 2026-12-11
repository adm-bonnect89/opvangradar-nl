/**
 * OpvangRadar NL — Pipeline Step 10: Human-Only Editorial Publish Gate
 *
 * Hard governance rule:
 * Automated ingestion may ONLY create `concept` drafts.
 * Transitioning an article from `concept` to `published` (or `rejected`) REQUIRES
 * explicit human approval (`humanApproved: true` + non-empty `reviewerName`).
 */

import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateArticle } from '../../repositories/articleRepository.js';
import { sanitizeUntrustedText } from '../utils/sanitize.mjs';

/**
 * Transitions a validated `concept` draft to `published` ONLY with explicit human approval.
 *
 * @param {object} draftArticle
 * @param {{ humanApproved: boolean, reviewerName: string, reviewedAt?: string }} approval
 * @returns {{ approved: boolean, article: object | null, error: string | null }}
 */
export function approveDraftForPublish(draftArticle, approval) {
  if (!approval || approval.humanApproved !== true) {
    return {
      approved: false,
      article: null,
      error:
        'Publicatie geweigerd: expliciete menselijke goedkeuring (humanApproved: true) is verplicht.',
    };
  }

  const reviewerName = sanitizeUntrustedText(approval.reviewerName || '', { maxLength: 100 });
  if (!reviewerName) {
    return {
      approved: false,
      article: null,
      error: 'Publicatie geweigerd: naam van menselijke redacteur (reviewerName) is verplicht.',
    };
  }

  if (!draftArticle || typeof draftArticle !== 'object') {
    return {
      approved: false,
      article: null,
      error: 'Publicatie geweigerd: ongeldig conceptartikel.',
    };
  }

  if (draftArticle.editorialStatus !== 'concept') {
    return {
      approved: false,
      article: null,
      error: `Publicatie geweigerd: artikel heeft status "${String(draftArticle.editorialStatus)}" in plaats van "concept".`,
    };
  }

  const candidate = {
    ...draftArticle,
    editorialStatus: 'published',
  };

  const check = validateArticle(candidate);
  if (!check.valid) {
    return {
      approved: false,
      article: null,
      error: `Publicatie geweigerd: artikel voldoet niet aan schema (${check.errors.join('; ')}).`,
    };
  }

  return {
    approved: true,
    article: candidate,
    error: null,
  };
}

/**
 * Marks a `concept` draft as `rejected` after explicit human review.
 *
 * @param {object} draftArticle
 * @param {{ humanReviewed: boolean, reviewerName: string, reason?: string }} rejection
 * @returns {{ rejected: boolean, article: object | null, error: string | null }}
 */
export function rejectDraft(draftArticle, rejection) {
  if (!rejection || rejection.humanReviewed !== true) {
    return {
      rejected: false,
      article: null,
      error: 'Afwijzing geweigerd: expliciete menselijke beoordeling (humanReviewed: true) is verplicht.',
    };
  }

  const reviewerName = sanitizeUntrustedText(rejection.reviewerName || '', { maxLength: 100 });
  if (!reviewerName) {
    return {
      rejected: false,
      article: null,
      error: 'Afwijzing geweigerd: naam van menselijke redacteur (reviewerName) is verplicht.',
    };
  }

  if (!draftArticle || typeof draftArticle !== 'object' || draftArticle.editorialStatus !== 'concept') {
    return {
      rejected: false,
      article: null,
      error: 'Afwijzing geweigerd: artikel is geen geldig concept.',
    };
  }

  const candidate = {
    ...draftArticle,
    editorialStatus: 'rejected',
  };

  const check = validateArticle(candidate);
  if (!check.valid) {
    return {
      rejected: false,
      article: null,
      error: `Afwijzing geweigerd: schemafout (${check.errors.join('; ')}).`,
    };
  }

  return {
    rejected: true,
    article: candidate,
    error: null,
  };
}

async function runCli() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : null;
  };

  const approveId = getArg('--approve');
  const rejectId = getArg('--reject');
  const reviewer = getArg('--reviewer');
  const confirm = args.includes('--confirm');
  const rootDir = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
  const draftPath = resolve(getArg('--drafts') || resolve(rootDir, 'data/draft-queue.json'));
  const publishedPath = resolve(getArg('--published') || resolve(rootDir, 'data/published-articles.json'));

  if (!approveId && !rejectId) {
    console.log(
      'Gebruik: node src/pipeline/steps/10-publishGate.mjs --approve <id> --reviewer "<naam>" [--confirm]'
    );
    console.log('Standaard draait dit script in veilige dry-run modus totdat --confirm wordt meegegeven.');
    return;
  }

  const drafts = JSON.parse(await readFile(draftPath, 'utf8'));
  const targetId = approveId || rejectId;
  const idx = drafts.findIndex((d) => d.id === targetId || d.sourceId === targetId);
  if (idx === -1) {
    console.error(`Concept niet gevonden: ${targetId}`);
    process.exitCode = 1;
    return;
  }

  if (approveId) {
    const res = approveDraftForPublish(drafts[idx], {
      humanApproved: true,
      reviewerName: reviewer || '',
    });
    if (!res.approved) {
      console.error(res.error);
      process.exitCode = 1;
      return;
    }
    if (!confirm) {
      console.log(`[DRY-RUN] Concept "${res.article.id}" zou worden gepubliceerd door ${reviewer}. Geef --confirm mee om op te slaan.`);
      return;
    }
    const published = JSON.parse(await readFile(publishedPath, 'utf8'));
    published.unshift(res.article);
    drafts.splice(idx, 1);
    await writeFile(publishedPath, `${JSON.stringify(published, null, 2)}\n`, 'utf8');
    await writeFile(draftPath, `${JSON.stringify(drafts, null, 2)}\n`, 'utf8');
    console.log(`Gepubliceerd: ${res.article.id} (goedgekeurd door ${reviewer}).`);
  } else if (rejectId) {
    const res = rejectDraft(drafts[idx], {
      humanReviewed: true,
      reviewerName: reviewer || '',
    });
    if (!res.rejected) {
      console.error(res.error);
      process.exitCode = 1;
      return;
    }
    if (!confirm) {
      console.log(`[DRY-RUN] Concept "${res.article.id}" zou worden afgewezen door ${reviewer}. Geef --confirm mee om op te slaan.`);
      return;
    }
    drafts.splice(idx, 1);
    await writeFile(draftPath, `${JSON.stringify(drafts, null, 2)}\n`, 'utf8');
    console.log(`Afgewezen en verwijderd uit conceptwachtrij: ${res.article.id} (door ${reviewer}).`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
