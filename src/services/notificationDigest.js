/**
 * OpvangRadar NL — Fase 2 Organisatie-overzicht & Meldingen (P2)
 *
 * Pure, PII-vrije hulpfuncties voor aankomende ingangsdata, belangrijke wijzigingen
 * en organisatiedashboards (bijv. BSO AlShams). Klaar voor koppeling met
 * Supabase Edge Functions of push-/e-mailmeldingen.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Parses an ISO YYYY-MM-DD date string to UTC midnight timestamp, or null.
 *
 * @param {string | null | undefined} isoDate
 * @returns {number | null}
 */
function parseIsoDayMs(isoDate) {
  if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return null;
  }
  const ts = Date.parse(`${isoDate}T00:00:00Z`);
  return Number.isFinite(ts) ? ts : null;
}

/**
 * Returns published articles whose `effectiveDate` falls within `[now, now + withinDays]`.
 *
 * @param {Array<Record<string, any>>} articles
 * @param {{ now?: Date, withinDays?: number, targetGroup?: string }} [options]
 */
export function getUpcomingAlerts(articles, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const withinDays = Number.isFinite(options.withinDays) ? options.withinDays : 30;
  const targetGroup = options.targetGroup || 'Alles';

  const todayStr = now.toISOString().slice(0, 10);
  const todayMs = parseIsoDayMs(todayStr);
  const horizonMs = todayMs + withinDays * DAY_MS;

  return (Array.isArray(articles) ? articles : [])
    .filter((article) => {
      if (!article || article.editorialStatus !== 'published') return false;
      if (targetGroup !== 'Alles' && (!Array.isArray(article.targets) || !article.targets.includes(targetGroup))) {
        return false;
      }
      const effMs = parseIsoDayMs(article.effectiveDate);
      if (effMs === null) return false;
      return effMs >= todayMs && effMs <= horizonMs;
    })
    .map((article) => {
      const effMs = parseIsoDayMs(article.effectiveDate);
      const daysUntilEffective = Math.round((effMs - todayMs) / DAY_MS);
      return {
        articleId: article.id,
        title: article.title,
        category: article.category,
        effectiveDate: article.effectiveDate,
        effectiveLabel: article.effectiveLabel,
        daysUntilEffective,
        isMajorChange: Boolean(article.isMajorChange),
        sourceUrl: article.sourceUrl,
      };
    })
    .sort((a, b) => a.daysUntilEffective - b.daysUntilEffective);
}

/**
 * Builds a PII-free organization digest (open actions, major changes, upcoming alerts).
 *
 * @param {Array<Record<string, any>>} articles
 * @param {Array<Record<string, any>>} tasks
 * @param {string[] | Set<string>} completedTaskIds
 * @param {{ organizationName?: string, targetGroup?: string, now?: Date, withinDays?: number }} [options]
 */
export function buildOrganizationDigest(articles, tasks, completedTaskIds = [], options = {}) {
  const organizationName = options.organizationName || 'BSO AlShams';
  const targetGroup = options.targetGroup || 'BSO';
  const completedSet = completedTaskIds instanceof Set ? completedTaskIds : new Set(completedTaskIds || []);

  const scopedArticles = (Array.isArray(articles) ? articles : []).filter(
    (a) => a && a.editorialStatus === 'published' && (targetGroup === 'Alles' || (Array.isArray(a.targets) && a.targets.includes(targetGroup)))
  );

  const scopedTasks = (Array.isArray(tasks) ? tasks : []).filter(
    (t) => t && (targetGroup === 'Alles' || (Array.isArray(t.targets) && t.targets.includes(targetGroup)))
  );

  const openTasks = scopedTasks.filter((t) => !completedSet.has(t.id));
  const majorChanges = scopedArticles.filter((a) => Boolean(a.isMajorChange));
  const upcomingAlerts = getUpcomingAlerts(scopedArticles, {
    now: options.now,
    withinDays: options.withinDays,
    targetGroup,
  });

  return {
    organizationName,
    targetGroup,
    generatedAt: (options.now instanceof Date ? options.now : new Date()).toISOString(),
    metrics: {
      totalRelevantArticles: scopedArticles.length,
      majorChangesCount: majorChanges.length,
      upcomingAlertsCount: upcomingAlerts.length,
      totalTasksCount: scopedTasks.length,
      openTasksCount: openTasks.length,
    },
    upcomingAlerts,
    majorChanges: majorChanges.map((a) => ({
      id: a.id,
      title: a.title,
      category: a.category,
      effectiveLabel: a.effectiveLabel,
      whatChanged: a.whatChanged,
      action: a.action,
      sourceUrl: a.sourceUrl,
    })),
    openTasks: openTasks.map((t) => ({
      id: t.id,
      articleId: t.articleId,
      title: t.title,
    })),
  };
}
