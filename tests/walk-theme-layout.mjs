import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 主题级样式与布局 e2e：
 * - 主题名同步到主宿主、.ink-root 与全部子组件宿主的 data-ink-theme / class
 * - customCss / addStyle 中可用统一选择器 `:host([data-ink-theme="主题"]) ...` 定制各 Shadow DOM 内部样式与布局
 * - 不同主题可以拥有完全不同的布局（工具栏移到下方、工具栏内部竖排、隐藏页脚、改变大纲样式等）
 * - 切换主题自动切换样式与布局，无需重建编辑器；外部全局 CSS 可用 `ink-mark[data-ink-theme="..."]::part(...)`
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 820 } });
try {
  await page.addStyleTag({
    content: `
      ink-mark[data-ink-theme="layout-b"]::part(toolbar-root) { border-top-color: rgb(12, 34, 56) !important; }
    `,
  });

  const res = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    el.configure({
      outline: true,
      outlineMode: 'left',
      outlineCollapsed: false,
      footer: true,
      mode: 'live',
      customCss: `
        .layout-a {
          --ink-toolbar-bg: rgb(250, 250, 250);
          --ink-statusbar-bg: rgb(245, 245, 245);
          --ink-outline-item-active-bg: rgb(230, 240, 230);
        }
        .layout-b {
          --ink-toolbar-bg: rgb(20, 30, 40);
          --ink-outline-item-active-bg: rgb(255, 230, 200);
        }
        /* 主题 B：完全不同的布局——工具栏移到内容区下方、工具栏内部竖排、页脚隐藏、大纲右侧强调边 */
        :host([data-ink-theme="layout-b"]) .ink-main { flex-direction: column-reverse; }
        :host([data-ink-theme="layout-b"]) .toolbar { flex-direction: column; align-items: stretch; border-bottom: 0; border-top: 2px solid rgb(20, 30, 40); }
        :host([data-ink-theme="layout-b"]) .statusbar { display: none; }
        :host([data-ink-theme="layout-b"]) .outline { border-right: 3px solid rgb(200, 100, 50); }
        /* 主题 B：内容区正文最大宽度更窄、行高更大 */
        :host([data-ink-theme="layout-b"]) .ink-root { --ink-content-width: 600px; --ink-line-height: 2; }
      `,
    });
    el.setTheme('layout-a');
    await wait(200);

    const toolbar = sr.querySelector('ink-toolbar');
    const status = sr.querySelector('ink-status-bar');
    const outline = sr.querySelector('ink-outline');
    const search = sr.querySelector('ink-search-panel');
    const editorHost = sr.querySelector('.ink-editor-host');
    const main = sr.querySelector('.ink-main');
    const root = sr.querySelector('.ink-root');

    const snapshot = () => {
      const tr = toolbar.getBoundingClientRect();
      const er = editorHost.getBoundingClientRect();
      return {
        theme: el.theme,
        hostClass: el.classList.contains(el.theme),
        hostData: el.dataset.inkTheme,
        rootClass: root.classList.contains(el.theme),
        rootData: root.dataset.inkTheme,
        subData: {
          toolbar: toolbar.dataset.inkTheme,
          status: status.dataset.inkTheme,
          outline: outline.dataset.inkTheme,
          search: search.dataset.inkTheme,
        },
        toolbarBg: getComputedStyle(toolbar.shadowRoot.querySelector('.toolbar')).backgroundColor,
        toolbarDir: getComputedStyle(toolbar.shadowRoot.querySelector('.toolbar')).flexDirection,
        toolbarBorderTop: getComputedStyle(toolbar.shadowRoot.querySelector('.toolbar')).borderTopColor,
        mainDir: getComputedStyle(main).flexDirection,
        statusDisplay: getComputedStyle(status.shadowRoot.querySelector('.statusbar')).display,
        statusBg: getComputedStyle(status.shadowRoot.querySelector('.statusbar')).backgroundColor,
        outlineBorderRight: getComputedStyle(outline.shadowRoot.querySelector('.outline')).borderRightColor,
        outlineActiveBg: getComputedStyle(outline.shadowRoot.querySelector('.outline-item.active') || outline.shadowRoot.querySelector('.outline-item')).backgroundColor,
        toolbarAboveEditor: tr.top < er.top,
        lineHeight: getComputedStyle(root).getPropertyValue('--ink-line-height').trim(),
        contentWidth: getComputedStyle(root).getPropertyValue('--ink-content-width').trim(),
      };
    };

    const a = snapshot();
    el.setTheme('layout-b');
    await wait(250);
    const b = snapshot();

    // 通过 configure 切回主题 A
    el.configure({ theme: 'layout-a' });
    await wait(250);
    const a2 = snapshot();

    // 运行时 addStyle 追加主题专属样式：仅影响当前主题
    const off = el.addStyle(`
      :host([data-ink-theme="layout-b"]) .toolbar-btn { width: 44px; height: 44px; }
    `, 'toolbar');
    el.setTheme('layout-b');
    await wait(200);
    const scopedB = getComputedStyle(toolbar.shadowRoot.querySelector('.toolbar-btn')).width;
    el.setTheme('layout-a');
    await wait(200);
    const scopedA = getComputedStyle(toolbar.shadowRoot.querySelector('.toolbar-btn')).width;
    off();

    return { a, b, a2, scopedB, scopedA };
  });

  r.check(
    '主题 class 同步主宿主/内部根，data-ink-theme 同步全部子组件宿主',
    res.a.hostClass &&
      res.a.hostData === 'layout-a' &&
      res.a.rootClass &&
      res.a.rootData === 'layout-a' &&
      res.b.subData.toolbar === 'layout-b' &&
      res.b.subData.status === 'layout-b' &&
      res.b.subData.outline === 'layout-b' &&
      res.b.subData.search === 'layout-b',
    { a: res.a, b: res.b },
  );
  r.check(
    '主题 A：默认布局——工具栏位于内容区上方、页脚可见',
    res.a.mainDir === 'column' &&
      res.a.toolbarDir === 'row' &&
      res.a.toolbarAboveEditor &&
      res.a.statusDisplay === 'flex' &&
      res.a.toolbarBg === 'rgb(250, 250, 250)',
    res.a,
  );
  r.check(
    '主题 B：布局级差异——工具栏移到内容区下方并竖排、页脚隐藏、大纲边框变化',
    res.b.mainDir === 'column-reverse' &&
      res.b.toolbarDir === 'column' &&
      !res.b.toolbarAboveEditor &&
      res.b.statusDisplay === 'none' &&
      res.b.outlineBorderRight === 'rgb(200, 100, 50)' &&
      res.b.toolbarBorderTop === 'rgb(12, 34, 56)' &&
      res.b.toolbarBg === 'rgb(20, 30, 40)',
    res.b,
  );
  r.check(
    '主题 B：内容排版变量可随主题切换（宽度 / 行高）',
    res.b.contentWidth === '600px' && res.b.lineHeight === '2' && res.a.contentWidth === '820px',
    { a: { width: res.a.contentWidth, lineHeight: res.a.lineHeight }, b: { width: res.b.contentWidth, lineHeight: res.b.lineHeight } },
  );
  r.check(
    'configure/ setTheme 切换主题后样式与布局自动恢复',
    res.a2.theme === 'layout-a' &&
      res.a2.hostData === 'layout-a' &&
      res.a2.subData.toolbar === 'layout-a' &&
      res.a2.mainDir === 'column' &&
      res.a2.toolbarDir === 'row' &&
      res.a2.statusDisplay === 'flex' &&
      res.a2.outlineBorderRight !== 'rgb(200, 100, 50)',
    res.a2,
  );
  r.check(
    'addStyle 中的主题专属选择器只作用于对应主题',
    res.scopedB === '44px' && res.scopedA === '28px',
    { b: res.scopedB, a: res.scopedA },
  );
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
