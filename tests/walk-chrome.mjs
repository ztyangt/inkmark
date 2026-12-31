import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 编辑器界面配置 e2e：
 * - 大纲：左 / 右 / 悬浮三种布局 + 收起展开 + 隐藏，均不破坏布局
 * - 章节刻度：靠左 / 靠右 / 隐藏
 * - 工具栏：默认 / 功能列表数组配置（自定义加载项）/ 隐藏
 * - 页脚：显示隐藏 / 内置内容选择 / 插件 registerFooterItem 自定义内容与样式/卸载
 * - Playground 设置面板可操作这些配置
 */
const r = makeReporter();
const { browser, page, errors } = await createSession();
const waitFor = (ms) => page.waitForTimeout(ms);

try {
  // ---------- 核心 API：大纲 ----------
  const outlineModes = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const metrics = {};
    for (const mode of ['left', 'right', 'floating']) {
      el.configure({ outline: true, outlineMode: mode, outlineCollapsed: false });
      await wait(240);
      const pane = sr.querySelector('.ink-outline-pane');
      const pr = pane.getBoundingClientRect();
      const mr = sr.querySelector('.ink-main').getBoundingClientRect();
      metrics[mode] = {
        position: getComputedStyle(pane).position,
        paneLeft: Math.round(pr.left),
        paneRight: Math.round(pr.right),
        mainLeft: Math.round(mr.left),
        mainRight: Math.round(mr.right),
        width: Math.round(pr.width),
      };
    }
    // 展开/收起按钮始终位于工具栏最左侧（靠左/悬浮）或最右侧（靠右），收起后隐藏侧栏
    const tb = sr.querySelector('ink-toolbar');
    const pane = sr.querySelector('.ink-outline-pane');
    el.configure({ outlineMode: 'floating', outlineCollapsed: false });
    await wait(160);
    const innerFirstCommand = tb.shadowRoot.querySelector('.toolbar-inner > button')?.dataset.command;
    const toggleInInner = !!tb.shadowRoot.querySelector('.toolbar-inner button[data-command="view.outlineToggle"]');
    const leftAccessory = tb.shadowRoot.querySelector('.toolbar-accessory-left');
    const rightAccessory = tb.shadowRoot.querySelector('.toolbar-accessory-right');
    const expandToggle = leftAccessory?.querySelector('button[data-command="view.outlineToggle"]');
    const expandedLabel = expandToggle?.getAttribute('aria-label');
    const expandedActive = expandToggle?.classList.contains('active');
    const leftIsFirst = tb.shadowRoot.querySelector('.toolbar > :first-child')?.classList.contains('toolbar-accessory-left');
    const leftAccessoryBorderRight = getComputedStyle(leftAccessory).borderRightWidth;
    expandToggle?.click();
    await wait(160);
    const collapsedHidden = pane.hidden && getComputedStyle(pane).display === 'none';
    const collapseToggle = leftAccessory?.querySelector('button[data-command="view.outlineToggle"]');
    const collapsedLabel = collapseToggle?.getAttribute('aria-label');
    const collapseStillInLeft = !!leftAccessory?.querySelector('button[data-command="view.outlineToggle"]');
    collapseToggle?.click();
    await wait(240);
    const expanded = el.options.outlineCollapsed === false;
    const floatExpanded = Math.round(pane.getBoundingClientRect().width);
    const afterExpandLabel = leftAccessory?.querySelector('button[data-command="view.outlineToggle"]')?.getAttribute('aria-label');
    // 靠右：按钮位于工具栏容器最右侧独立槽位
    el.configure({ outlineMode: 'right', outlineCollapsed: false });
    await wait(160);
    const rightToggle = rightAccessory?.querySelector('button[data-command="view.outlineToggle"]');
    const rightIsLast = tb.shadowRoot.querySelector('.toolbar > :last-child')?.classList.contains('toolbar-accessory-right');
    const rightAccessoryBorderLeft = getComputedStyle(rightAccessory).borderLeftWidth;
    const leftCleared = !leftAccessory?.querySelector('button');
    const rightToggleCommand = rightToggle?.dataset.command;
    const rightToggleLabel = rightToggle?.getAttribute('aria-label');
    rightToggle?.click();
    await wait(140);
    const rightCollapsedHidden = pane.hidden;
    const rightBorder = getComputedStyle(pane).borderLeftWidth;
    // 工具栏隐藏时：独立展开/收起按钮
    el.configure({ outlineMode: 'left', outlineCollapsed: true, toolbar: false });
    await wait(120);
    const standalone = sr.querySelector('.ink-outline-reveal');
    const standaloneShown = !standalone.hidden;
    const standaloneLabelCollapsed = standalone.getAttribute('aria-label');
    standalone.click();
    await wait(160);
    const standaloneExpanded = el.options.outlineCollapsed === false;
    const standaloneLabelExpanded = standalone.getAttribute('aria-label');
    el.configure({ toolbar: true, outline: false });
    await wait(120);
    const hidden = pane.hidden;
    el.configure({ outline: true, outlineCollapsed: false, outlineMode: 'left' });
    await wait(120);
    return {
      metrics,
      innerFirstCommand,
      toggleInInner,
      leftIsFirst,
      leftAccessoryBorderRight,
      rightAccessoryBorderLeft,
      expandedLabel,
      expandedActive,
      collapsedHidden,
      collapsedLabel,
      collapseStillInLeft,
      expanded,
      floatExpanded,
      afterExpandLabel,
      rightToggleCommand,
      rightToggleLabel,
      rightIsLast,
      leftCleared,
      rightCollapsedHidden,
      rightBorder,
      standaloneShown,
      standaloneLabelCollapsed,
      standaloneExpanded,
      standaloneLabelExpanded,
      hidden,
    };
  });
  r.check('大纲布局支持靠左', outlineModes.metrics.left.position === 'static' && outlineModes.metrics.left.paneRight <= outlineModes.metrics.left.mainLeft + 1, outlineModes.metrics.left);
  r.check('大纲布局支持靠右', outlineModes.metrics.right.position === 'static' && outlineModes.metrics.right.paneLeft >= outlineModes.metrics.right.mainRight - 1, outlineModes.metrics.right);
  r.check('大纲支持悬浮布局', outlineModes.metrics.floating.position === 'absolute' && outlineModes.metrics.floating.mainLeft === 0, outlineModes.metrics.floating);
  r.check(
    '展开/收起按钮位于工具栏容器最左侧独立槽位，与功能按钮分开且侧边没有分隔线',
    outlineModes.leftIsFirst &&
      outlineModes.innerFirstCommand !== 'view.outlineToggle' &&
      outlineModes.toggleInInner === false &&
      outlineModes.expandedLabel === '收起大纲' &&
      outlineModes.expandedActive === true &&
      outlineModes.leftAccessoryBorderRight === '0px' &&
      outlineModes.rightAccessoryBorderLeft === '0px',
    outlineModes,
  );
  r.check(
    '点击工具栏按钮可收起并隐藏侧栏，按钮文案更新且仍在最左侧独立槽位',
    outlineModes.collapsedHidden &&
      outlineModes.collapsedLabel === '展开大纲' &&
      outlineModes.collapseStillInLeft,
    outlineModes,
  );
  r.check('再次点击可展开大纲', outlineModes.expanded && outlineModes.floatExpanded > 150 && outlineModes.afterExpandLabel === '收起大纲', outlineModes);
  r.check(
    '靠右布局时展开/收起按钮位于工具栏容器最右侧独立槽位且左边框正确',
    outlineModes.rightToggleCommand === 'view.outlineToggle' &&
      outlineModes.rightToggleLabel === '收起大纲' &&
      outlineModes.rightIsLast &&
      outlineModes.leftCleared &&
      outlineModes.rightCollapsedHidden &&
      outlineModes.rightBorder === '1px',
    outlineModes,
  );
  r.check(
    '工具栏隐藏时仍提供独立展开/收起按钮',
    outlineModes.standaloneShown &&
      outlineModes.standaloneLabelCollapsed === '展开大纲' &&
      outlineModes.standaloneExpanded &&
      outlineModes.standaloneLabelExpanded === '收起大纲',
    outlineModes,
  );
  r.check('大纲可配置隐藏', outlineModes.hidden === true, outlineModes);

  // ---------- 核心 API：刻度 ----------
  const rail = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    el.configure({ outline: false, outlineRail: true, outlineRailSide: 'right' });
    await wait(160);
    const railEl = sr.querySelector('ink-outline-rail');
    const handleOverlap = () => {
      const rr = railEl.shadowRoot.querySelector('.outline-rail').getBoundingClientRect();
      const handles = [...sr.querySelectorAll('.ink-block-handle')];
      const hit = handles.find((el) => {
        const r = el.getBoundingClientRect();
        return r.left < rr.right && r.right > rr.left && r.top < rr.bottom && r.bottom > rr.top;
      });
      return { count: handles.length, overlap: hit ? { line: hit.dataset.line, left: Math.round(hit.getBoundingClientRect().left), right: Math.round(hit.getBoundingClientRect().right) } : null, rail: { left: Math.round(rr.left), right: Math.round(rr.right) } };
    };
    const overlapRight = handleOverlap();
    const inner = railEl.shadowRoot.querySelector('.outline-rail');
    const rr = inner.getBoundingClientRect();
    const host = sr.querySelector('.ink-editor-host');
    const hr = host.getBoundingClientRect();
    const rightGap = Math.round(hr.right - rr.right);
    const right = { cls: inner.className, rightGap, overlap: rr.left < hr.right - parseFloat(getComputedStyle(host).paddingRight) - 0.5 };
    el.configure({ outlineRailSide: 'left' });
    await wait(160);
    const overlapLeft = handleOverlap();
    const lr = railEl.shadowRoot.querySelector('.outline-rail').getBoundingClientRect();
    const hlr = host.getBoundingClientRect();
    const lCSS = getComputedStyle(host);
    const left = {
      leftGap: Math.round(lr.left - hlr.left),
      hasLeftClass: railEl.shadowRoot.querySelector('.outline-rail').classList.contains('is-left'),
      padLeft: lCSS.paddingLeft,
      padRight: lCSS.paddingRight,
    };
    el.configure({ outlineRail: false });
    await wait(80);
    const hHiddenCSS = getComputedStyle(host);
    const hidden = railEl.hidden && hHiddenCSS.paddingLeft === '44px' && hHiddenCSS.paddingRight === '44px';
    el.configure({ outlineRail: true, outlineRailSide: 'left' });
    return { right, left, hidden, overlapRight, overlapLeft };
  });
  r.check('刻度可配置靠右且位于右侧留白', rail.right.cls.includes('is-right') && rail.right.rightGap >= 4 && rail.right.rightGap <= 44 && !rail.right.overlap, rail.right);
  r.check('刻度可配置靠左且左右留白对称', rail.left.hasLeftClass && rail.left.leftGap >= 4 && rail.left.leftGap <= 44 && rail.left.padLeft === '88px' && rail.left.padRight === '88px', rail.left);
  r.check('刻度可隐藏并取消留白', rail.hidden, rail);
  r.check('块拖拽手柄不与刻度重叠（靠左/靠右）', rail.overlapLeft.count > 0 && !rail.overlapLeft.overlap && !rail.overlapRight.overlap, { left: rail.overlapLeft, right: rail.overlapRight });

  // ---------- 核心 API：工具栏功能列表配置 ----------
  const toolbar = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const tb = sr.querySelector('ink-toolbar');
    const inner = tb.shadowRoot.querySelector('.toolbar-inner');
    el.configure({ toolbar: ['fmt.bold', 'mode.live'] });
    await wait(80);
    const arrayCount = inner.querySelectorAll('button').length;
    const arrayCommands = [...inner.querySelectorAll('button')].map((b) => b.dataset.command);
    el.configure({ toolbar: ['edit.undo', 'edit.redo', '-', 'fmt.bold', 'mode.live'] });
    await wait(80);
    const listCommands = [...inner.querySelectorAll('button')].map((b) => b.dataset.command);
    el.configure({ toolbar: [] });
    await wait(60);
    const emptyHidden = tb.hidden;
    el.configure({ toolbar: false });
    await wait(60);
    const hidden = tb.hidden;
    el.configure({ toolbar: true });
    await wait(80);
    const restored = !tb.hidden && inner.querySelectorAll('button').length > 10;
    return { arrayCount, arrayCommands, listCommands, emptyHidden, hidden, restored };
  });
  r.check('工具栏支持功能列表数组配置', toolbar.arrayCount === 2 && toolbar.arrayCommands.includes('fmt.bold') && toolbar.arrayCommands.includes('mode.live'), toolbar);
  r.check('工具栏支持自定义加载列表与分隔符', JSON.stringify(toolbar.listCommands) === JSON.stringify(['edit.undo', 'edit.redo', 'fmt.bold', 'mode.live']), toolbar);
  r.check('工具栏空列表/隐藏可生效并恢复默认', toolbar.emptyHidden && toolbar.hidden && toolbar.restored, toolbar);

  // ---------- 核心 API：页脚 / 插件页脚 ----------
  const footer = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const sb = sr.querySelector('ink-status-bar');
    el.configure({ footer: true, footerItems: ['stats', 'position'] });
    await wait(60);
    const items = {
      stats: !sb.shadowRoot.querySelector('.status-text').hidden,
      position: !sb.shadowRoot.querySelector('.status-position').hidden,
      positionText: sb.shadowRoot.querySelector('.status-position')?.textContent.replace(/\s+/g, ' ').trim(),
      mode: sb.shadowRoot.querySelector('.status-mode').hidden,
      hasThemeSlot: !!sb.shadowRoot.querySelector('.status-theme'),
    };
    let off = el.registerFooterItem({
      id: 'chrome-test-footer',
      align: 'right',
      order: 10,
      render: () => {
        const span = document.createElement('span');
        span.className = 'chrome-test-footer';
        span.textContent = '插件页脚项';
        return span;
      },
    });
    await wait(50);
    const custom = sb.shadowRoot.querySelector('[data-footer-item="chrome-test-footer"]');
    const customText = custom?.textContent;
    off();
    await wait(50);
    const removed = !sb.shadowRoot.querySelector('[data-footer-item="chrome-test-footer"]');
    el.configure({ footer: false });
    await wait(50);
    const hidden = sb.hidden && sr.querySelector('.ink-root').classList.contains('ink-footer-hidden');
    el.configure({ footer: true, footerItems: ['stats', 'focus', 'position', 'mode'] });
    await wait(50);
    const restored = !sb.hidden && !sb.shadowRoot.querySelector('.status-mode').hidden;
    // 开启打字机模式后页脚不再展示打字机标签
    el.configure({ typewriter: true, typewriterRatio: 0.5 });
    await wait(160);
    const typewriterModeOn = !!el.options.typewriter;
    const hasTypewriterBadge = !!sb.shadowRoot.querySelector('.status-typewriter');
    const footerText = sb.shadowRoot.textContent || '';
    el.configure({ typewriter: false });
    await wait(60);
    return { items, customText, removed, hidden, restored, typewriterModeOn, hasTypewriterBadge, hasTypewriterText: footerText.includes('打字机') || footerText.includes('Typewriter') };
  });
  r.check('页脚可配置展示的内置内容（不含主题名称）', footer.items.stats && footer.items.position && footer.items.mode && footer.items.hasThemeSlot === false, footer.items);
  r.check('页脚支持插件自定义内容并可卸载', footer.customText === '插件页脚项' && footer.removed, footer);
  r.check('页脚可配置隐藏并恢复', footer.hidden && footer.restored, footer);
  r.check('开启打字机模式后页脚不展示打字机标签', footer.typewriterModeOn && !footer.hasTypewriterBadge && !footer.hasTypewriterText, footer);

  // ---------- Playground 设置面板 ----------
  await page.evaluate(() => document.querySelector('.pg-settings-toggle').click());
  await waitFor(150);
  const settingsUi = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const panel = document.querySelector('.pg-panel');
    const clickButton = (text, scope = panel) => {
      const btn = [...scope.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
      if (!btn) return false;
      btn.click();
      return true;
    };
    const cards = [...panel.querySelectorAll('.pg-card')];
    const outlineCard = cards.find((c) => c.textContent.includes('大纲与章节刻度'));
    const footerCard = cards.find((c) => c.textContent.includes('工具栏与页脚'));
    const opened = !!outlineCard && !!footerCard;
    clickButton('靠右', outlineCard);
    await wait(120);
    const modeRight = document.querySelector('ink-mark').options.outlineMode;
    clickButton('悬浮', outlineCard);
    await wait(120);
    const modeFloating = document.querySelector('ink-mark').options.outlineMode;
    clickButton('收起大纲', outlineCard);
    await wait(100);
    const collapsed = document.querySelector('ink-mark').options.outlineCollapsed;
    clickButton('展开大纲', outlineCard);
    await wait(100);
    clickButton('靠左', outlineCard);
    await wait(80);
    // 悬浮面板与左/右刻度按钮有两组同名按钮，限定在对应 label 区域点击
    const railLabel = [...outlineCard.querySelectorAll('label')].find((l) => l.textContent.includes('章节刻度位置'));
    clickButton('靠右', railLabel);
    await wait(100);
    const railRight = document.querySelector('ink-mark').options.outlineRailSide === 'right';
    clickButton('靠左', railLabel);
    await wait(80);
    // 工具栏功能列表自定义：逐项勾选
    clickButton('自定义', footerCard);
    await wait(120);
    const el = document.querySelector('ink-mark');
    const tb = el.shadowRoot.querySelector('ink-toolbar');
    const inner = tb.shadowRoot.querySelector('.toolbar-inner');
    const beforeCount = inner.querySelectorAll('button').length;
    clickButton('表格', footerCard);
    await wait(120);
    const afterRemove = inner.querySelectorAll('button').length;
    const tableRemoved = ![...inner.querySelectorAll('button')].some((b) => b.dataset.command === 'para.table');
    const hasVideoOption = [...footerCard.querySelectorAll('button')].some((b) => b.textContent.trim() === '视频');
    const hasAiOption = [...footerCard.querySelectorAll('button')].some((b) => b.textContent.trim() === 'AI 助手');
    const customHasVideo = [...inner.querySelectorAll('button')].some((b) => b.dataset.command === 'para.video');
    const customHasAi = [...inner.querySelectorAll('button')].some((b) => b.dataset.command === 'view.ai');
    clickButton('表格', footerCard);
    await wait(120);
    const afterRestore = inner.querySelectorAll('button').length;
    const tableRestored = [...inner.querySelectorAll('button')].some((b) => b.dataset.command === 'para.table');
    const toolbarVisible = afterRemove === beforeCount - 1 && afterRestore === beforeCount && tableRemoved && tableRestored;
    clickButton('默认', footerCard);
    await wait(80);
    const footerOptionLabels = [...footerCard.querySelectorAll('.pg-switch')].map((b) => b.textContent.trim());
    const hasTypewriterFooterOption = footerOptionLabels.includes('打字机徽标');
    // AI 配置：多模型切换列表（models）与快捷指令管理字段对齐功能
    const aiCard = cards.find((c) => c.textContent.includes('AI 助手配置'));
    const modelsLabel = [...aiCard.querySelectorAll('label')].find((l) => l.textContent.includes('多模型切换列表'));
    const modelsInput = modelsLabel?.querySelector('input');
    if (modelsInput) {
      modelsInput.value = 'deepseek-flash, deepseek-chat，deepseek-reasoner';
      modelsInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    clickButton('应用配置', aiCard);
    await wait(120);
    const appliedModels = el.options.aiConfig.models || [];
    const hasPromptManager = !!aiCard.querySelector('.pg-ai-prompts-actions') &&
      (aiCard.querySelector('.pg-ai-prompts-title')?.textContent || '').includes('{{ selection }}');
    const actionsCard = cards.find((c) => c.textContent.includes('示例内容与快捷操作'));
    const actionLabels = [...actionsCard.querySelectorAll('.pg-presets button')].map((b) => b.textContent.trim());
    const hasMediaActions = ['插入图片', '插入视频', '插入文件'].every((label) => actionLabels.includes(label));
    // 页脚示例插件
    clickButton('页脚示例插件', footerCard);
    await wait(150);
    const sb = document.querySelector('ink-mark').shadowRoot.querySelector('ink-status-bar');
    const hasPluginFooter = !!sb.shadowRoot.querySelector('[data-footer-item="pg-footer-demo"]');
    const pluginColor = sb.shadowRoot.querySelector('.pg-footer-plugin-badge')
      ? getComputedStyle(sb.shadowRoot.querySelector('.pg-footer-plugin-badge')).fontWeight
      : '';
    // 插件 addStyle 后不能丢失 CodeMirror 的外来 adoptedStyleSheets，否则编辑区会撑开且无法滚动
    const elAfterPlugin = document.querySelector('ink-mark');
    const scroller = elAfterPlugin.shadowRoot.querySelector('.cm-scroller');
    const cmEditor = elAfterPlugin.shadowRoot.querySelector('.cm-editor');
    const editorScrollOk =
      getComputedStyle(scroller).overflowY === 'auto' &&
      getComputedStyle(cmEditor).display === 'flex' &&
      scroller.clientHeight <= cmEditor.clientHeight + 1 &&
      scroller.scrollHeight > scroller.clientHeight;
    clickButton('页脚示例插件', footerCard);
    await wait(120);
    const removedPluginFooter = !sb.shadowRoot.querySelector('[data-footer-item="pg-footer-demo"]');
    const scrollerAfterRemove = elAfterPlugin.shadowRoot.querySelector('.cm-scroller');
    const cmEditorAfterRemove = elAfterPlugin.shadowRoot.querySelector('.cm-editor');
    const editorScrollOkAfterRemove =
      getComputedStyle(scrollerAfterRemove).overflowY === 'auto' &&
      getComputedStyle(cmEditorAfterRemove).display === 'flex' &&
      scrollerAfterRemove.clientHeight <= cmEditorAfterRemove.clientHeight + 1;
    return { opened, modeRight, modeFloating, collapsed, railRight, toolbarVisible, hasVideoOption, hasAiOption, customHasVideo, customHasAi, hasTypewriterFooterOption, appliedModels, hasPromptManager, hasMediaActions, hasPluginFooter, pluginColor, removedPluginFooter, editorScrollOk, editorScrollOkAfterRemove };
  });
  r.check('Playground 设置面板展示大纲/刻度/工具栏/页脚配置', settingsUi.opened, settingsUi);
  r.check('Playground 可切换大纲布局与收起状态', settingsUi.modeRight === 'right' && settingsUi.modeFloating === 'floating' && settingsUi.collapsed === true, settingsUi);
  r.check('Playground 可切换刻度位置', settingsUi.railRight === true, settingsUi);
  r.check('Playground 可自定义工具栏功能列表并逐项开关', settingsUi.toolbarVisible === true, settingsUi);
  r.check(
    'Playground 工具栏自定义列表与默认工具栏对齐（含视频与 AI 助手）',
    settingsUi.hasVideoOption && settingsUi.hasAiOption && settingsUi.customHasVideo && settingsUi.customHasAi,
    settingsUi,
  );
  r.check(
    'Playground AI 配置对齐多模型切换（models）与快捷指令管理',
    settingsUi.hasPromptManager &&
      Array.isArray(settingsUi.appliedModels) &&
      settingsUi.appliedModels.length === 3 &&
      settingsUi.appliedModels[1] === 'deepseek-chat' &&
      settingsUi.appliedModels[2] === 'deepseek-reasoner',
    settingsUi,
  );
  r.check('Playground 快捷操作覆盖图片 / 视频 / 文件插入', settingsUi.hasMediaActions, settingsUi);
  r.check('Playground 页脚设置不再提供打字机徽标', !settingsUi.hasTypewriterFooterOption, settingsUi);
  r.check('Playground 可通过示例插件添加/移除页脚内容并应用插件样式', settingsUi.hasPluginFooter && settingsUi.removedPluginFooter && settingsUi.pluginColor === '600', settingsUi);
  r.check('页脚插件 addStyle 后编辑区仍保持固定高度并可滚动', settingsUi.editorScrollOk && settingsUi.editorScrollOkAfterRemove, settingsUi);

  // ---------- 设置按钮使用原生 <dialog> 弹窗 ----------
  const dialogOpen = await page.evaluate(() => {
    const dialog = document.querySelector('dialog.pg-settings-dialog');
    const toggle = document.querySelector('.pg-settings-toggle');
    return {
      exists: dialog?.tagName === 'DIALOG',
      open: Boolean(dialog?.open),
      hasBody: Boolean(dialog?.querySelector('.pg-dialog-body .pg-card')),
      expanded: toggle?.getAttribute('aria-expanded'),
      controls: toggle?.getAttribute('aria-controls'),
    };
  });
  r.check('设置面板使用 dialog 弹窗打开', dialogOpen.exists && dialogOpen.open && dialogOpen.hasBody && dialogOpen.expanded === 'true' && dialogOpen.controls === 'pg-settings-dialog', dialogOpen);
  const settingsShell = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const dialog = document.querySelector('dialog.pg-settings-dialog');
    const navItems = [...dialog.querySelectorAll('.pg-settings-nav-item')];
    const search = dialog.querySelector('.pg-settings-search input');
    const title = dialog.querySelector('.pg-settings-title');
    const cards = [...dialog.querySelectorAll('.pg-card')];
    const visibleCards = () => cards.filter((c) => getComputedStyle(c).display !== 'none');
    const initialTitle = title?.textContent?.trim();
    const initialVisible = visibleCards().length;
    const aiBtn = navItems.find((b) => b.textContent.includes('AI 助手配置'));
    aiBtn?.click();
    await wait(60);
    const aiTitle = title?.textContent?.trim();
    const aiVisible = visibleCards().length === 1 && visibleCards()[0].textContent.includes('AI 助手配置');
    if (search) {
      search.value = '大纲';
      search.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await wait(60);
    const filtered = [...dialog.querySelectorAll('.pg-settings-nav-item')].map((b) => b.textContent.trim());
    if (search) {
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await wait(40);
    const viewBtn = [...dialog.querySelectorAll('.pg-settings-nav-item')].find((b) => b.textContent.includes('视图与体验'));
    viewBtn?.click();
    await wait(40);
    const styleInfo = (el) => {
      const cs = getComputedStyle(el);
      return {
        borderTop: cs.borderTopWidth,
        borderRight: cs.borderRightWidth,
        borderBottom: cs.borderBottomWidth,
        borderLeft: cs.borderLeftWidth,
        radius: parseFloat(cs.borderTopLeftRadius) || 0,
      };
    };
    const dialogStyle = styleInfo(dialog);
    const searchStyle = styleInfo(search);
    const navStyle = styleInfo(dialog.querySelector('.pg-settings-nav-item'));
    const themeStyle = styleInfo(dialog.querySelector('.pg-theme-btn'));
    const presetStyle = styleInfo(dialog.querySelector('.pg-presets button'));
    const primaryStyle = styleInfo(dialog.querySelector('.pg-presets button.primary'));
    const isBorderless = (s) => s.borderTop === '0px' && s.borderRight === '0px' && s.borderBottom === '0px' && s.borderLeft === '0px';
    return {
      navCount: navItems.length,
      hasSearch: !!search,
      initialTitle,
      initialVisible,
      aiTitle,
      aiVisible,
      filtered,
      restoredTitle: title?.textContent?.trim(),
      dialogStyle,
      searchStyle,
      navStyle,
      themeStyle,
      presetStyle,
      primaryStyle,
      modernStylesOk:
        isBorderless(dialogStyle) &&
        dialogStyle.radius <= 6 &&
        isBorderless(searchStyle) &&
        searchStyle.radius <= 4 &&
        isBorderless(navStyle) &&
        navStyle.radius <= 4 &&
        isBorderless(themeStyle) &&
        themeStyle.radius <= 4 &&
        isBorderless(presetStyle) &&
        presetStyle.radius <= 4 &&
        isBorderless(primaryStyle) &&
        primaryStyle.radius <= 4,
    };
  });
  r.check(
    '设置弹框为左侧分类导航 + 右侧内容区，切换分类与搜索过滤生效',
    settingsShell.navCount >= 6 &&
      settingsShell.hasSearch &&
      settingsShell.initialTitle === '视图与体验' &&
      settingsShell.initialVisible === 1 &&
      settingsShell.aiTitle === 'AI 助手配置' &&
      settingsShell.aiVisible &&
      settingsShell.filtered.length === 1 &&
      settingsShell.filtered[0].includes('大纲与章节刻度') &&
      settingsShell.restoredTitle === '视图与体验',
    settingsShell,
  );
  r.check(
    '设置弹框现代扁平风格：弹窗/输入框/按钮均无边框且仅使用小圆角',
    settingsShell.modernStylesOk,
    {
      dialog: settingsShell.dialogStyle,
      search: settingsShell.searchStyle,
      nav: settingsShell.navStyle,
      theme: settingsShell.themeStyle,
      preset: settingsShell.presetStyle,
      primary: settingsShell.primaryStyle,
    },
  );
  await page.evaluate(() => document.querySelector('.pg-dialog-close')?.click());
  await waitFor(120);
  const dialogClosedByButton = await page.evaluate(() => ({
    open: Boolean(document.querySelector('dialog.pg-settings-dialog')?.open),
    expanded: document.querySelector('.pg-settings-toggle')?.getAttribute('aria-expanded'),
  }));
  r.check('dialog 关闭按钮可关闭弹窗并同步按钮状态', !dialogClosedByButton.open && dialogClosedByButton.expanded === 'false', dialogClosedByButton);
  await page.evaluate(() => document.querySelector('.pg-settings-toggle')?.click());
  await waitFor(100);
  await page.keyboard.press('Escape');
  await waitFor(120);
  const dialogClosedByEsc = await page.evaluate(() => ({
    open: Boolean(document.querySelector('dialog.pg-settings-dialog')?.open),
    expanded: document.querySelector('.pg-settings-toggle')?.getAttribute('aria-expanded'),
  }));
  r.check('Esc 可关闭设置 dialog 并同步 aria-expanded', !dialogClosedByEsc.open && dialogClosedByEsc.expanded === 'false', dialogClosedByEsc);

  // ---------- 小屏幕：大纲以抽屉形式展示 ----------
  await page.setViewportSize({ width: 700, height: 800 });
  await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    el.configure({ outline: true, outlineMode: 'left', outlineCollapsed: false, outlineRail: true });
  });
  await waitFor(280);
  const drawerLeft = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const pane = sr.querySelector('.ink-outline-pane');
    const backdrop = sr.querySelector('.ink-outline-backdrop');
    const main = sr.querySelector('.ink-main');
    const pr = pane.getBoundingClientRect();
    const mr = main.getBoundingClientRect();
    return {
      position: getComputedStyle(pane).position,
      visible: getComputedStyle(pane).visibility === 'visible' && pr.width > 150,
      topBelowToolbar: pr.top >= 40,
      mainFullWidth: Math.round(mr.width) === Math.round(pr.right - pr.left + (mr.width - pr.width)) && Math.round(mr.width) >= 600,
      backdropVisible: getComputedStyle(backdrop).display === 'block',
      paneZ: Number(getComputedStyle(pane).zIndex),
      backdropZ: Number(getComputedStyle(backdrop).zIndex),
      drawerLeft: Math.round(pr.left),
    };
  });
  r.check('小屏幕下大纲以左侧抽屉浮层展示且带遮罩', drawerLeft.position === 'absolute' && drawerLeft.visible && drawerLeft.topBelowToolbar && drawerLeft.backdropVisible && drawerLeft.drawerLeft <= 1 && drawerLeft.paneZ > drawerLeft.backdropZ, drawerLeft);
  // 点击遮罩收起抽屉
  await page.evaluate(() => document.querySelector('ink-mark').shadowRoot.querySelector('.ink-outline-backdrop').click());
  await waitFor(450);
  const drawerCollapsed = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const pane = sr.querySelector('.ink-outline-pane');
    const backdrop = sr.querySelector('.ink-outline-backdrop');
    return { collapsed: el.options.outlineCollapsed === true, hiddenByStyle: getComputedStyle(pane).visibility === 'hidden', backdropGone: getComputedStyle(backdrop).display === 'none' };
  });
  r.check('点击遮罩可收起小屏抽屉', drawerCollapsed.collapsed && drawerCollapsed.hiddenByStyle && drawerCollapsed.backdropGone, drawerCollapsed);
  // 工具栏按钮可再次打开 / Esc 可关闭
  await page.evaluate(() => document.querySelector('ink-mark').shadowRoot.querySelector('ink-toolbar').shadowRoot.querySelector('.toolbar-accessory button[data-command="view.outlineToggle"]').click());
  await waitFor(280);
  const drawerReopened = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    return el.options.outlineCollapsed === false && getComputedStyle(el.shadowRoot.querySelector('.ink-outline-pane')).visibility === 'visible';
  });
  r.check('小屏工具栏按钮可再次打开抽屉', drawerReopened, drawerReopened);
  await page.keyboard.press('Escape');
  await waitFor(280);
  const drawerEsc = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    return { collapsed: el.options.outlineCollapsed === true, hidden: getComputedStyle(el.shadowRoot.querySelector('.ink-outline-pane')).visibility === 'hidden' };
  });
  r.check('Esc 可关闭小屏大纲抽屉', drawerEsc.collapsed && drawerEsc.hidden, drawerEsc);
  // 靠右模式抽屉从右侧滑出
  await page.evaluate(() => document.querySelector('ink-mark').configure({ outlineMode: 'right', outlineCollapsed: false }));
  await waitFor(280);
  const drawerRight = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const pane = el.shadowRoot.querySelector('.ink-outline-pane');
    const body = el.shadowRoot.querySelector('.ink-body').getBoundingClientRect();
    const pr = pane.getBoundingClientRect();
    return { rightAligned: Math.abs(pr.right - body.right) <= 1, visible: getComputedStyle(pane).visibility === 'visible' };
  });
  r.check('小屏幕下靠右大纲从右侧抽屉展示', drawerRight.rightAligned && drawerRight.visible, drawerRight);
  await page.evaluate(() => document.querySelector('ink-mark').configure({ outlineMode: 'left', outlineCollapsed: false }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await waitFor(250);

  // ---------- HTML 属性映射 ----------
  const attrResult = await page.evaluate(async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const el = document.createElement('ink-mark');
    el.setAttribute('outline-mode', 'right');
    el.setAttribute('outline-collapsed', '');
    el.setAttribute('outline-rail-side', 'right');
    el.setAttribute('footer', 'false');
    el.setAttribute('footer-items', 'stats,position');
    el.style.cssText = 'position:fixed;left:-9999px;top:0;width:600px;height:400px';
    document.body.appendChild(el);
    await wait(250);
    const options = el.options;
    const pane = el.shadowRoot.querySelector('.ink-outline-pane');
    const footer = el.shadowRoot.querySelector('ink-status-bar');
    const result = {
      mode: options.outlineMode,
      collapsed: options.outlineCollapsed,
      railSide: options.outlineRailSide,
      footer: options.footer,
      items: options.footerItems,
      collapsedClass: el.shadowRoot.querySelector('.ink-root').classList.contains('ink-outline-collapsed'),
      footerHidden: footer.hidden,
      rightOrder: getComputedStyle(pane).order,
    };
    el.remove();
    return result;
  });
  r.check(
    'HTML 属性映射新配置正确',
    attrResult.mode === 'right' &&
      attrResult.collapsed === true &&
      attrResult.railSide === 'right' &&
      attrResult.footer === false &&
      JSON.stringify(attrResult.items) === JSON.stringify(['stats', 'position']) &&
      attrResult.collapsedClass &&
      attrResult.footerHidden,
    attrResult,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
