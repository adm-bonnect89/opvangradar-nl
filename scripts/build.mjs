/**
 * OpvangRadar NL — Deterministic Zero-Dependency Static Build Script
 * Builds a Netlify-ready `dist/` directory and verifies strict CSP & XSS invariants.
 */

import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

async function pathExists(targetPath) {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function listFilesRecursive(dirPath) {
  const entries = await readdir(dirPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursive(fullPath)));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

export async function buildDist({ rootDir = ROOT_DIR, distDir = DIST_DIR } = {}) {
  // 1. Cleanly recreate dist/
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });

  // 2. Copy core frontend assets (explicitly excluding src/pipeline/)
  await cp(path.join(rootDir, 'src', 'index.html'), path.join(distDir, 'index.html'));
  await cp(path.join(rootDir, 'src', 'styles'), path.join(distDir, 'styles'), { recursive: true });
  await cp(path.join(rootDir, 'src', 'app'), path.join(distDir, 'app'), { recursive: true });
  await cp(path.join(rootDir, 'src', 'repositories'), path.join(distDir, 'repositories'), {
    recursive: true,
  });

  // 3. Copy data/*.json
  const dataSrcDir = path.join(rootDir, 'data');
  const dataDistDir = path.join(distDir, 'data');
  await mkdir(dataDistDir, { recursive: true });
  const dataEntries = await readdir(dataSrcDir, { withFileTypes: true });
  for (const entry of dataEntries) {
    if (entry.isFile() && entry.name.endsWith('.json')) {
      await cp(path.join(dataSrcDir, entry.name), path.join(dataDistDir, entry.name));
    }
  }

  // 4. Copy fallback/index.html byte-identically
  const fallbackDistDir = path.join(distDir, 'fallback');
  await mkdir(fallbackDistDir, { recursive: true });
  await cp(
    path.join(rootDir, 'fallback', 'index.html'),
    path.join(fallbackDistDir, 'index.html')
  );

  // 5. Copy public/* into dist/* if public/ exists
  const publicDir = path.join(rootDir, 'public');
  if (await pathExists(publicDir)) {
    const publicEntries = await readdir(publicDir, { withFileTypes: true });
    for (const entry of publicEntries) {
      await cp(path.join(publicDir, entry.name), path.join(distDir, entry.name), {
        recursive: true,
      });
    }
  }

  // 6. Post-build verification
  const requiredOutputs = [
    'index.html',
    'styles/tokens.css',
    'styles/base.css',
    'styles/components.css',
    'app/main.js',
    'app/security.js',
    'app/state.js',
    'repositories/articleRepository.js',
    'repositories/staticJsonRepository.js',
    'data/published-articles.json',
    'data/default-tasks.json',
    'fallback/index.html',
    'manifest.webmanifest',
    'sw.js',
  ];

  for (const relPath of requiredOutputs) {
    const full = path.join(distDir, relPath);
    if (!(await pathExists(full))) {
      throw new Error(`Build verification failed: missing required output dist/${relPath}`);
    }
  }

  if (await pathExists(path.join(distDir, 'pipeline'))) {
    throw new Error('Build verification failed: dist/pipeline must not be published');
  }

  // Check dist/index.html for strict CSP compliance
  const indexHtml = await readFile(path.join(distDir, 'index.html'), 'utf8');
  if (/\son[a-z]+\s*=/i.test(indexHtml)) {
    throw new Error('Build verification failed: inline on*= event handler found in dist/index.html');
  }
  if (/\sstyle\s*=/i.test(indexHtml) || /<style\b/i.test(indexHtml)) {
    throw new Error('Build verification failed: inline style or <style> tag found in dist/index.html');
  }
  const inlineScripts = [...indexHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(
    ([, attrs, body]) => !/\bsrc\s*=/i.test(attrs) && body.trim().length > 0
  );
  if (inlineScripts.length > 0) {
    throw new Error('Build verification failed: inline <script> body found in dist/index.html');
  }

  // Check dist/app/**/*.js for zero innerHTML assignments
  const appJsFiles = (await listFilesRecursive(path.join(distDir, 'app'))).filter((f) =>
    f.endsWith('.js')
  );
  for (const jsFile of appJsFiles) {
    const content = await readFile(jsFile, 'utf8');
    if (/\binnerHTML\s*=/.test(content)) {
      throw new Error(
        `Build verification failed: forbidden innerHTML assignment in ${path.relative(distDir, jsFile)}`
      );
    }
  }

  return { distDir, appJsCount: appJsFiles.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  buildDist()
    .then(({ distDir, appJsCount }) => {
      console.log(`OpvangRadar NL build succeeded -> ${distDir} (${appJsCount} app JS modules verified)`);
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
