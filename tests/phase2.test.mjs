import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getUpcomingAlerts, buildOrganizationDigest } from '../src/services/notificationDigest.js';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('getUpcomingAlerts returns upcoming effective dates within horizon sorted chronologically', async () => {
  const articles = JSON.parse(await readFile(resolve(ROOT_DIR, 'data/published-articles.json'), 'utf8'));
  const alerts = getUpcomingAlerts(articles, {
    now: new Date('2026-12-22T12:00:00Z'),
    withinDays: 30,
    targetGroup: 'BSO',
  });

  assert.ok(alerts.length >= 2, 'Expected upcoming January 2027 alerts for BSO');
  assert.ok(alerts.some((a) => a.articleId === 'toeslag' && a.daysUntilEffective === 10));
  assert.ok(alerts.some((a) => a.articleId === 'bk-evc-2027' && a.daysUntilEffective === 10));
  for (let i = 1; i < alerts.length; i++) {
    assert.ok(alerts[i].daysUntilEffective >= alerts[i - 1].daysUntilEffective);
  }
});

test('buildOrganizationDigest produces PII-free organization readiness summary', async () => {
  const [articles, tasks] = await Promise.all([
    readFile(resolve(ROOT_DIR, 'data/published-articles.json'), 'utf8').then(JSON.parse),
    readFile(resolve(ROOT_DIR, 'data/default-tasks.json'), 'utf8').then(JSON.parse),
  ]);

  const digest = buildOrganizationDigest(articles, tasks, ['a'], {
    organizationName: 'Mijn Kinderopvang',
    targetGroup: 'BSO',
    now: new Date('2026-12-22T12:00:00Z'),
    withinDays: 30,
  });

  assert.equal(digest.organizationName, 'Mijn Kinderopvang');
  assert.equal(digest.targetGroup, 'BSO');
  assert.ok(digest.metrics.totalRelevantArticles >= 7);
  assert.ok(digest.metrics.upcomingAlertsCount >= 2);
  assert.equal(digest.openTasks.some((t) => t.id === 'a'), false);
  assert.ok(digest.openTasks.length >= 5);
});
