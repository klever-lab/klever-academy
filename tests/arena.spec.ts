import { expect, test } from '@playwright/test';

test('Arena tab displays live Argument Arena standings, matches, and player details', async ({ page }) => {
  await page.route('**/api/arena/stats', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        available: true,
        organization: 'https://github.com/klever-lab',
        academy: 'https://academy.klever.lol',
        repository: 'https://github.com/klever-lab/argument-arena',
        ready: true,
        updated_at: 1733900000,
        counts: { total: 5, lfg: 1, active: 1, paused: 0, judging: 0, closed: 3, rated: 2, chess_clock: 2 },
        leaderboard: [
          { rank: 1, user: '1001', display_name: 'Alice', rating: 1032.5, wins: 3, losses: 1, draws: 0, forfeits: 0, matches: 4 },
        ],
        recent_matches: [
          {
            id: 'm1',
            state: 'closed',
            topic: 'Chess clocks improve debate rigor',
            created: 1733890000,
            turns: 6,
            players: ['Alice', 'Bob'],
            outcome: 'judged',
            winner: 'Alice',
            rated: true,
            chess_clock: true,
            link: 'https://discord.com/channels/123/900',
          },
        ],
      }),
    });
  });

  await page.route('**/api/arena/profiles/1001', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: '1001',
        display_name: 'Alice',
        profile_visibility: 'private',
        statistics: { wins: 3, losses: 1, draws: 0, forfeits: 0, cancelled: 0, inconclusive: 0 },
        matches: [{ match: 'm1', state: 'closed', topic: 'Chess clocks improve debate rigor', created: 1733890000, outcome: 'judged', winner: '1001', rated: true, link: 'https://discord.com/channels/123/900' }],
        profile: null,
      }),
    });
  });

  await page.goto('/#/arena');
  await expect(page.getByRole('link', { name: 'Arena' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('1032.5')).toBeVisible();
  await page.getByRole('button', { name: 'Alice' }).click();
  await expect(page.getByRole('dialog', { name: 'Alice' })).toBeVisible();
  await expect(page.getByText(/Generated profile insights are private/)).toBeVisible();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'About Argument Arena' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  const help = page.getByRole('button', { name: 'Help', exact: true });
  await expect(help).toBeVisible();
  await help.click();
  const arenaHelp = page.getByRole('dialog', { name: 'About Argument Arena', exact: true });
  await expect(arenaHelp).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();

  await page.getByRole('button', { name: /Recent debates/ }).click();
  await expect(page.getByText('Chess clocks improve debate rigor')).toBeVisible();
});
