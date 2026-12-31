import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 表情选择器重设计 + 外部表情包组 e2e：
 * - 新样式：420px 紧凑面板（最大高度 520px，不撑满编辑器）、带图标标题、图标搜索框与清除按钮、
 *   分组标签、8 列紧凑网格、底部悬浮信息与计数，不再使用浏览器原生 title 提示；
 * - 选中基础表情插入 @emoji[shortcode]；搜索跨全部分组，Enter 插入首个结果，支持方向键在网格中移动焦点；
 * - 配置 emojiGroups 注入外部表情包组：清洗/去重/跳过坏链接，标签显示分组名称与图标，
 *   条目以 <img> 渲染，选中后插入 @emoji[name](url)（编辑区按行内图片处理）；
 * - 新语法渲染：实时预览/阅读模式解析 @emoji[...]，旧 :smile: 与普通括号文本不被误伤；
 * - configure({ emojiGroups }) 动态更新分组；locale 切换文案（en-US）；无匹配显示空状态；Esc 关闭。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
const wait = (ms) => page.waitForTimeout(ms);

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=';
const IMG1 = `${PNG}#A`;
const IMG2 = `${PNG}#B`;
const IMG3 = `${PNG}#C`;

const openPicker = async (doc = '前文 ') => {
  await page.evaluate(async (d) => {
    const el = document.querySelector('ink-mark');
    el.setValue(d, false);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    void el.executeCommand('edit.emoji');
    await new Promise((resolve) => setTimeout(resolve, 320));
  }, doc);
};
const pickerInfo = () =>
  page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const host = el.shadowRoot.querySelector('ink-emoji-picker');
    const sr = host.shadowRoot;
    const panel = sr.querySelector('.emoji-panel');
    const r = panel?.getBoundingClientRect();
    const grid = sr.querySelector('.emoji-grid');
    const items = [...sr.querySelectorAll('.emoji-grid .emoji-item')];
    const firstRect = items[0]?.getBoundingClientRect();
    const firstRow = firstRect ? items.filter((it) => Math.abs(it.getBoundingClientRect().top - firstRect.top) < 2) : [];
    const tabs = [...sr.querySelectorAll('.emoji-tab')];
    const cs = (node) => (node ? getComputedStyle(node) : null);
    return {
      open: !sr.querySelector('.picker-backdrop').hidden,
      panel: r
        ? { w: r.width, h: r.height, radius: cs(panel).borderTopLeftRadius, padding: cs(panel).padding, shadow: cs(panel).boxShadow }
        : null,
      panelFits: panel ? panel.scrollHeight <= panel.clientHeight + 1 : false,
      title: sr.querySelector('.picker-heading')?.textContent || '',
      headIcon: !!sr.querySelector('.emoji-head-icon svg'),
      closeSvg: !!sr.querySelector('.emoji-close svg'),
      inputPlaceholder: sr.querySelector('.emoji-search-input')?.getAttribute('placeholder') || '',
      searchIcon: !!sr.querySelector('.emoji-search-icon svg'),
      inputHeight: cs(sr.querySelector('.emoji-search-input'))?.height || '',
      clearHidden: sr.querySelector('.emoji-search-clear')?.hidden ?? true,
      tabsHidden: sr.querySelector('.emoji-tabs')?.hidden ?? true,
      tabs: tabs.map((t) => ({
        id: t.dataset.groupId,
        label: t.querySelector('.emoji-tab-label')?.textContent || '',
        active: t.classList.contains('is-active'),
        hasTextIcon: !!t.querySelector('.emoji-tab-icon'),
        imgSrc: t.querySelector('.emoji-tab-img')?.getAttribute('src') || '',
        count: t.querySelector('.emoji-tab-count')?.textContent || '',
      })),
      gridHidden: !!grid?.hidden,
      count: items.length,
      unicodeCount: sr.querySelectorAll('.emoji-item-unicode').length,
      imageCount: sr.querySelectorAll('.emoji-item-image').length,
      imgSources: [...sr.querySelectorAll('.emoji-item-image img.emoji-img')].map((i) => i.getAttribute('src')),
      hasGlyphInImages: sr.querySelectorAll('.emoji-item-image .emoji-glyph').length,
      itemBg: cs(items[0])?.backgroundColor || '',
      fallbackDisplay: cs(sr.querySelector('.emoji-img-fallback'))?.display || '',
      fallbackBg: cs(sr.querySelector('.emoji-img-fallback'))?.backgroundColor || '',
      columns: firstRow.length,
      gridScrollable: grid ? grid.scrollHeight > grid.clientHeight : false,
      gridHeight: grid?.getBoundingClientRect().height || 0,
      nativeTitles: [...sr.querySelectorAll('.emoji-item')].filter((it) => it.hasAttribute('title')).length,
      footerHint: sr.querySelector('.emoji-hover-info')?.textContent || '',
      footerCount: sr.querySelector('.emoji-count')?.textContent || '',
      emptyHidden: sr.querySelector('.emoji-empty')?.hidden ?? true,
      emptyText: sr.querySelector('.emoji-empty-text')?.textContent || '',
    };
  });

try {
  // 配置外部表情包组并打开表情选择器
  await page.evaluate(
    async ({ img1, img2, img3 }) => {
      const el = document.querySelector('ink-mark');
      el.configure({
        mode: 'live',
        livePreview: true,
        titleBlock: false,
        abstractBlock: false,
        customCss: '',
        readonly: false,
        locale: 'zh-CN',
        emojiGroups: [
          {
            id: 'cats',
            name: '猫咪',
            icon: '🐱',
            items: [
              { name: '开心', code: 'happy', url: img1, keywords: 'smile 猫猫' },
              { name: '无语', url: img2 },
              { name: '坏链接', url: 'javascript:alert(1)' },
            ],
          },
          {
            id: 'dogs',
            name: '狗狗',
            icon: img3,
            items: [{ name: '狗头', url: img3, keywords: 'doge 柴犬' }],
          },
          { id: 'cats', name: '重复分组', items: [{ name: '重复', url: img1 }] },
          { id: 'empty', name: '空分组', items: [] },
        ],
      });
      el.setValue('前文 ', false);
      await new Promise((resolve) => setTimeout(resolve, 280));
      const view = el.cmView;
      view.dispatch({ selection: { anchor: view.state.doc.length } });
      void el.executeCommand('edit.emoji');
      await new Promise((resolve) => setTimeout(resolve, 360));
    },
    { img1: IMG1, img2: IMG2, img3: IMG3 },
  );

  const initial = await pickerInfo();
  r.check(
    '表情选择器新布局：500px 宽面板、图标标题/搜索框、分组标签（含数量）与底部计数',
    initial.open &&
      initial.panel &&
      initial.panel.w <= 500.5 &&
      initial.panel.w >= 460 &&
      initial.panel.h <= 560.5 &&
      initial.panel.h >= 300 &&
      initial.panel.radius === '6px' &&
      initial.panel.padding === '0px' &&
      initial.panel.shadow !== 'none' &&
      initial.panelFits &&
      initial.title === '插入表情' &&
      initial.headIcon &&
      initial.closeSvg &&
      initial.searchIcon &&
      initial.inputPlaceholder === '在「基础表情」中搜索…' &&
      initial.inputHeight === '36px' &&
      !initial.tabsHidden &&
      initial.tabs.map((t) => `${t.id}:${t.label}`).join(',') === 'builtin:基础表情,cats:猫咪,dogs:狗狗' &&
      initial.tabs.map((t) => t.count).join(',') === '254,2,1' &&
      initial.tabs[0].active &&
      initial.tabs[1].hasTextIcon &&
      initial.tabs[2].imgSrc === IMG3 &&
      initial.footerHint === '选择表情插入' &&
      /254/.test(initial.footerCount) &&
      initial.emptyHidden,
    initial,
  );
  r.check(
    '表情网格为 9 列自适应紧凑布局可滚动、无原生 title 提示（改用底部悬浮信息）',
    initial.columns === 9 &&
      initial.count === 254 &&
      initial.unicodeCount === 254 &&
      initial.gridScrollable &&
      initial.gridHeight > 200 &&
      initial.nativeTitles === 0 &&
      initial.footerCount === '254 个表情',
    initial,
  );

  // 键盘聚焦更新底部悬浮信息 + 搜索基础表情并按 Enter 插入 @emoji[star2]
  const builtinFlow = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    const first = sr.querySelector('.emoji-item');
    first.focus();
    await new Promise((r) => setTimeout(r, 60));
    const hoverInfo = sr.querySelector('.emoji-hover-info')?.textContent || '';
    const input = sr.querySelector('.emoji-search-input');
    input.focus();
    input.value = 'star2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 120));
    const searched = {
      count: sr.querySelectorAll('.emoji-item').length,
      code: sr.querySelector('.emoji-item')?.dataset.code || '',
      glyph: sr.querySelector('.emoji-item .emoji-glyph')?.textContent || '',
      clearHidden: sr.querySelector('.emoji-search-clear')?.hidden ?? true,
      footerCount: sr.querySelector('.emoji-count')?.textContent || '',
    };
    return { hoverInfo, searched };
  });
  r.check(
    '聚焦表情底部只显示名称；搜索 star2 只显示 1 项并显示清除按钮与结果计数',
    builtinFlow.hoverInfo === '微笑' &&
      builtinFlow.searched.count === 1 &&
      builtinFlow.searched.code === 'star2' &&
      builtinFlow.searched.glyph === '🌟' &&
      !builtinFlow.searched.clearHidden &&
      builtinFlow.searched.footerCount === '1 个结果',
    builtinFlow,
  );
  await page.keyboard.press('Enter');
  await wait(320);
  const afterBuiltin = await page.evaluate(() => ({
    value: document.querySelector('ink-mark').getValue(),
    pickerOpen: !document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker')
      .shadowRoot.querySelector('.picker-backdrop').hidden,
  }));
  r.check(
    '搜索后 Enter 插入基础表情 @emoji[star2] 并关闭选择器',
    afterBuiltin.value === '前文 @emoji[star2]' && !afterBuiltin.pickerOpen,
    afterBuiltin,
  );

  // 外部表情包组：切换标签、图片条目、悬浮信息、选中后插入 @emoji[name](url)
  await openPicker();
  await page.evaluate(async () => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    sr.querySelector('.emoji-tab[data-group-id="cats"]')?.click();
    await new Promise((r) => setTimeout(r, 150));
    const first = sr.querySelector('.emoji-item-image');
    first?.focus();
    await new Promise((r) => setTimeout(r, 60));
  });
  const catsInfo = await pickerInfo();
  const catsHover = await page.evaluate(() => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    return sr.querySelector('.emoji-hover-info')?.textContent || '';
  });
  r.check(
    '外部表情包标签切换：坏链接被过滤，条目以 <img> 无背景渲染（无兜底底色/字形），底部仅显示名称',
    catsInfo.tabs.find((t) => t.id === 'cats')?.active &&
      catsInfo.count === 2 &&
      catsInfo.imageCount === 2 &&
      catsInfo.unicodeCount === 0 &&
      catsInfo.hasGlyphInImages === 0 &&
      catsInfo.imgSources.join(',') === `${IMG1},${IMG2}` &&
      catsInfo.footerCount === '2 个表情' &&
      catsInfo.itemBg === 'rgba(0, 0, 0, 0)' &&
      catsInfo.fallbackDisplay === 'none' &&
      catsInfo.fallbackBg === 'rgba(0, 0, 0, 0)' &&
      catsHover === '开心',
    { catsInfo, catsHover },
  );
  await page.evaluate(() => {
    document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker')
      .shadowRoot.querySelector('.emoji-item-image')
      ?.click();
  });
  await wait(260);
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.cmView.dispatch({ selection: { anchor: 0 } });
    await new Promise((r) => setTimeout(r, 320));
  });
  const afterExternal = await page.evaluate((img1) => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const img = sr.querySelector('.ink-emoji-image-widget img');
    return {
      value: el.getValue(),
      pickerOpen: !sr.querySelector('ink-emoji-picker').shadowRoot.querySelector('.picker-backdrop').hidden,
      inlineImage: !!img,
      imgSrc: img?.getAttribute('src') || '',
      lightboxAttr: img?.hasAttribute('data-ink-lightbox') || false,
      expected: img1,
    };
  }, IMG1);
  r.check(
    '选中外部表情插入图片表情 @emoji[开心](链接)，编辑区按行内图片处理（不打开灯箱）',
    afterExternal.value === `前文 @emoji[开心](${IMG1})` &&
      !afterExternal.pickerOpen &&
      afterExternal.inlineImage &&
      afterExternal.imgSrc === IMG1 &&
      !afterExternal.lightboxAttr,
    afterExternal,
  );

  // 搜索只在当前分组内生效：在猫咪分组搜索 doge 无结果，切换分组后清空搜索并可搜到狗狗
  await openPicker();
  await page.evaluate(async () => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    const input = sr.querySelector('.emoji-search-input');
    input.focus();
    input.value = 'doge';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 120));
  });
  const scopedSearch = await page.evaluate(() => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    return {
      activeTab: sr.querySelector('.emoji-tab.is-active')?.dataset.groupId || '',
      count: sr.querySelectorAll('.emoji-item').length,
      gridHidden: !!sr.querySelector('.emoji-grid')?.hidden,
      emptyHidden: sr.querySelector('.emoji-empty')?.hidden ?? true,
      emptyText: sr.querySelector('.emoji-empty-text')?.textContent || '',
      footerCount: sr.querySelector('.emoji-count')?.textContent || '',
      placeholder: sr.querySelector('.emoji-search-input')?.getAttribute('placeholder') || '',
    };
  });
  r.check(
    '搜索只在当前分组内生效：猫咪分组搜索 doge 无结果并显示该分组空状态，占位符提示当前分组',
    scopedSearch.activeTab === 'cats' &&
      scopedSearch.count === 0 &&
      scopedSearch.gridHidden &&
      !scopedSearch.emptyHidden &&
      scopedSearch.emptyText === '「猫咪」中没有匹配的表情' &&
      scopedSearch.footerCount === '0 个结果' &&
      scopedSearch.placeholder === '在「猫咪」中搜索…',
    scopedSearch,
  );
  const afterTabSwitch = await page.evaluate(async () => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    sr.querySelector('.emoji-tab[data-group-id="dogs"]')?.click();
    await new Promise((r) => setTimeout(r, 120));
    const input = sr.querySelector('.emoji-search-input');
    const state = {
      input: input.value,
      placeholder: input.getAttribute('placeholder') || '',
      count: sr.querySelectorAll('.emoji-item').length,
      tabCounts: [...sr.querySelectorAll('.emoji-tab')].map(
        (t) => `${t.dataset.groupId}:${t.querySelector('.emoji-tab-count')?.textContent || ''}`,
      ),
      activeTab: sr.querySelector('.emoji-tab.is-active')?.dataset.groupId || '',
      tabbables: [...sr.querySelectorAll('.emoji-tab')].map((t) => t.getAttribute('tabindex')),
    };
    input.focus();
    input.value = 'doge';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 120));
    const items = [...sr.querySelectorAll('.emoji-item-image')];
    return {
      state,
      search: {
        count: items.length,
        name: items[0]?.dataset.name || '',
        group: items[0]?.dataset.group || '',
        src: items[0]?.querySelector('img.emoji-img')?.getAttribute('src') || '',
        footerCount: sr.querySelector('.emoji-count')?.textContent || '',
      },
    };
  });
  r.check(
    '切换分组清空搜索并更新占位符/数量徽标/roving tabindex；在狗狗分组搜索 doge 可找到狗头',
    afterTabSwitch.state.input === '' &&
      afterTabSwitch.state.placeholder === '在「狗狗」中搜索…' &&
      afterTabSwitch.state.count === 1 &&
      afterTabSwitch.state.tabCounts.join(',') === 'builtin:254,cats:2,dogs:1' &&
      afterTabSwitch.state.activeTab === 'dogs' &&
      afterTabSwitch.state.tabbables.join(',') === '-1,-1,0' &&
      afterTabSwitch.search.count === 1 &&
      afterTabSwitch.search.name === '狗头' &&
      afterTabSwitch.search.group === 'dogs' &&
      afterTabSwitch.search.src === IMG3 &&
      afterTabSwitch.search.footerCount === '1 个结果',
    afterTabSwitch,
  );
  await page.keyboard.press('Enter');
  await wait(320);
  const dogInserted = await page.evaluate(() => document.querySelector('ink-mark').getValue());
  r.check('Enter 插入当前分组搜索结果（图片表情 @emoji[狗头](链接)）', dogInserted === `前文 @emoji[狗头](${IMG3})`, dogInserted);

  // 清除搜索 / 空状态 / Esc 关闭（先切回猫咪分组）
  await openPicker();
  const searchStates = await page.evaluate(async () => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    sr.querySelector('.emoji-tab[data-group-id="cats"]')?.click();
    await new Promise((r) => setTimeout(r, 100));
    const input = sr.querySelector('.emoji-search-input');
    input.focus();
    input.value = 'zzzz-no-match';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 100));
    const empty = {
      emptyHidden: sr.querySelector('.emoji-empty')?.hidden ?? true,
      emptyText: sr.querySelector('.emoji-empty-text')?.textContent || '',
      gridHidden: !!sr.querySelector('.emoji-grid')?.hidden,
      count: sr.querySelector('.emoji-count')?.textContent || '',
    };
    sr.querySelector('.emoji-search-clear')?.click();
    await new Promise((r) => setTimeout(r, 120));
    const cleared = {
      input: input.value,
      clearHidden: sr.querySelector('.emoji-search-clear')?.hidden ?? true,
      items: sr.querySelectorAll('.emoji-item').length,
      imageItems: sr.querySelectorAll('.emoji-item-image').length,
      count: sr.querySelector('.emoji-count')?.textContent || '',
    };
    return { empty, cleared };
  });
  r.check(
    '无匹配显示该分组空状态；点击清除按钮重置搜索并回到当前分组（猫咪 2 项图片表情）',
    searchStates.empty.emptyHidden === false &&
      searchStates.empty.emptyText === '「猫咪」中没有匹配的表情' &&
      searchStates.empty.gridHidden &&
      searchStates.empty.count === '0 个结果' &&
      searchStates.cleared.input === '' &&
      searchStates.cleared.clearHidden &&
      searchStates.cleared.items === 2 &&
      searchStates.cleared.imageItems === 2 &&
      searchStates.cleared.count === '2 个表情',
    searchStates,
  );
  await page.keyboard.press('Escape');
  await wait(220);
  const closedByEsc = await page.evaluate(
    () =>
      document
        .querySelector('ink-mark')
        .shadowRoot.querySelector('ink-emoji-picker')
        .shadowRoot.querySelector('.picker-backdrop').hidden,
  );
  r.check('Esc 关闭表情选择器', closedByEsc);

  // 动态 configure 更新分组 + locale en-US，标签 icon 缺省时使用首项图片
  await page.evaluate(async (img3) => {
    const el = document.querySelector('ink-mark');
    el.configure({
      locale: 'en-US',
      emojiGroups: [{ id: 'birds', name: '小鸟', items: [{ name: '小鸟', url: img3, code: 'bird' }] }],
    });
    await new Promise((resolve) => setTimeout(resolve, 180));
  }, IMG3);
  await openPicker();
  const updated = await pickerInfo();
  r.check(
    'configure({ emojiGroups, locale }) 动态更新分组并切换英文文案；分组无 icon 时使用首项图片缩略图',
    updated.title === 'Insert emoji' &&
      updated.inputPlaceholder === 'Search in Emoji…' &&
      updated.tabs.map((t) => `${t.id}:${t.label}`).join(',') === 'builtin:Emoji,birds:小鸟' &&
      updated.tabs[0].active &&
      updated.tabs[1].imgSrc === IMG3 &&
      updated.footerHint === 'Select an emoji to insert' &&
      updated.footerCount === '254 emoji',
    updated,
  );
  await page.evaluate(async () => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    sr.querySelector('.emoji-tab[data-group-id="birds"]')?.click();
    await new Promise((r) => setTimeout(r, 120));
    sr.querySelector('.emoji-item-image')?.click();
  });
  await wait(320);
  const finalValue = await page.evaluate(() => document.querySelector('ink-mark').getValue());
  r.check('动态配置后的外部表情可选中并插入图片表情 @emoji[小鸟](链接)', finalValue === `前文 @emoji[小鸟](${IMG3})`, finalValue);

  // 新语法健壮性：实时预览 / 阅读模式渲染，旧冒号与普通括号不被误伤
  const syntaxFlow = await page.evaluate(async (img) => {
    const el = document.querySelector('ink-mark');
    el.setMode('live');
    const doc = `旧 :smile: 保留；内置 @emoji[smile]；图片 @emoji[开心](${img})；普通括号 @emoji[smile](说明)`;
    el.setValue(doc, false);
    await new Promise((r) => setTimeout(r, 220));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((r) => setTimeout(r, 300));
    const sr = el.shadowRoot;
    const centerOfRange = (root, needle) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        const i = n.textContent.indexOf(needle);
        if (i >= 0) {
          const range = document.createRange();
          range.setStart(n, i);
          range.setEnd(n, i + 1);
          const r = range.getBoundingClientRect();
          return (r.top + r.bottom) / 2;
        }
      }
      return null;
    };
    const liveImg = sr.querySelector('.ink-emoji-image-widget img');
    const liveImgRect = liveImg?.getBoundingClientRect();
    const liveTextCenter = centerOfRange(sr.querySelector('.cm-line'), '旧');
    const live = {
      glyphs: [...sr.querySelectorAll('.ink-emoji-glyph')].map((n) => n.textContent),
      images: [...sr.querySelectorAll('.ink-emoji-image-widget img')].map((n) => n.getAttribute('src')),
      lineText: sr.querySelector('.cm-content')?.textContent || '',
      value: el.getValue(),
      imageCenterDiff:
        liveImgRect && liveTextCenter != null ? Math.abs((liveImgRect.top + liveImgRect.bottom) / 2 - liveTextCenter) : 99,
    };
    el.setMode('reading');
    await new Promise((r) => setTimeout(r, 450));
    const host = sr.querySelector('.ink-reading-host');
    const readingImg = host?.querySelector('img.ink-emoji-image');
    const readingImgRect = readingImg?.getBoundingClientRect();
    const readingTextCenter = centerOfRange(host?.querySelector('p'), '旧');
    const reading = {
      glyphs: [...(host?.querySelectorAll('.ink-emoji-glyph') || [])].map((n) => n.textContent),
      images: [...(host?.querySelectorAll('img.ink-emoji-image') || [])].map((n) => ({
        src: n.getAttribute('src'),
        alt: n.getAttribute('alt'),
        lightbox: n.hasAttribute('data-ink-lightbox'),
      })),
      text: host?.textContent || '',
      imageCenterDiff:
        readingImgRect && readingTextCenter != null
          ? Math.abs((readingImgRect.top + readingImgRect.bottom) / 2 - readingTextCenter)
          : 99,
    };
    return { live, reading, expectedValue: doc, expectedImg: img };
  }, IMG1);
  r.check(
    '实时预览解析 @emoji[smile] / @emoji[名称](图片) 为字形与行内图片（垂直中心与文字对齐）；旧 :smile: 与普通括号 (说明) 保持文本',
    syntaxFlow.live.value === syntaxFlow.expectedValue &&
      syntaxFlow.live.glyphs.length === 2 &&
      syntaxFlow.live.glyphs.every((g) => g === '😄') &&
      syntaxFlow.live.images.length === 1 &&
      syntaxFlow.live.images[0] === syntaxFlow.expectedImg &&
      syntaxFlow.live.lineText.includes(':smile:') &&
      syntaxFlow.live.lineText.includes('(说明)') &&
      syntaxFlow.live.imageCenterDiff <= 1,
    syntaxFlow.live,
  );
  r.check(
    '阅读模式渲染表情字形与图片表情（图片带灯箱属性并与文字垂直对齐），旧 :smile: 不再解析',
    syntaxFlow.reading.glyphs.length === 2 &&
      syntaxFlow.reading.glyphs.every((g) => g === '😄') &&
      syntaxFlow.reading.images.length === 1 &&
      syntaxFlow.reading.images[0].src === syntaxFlow.expectedImg &&
      syntaxFlow.reading.images[0].alt === '开心' &&
      syntaxFlow.reading.images[0].lightbox &&
      syntaxFlow.reading.text.includes(':smile:') &&
      syntaxFlow.reading.text.includes('(说明)') &&
      syntaxFlow.reading.imageCenterDiff <= 1,
    syntaxFlow.reading,
  );

  // 分组过多：标签栏横向滚动 + 左右箭头 + 激活项自动滚入可视区
  await page.evaluate(async (img) => {
    const el = document.querySelector('ink-mark');
    el.configure({
      locale: 'zh-CN',
      emojiGroups: Array.from({ length: 8 }, (_, i) => ({
        id: `group-${i + 1}`,
        name: `表情组${i + 1}`,
        items: [{ name: `表情${i + 1}`, url: img, code: `g${i + 1}` }],
      })),
    });
    await new Promise((r) => setTimeout(r, 180));
  }, IMG1);
  await openPicker();
  await wait(280);
  const overflowBefore = await page.evaluate(() => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    const wrap = sr.querySelector('.emoji-tabs-wrap');
    const tabs = sr.querySelector('.emoji-tabs');
    const prev = sr.querySelector('.emoji-tabs-prev');
    const next = sr.querySelector('.emoji-tabs-next');
    return {
      hasOverflow: wrap.classList.contains('has-overflow'),
      displayPrev: getComputedStyle(prev).display,
      displayNext: getComputedStyle(next).display,
      prevDisabled: prev.disabled,
      nextDisabled: next.disabled,
      scrollLeft: tabs.scrollLeft,
      scrollWidth: tabs.scrollWidth,
      clientWidth: tabs.clientWidth,
      tabsHidden: tabs.hidden,
    };
  });
  r.check(
    '分组过多时自动出现左右滚动箭头（上一组禁用、下一组可用），标签栏产生横向滚动',
    overflowBefore.hasOverflow &&
      overflowBefore.displayPrev !== 'none' &&
      overflowBefore.displayNext !== 'none' &&
      overflowBefore.prevDisabled &&
      !overflowBefore.nextDisabled &&
      overflowBefore.scrollWidth > overflowBefore.clientWidth &&
      !overflowBefore.tabsHidden,
    overflowBefore,
  );
  await page.evaluate(async () => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    sr.querySelector('.emoji-tabs-next')?.click();
    await new Promise((r) => setTimeout(r, 600));
  });
  const overflowAfterScroll = await page.evaluate(() => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    const tabs = sr.querySelector('.emoji-tabs');
    const prev = sr.querySelector('.emoji-tabs-prev');
    const next = sr.querySelector('.emoji-tabs-next');
    return { scrollLeft: tabs.scrollLeft, prevDisabled: prev.disabled, nextDisabled: next.disabled };
  });
  r.check(
    '点击下一组箭头横向滚动并更新箭头禁用态',
    overflowAfterScroll.scrollLeft > 0 && !overflowAfterScroll.prevDisabled,
    overflowAfterScroll,
  );
  const overflowLastGroup = await page.evaluate(async () => {
    const sr = document
      .querySelector('ink-mark')
      .shadowRoot.querySelector('ink-emoji-picker').shadowRoot;
    const tabs = [...sr.querySelectorAll('.emoji-tab')];
    const last = tabs[tabs.length - 1];
    last?.click();
    await new Promise((r) => setTimeout(r, 450));
    const active = sr.querySelector('.emoji-tab.is-active');
    const tabsEl = sr.querySelector('.emoji-tabs');
    const tr = tabsEl.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    return {
      activeId: active?.dataset.groupId || '',
      activeVisible: ar.left >= tr.left - 1 && ar.right <= tr.right + 1,
      count: sr.querySelectorAll('.emoji-item-image').length,
      placeholder: sr.querySelector('.emoji-search-input')?.getAttribute('placeholder') || '',
      tabbables: [...sr.querySelectorAll('.emoji-tab')].map((t) => t.getAttribute('tabindex')),
    };
  });
  r.check(
    '切换到末尾分组后自动滚动到可视区，并更新搜索占位符与 roving tabindex',
    overflowLastGroup.activeId === 'group-8' &&
      overflowLastGroup.activeVisible &&
      overflowLastGroup.count === 1 &&
      overflowLastGroup.placeholder === '在「表情组8」中搜索…' &&
      overflowLastGroup.tabbables.slice(0, -1).every((v) => v === '-1') &&
      overflowLastGroup.tabbables[overflowLastGroup.tabbables.length - 1] === '0',
    overflowLastGroup,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
