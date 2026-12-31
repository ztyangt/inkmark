import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 按界面块自定义样式 API e2e：
 * - editor.addStyle(css, target?) 默认注入全部界面块 Shadow DOM，可限定 target，可卸载恢复
 * - customCss 注入主 Shadow DOM 与全部子组件 Shadow DOM
 * - 宿主元素 el.addStyle 可用
 * - ::part() 主结构 + exportparts 子部件可从页面全局 CSS 命中
 * - 按块分组 CSS 变量可覆盖对应界面块样式
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 820 } });
try {
  await page.addStyleTag({
    content: `
      ink-mark::part(toolbar-btn) { border-top-color: rgb(1, 2, 3) !important; }
      ink-mark::part(outline-item) { background-image: linear-gradient(rgb(4, 5, 6), rgb(4, 5, 6)) !important; }
      ink-mark::part(search-panel) { border-top-color: rgb(0, 255, 0) !important; }
      ink-mark::part(statusbar-dot) { background-color: rgb(0, 0, 255) !important; }
      ink-mark::part(palette) { border-top-color: rgb(7, 8, 9) !important; }
    `,
  });

  const res = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const toolbar = sr.querySelector('ink-toolbar');
    const outline = sr.querySelector('ink-outline');
    const status = sr.querySelector('ink-status-bar');
    const search = sr.querySelector('ink-search-panel');
    const palette = sr.querySelector('ink-command-palette');
    const q = (root, sel) => root.shadowRoot.querySelector(sel);
    const cs = (node) => getComputedStyle(node);
    el.configure({ outline: true, outlineMode: 'left', outlineCollapsed: false, footer: true });
    await wait(250);

    const out = {};
    out.hasElementAddStyle = typeof el.addStyle === 'function' && typeof el.editor.addStyle === 'function';

    // ---- ::part() 主结构 + exportparts 子部件 ----
    out.parts = {
      toolbarBtnBorder: cs(q(toolbar, '.toolbar-btn')).borderTopColor,
      outlineItemBg: cs(q(outline, '.outline-item')).backgroundImage,
      searchBorder: cs(q(search, '.search-panel')).borderTopColor,
      statusDot: cs(q(status, '.status-dot')).backgroundColor,
      paletteBorder: cs(q(palette, '.palette')).borderTopColor,
    };

    // ---- addStyle 默认 all：作用于所有 Shadow DOM ----
    const offAll = el.addStyle(`
      .toolbar { border-top: 3px solid rgb(10, 20, 30); }
      .outline { border-top: 3px solid rgb(11, 21, 31); }
      .statusbar { border-bottom: 3px solid rgb(12, 22, 32); }
      .search-panel { border-left: 3px solid rgb(13, 23, 33); }
      .ink-root { outline: 2px solid rgb(14, 24, 34); }
    `);
    await wait(80);
    out.all = {
      toolbar: cs(q(toolbar, '.toolbar')).borderTopColor,
      outline: cs(q(outline, '.outline')).borderTopColor,
      status: cs(q(status, '.statusbar')).borderBottomColor,
      search: cs(q(search, '.search-panel')).borderLeftColor,
      rootOutline: cs(sr.querySelector('.ink-root')).outlineColor,
    };
    offAll();
    await wait(80);
    out.afterOffAll = {
      toolbarTopWidth: cs(q(toolbar, '.toolbar')).borderTopWidth,
      statusBottomWidth: cs(q(status, '.statusbar')).borderBottomWidth,
    };

    // ---- addStyle 按块限定 target ----
    const offToolbar = el.addStyle('.toolbar-btn { width: 41px; height: 41px; }', 'toolbar');
    await wait(80);
    out.scopedToolbar = {
      btnWidth: cs(q(toolbar, '.toolbar-btn')).width,
      outlineUnchanged: cs(q(outline, '.outline')).borderTopWidth,
    };
    offToolbar();
    await wait(80);
    out.scopedToolbarOff = cs(q(toolbar, '.toolbar-btn')).width;

    const offArray = el.addStyle(
      '.statusbar { height: 44px; } .picker-panel { border-radius: 22px; }',
      ['statusbar', 'pickers'],
    );
    await wait(80);
    out.arrayTarget = {
      statusHeight: cs(q(status, '.statusbar')).height,
      pickerRadius: cs(q(sr.querySelector('ink-emoji-picker'), '.picker-panel')).borderTopLeftRadius,
      toolbarUnchanged: cs(q(toolbar, '.toolbar')).paddingTop,
    };
    offArray();
    await wait(80);
    out.arrayTargetOff = cs(q(status, '.statusbar')).height;

    // ---- customCss 注入主 Shadow DOM 与全部子组件 Shadow DOM ----
    el.configure({
      customCss: `
        .statusbar { background-color: rgb(21, 31, 41); }
        .outline { background-color: rgb(22, 32, 42); }
        .ink-root { outline: 2px solid rgb(14, 24, 34); }
      `,
    });
    await wait(100);
    out.customCss = {
      status: cs(q(status, '.statusbar')).backgroundColor,
      outline: cs(q(outline, '.outline')).backgroundColor,
      rootOutline: cs(sr.querySelector('.ink-root')).outlineColor,
    };
    el.configure({ customCss: '' });
    await wait(100);
    out.customCssCleared = cs(q(status, '.statusbar')).backgroundColor;

    // ---- 按块分组 CSS 变量 ----
    el.configure({
      customCss: `
        .ink-root {
          --ink-toolbar-btn-size: 38px;
          --ink-statusbar-height: 40px;
          --ink-search-radius: 16px;
          --ink-palette-radius: 20px;
          --ink-outline-item-radius: 12px;
          --ink-block-handle-size: 24px;
        }
      `,
    });
    await wait(120);
    out.vars = {
      toolbarBtn: cs(q(toolbar, '.toolbar-btn')).width,
      statusHeight: cs(q(status, '.statusbar')).height,
      searchRadius: cs(q(search, '.search-panel')).borderTopLeftRadius,
      paletteRadius: cs(q(palette, '.palette')).borderTopLeftRadius,
      outlineItemRadius: cs(q(outline, '.outline-item')).borderTopLeftRadius,
      handleSize: cs(sr.querySelector('.ink-block-handle')).width,
    };
    el.configure({ customCss: '' });
    await wait(120);
    out.varsCleared = {
      toolbarBtn: cs(q(toolbar, '.toolbar-btn')).width,
      statusHeight: cs(q(status, '.statusbar')).height,
    };
    return out;
  });

  r.check('宿主与控制器均暴露 addStyle API', res.hasElementAddStyle, res.hasElementAddStyle);
  r.check(
    '::part() 可命中主结构与 exportparts 子部件',
    res.parts.toolbarBtnBorder === 'rgb(1, 2, 3)' &&
      res.parts.outlineItemBg === 'linear-gradient(rgb(4, 5, 6), rgb(4, 5, 6))' &&
      res.parts.searchBorder === 'rgb(0, 255, 0)' &&
      res.parts.statusDot === 'rgb(0, 0, 255)' &&
      res.parts.paletteBorder === 'rgb(7, 8, 9)',
    res.parts,
  );
  r.check(
    'addStyle 默认注入主 Shadow DOM 与全部子组件 Shadow DOM',
    res.all.toolbar === 'rgb(10, 20, 30)' &&
      res.all.outline === 'rgb(11, 21, 31)' &&
      res.all.status === 'rgb(12, 22, 32)' &&
      res.all.search === 'rgb(13, 23, 33)' &&
      res.all.rootOutline === 'rgb(14, 24, 34)',
    res.all,
  );
  r.check('addStyle 返回取消函数，卸载后恢复默认样式', res.afterOffAll.toolbarTopWidth === '0px' && res.afterOffAll.statusBottomWidth === '0px', res.afterOffAll);
  r.check(
    'addStyle 支持按界面块 target 限定作用域',
    res.scopedToolbar.btnWidth === '41px' && res.scopedToolbar.outlineUnchanged === '0px' && res.scopedToolbarOff === '28px',
    { on: res.scopedToolbar, off: res.scopedToolbarOff },
  );
  r.check(
    'addStyle 支持 target 数组同时作用于多个界面块',
    res.arrayTarget.statusHeight === '44px' && res.arrayTarget.pickerRadius === '22px' && res.arrayTargetOff === '28px',
    { on: res.arrayTarget, off: res.arrayTargetOff },
  );
  r.check(
    'customCss 注入主 Shadow DOM 与子组件 Shadow DOM',
    res.customCss.status === 'rgb(21, 31, 41)' &&
      res.customCss.outline === 'rgb(22, 32, 42)' &&
      res.customCss.rootOutline === 'rgb(14, 24, 34)' &&
      res.customCssCleared !== 'rgb(21, 31, 41)',
    { on: res.customCss, cleared: res.customCssCleared },
  );
  r.check(
    '按块分组 CSS 变量可覆盖对应界面块样式',
    res.vars.toolbarBtn === '38px' &&
      res.vars.statusHeight === '40px' &&
      res.vars.searchRadius === '16px' &&
      res.vars.paletteRadius === '20px' &&
      res.vars.outlineItemRadius === '12px' &&
      res.vars.handleSize === '24px',
    res.vars,
  );
  r.check(
    '移除 CSS 变量覆盖后恢复默认尺寸',
    res.varsCleared.toolbarBtn === '28px' && res.varsCleared.statusHeight === '28px',
    res.varsCleared,
  );
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
