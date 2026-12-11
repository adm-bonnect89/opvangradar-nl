/**
 * OpvangRadar NL — Pipeline Step 2: Domain Relevance Scoring & Category Inference
 *
 * Uses domain configuration (e.g. `config/domain-kinderopvang.json`) so the pipeline
 * remains reusable across future domains without hardcoded topic lists.
 */

import { CATEGORIES } from '../../repositories/articleRepository.js';

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Matches a term against lowercase text. Uses word boundaries for short acronyms (<= 4 chars)
 * to prevent false positives inside unrelated words.
 *
 * @param {string} haystackLower
 * @param {string} term
 * @returns {boolean}
 */
function matchesTerm(haystackLower, term) {
  if (typeof term !== 'string' || !term) return false;
  const t = term.toLowerCase();
  const trimmed = t.trim();
  if (!trimmed) return false;

  // Short acronyms or single short words use word-boundary matching
  if (trimmed.length <= 4 && /^[a-z0-9]+$/.test(trimmed)) {
    const re = new RegExp(`\\b${escapeRegex(trimmed)}\\b`, 'i');
    return re.test(haystackLower);
  }
  return haystackLower.includes(t);
}

/**
 * Infers the best canonical category for an item from `domainConfig.categories`.
 *
 * @param {string} haystackLower
 * @param {object} item
 * @param {object} domainConfig
 * @returns {string}
 */
export function inferCategory(haystackLower, item, domainConfig) {
  const categories = Array.isArray(domainConfig?.categories) ? domainConfig.categories : [];
  let bestCategory = null;
  let bestScore = 0;

  for (const cat of categories) {
    if (!CATEGORIES.includes(cat.id)) continue;
    const keywords = Array.isArray(cat.keywords) ? cat.keywords : [];
    let score = 0;
    for (const kw of keywords) {
      if (matchesTerm(haystackLower, kw)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = cat.id;
    }
  }

  if (bestCategory) return bestCategory;

  // Sensible fallback based on source type
  if (
    item.sourceConfigId === 'officielebekendmakingen' ||
    item.sourceConfigId === 'wetten_overheid' ||
    item.sourceConfigId === 'tweedekamer' ||
    item.sourceConfigId === 'raadvanstate' ||
    item.sourceConfigId === 'internetconsultatie'
  ) {
    return 'Wetgeving';
  }
  if (item.sourceConfigId === 'ggdghor' || item.sourceConfigId === 'vng') {
    return 'Toezicht';
  }
  return 'Kwaliteit';
}

/**
 * Scores a single item for domain relevance.
 *
 * @param {object} item
 * @param {object} domainConfig
 * @returns {{ relevant: boolean, score: number, matchedKeywords: string[], excludedBy: string | null, category: string }}
 */
export function scoreItemRelevance(item, domainConfig) {
  const relevanceCfg = domainConfig?.relevance || {};
  const minScore = typeof relevanceCfg.minScore === 'number' ? relevanceCfg.minScore : 3;
  const keywords = Array.isArray(relevanceCfg.keywords) ? relevanceCfg.keywords : [];
  const exclusions = Array.isArray(relevanceCfg.exclusions) ? relevanceCfg.exclusions : [];

  const titleText = String(item.title || '').toLowerCase();
  const bodyText = `${titleText} ${String(item.description || '').toLowerCase()}`;

  let score = 0;
  let hasStrongDomainMatch = false;
  const matchedKeywords = [];

  for (const kw of keywords) {
    if (!kw || typeof kw.term !== 'string') continue;
    const weight = typeof kw.weight === 'number' ? kw.weight : 1;
    if (matchesTerm(bodyText, kw.term)) {
      score += weight;
      matchedKeywords.push(kw.term);
      if (weight >= 4) {
        hasStrongDomainMatch = true;
      }
    }
  }

  let excludedBy = null;
  for (const ex of exclusions) {
    if (matchesTerm(bodyText, ex)) {
      excludedBy = ex;
      break;
    }
  }

  // Exclusions disqualify unless there is an unmistakable primary kinderopvang match in the title
  const strongTitleMatch = keywords.some(
    (kw) => kw.weight >= 4 && matchesTerm(titleText, kw.term)
  );
  const relevant = (!excludedBy || strongTitleMatch) && score >= minScore;
  const category = inferCategory(bodyText, item, domainConfig);

  return {
    relevant,
    score,
    matchedKeywords,
    excludedBy: excludedBy && !strongTitleMatch ? excludedBy : null,
    category,
    hasStrongDomainMatch,
  };
}

/**
 * Step 2: Filters and enriches items with relevance score and inferred category.
 *
 * @param {object[]} items
 * @param {object} domainConfig
 * @returns {{ relevantItems: object[], filteredOut: object[] }}
 */
export function filterByRelevance(items, domainConfig) {
  const relevantItems = [];
  const filteredOut = [];

  for (const item of items) {
    const assessment = scoreItemRelevance(item, domainConfig);
    if (assessment.relevant) {
      relevantItems.push({
        ...item,
        relevanceScore: assessment.score,
        matchedKeywords: assessment.matchedKeywords,
        category: assessment.category,
      });
    } else {
      filteredOut.push({
        sourceId: item.sourceId,
        title: item.title,
        score: assessment.score,
        excludedBy: assessment.excludedBy,
      });
    }
  }

  return { relevantItems, filteredOut };
}
