import { createSession, mountFresh, makeReporter } from './qa-lib.mjs';
const r = makeReporter();
const { browser, page, errors } = await createSession();
try {
  await mountFresh(page, { value: '# 标题一\n\n正文段落\n\n## 标题二\n\n- 列表项\n\n```js\nconst a = 1;\n```\n' });
  await page.waitForTimeout(800);

  const layout = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const box = (sel) => { const e = sr.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    return {
      outline: box('.ink-outline-pane'),
      toolbar: box('ink-toolbar'),
      editor: box('.ink-editor-host'),
      toolbarParent: sr.querySelector('ink-toolbar').parentElement.className,
      outlineParent: sr.querySelector('.ink-outline-pane').parentElement.className,
      outlineBg: getComputedStyle(sr.querySelector('.ink-outline-pane')).backgroundColor,
      railHost: sr.querySelector('ink-outline-rail').parentElement.className,
      toolbarStyle: (() => {
        const tb = sr.querySelector('ink-toolbar');
        const bar = tb.shadowRoot.querySelector('.toolbar');
        const inner = tb.shadowRoot.querySelector('.toolbar-inner');
        const btns = [...inner.querySelectorAll('.toolbar-btn')];
        const seps = [...inner.querySelectorAll('.toolbar-sep')];
        const cs = getComputedStyle(bar);
        const btnCs = getComputedStyle(btns[0]);
        const hostCs = getComputedStyle(tb);
        const cmd = (id) => inner.querySelector(`.toolbar-btn[data-command="${id}"]`);
        const rect = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right }; };
        const lastLeftBtn = cmd('fmt.clear');
        const viewBtn = cmd('view.focus');
        const modeBtn = cmd('mode.reading');
        const barRect = rect(bar);
        const hostRect = rect(tb);
        const groups = [...inner.querySelectorAll('.toolbar-group')];
        const groupRects = groups.map((g) => rect(g));
        const groupGaps = groupRects.slice(1).map((r, i) => Math.round(r.x - groupRects[i].right));
        const middleGroup = groups[1];
        const middleBtns = middleGroup ? [...middleGroup.querySelectorAll('.toolbar-btn')].map((el) => rect(el)) : [];
        const middleGaps = middleBtns.slice(1).map((r, i) => Math.round(r.x - middleBtns[i].right));
        const groupBtnCounts = groups.map((g) => g.querySelectorAll('.toolbar-btn').length);
        const allWithinGaps = groups.flatMap((g) => {
          const bs = [...g.querySelectorAll('.toolbar-btn')].map((el) => rect(el));
          return bs.slice(1).map((r, i) => Math.round(r.x - bs[i].right));
        });
        const contentLeft = Math.round(groupRects[0].x);
        const contentRight = Math.round(groupRects[groupRects.length - 1].right);
        const barCenter = barRect.x + barRect.w / 2;
        const contentCenterDiff = Math.round(Math.abs((contentLeft + contentRight) / 2 - barCenter) * 10) / 10;
        const iconInfos = [...inner.querySelectorAll('.toolbar-btn svg')].map((svg) => ({
          w: svg.getAttribute('width'),
          h: svg.getAttribute('height'),
          viewBox: svg.getAttribute('viewBox'),
          strokeWidth: svg.getAttribute('stroke-width'),
        }));
        const iconUniform =
          iconInfos.length === btns.length &&
          iconInfos.every((ic) => ic.w === '18' && ic.h === '18' && ic.viewBox === '0 0 24 24' && ic.strokeWidth === '1.8');
        const shadowAlphas = [...cs.boxShadow.matchAll(/rgba\([^)]*,\s*([\d.]+)\)/g)].map((m) => Number(m[1]));
        return {
          hostPadTop: hostCs.paddingTop,
          hostPadLeft: hostCs.paddingLeft,
          hostWidth: Math.round(hostRect.w),
          barWidth: Math.round(barRect.w),
          leftGap: Math.round(barRect.x - hostRect.x),
          rightGap: Math.round(hostRect.right - barRect.right),
          height: Math.round(barRect.h),
          radius: parseFloat(cs.borderTopLeftRadius) || 0,
          borderTop: cs.borderTopWidth,
          borderBottom: cs.borderBottomWidth,
          shadow: cs.boxShadow,
          shadowAlphas,
          bg: cs.backgroundColor,
          btnSize: Math.round(rect(btns[0]).w),
          btnRadius: parseFloat(btnCs.borderTopLeftRadius) || 0,
          btnCount: btns.length,
          sepCount: seps.length,
          sepHeight: Math.round(rect(seps[0]).h),
          sepWidth: getComputedStyle(seps[0]).width,
          sepMargin: getComputedStyle(seps[0]).marginLeft,
          leftToViewGap: Math.round(rect(viewBtn).x - rect(lastLeftBtn).right),
          rightInset: Math.round(barRect.right - rect(modeBtn).right),
          leftGroupInset: Math.round(groupRects[0].x - barRect.x),
          groupCount: groups.length,
          groupGaps,
          groupGapSpread: groupGaps.length ? Math.max(...groupGaps) - Math.min(...groupGaps) : 999,
          middleBtnCount: middleBtns.length,
          middleMaxGap: middleGaps.length ? Math.max(...middleGaps) : 999,
          groupBtnCounts,
          minWithinGap: allWithinGaps.length ? Math.min(...allWithinGaps) : -1,
          maxWithinGap: allWithinGaps.length ? Math.max(...allWithinGaps) : 999,
          contentLeft,
          contentRight,
          barCenter: Math.round(barCenter),
          contentCenterDiff,
          iconUniform,
          iconInfos: iconInfos.slice(0, 3),
          commands: btns.map((b) => b.dataset.command),
        };
      })(),
    };
  });
  r.check('outline is left of main', layout.outline.x + layout.outline.w <= layout.toolbar.x + 1, layout);
  r.check('toolbar lives in main column', layout.toolbarParent === 'ink-main', layout);
  r.check('toolbar spans right column width', layout.toolbar.w === layout.editor.w, layout);
  r.check('toolbar sits above editor', layout.toolbar.y + layout.toolbar.h <= layout.editor.y + 1, layout);
  r.check('outline top aligned with toolbar', Math.abs(layout.outline.y - layout.toolbar.y) <= 1, layout);
  r.check('outline parent is body', layout.outlineParent === 'ink-body', layout);
  const tbs = layout.toolbarStyle;
  r.check(
    '工具栏为悬浮圆角条（四周留白、无边框、淡阴影、小圆角）',
    tbs.hostPadTop === '6px' &&
      tbs.hostPadLeft === '10px' &&
      tbs.height === 40 &&
      tbs.borderTop === '0px' &&
      tbs.borderBottom === '0px' &&
      tbs.radius <= 8 &&
      tbs.shadow !== 'none',
    tbs,
  );
  r.check(
    '工具栏按钮 30px（宽松点击区）且使用小圆角（4px）',
    tbs.btnSize === 30 && tbs.btnRadius === 4,
    tbs,
  );
  r.check(
    '工具栏按功能分为三组：编辑（历史/格式/列表）/ 插入（块与更多格式）/ 视图与模式，以 2 条小竖线分隔',
    tbs.groupCount === 3 &&
      tbs.sepCount === 2 &&
      tbs.sepHeight === 20 &&
      tbs.groupBtnCounts.join(',') === '13,10,5' &&
      tbs.commands[0] === 'edit.undo' &&
      tbs.commands[1] === 'edit.redo' &&
      tbs.commands[2] === 'para.h2' &&
      tbs.commands.includes('para.video') &&
      !tbs.commands.includes('fmt.comment') &&
      tbs.commands.includes('view.focus') &&
      tbs.commands.at(-1) === 'mode.reading',
    tbs,
  );
  r.check(
    '工具栏长度 100% 拉通宿主区域（左右保留 10px 内嵌留白）',
    tbs.barWidth === tbs.hostWidth - 20 && tbs.leftGap === 10 && tbs.rightGap === 10,
    tbs,
  );
  r.check(
    '全部工具相对工具栏几何居中对齐（左右留白对称，不再向两侧拉通）',
    tbs.contentCenterDiff <= 1 &&
      tbs.sepWidth === '1px' &&
      tbs.sepMargin === '10px' &&
      tbs.groupGaps[0] === tbs.groupGaps[1] &&
      tbs.groupGaps[0] > 12,
    tbs,
  );
  r.check(
    '组内按钮间距舒适一致（默认 5px），不拥挤、不拉伸',
    tbs.minWithinGap === 5 &&
      tbs.maxWithinGap === 5 &&
      tbs.middleBtnCount === 10 &&
      tbs.middleMaxGap === 5,
    tbs,
  );
  r.check(
    '工具栏所有图标尺寸与描边一致（18px / 24 viewBox / stroke 1.8）',
    tbs.iconUniform,
    tbs.iconInfos,
  );
  r.check(
    '工具栏阴影柔和（所有阴影层透明度 ≤ 0.05）',
    tbs.shadowAlphas.length > 0 && Math.max(...tbs.shadowAlphas) <= 0.05,
    tbs,
  );
  r.check('默认主题大纲背景为 #fafbfc', layout.outlineBg === 'rgb(250, 251, 252)', layout.outlineBg);

  // 工具栏按钮可点击（工具栏在右列内，点击仍生效）
  const btn = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const tb = sr.querySelector('ink-toolbar');
    const b = tb.shadowRoot.querySelector('.toolbar-inner button');
    const rect = b.getBoundingClientRect();
    return { title: b.title || b.getAttribute('aria-label'), x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  r.check('toolbar has buttons', !!btn.title, btn);
  await page.mouse.click(btn.x, btn.y);
  await page.waitForTimeout(300);

  // 大纲项点击跳转
  const jump = await page.evaluate(async () => {
    const ed = document.querySelector('ink-mark');
    const outline = ed.shadowRoot.querySelector('ink-outline');
    const items = outline.shadowRoot.querySelectorAll('.outline-item');
    if (!items.length) return { count: 0 };
    const target = items[items.length - 1];
    target.click();
    await new Promise(r => setTimeout(r, 500));
    const v = ed.editor.getView();
    return { count: items.length, sel: v.state.selection.main.head, docLen: v.state.doc.length };
  });
  r.check('outline items exist', jump.count > 0, jump);
  r.check('outline click moves cursor', jump.sel > 0, jump);

  // 章节刻度与内容区不重叠（刻度位于专用留白槽位）
  const railGap = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const rail = sr.querySelector('ink-outline-rail').shadowRoot?.querySelector('.outline-rail');
    const content = sr.querySelector('.cm-content');
    const host = sr.querySelector('.ink-editor-host');
    if (!rail || !content) return { ok: false, reason: 'missing' };
    const rr = rail.getBoundingClientRect();
    const cr = content.getBoundingClientRect();
    return {
      ok: rr.right <= cr.left + 0.5,
      railRight: Math.round(rr.right),
      contentLeft: Math.round(cr.left),
      padLeft: getComputedStyle(host).paddingLeft,
    };
  });
  r.check('outline rail sits in gutter without overlapping content', railGap.ok && parseFloat(railGap.padLeft) >= 80, railGap);

  r.check('no page errors', errors.length === 0, errors);
} finally { await browser.close(); }
process.exit(r.summary() ? 0 : 1);
