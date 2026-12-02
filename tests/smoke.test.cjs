const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

let browser;
let origin;
let server;

before(async () => {
  server = http.createServer(async (request, response) => {
    try {
      const rawPath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const requestPath = rawPath.startsWith('/osulloc/') ? rawPath.slice('/osulloc'.length) : rawPath;
      const relativePath = requestPath === '/' ? 'index.html' : requestPath.replace(/^\//, '');
      const filePath = path.resolve(root, relativePath);

      if (!filePath.startsWith(root + path.sep)) {
        response.writeHead(403).end('Forbidden');
        return;
      }

      const body = await fs.readFile(filePath);
      response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(filePath)] || 'application/octet-stream' });
      response.end(body);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Not found');
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: process.env.HEADED !== '1' });
});

after(async () => {
  await browser?.close();
  await new Promise((resolve) => server?.close(resolve));
});

test('CSS and JS versions match their file contents', async () => {
  const { findAssetVersionProblems } = await import('../scripts/stamp-assets.mjs');
  assert.deepEqual(findAssetVersionProblems(root), []);
});

test('all pages load without browser errors', async () => {
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  for (const route of ['/', '/story.html', '/products.html', '/brew.html', '/404.html']) {
    const response = await page.goto(origin + route, { waitUntil: 'networkidle' });
    assert.equal(response.status(), 200, `${route} should return 200`);
  }

  assert.deepEqual(errors, []);
  await page.close();
});

test('same-site navigation crossfades only when motion is allowed, header stays named', async () => {
  for (const [reducedMotion, expected] of [['no-preference', 'yes'], ['reduce', 'no']]) {
    const context = await browser.newContext({ reducedMotion });
    // pagereveal은 새 문서가 처음 그려지기 직전에 오고, 문서 간 전환이 있으면 viewTransition을 들고 온다
    await context.addInitScript(() => {
      addEventListener('pagereveal', (event) => { window.__viewTransition = event.viewTransition ? 'yes' : 'no'; });
    });
    const page = await context.newPage();
    await page.goto(`${origin}/`, { waitUntil: 'networkidle' });
    assert.equal(await page.evaluate(() => window.__viewTransition), 'no', 'first load has no transition');

    await page.click('.gnb a[href="story.html"]');
    await page.waitForURL('**/story.html');
    await page.waitForLoadState('networkidle');
    assert.equal(await page.evaluate(() => window.__viewTransition), expected, `link, reducedMotion=${reducedMotion}`);
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.querySelector('.site-header')).viewTransitionName),
      'site-header'
    );

    await page.click('.gnb a[href="products.html"]');
    await page.waitForURL('**/products.html');
    // 뒤로 가기는 주소가 바뀐 뒤에 pagereveal이 오므로 값이 생길 때까지 기다린다
    await page.evaluate(() => { window.__viewTransition = undefined; });
    await page.goBack();
    await page.waitForURL('**/story.html');
    await page.waitForFunction(() => window.__viewTransition !== undefined);
    assert.equal(await page.evaluate(() => window.__viewTransition), expected, `back, reducedMotion=${reducedMotion}`);
    await context.close();
  }
});

test('chapter scene zoom runs only when motion is allowed', async () => {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const context = await browser.newContext({ reducedMotion, viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(`${origin}/`, { waitUntil: 'networkidle' });

    const image = page.locator('.chapter__scene img').first();
    await image.scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const beforeScroll = await image.evaluate((element) => {
      const style = getComputedStyle(element);
      return { animationName: style.animationName, transform: style.transform };
    });

    await page.evaluate(() => window.scrollBy(0, 300));
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const afterScroll = await image.evaluate((element) => {
      const style = getComputedStyle(element);
      return { animationName: style.animationName, transform: style.transform };
    });

    if (reducedMotion === 'no-preference') {
      assert.equal(beforeScroll.animationName, 'scene-zoom');
    } else {
      assert.equal(beforeScroll.animationName, 'none');
      assert.equal(beforeScroll.transform, 'none');
      assert.equal(afterScroll.transform, 'none');
    }
    await context.close();
  }
});

test('product filters update cards, count and pressed state', async () => {
  const page = await browser.newPage();
  await page.goto(origin + '/products.html');

  await page.getByRole('button', { name: '녹차' }).click();
  assert.equal(await page.locator('[data-category]:visible').count(), 3);
  assert.equal(await page.getByRole('button', { name: '녹차' }).getAttribute('aria-pressed'), 'true');
  await assert.doesNotReject(() => page.getByText('녹차 — 3개 제품').waitFor());

  await page.close();
});

test('no-JS mode keeps content readable and hides inactive filters', async () => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(origin + '/products.html');

  assert.equal(await page.locator('[data-category]:visible').count(), 12);
  assert.equal(await page.locator('.filter-bar').evaluate((element) => getComputedStyle(element).display), 'none');
  assert.notEqual(await page.locator('.site-header').evaluate((element) => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)');

  await context.close();
});

test('timeline supports card-sized keyboard navigation', async () => {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.goto(origin + '/story.html');

  const timeline = page.locator('.timeline');
  await timeline.focus();
  await timeline.press('End');
  assert.ok(await timeline.evaluate((element) => element.scrollLeft > 0));
  await timeline.press('Home');
  assert.ok(await timeline.evaluate((element) => element.scrollLeft <= 1));

  await page.close();
});

test('timeline buttons move one card and reflect the scroll edges', async () => {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  await page.goto(origin + '/story.html');

  const timeline = page.locator('.timeline');
  const prev = page.getByRole('button', { name: '이전 연대' });
  const next = page.getByRole('button', { name: '다음 연대' });
  assert.equal(await prev.getAttribute('aria-disabled'), 'true');

  const step = await page.locator('.milestone').first().evaluate((card) =>
    card.getBoundingClientRect().width + parseFloat(getComputedStyle(card.parentElement).gap));
  await next.click();
  await page.waitForFunction(() => document.querySelector('.timeline').scrollLeft > 0);
  assert.ok(Math.abs(await timeline.evaluate((element) => element.scrollLeft) - step) <= 2, 'next should advance one card');
  // scroll 이벤트는 scrollLeft 변경 다음 프레임에 오므로 속성 갱신을 기다린다 (CI에서 경쟁 조건으로 실패했음)
  await page.waitForFunction(() => document.querySelector('[aria-label="이전 연대"]').getAttribute('aria-disabled') === 'false');

  await timeline.press('End');
  await page.waitForFunction(() => {
    const element = document.querySelector('.timeline');
    return element.scrollLeft >= element.scrollWidth - element.clientWidth - 1;
  });
  await page.waitForFunction(() => document.querySelector('[aria-label="다음 연대"]').getAttribute('aria-disabled') === 'true');

  await page.close();
});

test('timeline buttons stay hidden without JS', async () => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(origin + '/story.html');
  assert.equal(await page.locator('.timeline-btn:visible').count(), 0);
  await context.close();
});

test('JS-enhanced controls hold their space before main.js runs', async () => {
  // main.js(defer)가 첫 렌더 뒤에 돌면 버튼·필터가 늦게 나타나 아래 내용이 밀린다(CLS).
  // main.js를 막은 페이지(= 아직 안 돈 첫 렌더)와 정상 페이지에서 아래 내용의 위치가 같아야 한다.
  // 차 우리기는 brew.js도 막는다 — 시뮬레이터가 채워져도 아래 우림 가이드가 밀리면 안 된다
  for (const viewport of [{ width: 412, height: 823 }, { width: 1440, height: 900 }]) {
    for (const [route, selectors] of [['/story.html', ['#timeline', '.philosophy']], ['/products.html', ['.product-count', '.tea-card']], ['/brew.html', ['.guide']]]) {
      const positions = [];
      for (const blockMain of [true, false]) {
        const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
        if (blockMain) await page.route(/\/js\/(?:main|brew)\.js(?:\?|$)/, (requestRoute) => requestRoute.abort());
        await page.goto(origin + route, { waitUntil: 'networkidle' });
        positions.push(await page.evaluate((list) => list.map((selector) =>
          Math.round(document.querySelector(selector).getBoundingClientRect().top + scrollY)), selectors));
        await page.close();
      }
      assert.deepEqual(positions[1], positions[0], `${route} at ${viewport.width}px: ${selectors.join(', ')} move when main.js runs`);
    }
  }
});

test('first timeline card lines up with the section heading', async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }, { width: 360, height: 800 }]) {
    const page = await browser.newPage({ viewport });
    await page.goto(origin + '/story.html');
    const [heading, card] = await Promise.all([
      page.locator('#timeline-title').evaluate((element) => element.getBoundingClientRect().left),
      page.locator('.milestone').first().evaluate((element) => element.getBoundingClientRect().left)
    ]);
    assert.ok(Math.abs(heading - card) <= 1, `${viewport.width}px: heading ${heading} vs card ${card}`);
    await page.close();
  }
});

test('signature cards on the home page match the catalog', async () => {
  const page = await browser.newPage();
  const readCards = (selector) => page.$$eval(selector, (cards) => cards.map((card) => ({
    name: card.querySelector('h3').textContent.trim(),
    image: card.querySelector('img')?.getAttribute('src') ?? null
  })));

  await page.goto(origin + '/');
  const signature = await readCards('.lineup .tea-card');
  await page.goto(origin + '/products.html');
  const catalog = await readCards('.tea-card');

  assert.ok(signature.length > 0);
  for (const card of signature) {
    const match = catalog.find((item) => item.name === card.name);
    assert.ok(match, `${card.name} should exist in the catalog`);
    assert.deepEqual(match, card, `${card.name} should share its image with the catalog`);
  }

  await page.close();
});

test('keyboard focus reaches skip link, navigation and filters in order', async () => {
  const page = await browser.newPage();
  await page.goto(origin + '/products.html');

  const focusOrder = [];
  for (let index = 0; index < 6; index += 1) {
    await page.keyboard.press('Tab');
    focusOrder.push(await page.evaluate(() => document.activeElement.textContent.trim()));
  }

  assert.deepEqual(focusOrder, [
    '본문 바로가기',
    'OSULLOC',
    '브랜드 스토리',
    '티 컬렉션',
    '티뮤지엄',
    '전체'
  ]);

  await page.close();
});

// axe는 이미지 위 텍스트 대비를 판정하지 못한다(incomplete). 글자를 투명하게 만든 뒤
// 텍스트 박스 아래 실제 배경 픽셀을 캡처해, 가장 밝은 배경 픽셀 기준 최소 대비를 계산한다.
async function minContrastOverBackground(page, selector) {
  const target = page.locator(selector);
  const color = await target.evaluate((element) => getComputedStyle(element).color);
  const style = await page.addStyleTag({ content: `${selector} { color: transparent !important; }` });
  const png = await target.screenshot({ animations: 'disabled' });
  await style.evaluate((element) => element.remove());

  return page.evaluate(async ({ base64, color }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;

    const channel = (value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (r, g, b) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    const [r, g, b] = color.match(/\d+/g).map(Number);
    const fg = luminance(r, g, b);

    let min = Infinity;
    for (let i = 0; i < pixels.length; i += 4) {
      const bg = luminance(pixels[i], pixels[i + 1], pixels[i + 2]);
      min = Math.min(min, (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05));
    }
    return min;
  }, { base64: png.toString('base64'), color });
}

test('hero text over the photo meets WCAG AA contrast', async (t) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 360, height: 800 }]) {
    const page = await browser.newPage({ viewport });
    await page.goto(origin + '/', { waitUntil: 'networkidle' });

    for (const selector of ['.hero h1', '.hero .lead']) {
      const ratio = await minContrastOverBackground(page, selector);
      t.diagnostic(`${viewport.width}px ${selector}: ${ratio.toFixed(2)}:1`);
      assert.ok(ratio >= 4.5, `${selector} at ${viewport.width}px: ${ratio.toFixed(2)}:1 < 4.5:1`);
    }

    await page.close();
  }
});

test('hero picks one right-sized image per viewport', async () => {
  const cases = [
    // Lighthouse 모바일 프리셋과 같은 조건 — 세로 크롭본만 받아야 LCP 예산을 지킨다
    { viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, expected: 'jeju-tea-field-portrait.webp', maxKB: 80 },
    { viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1, expected: 'jeju-tea-field-1280.webp', maxKB: 100 },
    { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, expected: 'jeju-tea-field.webp', maxKB: 210 }
  ];

  for (const { viewport, deviceScaleFactor, expected, maxKB } of cases) {
    const context = await browser.newContext({ viewport, deviceScaleFactor });
    const page = await context.newPage();
    const heroRequests = [];
    page.on('requestfinished', async (request) => {
      if (!request.url().includes('/jeju-tea-field')) return;
      const sizes = await request.sizes();
      heroRequests.push({ file: path.basename(new URL(request.url()).pathname), bytes: sizes.responseBodySize });
    });

    await page.goto(origin + '/', { waitUntil: 'networkidle' });
    const label = `${viewport.width}x${viewport.height}@${deviceScaleFactor}x`;
    assert.equal(path.basename(await page.locator('.hero__media').evaluate((img) => new URL(img.currentSrc).pathname)), expected, label);
    assert.deepEqual(heroRequests.map((request) => request.file), [expected], `${label} should download exactly one hero image`);
    assert.ok(heroRequests[0].bytes <= maxKB * 1024, `${label}: ${(heroRequests[0].bytes / 1024).toFixed(1)}KB > ${maxKB}KB`);

    // <picture> 래퍼가 그리드 행을 차지하면 히어로 텍스트가 하늘 자리(위쪽 패딩 바로 아래)에서 밀려난다
    const offset = await page.locator('.hero').evaluate((hero) => {
      const box = hero.getBoundingClientRect();
      const text = hero.querySelector('.container').getBoundingClientRect();
      return Math.abs(text.top - (box.top + parseFloat(getComputedStyle(hero).paddingTop)));
    });
    assert.ok(offset <= 1, `${label}: hero text starts ${offset.toFixed(1)}px off the top padding`);

    await context.close();
  }
});

test('serif subset font loads and covers every glyph rendered in the serif', async () => {
  // 서브셋에 없는 글자는 시스템 명조로 섞여 보인다 — 제목에 새 글자를 쓰면 txt에 추가하고 `npm run fonts`
  const subset = new Set(await fs.readFile(path.join(root, 'assets/fonts/noto-serif-kr-subset.txt'), 'utf8'));
  const page = await browser.newPage();

  for (const route of ['/', '/story.html', '/products.html', '/brew.html', '/404.html']) {
    await page.goto(origin + route, { waitUntil: 'networkidle' });
    const { loaded, chars } = await page.evaluate(async () => {
      await document.fonts.ready;
      const loaded = [...document.fonts].some((face) => face.family.replace(/"/g, '') === 'Noto Serif KR' && face.status === 'loaded');
      const chars = new Set();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const element = node.parentElement;
        if (!element || element.closest('svg')) continue;
        if (!getComputedStyle(element).fontFamily.startsWith('"Noto Serif KR"')) continue;
        for (const ch of node.data) if (!/\s/.test(ch)) chars.add(ch);
      }
      return { loaded, chars: [...chars] };
    });

    assert.ok(loaded, `${route}: Noto Serif KR subset should load`);
    assert.deepEqual(chars.filter((ch) => !subset.has(ch)), [], `${route}: glyphs missing from assets/fonts/noto-serif-kr-subset.txt`);
  }

  await page.close();
});

test('Korean words are never split across lines', async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 360, height: 800 }]) {
    const page = await browser.newPage({ viewport });

    for (const route of ['/', '/story.html', '/products.html', '/brew.html']) {
      await page.goto(origin + route);
      const broken = await page.evaluate(() => {
        const found = [];
        for (const element of document.querySelectorAll('main :is(h1, h2, h3, p)')) {
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            for (const match of node.data.matchAll(/[가-힣]+/g)) {
              const range = document.createRange();
              range.setStart(node, match.index);
              range.setEnd(node, match.index + match[0].length);
              const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
              if (tops.size > 1) found.push(match[0]);
            }
          }
        }
        return found;
      });
      assert.deepEqual(broken, [], `${route} at ${viewport.width}px splits words`);
    }

    await page.close();
  }
});

test('print output shows reveal content that was never scrolled into view', async () => {
  const page = await browser.newPage();

  for (const route of ['/', '/story.html', '/brew.html']) {
    await page.goto(origin + route);
    await page.emulateMedia({ media: 'print' });
    const hidden = await page.$$eval('.reveal', (elements) =>
      elements.filter((element) => getComputedStyle(element).opacity !== '1').length);
    assert.equal(hidden, 0, `${route} should print every .reveal element`);
    await page.emulateMedia({ media: 'screen' });
  }

  await page.close();
});

test('print layout keeps the header in flow and the whole timeline on paper', async () => {
  const page = await browser.newPage();
  await page.goto(origin + '/story.html');
  await page.emulateMedia({ media: 'print' });

  assert.equal(await page.locator('.site-header').evaluate((element) => getComputedStyle(element).position), 'static');
  assert.equal(await page.locator('.timeline-btn:visible').count(), 0, 'timeline buttons are screen-only');
  const timeline = await page.locator('.timeline').evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth
  }));
  assert.ok(timeline.scrollWidth <= timeline.clientWidth, `timeline overflows: ${timeline.scrollWidth} > ${timeline.clientWidth}`);

  await page.close();
});

test('header height matches --header-h and anchors clear the fixed header', async () => {
  for (const viewport of [{ width: 360, height: 800 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });

    for (const route of ['/', '/story.html', '/products.html', '/brew.html']) {
      await page.goto(origin + route, { waitUntil: 'networkidle' });
      const header = await page.evaluate(() => {
        const element = document.querySelector('.site-header');
        const container = element.querySelector('.container');
        return {
          height: element.getBoundingClientRect().height,
          token: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')),
          overflow: container.scrollHeight - container.clientHeight
        };
      });
      const label = `${route} at ${viewport.width}px`;
      // 내용이 토큰보다 커지면 헤더가 늘어나 히어로 여백·앵커 위치가 어긋난다 → 토큰을 올려야 한다
      assert.equal(header.height, header.token, `${label}: header ${header.height}px vs --header-h ${header.token}px`);
      assert.ok(header.overflow <= 0, `${label}: header content overflows by ${header.overflow}px`);
    }

    for (const [route, id] of [['/index.html#museum', 'museum'], ['/story.html#visit', 'visit']]) {
      await page.goto(origin + route, { waitUntil: 'networkidle' });
      const gap = await page.evaluate((targetId) =>
        document.getElementById(targetId).getBoundingClientRect().top - document.querySelector('.site-header').getBoundingClientRect().bottom, id);
      assert.ok(gap >= 0, `${route} at ${viewport.width}px: target is ${-gap}px under the header`);
    }

    await page.close();
  }
});

test('mobile pages do not create document-level horizontal overflow', async () => {
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });

  for (const route of ['/', '/story.html', '/products.html', '/brew.html']) {
    await page.goto(origin + route);
    const sizes = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth
    }));
    assert.equal(sizes.scrollWidth, sizes.clientWidth, `${route} should fit a 360px viewport`);
  }

  await page.close();
});

test('brew lab warns about hot water and the recommended button restores it', async () => {
  const page = await browser.newPage();
  await page.goto(origin + '/brew.html');

  const tag = page.locator('.verdict__tag');
  const astringency = page.locator('[data-taste="astr"]');
  assert.equal((await tag.textContent()).trim(), '알맞음');
  const before = Number(await astringency.textContent());
  const recommended = page.locator('[data-taste-ideal="astr"]');
  assert.equal(await recommended.textContent(), String(before));

  // 키보드만으로: 녹차에 100°C 물
  await page.locator('#brew-temp').focus();
  await page.keyboard.press('End');
  assert.equal(await page.locator('#brew-temp').inputValue(), '100');
  assert.equal((await tag.textContent()).trim(), '물이 뜨거움');
  assert.match(await page.locator('.verdict__text').textContent(), /80°C/);
  assert.ok(Number(await astringency.textContent()) > before, 'hotter water should raise astringency');
  assert.equal(await recommended.textContent(), String(before), '온도를 바꿔도 권장 점수는 기준값을 유지한다');
  await page.locator('#brew-time').focus();
  await page.keyboard.press('End');
  assert.equal(await recommended.textContent(), String(before), '시간을 바꿔도 권장 점수는 기준값을 유지한다');

  await page.getByRole('button', { name: '권장값으로' }).click();
  assert.equal(await page.locator('#brew-temp').inputValue(), '75');
  assert.equal((await tag.textContent()).trim(), '알맞음');
  assert.equal(await astringency.textContent(), await recommended.textContent());

  await page.close();
});

test('choosing a tea loads its recommended water, time and liquor', async () => {
  const page = await browser.newPage();
  await page.goto(origin + '/brew.html');

  await page.locator('.tea-option', { hasText: '제주숲홍차' }).click();
  assert.equal(await page.getByRole('radio', { name: /제주숲홍차/ }).isChecked(), true);
  assert.equal(await page.locator('#brew-temp').inputValue(), '95');
  assert.equal(await page.locator('#brew-time').inputValue(), '180');
  assert.equal(await page.locator('#brew-time-hint').textContent(), '권장 2분 30초–3분 30초');
  assert.deepEqual(
    await page.$$eval('.liquor.is-active, .leaves.is-active', (layers) => layers.map((layer) => layer.dataset.tea)),
    ['forest', 'forest']
  );

  // 가이드 표의 권장 온도·시간에서의 점수. 축 순서는 떫은맛·감칠맛·단맛·향이다.
  for (const [key, expected] of [
    ['sejak', ['4', '8', '5', '6']],
    ['samdayeon', ['3', '4', '5', '6']],
    ['forest', ['4', '3', '4', '8']],
    ['camellia', ['3', '4', '5', '8']]
  ]) {
    await page.locator(`input[name="tea"][value="${key}"]`).check();
    const reference = page.locator('[data-taste-ideal]');
    assert.deepEqual(await reference.allTextContents(), expected, `${key}: 권장 맛 점수`);
    assert.deepEqual(await page.locator('[data-taste]').allTextContents(), expected, `${key}: 권장 조건에서 현재 점수와 일치한다`);
  }

  await page.close();
});

test('brew timer counts down, announces the end and restores the controls', async () => {
  const page = await browser.newPage();
  await page.clock.install();
  await page.goto(origin + '/brew.html');

  const timer = page.getByRole('timer');
  const status = page.locator('#brew-status');
  await page.getByRole('button', { name: '우리기 시작' }).click();
  assert.equal(await page.locator('#brew-temp').isDisabled(), true, 'settings are locked while brewing');
  assert.match(await status.textContent(), /세작 우리기를 시작했습니다/);

  await page.clock.runFor(60_000);
  assert.equal((await timer.textContent()).trim(), '1:00');
  assert.match(await page.title(), /^1:00 · 세작 우리는 중/);

  await page.clock.runFor(60_000);
  assert.equal((await timer.textContent()).trim(), '0:00');
  assert.equal(await status.textContent(), '세작이 다 우러났습니다. 찻잎을 건져 주세요.');
  assert.equal(await page.locator('#brew-temp').isDisabled(), false);
  assert.equal((await page.locator('#brew-start').textContent()).trim(), '다시 우리기');

  await page.close();
});

// KWCAG 6.2.2 — 찻잎·김은 사용자가 시작한 우리기 동안만 움직이고, 멈추거나 다 우러나면 멈춘다
test('brew cup leaves and steam move only while brewing', async () => {
  const page = await browser.newPage();
  await page.clock.install();
  await page.goto(origin + '/brew.html');

  const moving = page.locator('.cup__leaves, .cup__steam span');
  const playStates = () => moving.evaluateAll((elements) =>
    [...new Set(elements.map((element) => getComputedStyle(element).animationPlayState))]);
  assert.equal(await moving.count(), 5);
  assert.deepEqual(await playStates(), ['paused'], 'nothing moves on its own before brewing');

  await page.getByRole('button', { name: '우리기 시작' }).click();
  assert.deepEqual(await playStates(), ['running']);

  await page.getByRole('button', { name: '멈추기' }).click();
  assert.deepEqual(await playStates(), ['paused'], 'the stop button also stops the cup');

  await page.getByRole('button', { name: '우리기 시작' }).click();
  await page.clock.runFor(120_000);
  assert.equal((await page.locator('#brew-start').textContent()).trim(), '다시 우리기');
  assert.deepEqual(await playStates(), ['paused'], 'the cup rests once the tea is done');

  await page.close();
});

test('brew page without JS hides the lab and keeps the brewing guide', async () => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(origin + '/brew.html');

  assert.equal(await page.locator('.lab').evaluate((element) => getComputedStyle(element).display), 'none');
  assert.equal(await page.locator('.guide-table tbody tr').count(), 4);
  assert.ok(await page.getByRole('region', { name: '차 종류별 물 온도와 우림 시간' }).isVisible());

  await context.close();
});
