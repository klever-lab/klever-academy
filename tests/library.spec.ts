import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import type { Library, Resource } from '../src/model';
import { validateLibrary } from '../src/model';
import { testDisciplines, testTaxonomy } from './fixtures';
import { chooseOption } from './helpers';

const published = JSON.parse(readFileSync('data/library.json', 'utf8')) as Library;

const date = '2026-10-26T12:00:00Z';
const fixture: Library = {
  version: 1,
  taxonomy: testTaxonomy,
  disciplines: testDisciplines,
  resources: [
    {
      id: 'vectors',
      title: 'Vectors and transformations',
      creator: 'Test author',
      format: 'YouTube playlist',
      tier: 3,
      topics: ['T10001', 'T10005'],
      keywords: ['linear-algebra', 'neuroscience'],
      url: 'https://example.com/vectors',
      description: 'A visual introduction.',
      notes: 'Linear transformations preserve addition and scaling.',
      status: 'completed',
      progress: 100,
      createdAt: date,
      updatedAt: date,
    },
    {
      id: 'python',
      title: 'Python basics',
      creator: 'Test teacher',
      format: 'Course',
      tier: 2,
      topics: ['T10002'],
      keywords: ['programming', 'neuroscience'],
      url: 'https://example.com/python',
      description: '',
      notes: 'Functions and small programs.',
      status: 'learning',
      progress: 40,
      createdAt: date,
      updatedAt: date,
    },
    {
      id: 'writing',
      title: 'Clear prose',
      creator: 'Test writer',
      format: 'Book',
      tier: 1,
      topics: ['T10003'],
      keywords: [],
      url: '',
      description: '',
      notes: '',
      status: 'planned',
      progress: 0,
      createdAt: date,
      updatedAt: date,
    },
  ],
  practice: [
    { id: 'essay', title: 'Explaining a matrix', format: 'Essay', subject: 'Mathematics', resourceId: 'vectors', url: '', content: 'A matrix describes a transformation.\n\nThe basis vectors show what it does.', status: 'finished', createdAt: date, updatedAt: date },
    { id: 'video', title: 'A recorded explanation', format: 'Video', subject: 'Mathematics', resourceId: null, url: 'https://example.com/my-video', content: 'A short demonstration.', status: 'finished', createdAt: date, updatedAt: date },
  ],
};

async function useFixture(page: Page, read: () => Library = () => fixture) {
  await page.route('**/api/library', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(validateLibrary(read())) }));
  await page.goto('/');
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>(resolve => server.close(() => resolve()));
  return port;
}

async function startIsolatedServer() {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'academy-playwright-'));
  const port = await freePort();
  const baseURL = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server/index.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ACADEMY_PORT: String(port),
      ACADEMY_DATA: dataDirectory,
      ACADEMY_DIST: join(process.cwd(), 'dist'),
      ACADEMY_LIBRARY: join(process.cwd(), 'data/library.json'),
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  let ready = false;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Test server exited early: ${stderr}`);
    try {
      if ((await fetch(`${baseURL}/healthz`)).ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!ready) {
    child.kill('SIGTERM');
    throw new Error(`Test server did not become healthy: ${stderr}`);
  }
  return {
    baseURL,
    databaseFile: join(dataDirectory, 'academy.sqlite'),
    async stop() {
      if (child.exitCode === null) child.kill('SIGTERM');
      await Promise.race([once(child, 'exit'), new Promise(resolve => setTimeout(resolve, 3000))]);
      if (child.exitCode === null) child.kill('SIGKILL');
      await rm(dataDirectory, { recursive: true, force: true });
    },
  };
}

const themeTokens = {
  dark: { canvas: 'rgb(8, 11, 13)', colorScheme: 'dark', themeColor: '#080b0d', label: 'Switch to light theme', icon: 'sun' },
  light: { canvas: 'rgb(236, 239, 236)', colorScheme: 'light', themeColor: '#ecefec', label: 'Switch to dark theme', icon: 'moon' },
};

async function expectTheme(page: Page, theme: keyof typeof themeTokens) {
  const expected = themeTokens[theme];
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', expected.themeColor);
  const toggle = page.getByRole('button', { name: expected.label, exact: true });
  await expect(toggle).toBeVisible();
  await expect(toggle.locator(`svg.lucide-${expected.icon}`)).toHaveCount(1);
  expect(await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return { canvas: style.backgroundColor, colorScheme: style.colorScheme };
  })).toEqual({ canvas: expected.canvas, colorScheme: expected.colorScheme });
}

test('serves the committed catalog from SQLite using only first-party requests and no browser storage', async ({ page, baseURL }) => {
  const siteOrigin = new URL(baseURL!).origin;
  const errors: string[] = [], externalRequests: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== siteOrigin) externalRequests.push(url.href);
  });
  await page.addInitScript(() => {
    const forbidden = () => { throw new Error('The published page must not use browser storage'); };
    Storage.prototype.getItem = forbidden; Storage.prototype.setItem = forbidden; Storage.prototype.removeItem = forbidden;
  });
  await page.goto('/');
  await expect(page.locator('tbody tr')).toHaveCount(published.resources.length);
  await expect(page.getByRole('button', { name: /sign in|add resource|create practice/i })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'View source' })).toHaveAttribute('href', 'https://github.com/klever-lab/klever-academy');
  await expect(page.getByRole('link', { name: 'KLEVER Academy home', exact: true })).toHaveText('KLEVER Academy');
  await expect(page).toHaveTitle('KLEVER Academy · Resources');

  const health = await page.request.get(`${baseURL}/healthz`);
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ ok: true });
  const api = await page.request.get(`${baseURL}/api/library`);
  expect(api.status()).toBe(200);
  expect(api.headers()['cache-control']).toBe('no-store');
  expect(await api.json()).toEqual(validateLibrary(published));

  const taxonomyApi = await page.request.get(`${baseURL}/api/taxonomy`);
  expect(taxonomyApi.status()).toBe(200);
  expect(taxonomyApi.headers()['cache-control']).toBe('no-store');
  expect(await taxonomyApi.json()).toEqual(published.taxonomy);

  const fallback = await page.request.get(`${baseURL}/practice`);
  expect(fallback.status()).toBe(200);
  expect(await fallback.text()).toContain('<div id="root"></div>');
  await page.goto('/practice');
  await expect(page.locator('.app-shell')).toBeVisible();
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await expect(page).toHaveTitle('KLEVER Academy · Practice');
  if (published.practice.length) await expect(page.locator('tbody tr')).toHaveCount(published.practice.length);
  else await expect(page.getByRole('heading', { name: 'No practice published yet' })).toBeVisible();

  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, '']);
  expect(errors).toEqual([]); expect(externalRequests).toEqual([]);
});

test('shows a loading state while the catalog request is pending', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/library', async route => { await pending; await route.continue(); });
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Loading the published catalog…');
  release();
  await expect(page.locator('tbody tr')).toHaveCount(published.resources.length);
});

test('shows a read-only error state when the catalog request fails', async ({ page }) => {
  await page.route('**/api/library', route => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Library unavailable"}' }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Library unavailable', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('status 500');
  await expect(page.locator('tbody')).toHaveCount(0);
});

test('reload reflects catalog changes written to the live SQLite database', async ({ page }) => {
  const server = await startIsolatedServer();
  try {
    await page.goto(server.baseURL);
    await expect(page.locator('tbody tr')).toHaveCount(published.resources.length);
    const target = published.resources[0];
    const marker = 'Notes updated directly in SQLite during the test.';
    const db = new DatabaseSync(server.databaseFile);
    try {
      db.prepare('UPDATE resources SET notes = ? WHERE id = ?').run(marker, target.id);
    } finally {
      db.close();
    }
    await page.reload();
    await page.getByRole('button', { name: `Details for ${target.title}`, exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText(marker);
    const api = await page.request.get(`${server.baseURL}/api/library`);
    const updated = await api.json() as Library;
    expect(updated.resources.find(resource => resource.id === target.id)?.notes).toBe(marker);
  } finally {
    await server.stop();
  }
});

test('theme starts from the system preference and follows live changes before a manual choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await useFixture(page);
  await expectTheme(page, 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expectTheme(page, 'light');
});

test('manual theme choices stop system updates across controls and navigation until reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await useFixture(page);
  await expectTheme(page, 'dark');

  await page.getByRole('button', { name: 'Switch to light theme', exact: true }).click();
  await expectTheme(page, 'light');
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'light');

  await page.keyboard.press('Alt+Shift+t');
  await expectTheme(page, 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'dark');

  await page.getByRole('button', { name: 'Open search and commands', exact: true }).click();
  await page.getByRole('combobox', { name: 'Search commands', exact: true }).fill('theme');
  await page.keyboard.press('Enter');
  await expectTheme(page, 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'light');

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Practice/ }).click();
  await expectTheme(page, 'light');
  await page.getByRole('link', { name: 'Resources', exact: true }).click();
  await expectTheme(page, 'light');

  await page.keyboard.press('Alt+Shift+t');
  await expectTheme(page, 'dark');
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, '']);
  await page.reload();
  await expectTheme(page, 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'light');
});

test('the head applies the startup theme before the application module runs', async ({ page }) => {
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/assets\/[^/]+\.js$/, async route => { await blocked; await route.continue(); });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('meta[name="theme-color"]', { state: 'attached' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#ecefec');
  await expect(page.locator('#root')).toBeEmpty();
  release();
  await expect(page.locator('.app-shell')).toBeVisible();
  await expectTheme(page, 'light');
});

test('five-level OpenAlex filters narrow descendants, allow direct deeper filtering, and compose with independent keywords and search', async ({ page }) => {
  await useFixture(page);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();

  // Direct deeper selection works without picking parents first
  await chooseOption(page, 'Filter by topic', 'Linear Algebra and Matrix Analysis');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Vectors and transformations');

  // Selecting an incompatible Domain clears descendant Topic selection; compatible Domain preserves or narrows Field options
  await chooseOption(page, 'Filter by domain', 'Social Sciences');
  await expect(page.getByRole('combobox', { name: 'Filter by topic', exact: true })).toHaveValue('All topics');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Clear prose');

  // Domain narrows Field options
  await page.getByRole('combobox', { name: 'Filter by field', exact: true }).click();
  await expect(page.getByRole('listbox', { name: 'Filter by field', exact: true }).getByRole('option')).toHaveText(['All fields', 'Psychology']);
  await page.keyboard.press('Escape');

  await chooseOption(page, 'Filter by domain', 'All domains');

  // Keyword stays independent and composes with Domain/Field/Subfield/Format
  await chooseOption(page, 'Filter by keyword', 'neuroscience');
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await chooseOption(page, 'Filter by domain', 'Physical Sciences');
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await chooseOption(page, 'Filter by field', 'Mathematics');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Vectors and transformations');
  await expect(page.getByRole('combobox', { name: 'Filter by keyword', exact: true })).toHaveValue('neuroscience');

  await chooseOption(page, 'Filter by format', 'YouTube playlist');
  await page.getByRole('searchbox').fill('T10001');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Vectors and transformations');

  await page.getByRole('searchbox').fill('Cognitive Neuroscience');
  await expect(page.locator('tbody tr')).toHaveCount(1);

  await page.getByRole('searchbox').fill('no matching entry');
  await expect(page.getByRole('heading', { name: 'No matches here' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await page.getByRole('button', { name: 'Sort by Resource', exact: true }).click();
  await expect(page.locator('tbody tr').first()).toContainText('Clear prose');
  await page.getByRole('button', { name: 'Completed 1', exact: true }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Vectors and transformations');
});

test('resources needing prerequisites are separate from resources ready to learn', async ({ page }) => {
  const data = structuredClone(fixture);
  data.resources[2].tier = 2;
  await useFixture(page, () => data);
  await page.getByRole('button', { name: 'To learn 0', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No matches here', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Prerequisites needed 1', exact: true }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Clear prose');
  await expect(page.locator('tbody')).toContainText('Prerequisites needed');
  await expect(page.locator('tbody')).not.toContainText('Not started');
  await page.getByRole('button', { name: 'Details for Clear prose', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('Prerequisites needed', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('progressbar')).toHaveAttribute('value', '0');
  await expect(page.getByRole('dialog')).toContainText('Tier I overview of Psychology');
  await expect(page.getByRole('dialog').getByRole('list', { name: 'Topics', exact: true })).toContainText('Social Sciences › Psychology › Experimental and Cognitive Psychology › Cognitive Processes and Writing');
  await expect(page.getByRole('dialog').getByRole('list', { name: 'Keywords', exact: true })).toHaveCount(0);
  data.resources.push(...['first', 'second'].map((id): Resource => ({
    ...data.resources[2], id, tier: 1, overview: id === 'first', status: 'completed', progress: 100,
  })));
  await page.reload();
  await page.getByRole('button', { name: 'To learn 1', exact: true }).click();
  await page.getByRole('button', { name: 'Details for Clear prose', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('All requirements met');
});

test('readiness counts only completed resources in the primary OpenAlex field and target specialty', () => {
  const target: Resource = { ...fixture.resources[2], topics: ['T10001'], tier: 5, specialty: 'Topology' };
  const completed = ([1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4] as const).map((tier, i): Resource => ({
    ...fixture.resources[0],
    id: String(i),
    tier,
    topics: ['T10001'],
    overview: i === 0 ? true : undefined,
    areas: i === 2 ? ['Algebra', 'Geometry'] : i === 5 ? ['Calculus', 'Probability'] : undefined,
    specialty: tier === 4 ? 'Topology' : undefined,
  }));
  const status = (resources: Resource[]) => validateLibrary({ ...fixture, practice: [], resources: [target, ...resources] }).resources[0].status;
  expect(status(completed)).toBe('planned');
  for (const index of [0, 2, 5, 9]) {
    const incomplete = structuredClone(completed);
    incomplete[index].status = 'learning'; incomplete[index].progress = 99;
    expect(status(incomplete)).toBe('prerequisites');
  }
  for (const [index, patch] of [
    [0, { overview: false }],
    [2, { areas: ['Algebra'] }],
    [5, { areas: ['Algebra', 'Geometry'] }],
    [9, { topics: ['T10003', 'T10001'] }],
    [9, { specialty: 'Number theory' }],
  ] as const) {
    expect(status(completed.map((item, i) => i === index ? { ...item, ...structuredClone(patch) } as Resource : item))).toBe('prerequisites');
  }
});

test('invalid readiness classifications fail validation', () => {
  const data = structuredClone(fixture);
  for (const patch of [{ status: 'prerequisites' }, { tier: 5 }, { areas: ['Unknown'] }, { overview: true }, { topics: ['T99999'] }]) {
    expect(() => validateLibrary({ ...data, resources: [{ ...data.resources[0], ...patch }, ...data.resources.slice(1)] })).toThrow();
  }
  expect(() => validateLibrary({ ...data, practice: [{ ...data.practice[0], status: 'prerequisites' }] })).toThrow('Invalid practice');
});

test('resource tiers filter and sort independently of progress and explain the five levels', async ({ page }) => {
  await useFixture(page);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const tiers = page.getByRole('combobox', { name: 'Filter by tier', exact: true });
  await tiers.click();
  await expect(page.getByRole('listbox', { name: 'Filter by tier', exact: true }).getByRole('option')).toHaveText(['All tiers', 'Tier I', 'Tier II', 'Tier III', 'Tier IV', 'Tier V']);
  await chooseOption(page, 'Filter by tier', 'Tier II');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Python basics');
  await expect(page.locator('tbody td[data-column-key="tier"]')).toHaveText('II');
  await page.getByRole('button', { name: 'Details for Python basics' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Tier II', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('value', '40');
  await page.keyboard.press('Escape');
  await chooseOption(page, 'Filter by tier', 'Tier III');
  await expect(page.locator('tbody')).toContainText('Vectors and transformations');
  await expect(page.locator('tbody')).toContainText('Completed');
  await chooseOption(page, 'Filter by tier', 'Tier V');
  await expect(page.getByRole('heading', { name: 'No matches here' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(tiers).toHaveValue('All tiers');
  await page.getByRole('button', { name: 'Sort by Tier', exact: true }).click();
  await expect(page.locator('tbody tr').nth(0)).toContainText('Clear prose');
  await expect(page.locator('tbody tr').nth(1)).toContainText('Python basics');
  await expect(page.locator('tbody tr').nth(2)).toContainText('Vectors and transformations');
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  for (const value of ['I', 'II', 'III', 'IV', 'V']) await expect(dialog.getByRole('rowheader', { name: `Tier ${value}`, exact: true })).toBeVisible();
  await expect(dialog.getByRole('row', { name: /^Tier V / })).toContainText('2 Tier I + 3 Tier II + 4 Tier III + 4 Tier IV');
  await page.keyboard.press('Escape');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Practice/ }).click();
  await expect(tiers).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'Tier', exact: true })).toHaveCount(0);
});

test('header search filters commands and returns focus after actions and dismissal', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await useFixture(page);
  const launcher = page.getByRole('button', { name: 'Open search and commands', exact: true });
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: 'Search and commands', exact: true });
  const input = dialog.getByRole('combobox', { name: 'Search commands', exact: true });
  await expect(input).toBeFocused();
  await expect(launcher).toHaveAttribute('aria-expanded', 'true');
  await expect(dialog.getByRole('option')).toHaveCount(5);
  await expect(dialog.getByRole('option', { name: 'Jump to…', exact: true })).toHaveAttribute('aria-selected', 'true');
  await input.fill('tHeMe');
  await expect(dialog.getByRole('option', { name: 'Toggle theme', exact: true })).toBeVisible();
  await expect(dialog.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(launcher).toBeFocused();

  await launcher.click();
  await input.fill('no matching command');
  await expect(dialog.getByText('No matching commands', { exact: true })).toBeVisible();
  expect(await input.getAttribute('aria-activedescendant')).toBeNull();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(launcher).toBeFocused();

  await launcher.click();
  await input.fill('collection');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.getByRole('searchbox').fill('Python');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Python basics');
});

test('command navigation and shortcuts work on phones without page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await useFixture(page);
  const launcher = page.getByRole('button', { name: 'Open search and commands', exact: true });
  await expect(launcher).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await launcher.click();
  await page.keyboard.press('Enter');
  const pages = page.getByRole('dialog', { name: 'Jump to a page', exact: true });
  const input = pages.getByRole('combobox', { name: 'Jump to a page', exact: true });
  await expect(input).toBeFocused();
  await expect(pages.getByRole('option')).toHaveCount(3);
  await input.fill('practice');
  await expect(pages.getByRole('option', { name: 'Practice', exact: true })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Practice/ })).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Alt+1');
  await expect(page.getByRole('link', { name: 'Resources', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Alt+j');
  await expect(pages).toBeVisible();
  await expect(input).toHaveValue('');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.mouse.click(1, 1);
  await expect(pages).toHaveCount(0);
  await expect(launcher).toBeFocused();

  await page.keyboard.press('Control+Space');
  const commands = page.getByRole('dialog', { name: 'Search and commands', exact: true });
  await commands.getByRole('combobox').fill('shortcuts');
  await page.keyboard.press('Enter');
  const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true });
  await expect(shortcuts).toBeVisible();
  await expect(shortcuts).toContainText('Space');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press('Escape');
  await expect(launcher).toBeFocused();
  await page.keyboard.press('Alt+Shift+t');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('details show topic lineage, keywords, read-only progress, notes, and related writing', async ({ page }) => {
  await useFixture(page);
  await page.getByRole('button', { name: 'Details for Vectors and transformations' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('list', { name: 'Topics', exact: true }).getByRole('listitem')).toHaveText([
    'Physical Sciences › Mathematics › Applied Mathematics › Linear Algebra and Matrix Analysis',
    'Life Sciences › Neuroscience › Cognitive Neuroscience › Neural and Behavioral Studies',
  ]);
  await expect(dialog.getByRole('list', { name: 'Keywords', exact: true }).getByRole('listitem')).toHaveText(['linear algebra', 'neuroscience']);
  await expect(dialog).toContainText('Linear transformations preserve addition and scaling.');
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('value', '100');
  await expect(dialog.locator('input, textarea, select')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: /edit|remove|create|mark completed/i })).toHaveCount(0);
  await expect(dialog.getByRole('link', { name: 'Open resource', exact: true })).toHaveAttribute('href', 'https://example.com/vectors');
  await dialog.getByRole('button', { name: /Explaining a matrix/ }).click();
  await expect(dialog).toContainText('The basis vectors show what it does.');
  await expect(dialog).toContainText('Finished');
});

test('related and independent practice can be browsed and linked work opens safely', async ({ page }) => {
  await useFixture(page);
  await page.getByRole('button', { name: 'View practice for Vectors and transformations' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Explaining a matrix');
  await page.getByRole('button', { name: 'Clear resource filter' }).click();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await chooseOption(page, 'Filter by resource', 'Independent practice');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Details for A recorded explanation' }).click();
  const link = page.getByRole('link', { name: 'Open work', exact: true });
  await expect(link).toHaveAttribute('href', 'https://example.com/my-video');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
});

test('Help sits in the top header on desktop and phone viewports, opens by click, ?, or command palette, and includes read-only guide links', async ({ page }) => {
  await useFixture(page);
  const launcher = page.getByRole('button', { name: 'Open search and commands', exact: true });
  const help = page.getByRole('button', { name: 'Help', exact: true });
  const source = page.getByRole('link', { name: 'View source', exact: true });

  await expect(help).toBeVisible();
  await expect(help).toHaveAttribute('aria-keyshortcuts', '?');
  await expect(help.locator('svg')).toBeVisible();
  const topbarBox = (await page.locator('.topbar-utilities').boundingBox())!;
  const helpBox = (await help.boundingBox())!;
  const sourceBox = (await source.boundingBox())!;
  expect(helpBox.x).toBeGreaterThanOrEqual(topbarBox.x);
  expect(helpBox.x + helpBox.width).toBeLessThanOrEqual(topbarBox.x + topbarBox.width + 1);
  expect(Math.abs(helpBox.y - sourceBox.y)).toBeLessThan(8);

  // Reachable via Tab directly from the top header
  await launcher.focus();
  await page.keyboard.press('Tab');
  await expect(help).toBeFocused();

  for (const [path, title] of [['resources', 'About learning resources'], ['practice', 'About practice']]) {
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: path === 'resources' ? 'Resources' : /^Practice/ }).click();
    await expect.poll(() => page.locator('main h1').evaluate(heading => {
      const bounds = heading.getBoundingClientRect(); return bounds.width <= 1 && bounds.height <= 1;
    })).toBe(true);

    // Click opens Help and Escape restores focus to the Help button
    await help.click();
    const dialog = page.getByRole('dialog', { name: title, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/read-only/i);
    await expect(dialog).toContainText(/reset when you reload/i);
    await expect(dialog.getByRole('link', { name: 'Catalog editing guide', exact: true })).toHaveAttribute('href', 'https://github.com/klever-lab/klever-academy/blob/main/docs/learning-data.md');
    await expect(dialog.getByRole('link', { name: 'Publishing guide', exact: true })).toHaveAttribute('href', 'https://github.com/klever-lab/klever-academy/blob/main/docs/publishing.md');
    await expect(dialog.getByRole('link', { name: 'KLEVER', exact: true })).toHaveAttribute('href', 'https://github.com/klever-lab');
    // '?' is ignored when a modal is already open
    await page.keyboard.press('?');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(help).toBeFocused();

    // '?' opens Help from non-input focus and Escape restores focus to that control
    const allTab = page.getByRole('button', { name: path === 'resources' ? /^All resources/ : /^All practice/ });
    await allTab.focus();
    await page.keyboard.press('?');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(allTab).toBeFocused();

    // Command palette opens Help and Escape restores focus to the launcher
    await page.keyboard.press('Control+k');
    const commands = page.getByRole('dialog', { name: 'Search and commands', exact: true });
    await commands.getByRole('combobox', { name: 'Search commands', exact: true }).fill('help');
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(launcher).toBeFocused();
  }

  // '?' is ignored while typing in search input
  const searchbox = page.getByRole('searchbox');
  await searchbox.focus();
  await searchbox.type('?');
  await expect(searchbox).toHaveValue('?');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await searchbox.fill('');
  await help.focus();

  // Keyboard shortcuts modal lists Help (?)
  await page.keyboard.press('Alt+/');
  const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true });
  await expect(shortcuts).toBeVisible();
  await expect(shortcuts.locator('div', { has: page.getByText('Help', { exact: true }) })).toContainText('?');
  await page.keyboard.press('Escape');

  // Phone viewport (~375px): Help stays clearly visible in one row beside the brand with no clipping or overflow
  await page.setViewportSize({ width: 375, height: 844 });
  for (const linkName of ['Resources', /^Practice/]) {
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: linkName }).click();
    await expect(help).toBeVisible();
    const brandBox = (await page.getByRole('link', { name: 'KLEVER Academy home', exact: true }).boundingBox())!;
    const phoneHelpBox = (await help.boundingBox())!;
    expect(phoneHelpBox.height).toBeGreaterThanOrEqual(36);
    expect(phoneHelpBox.width).toBeGreaterThanOrEqual(60);
    expect(phoneHelpBox.x).toBeGreaterThan(brandBox.x + brandBox.width);
    expect(phoneHelpBox.x + phoneHelpBox.width).toBeLessThanOrEqual(375);
    expect(Math.abs(phoneHelpBox.y - brandBox.y)).toBeLessThan(12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  }
});

test('styled dropdowns search, select by keyboard, and restore unmatched input on dismissal', async ({ page }) => {
  await useFixture(page);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const format = page.getByRole('combobox', { name: 'Filter by format', exact: true });
  const list = page.getByRole('listbox', { name: 'Filter by format', exact: true });
  await expect(page.locator('select')).toHaveCount(0);
  await format.click();
  await expect(list.getByRole('option')).toHaveCount(7);
  await expect(list.getByRole('option', { name: 'All formats', exact: true })).toHaveAttribute('aria-selected', 'true');
  await format.fill('  pLaYlIsT  ');
  await expect(list.getByRole('option')).toHaveText(['YouTube playlist']);
  await expect(page.getByText('1 option available', { exact: true })).toHaveCount(1);
  await expect(format).toBeFocused();
  const optionId = await list.getByRole('option').getAttribute('id');
  await expect(format).toHaveAttribute('aria-activedescendant', optionId!);
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await page.keyboard.press('Enter');
  await expect(format).toHaveValue('YouTube playlist');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody')).toContainText('Vectors and transformations');
  await format.click(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await expect(format).toHaveValue('Course');
  await expect(page.locator('tbody')).toContainText('Python basics');
  for (const key of ['Escape', 'Tab']) {
    await format.fill('No such format');
    await expect(list).toContainText('No matching options');
    await expect(list.getByRole('option')).toHaveCount(0);
    await format.press(key);
    await expect(format).toHaveValue('Course');
    await expect(list).toHaveCount(0);
  }
  await format.fill('  bOoK '); await format.press('Tab');
  await expect(format).toHaveValue('Book');
  await expect(page.locator('tbody')).toContainText('Clear prose');
  await format.fill('Another unmatched value');
  await page.getByRole('searchbox').click();
  await expect(format).toHaveValue('Book');
  await expect(page.getByRole('searchbox')).toBeFocused();
  await expect(list).toHaveCount(0);
});

test('dropdown lists fit phone viewports in both themes and wrap long resource labels', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const longTitle = 'A very long learning resource title with a longidentifierthatmustwrapwithinthepopup';
  await useFixture(page, () => ({ ...fixture, resources: fixture.resources.map(resource => resource.id === 'vectors' ? { ...resource, title: longTitle } : resource) }));
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: /^Practice/ }).click();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const field = page.getByRole('combobox', { name: 'Filter by resource', exact: true });
  const list = page.getByRole('listbox', { name: 'Filter by resource', exact: true });
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await page.getByRole('button', { name: 'Switch to light theme', exact: true }).click();
    await field.click();
    await expect(list.getByRole('option', { name: longTitle, exact: true })).toBeVisible();
    const bounds = (await list.boundingBox())!, input = (await field.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(12);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(308);
    expect(bounds.y).toBeGreaterThanOrEqual(12);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(832);
    expect(Math.abs(bounds.width - input.width)).toBeLessThan(2);
    expect(await list.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await expect(list).toHaveCSS('background-color', theme === 'dark' ? 'rgb(21, 29, 33)' : 'rgb(255, 255, 255)');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.keyboard.press('Escape');
    await expect(field).toBeFocused();
  }
  await expect(page.locator('select')).toHaveCount(0);
});

test('phone layout, keyboard focus and transient theme work without persistence', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await useFixture(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Details for Vectors and transformations' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Details for Vectors and transformations' })).toBeFocused();
  await page.keyboard.press('/'); await expect(page.getByRole('searchbox')).toBeFocused();
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('combobox', { name: 'Search commands', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open search and commands', exact: true })).toBeFocused();
});

test('a new published data version is reflected on reload', async ({ page }) => {
  const data = structuredClone(fixture);
  await useFixture(page, () => data);
  await page.getByRole('button', { name: 'Details for Python basics' }).click();
  await expect(page.getByRole('dialog')).toContainText('Functions and small programs.');
  data.resources[1].notes = 'New notes published in a later commit.';
  data.resources[1].progress = 75;
  await page.reload();
  await page.getByRole('button', { name: 'Details for Python basics' }).click();
  await expect(page.getByRole('dialog')).toContainText('New notes published in a later commit.');
  await expect(page.getByRole('dialog').getByRole('progressbar')).toHaveAttribute('value', '75');
});

test('publication validation rejects broken relationships without changing source data', async () => {
  const before = await readFile('data/library.json', 'utf8');
  const directory = await mkdtemp(join(tmpdir(), 'academy-invalid-data-'));
  try {
    const data = structuredClone(fixture); data.practice[0].resourceId = 'missing-resource';
    const path = join(directory, 'library.json'); await writeFile(path, JSON.stringify(data));
    const result = spawnSync(process.execPath, ['scripts/validate-data.mjs', path], { encoding: 'utf8' });
    expect(result.status).toBe(1); expect(result.stderr).toContain('Invalid practice');
    expect(await readFile('data/library.json', 'utf8')).toBe(before);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('publication validation rejects a broken OpenAlex parent chain without changing source data', async () => {
  const before = await readFile('data/library.json', 'utf8');
  const directory = await mkdtemp(join(tmpdir(), 'academy-invalid-taxonomy-'));
  try {
    const data = structuredClone(fixture);
    data.taxonomy.topics.T10001.subfieldId = '9999';
    const path = join(directory, 'library.json');
    await writeFile(path, JSON.stringify(data));
    const result = spawnSync(process.execPath, ['scripts/validate-data.mjs', path], { encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Invalid OpenAlex topic');
    expect(await readFile('data/library.json', 'utf8')).toBe(before);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('publication validation requires an integer resource tier from 1 to 5', async () => {
  const before = await readFile('data/library.json', 'utf8');
  const directory = await mkdtemp(join(tmpdir(), 'academy-tier-validation-'));
  try {
    const path = join(directory, 'library.json');
    for (const tier of [1, 2, 3, 4, 5, undefined, null, 0, 6, 1.5, '2']) {
      const data = { ...fixture, resources: [{ ...fixture.resources[0], tier, specialty: tier === 5 ? 'Topology' : undefined }, ...fixture.resources.slice(1)] };
      await writeFile(path, JSON.stringify(data));
      const result = spawnSync(process.execPath, ['scripts/validate-data.mjs', path], { encoding: 'utf8' });
      if (typeof tier === 'number' && Number.isInteger(tier) && tier >= 1 && tier <= 5) {
        expect(result.status, `Tier ${tier} must be accepted`).toBe(0);
      } else {
        expect(result.status, `Tier ${String(tier)} must be rejected`).toBe(1);
        expect(result.stderr).toContain('Invalid resources');
      }
    }
    expect(await readFile('data/library.json', 'utf8')).toBe(before);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('resources require OpenAlex topic lists and reject legacy subjects', () => {
  const data = structuredClone(fixture);
  data.resources[0].topics = ['T10001', 'T10005'];
  expect(validateLibrary(data).resources[0].topics).toEqual(['T10001', 'T10005']);

  for (const topics of [undefined, null, 'T10001', [], [''], ['10001'], ['T10001', 'T10001'], ['T99999']]) {
    const invalid = { ...data, resources: [{ ...data.resources[0], topics }, ...data.resources.slice(1)] };
    expect(() => validateLibrary(invalid), `Reject ${JSON.stringify(topics)}`).toThrow('Invalid resources');
  }
  for (const keywords of [undefined, null, 'linear-algebra', ['Linear Algebra'], ['linear-algebra', 'linear-algebra'], ['unknown-slug']]) {
    const invalid = { ...data, resources: [{ ...data.resources[0], keywords }, ...data.resources.slice(1)] };
    expect(() => validateLibrary(invalid), `Reject ${JSON.stringify(keywords)}`).toThrow('Invalid resources');
  }
  const legacy = { ...data, resources: [{ ...data.resources[0], subjects: ['Mathematics'] }, ...data.resources.slice(1)] };
  expect(() => validateLibrary(legacy)).toThrow('Invalid resources');
});
