/* global document, innerWidth */
// Run against a fresh local production build as documented in docs/operations.md.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { chromium } = require('playwright');
const { startServer, selectSmokePublicDir } = require('./helpers/startServer');

async function main() {
  const scratch = process.env.TMPDIR;
  if (!scratch || !process.env.WS_QA_PUBLIC_DIR) {
    throw new Error(
      'Set TMPDIR and WS_QA_PUBLIC_DIR to an isolated scratch directory and a fresh build, respectively.',
    );
  }
  const { publicDir } = selectSmokePublicDir(process.env.WS_QA_PUBLIC_DIR);
  const fixture = fs.mkdtempSync(path.join(scratch, 'ws-song-request-'));
  let server;
  let browser;
  try {
    server = await startServer({
      database: path.join(fixture, 'fixture.sqlite'),
      env: { WORSHIPSESSIONS_PUBLIC_DIR: publicDir },
    });
    const identity = await (await fetch(`${server.base}/api/build`)).json();
    assert.equal(identity.backendMatchesBuild, true, 'Build must match current server code');
    const password = randomBytes(16).toString('hex');
    let ownerToken;
    for (const [username, role] of [
      ['fixture-owner', 'owner'],
      ['fixture-member', 'user'],
      ['fixture-other', 'user'],
    ]) {
      const response = await fetch(`${server.base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      assert.equal(response.status, 200, `Registration for synthetic ${role}`);
      const account = await response.json();
      assert.equal(account.role, role);
      if (role === 'owner') {
        ownerToken = account.token;
        const config = await fetch(`${server.base}/api/admin/config`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${account.token}` },
          body: JSON.stringify({ allowRegistration: true }),
        });
        assert.equal(config.status, 200);
      }
    }
    const executablePath = process.env.WS_QA_CHROMIUM;
    browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
    const open = async (username, width, hash = '') => {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      page.setDefaultTimeout(10000);
      await page.goto(`${server.base}/${hash}`);
      await page.locator('#auth-user').fill(username);
      await page.locator('#auth-password').fill(password);
      await page.locator('#auth-submit').click();
      await page.locator('#auth-submit').waitFor({ state: 'hidden' });
      return page;
    };
    // The drawer is persistent on desktop widths and collapsed behind a trigger on phones.
    const navTo = async (page, label) => {
      const trigger = page.locator('[aria-label="Open navigation menu"]');
      if (await trigger.isVisible()) await trigger.click();
      await page.getByRole('button', { name: label, exact: true }).click();
    };
    const member = await open('fixture-member', 320);
    await member.getByRole('button', { name: 'Request a song', exact: true }).click();
    await member.getByRole('heading', { name: 'Request a song' }).waitFor();
    assert.equal(await member.getByRole('button', { name: 'Send request' }).isDisabled(), true);
    assert.equal(await member.getByRole('button', { name: 'New Song' }).count(), 0);
    async function submit(title, notes = '') {
      await member.getByLabel('Song title').fill(title);
      if (notes) {
        await member.getByLabel('Artist or version (optional)').fill('Acoustic release');
        await member.getByLabel('Notes (optional)').fill(notes);
      }
      await member.getByRole('button', { name: 'Send request' }).click();
      await member.getByRole('article', { name: title }).getByText('Pending', { exact: true }).waitFor();
    }
    await submit('Morning Test Song', 'Please use the acoustic arrangement.');
    await submit('Decline Test Song');
    assert.ok(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    // Signed-out deep link survives the real sign-in form without exposing someone else's requests.
    const other = await open('fixture-other', 390, '#song-requests');
    await other.getByRole('heading', { name: 'My song requests' }).waitFor();
    await other.getByText('You haven’t requested any songs yet.').waitFor();
    assert.equal(await other.getByRole('article').count(), 0);

    const owner = await open('fixture-owner', 1440);
    const ownerMobile = await open('fixture-owner', 320);
    for (const [page, width] of [
      [ownerMobile, 320],
      [owner, 1440],
    ]) {
      await navTo(page, 'Admin');
      const disclosure = page.locator('.admin-changelog > summary');
      const newEntry = page.getByRole('button', { name: '+ New entry', includeHidden: true });
      await disclosure.waitFor();
      assert.match(await disclosure.innerText(), /Admin changelog\s+\d+ entr/);
      assert.equal(await newEntry.isVisible(), false);
      assert.ok((await disclosure.boundingBox()).height <= 52, 'Collapsed changelog fits in a single row');
      await disclosure.press('Enter');
      await newEntry.click();
      const version = page.locator('.admin-changelog').getByLabel('Version');
      await version.fill('unsaved fixture draft');
      await disclosure.click();
      assert.equal(await version.isVisible(), false);
      await disclosure.press('Space');
      assert.equal(await version.inputValue(), 'unsaved fixture draft');
      const box = await disclosure.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width + 1);
      await disclosure.click();
    }
    console.log('PASS: compact admin changelog, keyboard toggle and retained draft (320/1440px).');
    await owner.locator('main').getByRole('button', { name: 'Song request queue' }).click();
    await owner.getByRole('heading', { name: 'Song request queue' }).waitFor();
    const requested = owner.getByRole('article', { name: 'Morning Test Song' });
    await requested.getByText('Requested by fixture-member').waitFor();
    await requested.getByText('Acoustic release').waitFor();
    await requested.getByText('Please use the acoustic arrangement.').waitFor();
    await requested.getByRole('button', { name: 'Link a public chart' }).click();
    await requested.getByRole('button', { name: 'Search charts' }).click();
    await requested.getByText('No public charts found.', { exact: false }).waitFor();
    assert.equal(await requested.getByRole('button', { name: 'Mark fulfilled' }).count(), 0);

    // Owner's existing import path still creates charts on explicit save only.
    await owner.locator('main').getByRole('button', { name: 'New Song', exact: true }).click();
    await owner.getByRole('button', { name: /Import from image, PDF or text/ }).click();
    await owner.locator('#ocr-file-input').setInputFiles({
      name: 'Morning Test Song.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(
        '{title: Morning Test Song}\n{artist: Acoustic release}\n{key: C}\n\nVerse\n[C]A synthetic test [G]chart\n[F]See [Csus]beau-[C]ty [Am7]',
      ),
    });
    await owner.getByRole('button', { name: 'Import into editor' }).waitFor();
    const acknowledgment = owner.getByLabel('I understand this import may need correction');
    if (await acknowledgment.isVisible()) await acknowledgment.check();
    await owner.getByRole('button', { name: 'Import into editor' }).click();
    await owner.getByRole('button', { name: 'Save', exact: true }).click();
    await owner.waitForURL(/#song\/\d+$/);
    await owner.getByRole('heading', { name: 'Morning Test Song', exact: true }).waitFor();
    for (const width of [320, 390, 768, 1440]) {
      await owner.setViewportSize({ width, height: 900 });
      const row = owner.locator('.chart-reading-surface .chord-sheet .row').filter({ hasText: 'Csus' });
      await row.waitFor();
      const placements = await row.locator('.chord').evaluateAll((chords) =>
        chords
          .filter((chord) => chord.textContent.trim())
          .map((chord) => {
            const r = chord.getBoundingClientRect();
            const lyric = chord.nextElementSibling.getBoundingClientRect();
            return {
              chord: chord.textContent.trim(),
              x: r.x,
              right: r.right,
              y: r.y,
              bottom: r.bottom,
              lyricX: lyric.x,
              lyricY: lyric.y,
            };
          }),
      );
      assert.deepEqual(
        placements.map((p) => p.chord),
        ['F', 'Csus', 'C', 'Am7'],
      );
      for (const [i, p] of placements.entries()) {
        assert.ok(Math.abs(p.y - placements[0].y) <= 1, `Stacked chord ${p.chord} at ${width}px`);
        assert.ok(Math.abs(p.x - p.lyricX) <= 1 && p.bottom <= p.lyricY + 1, `Chord anchor ${p.chord} at ${width}px`);
        if (i) assert.ok(placements[i - 1].right <= p.x + 1, `Chord overlap at ${width}px`);
      }
    }

    // Seed exact inline chords directly; the import path can normalize them.
    const wrapFixture =
      '{title: Wrap Geometry}\n{key: C}\n\nVerse\nAll the people here have seen a [G]rea[Cmaj7/E]son to sing today\nWe sing Yo[Cmaj7/E]u\nWe sing Yo[D]u [Cmaj7/E]Y[A]o[E]u\nWe [Cmaj7/E]go home\nWe [Cmaj7/E]go [F#m7/C#]back';
    const created = await fetch(`${server.base}/api/songs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ content: wrapFixture, visibility: 'private', format_detected: 'ChordPro' }),
    });
    assert.equal(created.status, 200);
    const { id } = await created.json();
    assert.ok(id);
    await owner.goto(`${server.base}/#song/${id}`);
    for (const width of [320, 390, 768, 1440]) {
      await owner.setViewportSize({ width, height: 900 });
      const splitWord = owner.locator('.chart-reading-surface .lyric-word').filter({ hasText: 'reaCmaj7/Eson' });
      const word = await splitWord.evaluate((element) =>
        [...element.querySelectorAll('.column')].map((column) => {
          const [chord, lyric] = column.children;
          const r = chord.getBoundingClientRect();
          const l = lyric.getBoundingClientRect();
          return {
            lyric: lyric.textContent,
            x: r.x,
            y: r.y,
            right: r.right,
            lyricX: l.x,
            lyricY: l.y,
            bottom: r.bottom,
          };
        }),
      );
      assert.deepEqual(
        word.map((part) => part.lyric),
        ['rea', 'son'],
      );
      assert.ok(Math.abs(word[0].y - word[1].y) <= 1 && Math.abs(word[0].lyricY - word[1].lyricY) <= 1);
      assert.ok(word[0].right <= word[1].x + 1);
      for (const part of word) assert.ok(Math.abs(part.x - part.lyricX) <= 1 && part.bottom <= part.lyricY + 1);
      const measureWord = (label) =>
        owner
          .locator('.chart-reading-surface .lyric-word')
          .filter({ hasText: label })
          .evaluate((element) => {
            const parts = [...element.querySelectorAll('.column')].map(({ children: [chord, lyric] }) => {
              const ink = document.createRange();
              ink.selectNodeContents(lyric);
              const value = ink.getBoundingClientRect();
              const glyphs = { left: value.left, right: value.right, top: value.top };
              ink.selectNodeContents(chord);
              const label = ink.getBoundingClientRect();
              return { glyphs, label: { left: label.left, right: label.right, top: label.top, bottom: label.bottom } };
            });
            const svg = element.querySelector('.chord-anchor-guides');
            const svgBox = svg?.getBoundingClientRect();
            const guides = [...(svg?.querySelectorAll('line') ?? [])].map((line) => ({
              start: svgBox.left + Number(line.getAttribute('x1')),
              anchor: svgBox.left + Number(line.getAttribute('x2')),
              top: svgBox.top + Number(line.getAttribute('y1')),
              bottom: svgBox.top + Number(line.getAttribute('y2')),
            }));
            return { parts, guides };
          });
      const single = await measureWord('YoCmaj7/Eu');
      assert.ok(
        Math.abs(single.parts[0].glyphs.right - single.parts[1].glyphs.left) <= 1,
        `A word looked split at ${width}px`,
      );
      assert.ok(Math.abs(single.parts[1].glyphs.left - single.parts[1].label.left) <= 1);
      const beforeDense = await measureWord('YoDu');
      assert.ok(Math.abs(beforeDense.parts[0].glyphs.top - beforeDense.parts[1].glyphs.top) <= 1);
      const dense = await measureWord('Cmaj7/EYAoEu');
      assert.equal(dense.parts.length, 3);
      assert.equal(dense.guides.length, 2);
      for (let i = 1; i < dense.parts.length; i++) {
        const prev = dense.parts[i - 1],
          cur = dense.parts[i],
          guide = dense.guides[i - 1];
        assert.ok(Math.abs(prev.glyphs.right - cur.glyphs.left) <= 1);
        assert.ok(Math.abs(prev.glyphs.top - cur.glyphs.top) <= 1);
        assert.ok(Math.abs(prev.label.top - cur.label.top) <= 1 && prev.label.right <= cur.label.left + 1);
        assert.ok(Math.abs(guide.start - cur.label.left) <= 1 && Math.abs(guide.anchor - cur.glyphs.left) <= 1);
        assert.ok(guide.top >= cur.label.bottom - 1 && guide.bottom <= cur.glyphs.top + 1);
      }
      for (const [ending, canCompact] of [
        ['home', true],
        ['back', false],
      ]) {
        const metrics = await owner
          .locator('.chart-reading-surface .row')
          .filter({ hasText: new RegExp(`go.*${ending}`) })
          .evaluate((row) => {
            const [first, next] = [...row.querySelectorAll('.lyrics')].slice(-2);
            const range = document.createRange();
            const rect = (node) => {
              range.selectNodeContents(node);
              return range.getBoundingClientRect();
            };
            const lyric = rect(first),
              nextLyric = rect(next),
              label = rect(first.previousElementSibling);
            return {
              extra: nextLyric.left - lyric.right - rect(first.parentElement.nextSibling).width,
              overlap: label.right - rect(next.previousElementSibling).left,
              anchors: [label.left - lyric.left, rect(next.previousElementSibling).left - nextLyric.left],
            };
          });
        assert.ok(Math.abs(metrics.anchors[0]) <= 1, `Chord moved off the lyric at ${width}px`);
        if (canCompact) assert.ok(Math.abs(metrics.extra) <= 1, `Between-word gap at ${width}px: ${metrics.extra}`);
        else assert.ok(metrics.overlap <= 1 && Math.abs(metrics.anchors[1]) <= 1, `Crowded chords at ${width}px`);
      }
    }
    console.log('PASS: close chord changes share one baseline and split words stay together (320/390/768/1440px).');

    await owner.goto(`${server.base}/#song-requests`);
    await requested.getByRole('button', { name: 'Link a public chart' }).click();
    await requested.getByRole('button', { name: 'Search charts' }).click();
    const option = requested.getByRole('option', { name: /Morning Test Song/ });
    await option.waitFor({ state: 'attached' });
    await requested.getByLabel('Public chart', { exact: true }).selectOption(await option.getAttribute('value'));
    await requested.getByRole('button', { name: 'Mark fulfilled' }).click();
    await requested.getByText('Fulfilled', { exact: true }).waitFor();
    const declined = owner.getByRole('article', { name: 'Decline Test Song' });
    owner.once('dialog', (dialog) => dialog.accept());
    await declined.getByRole('button', { name: 'Decline', exact: true }).click();
    await declined.getByText('Declined', { exact: true }).waitFor();
    assert.ok(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    await member.reload();
    const fulfilled = member.getByRole('article', { name: 'Morning Test Song' });
    await fulfilled.getByText('Fulfilled', { exact: true }).waitFor();
    await member.getByRole('article', { name: 'Decline Test Song' }).getByText('Declined', { exact: true }).waitFor();
    await fulfilled.getByRole('link', { name: 'Open chart: Morning Test Song' }).click();
    await member.getByRole('heading', { name: 'Morning Test Song', exact: true }).waitFor();
    console.log(
      'PASS: real sign-in, member request and isolation, owner text import and save, fulfill/decline, reload and chart link (320/390/1440px).',
    );
  } finally {
    try {
      await browser?.close();
    } finally {
      try {
        await server?.close();
      } finally {
        fs.rmSync(fixture, { recursive: true, force: true });
      }
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
