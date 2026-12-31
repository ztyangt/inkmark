import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * AI 助手交互 e2e：
 * - 无悬浮球，改为工具栏工具按钮（view.ai），按 toolbar 配置加载
 * - 编辑区默认铺满，无 .ink-ai-pane
 * - 对话弹窗无边框小圆角，限制在编辑器可视区域内
 * - 对话弹窗可通过顶部标题栏自由拖拽位置
 * - Esc / 关闭按钮 / 工具栏按钮 / 命令开关、专注模式保留工具栏按钮、语言切换
 */
const r = makeReporter();
const { browser, page, errors } = await createSession();
const wait = (ms) => page.waitForTimeout(ms);

try {
  const initial = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const panel = sr.querySelector('ink-ai-panel');
    const psr = panel.shadowRoot;
    const dialog = psr.querySelector('.ai-dialog');
    const toolbar = sr.querySelector('ink-toolbar');
    const aiBtn = toolbar.shadowRoot.querySelector('button[data-command="view.ai"]');
    const root = sr.querySelector('.ink-root').getBoundingClientRect();
    const main = sr.querySelector('.ink-main').getBoundingClientRect();
    const br = aiBtn?.getBoundingClientRect();
    return {
      hasPane: !!sr.querySelector('.ink-ai-pane'),
      hasBall: !!psr.querySelector('.ai-ball'),
      hasToolbarBtn: !!aiBtn,
      toolbarBtnVisible: !!aiBtn && getComputedStyle(aiBtn).display !== 'none' && br.width > 20 && br.height > 20,
      toolbarBtnInside: !!aiBtn && br.left >= root.left && br.right <= root.right && br.top >= root.top && br.bottom <= root.bottom,
      mainFills: Math.abs(main.right - root.right) <= 2,
      dialogHidden: dialog.hidden,
      dialogDisplay: getComputedStyle(dialog).display,
      btnLabel: aiBtn?.getAttribute('aria-label'),
      rootRole: dialog.getAttribute('role'),
    };
  });
  r.check('AI 不再使用侧栏且无悬浮球，编辑区铺满', !initial.hasPane && !initial.hasBall && initial.mainFills, initial);
  r.check(
    'AI 以工具栏工具（view.ai）呈现且可访问属性完整',
    initial.hasToolbarBtn && initial.toolbarBtnVisible && initial.toolbarBtnInside && initial.btnLabel === '打开 AI 助手' && initial.rootRole === 'dialog',
    initial,
  );
  r.check('初始对话弹窗隐藏', initial.dialogHidden && initial.dialogDisplay === 'none', initial);

  const opened = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const psr = panel.shadowRoot;
    const toolbar = el.shadowRoot.querySelector('ink-toolbar');
    const aiBtnBefore = toolbar.shadowRoot.querySelector('button[data-command="view.ai"]');
    const dialog = psr.querySelector('.ai-dialog');
    const root = el.shadowRoot.querySelector('.ink-root').getBoundingClientRect();
    aiBtnBefore.click();
    await new Promise((res) => setTimeout(res, 260));
    const aiBtn = toolbar.shadowRoot.querySelector('button[data-command="view.ai"]');
    const dr = dialog.getBoundingClientRect();
    const input = psr.querySelector('.ai-input');
    const style = getComputedStyle(dialog);
    const wrapStyle = getComputedStyle(psr.querySelector('.ai-input-wrap'));
    const sendStyle = getComputedStyle(psr.querySelector('.ai-send'));
    return {
      hidden: dialog.hidden,
      focused: psr.activeElement === input,
      inside:
        dr.left >= root.left - 1 &&
        dr.right <= root.right + 1 &&
        dr.top >= root.top - 1 &&
        dr.bottom <= root.bottom + 1,
      sizeOk: dr.width > 300 && dr.height > 380,
      radius: parseFloat(style.borderRadius),
      borderWidth: parseFloat(style.borderTopWidth),
      hasShadow: style.boxShadow !== 'none',
      focusShadow: wrapStyle.boxShadow,
      sendShadow: sendStyle.boxShadow,
      sendRadius: parseFloat(sendStyle.borderRadius),
      open: el.options.aiOpen,
      toolbarActive: aiBtn.classList.contains('active') && aiBtn.getAttribute('aria-pressed') === 'true',
      noBall: !psr.querySelector('.ai-ball'),
    };
  });
  r.check(
    '点击工具栏 AI 按钮打开对话弹窗并聚焦输入框（按钮激活）',
    !opened.hidden && opened.focused && opened.open && opened.toolbarActive && opened.noBall,
    opened,
  );
  r.check(
    '对话弹窗位于编辑器可视区域内且为无边框小圆角弹窗',
    opened.inside && opened.sizeOk && opened.radius > 0 && opened.radius <= 8 && opened.borderWidth === 0 && opened.hasShadow,
    opened,
  );
  r.check(
    '输入框聚焦有边缘阴影且发送按钮带柔和投影与小圆角',
    opened.focusShadow !== 'none' && opened.sendShadow !== 'none' && opened.sendRadius > 0 && opened.sendRadius <= 8,
    { focusShadow: opened.focusShadow, sendShadow: opened.sendShadow, sendRadius: opened.sendRadius },
  );

  const dialogDragged = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const psr = panel.shadowRoot;
    const dialog = psr.querySelector('.ai-dialog');
    const head = psr.querySelector('.ai-head');
    const root = el.shadowRoot.querySelector('.ink-root').getBoundingClientRect();
    const d0 = dialog.getBoundingClientRect();
    const ev = (type, x, y) =>
      head.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId: 9, clientX: x, clientY: y, button: 0, pointerType: 'mouse' }),
      );
    ev('pointerdown', d0.left + 80, d0.top + 18);
    ev('pointermove', d0.left - 80, d0.top - 90);
    ev('pointerup', d0.left - 80, d0.top - 90);
    await new Promise((res) => setTimeout(res, 120));
    const d1 = dialog.getBoundingClientRect();
    ev('pointerdown', d1.left + 80, d1.top + 18);
    ev('pointermove', -500, -500);
    ev('pointerup', -500, -500);
    await new Promise((res) => setTimeout(res, 100));
    const d2 = dialog.getBoundingClientRect();
    return {
      moved: Math.round(d0.left - d1.left) > 50 && Math.round(d0.top - d1.top) > 50,
      stillOpen: !dialog.hidden,
      clamped:
        d2.left >= root.left - 1 && d2.top >= root.top - 1 && d2.right <= root.right + 1 && d2.bottom <= root.bottom + 1,
      inlinePos: dialog.style.left !== '' && dialog.style.top !== '',
      draggingClassCleared: !dialog.classList.contains('is-dragging'),
      openingClassCleared: !dialog.classList.contains('is-opening'),
      animationAfter: getComputedStyle(dialog).animationName,
    };
  });
  r.check('对话弹窗支持通过标题栏自由拖拽', dialogDragged.moved && dialogDragged.stillOpen && dialogDragged.inlinePos, dialogDragged);
  r.check('拖拽对话弹窗不越界且拖拽状态清理', dialogDragged.clamped && dialogDragged.draggingClassCleared, dialogDragged);
  r.check('拖拽结束不会重播入场动画（无闪烁）', dialogDragged.openingClassCleared && dialogDragged.animationAfter === 'none', dialogDragged);

  const closedByX = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const psr = panel.shadowRoot;
    const toolbar = el.shadowRoot.querySelector('ink-toolbar');
    const dialog = psr.querySelector('.ai-dialog');
    psr.querySelector('.ai-close').click();
    await new Promise((res) => setTimeout(res, 160));
    const aiBtn = toolbar.shadowRoot.querySelector('button[data-command="view.ai"]');
    return {
      closed: dialog.hidden && el.options.aiOpen === false,
      toolbarInactive: !aiBtn.classList.contains('active') && aiBtn.getAttribute('aria-pressed') !== 'true',
      noBall: !psr.querySelector('.ai-ball'),
      editorFocused: !!el.cmView?.hasFocus,
    };
  });
  r.check('关闭按钮关闭对话弹窗并取消工具栏激活态、焦点回到编辑器', closedByX.closed && closedByX.toolbarInactive && closedByX.noBall && closedByX.editorFocused, closedByX);

  // 命令 / Esc
  await page.evaluate(() => document.querySelector('ink-mark').toggleAi(false));
  await wait(100);
  await page.evaluate(() => document.querySelector('ink-mark').executeCommand('view.ai'));
  await wait(240);
  const openedByCommand = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const psr = panel.shadowRoot;
    const toolbar = el.shadowRoot.querySelector('ink-toolbar');
    const aiBtn = toolbar.shadowRoot.querySelector('button[data-command="view.ai"]');
    return {
      open: !psr.querySelector('.ai-dialog').hidden && el.options.aiOpen === true,
      toolbarActive: aiBtn.classList.contains('active') && aiBtn.getAttribute('aria-pressed') === 'true',
      noBall: !psr.querySelector('.ai-ball'),
    };
  });
  r.check('view.ai 命令可打开对话弹窗并同步工具栏激活态', openedByCommand.open && openedByCommand.toolbarActive && openedByCommand.noBall, openedByCommand);
  await page.keyboard.press('Escape');
  await wait(180);
  const closedByEsc = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const psr = panel.shadowRoot;
    const toolbar = el.shadowRoot.querySelector('ink-toolbar');
    const aiBtn = toolbar.shadowRoot.querySelector('button[data-command="view.ai"]');
    return {
      closed: psr.querySelector('.ai-dialog').hidden && el.options.aiOpen === false,
      toolbarInactive: !aiBtn.classList.contains('active') && aiBtn.getAttribute('aria-pressed') !== 'true',
      noBall: !psr.querySelector('.ai-ball'),
      editorFocused: !!el.cmView?.hasFocus,
    };
  });
  r.check('Esc 可关闭对话弹窗并取消工具栏激活态', closedByEsc.closed && closedByEsc.toolbarInactive && closedByEsc.noBall && closedByEsc.editorFocused, closedByEsc);

  // 空状态与消息列表分层
  const hierarchy = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.toggleAi(true);
    await new Promise((res) => setTimeout(res, 220));
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const psr = panel.shadowRoot;
    const empty = psr.querySelector('.ai-empty');
    const list = psr.querySelector('.ai-messages');
    const input = psr.querySelector('.ai-input');
    const before = {
      emptyShown: !empty.hidden && getComputedStyle(empty).display !== 'none',
      messagesHidden: list.hidden && getComputedStyle(list).display === 'none',
      promptCount: psr.querySelectorAll('.ai-prompts .ai-prompt-chip').length,
      hintSingleLine: getComputedStyle(psr.querySelector('.ai-hint')).whiteSpace === 'nowrap',
      inputCompact: input.getBoundingClientRect().height <= 32,
      noContextToggles: psr.querySelectorAll('.ai-context-row, .ai-doc-toggle, .ai-sel-toggle').length === 0,
    };
    const origOnSend = panel.onSend;
    let sentText = '';
    let sentOptions = null;
    panel.onSend = (text, options) => {
      sentText = text;
      sentOptions = options;
    };
    input.focus();
    input.value = '测试输入';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }));
    const shiftKept = input.value === '测试输入';
    const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(enterEvent);
    const enterSent =
      sentText === '测试输入' &&
      enterEvent.defaultPrevented &&
      input.value === '' &&
      sentOptions?.includeSelection === true &&
      sentOptions?.includeDocument === false;
    panel.onSend = origOnSend;
    // 快捷指令点击直接发送执行，不填充输入框 / 不覆盖输入草稿；禁用项不发送
    const chips = [...psr.querySelectorAll('.ai-prompts .ai-prompt-chip')];
    const enabledChip = chips.find((chip) => !chip.disabled);
    const disabledChip = chips.find((chip) => chip.disabled);
    input.value = '保留草稿';
    let chipSentCount = 0;
    let chipSentText = '';
    let chipSentOptions = null;
    panel.onSend = (text, options) => {
      chipSentCount++;
      chipSentText = text;
      chipSentOptions = options;
    };
    enabledChip?.click();
    const chipFirst = { text: chipSentText, options: chipSentOptions, count: chipSentCount };
    disabledChip?.click();
    panel.onSend = origOnSend;
    const quickDirect = {
      hasEnabled: !!enabledChip,
      hasDisabled: !!disabledChip,
      textMatchesPrompt: !!enabledChip && chipFirst.text === enabledChip.title,
      label: enabledChip?.querySelector('.ai-prompt-label')?.textContent || '',
      keepsDraft: input.value === '保留草稿',
      includeSelection: chipFirst.options?.includeSelection === true,
      includeDocument: chipFirst.options?.includeDocument === false,
      disabledBlocked: chipSentCount === chipFirst.count && chipSentCount === 1,
    };
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    panel.addUserMessage('你好');
    panel.beginAssistantMessage();
    panel.appendAssistantChunk('**粗体** 与 [链接](https://example.com)');
    await new Promise((res) => setTimeout(res, 140));
    const streamNode = psr.querySelector('.ai-msg-assistant.is-streaming .ai-msg-content');
    const streaming = {
      bold: !!streamNode?.querySelector('strong'),
      linkBlank: streamNode?.querySelector('a')?.getAttribute('target') === '_blank',
      noRawStars: !streamNode?.textContent?.includes('**'),
    };
    panel.appendAssistantChunk('\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
    await new Promise((res) => setTimeout(res, 140));
    const streamingTable = !!psr.querySelector('.ai-msg-assistant.is-streaming .ai-msg-content table');
    const rawFinal = '**粗体** 与 [链接](https://example.com)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |';
    panel.endAssistantMessage();
    const after = {
      emptyHidden: empty.hidden,
      messagesShown: !list.hidden && list.querySelectorAll('.ai-msg').length === 2,
      hasActions: !!list.querySelector('.ai-msg-actions'),
      finalBold: !!list.querySelector('.ai-msg-assistant .ai-msg-content strong'),
      finalTable: !!list.querySelector('.ai-msg-assistant .ai-msg-content table'),
      actionIconButtons: (() => {
        const btns = [...list.querySelectorAll('.ai-msg-assistant .ai-msg-actions button')];
        return (
          btns.length === 4 &&
          btns.every(
            (b) =>
              !!b.querySelector('svg') &&
              (b.textContent || '').trim() === '' &&
              b.title === b.getAttribute('aria-label'),
          ) &&
          btns.map((b) => b.title).join(',') === '复制,替换选区,插入光标,追加文末'
        );
      })(),
      userCopyAction: (() => {
        const btns = [...list.querySelectorAll('.ai-msg-user .ai-msg-actions button')];
        return (
          btns.length === 1 &&
          btns[0].dataset.action === 'copy' &&
          btns[0].title === '复制' &&
          btns[0].getAttribute('aria-label') === '复制' &&
          list.querySelectorAll('.ai-msg-user .ai-msg-actions').length === 1
        );
      })(),
      timestamps: [...list.querySelectorAll('.ai-msg')].map((m) => ({
        role: m.classList.contains('ai-msg-user') ? 'user' : 'assistant',
        text: m.querySelector('.ai-msg-time')?.textContent || '',
        datetime: m.querySelector('.ai-msg-time')?.getAttribute('datetime') || '',
        title: m.querySelector('.ai-msg-time')?.getAttribute('title') || '',
      })),
    };
    const origOnApply = panel.onApply;
    let applied = null;
    panel.onApply = (mode, text) => {
      applied = { mode, text };
    };
    list.querySelector('.ai-msg-actions button[data-action="insert"]')?.click();
    const rawApplied = applied?.mode === 'insert' && applied?.text === rawFinal;
    panel.onApply = origOnApply;
    psr.querySelector('.ai-new').click();
    await new Promise((res) => setTimeout(res, 100));
    const cleared = !empty.hidden && list.hidden;
    el.toggleAi(false);
    await new Promise((res) => setTimeout(res, 100));
    return { before, after, streaming, streamingTable, rawApplied, cleared, shiftKept, enterSent, quickDirect };
  });
  r.check(
    '空状态集中展示欢迎语与快捷指令，提示为单行次级信息',
    hierarchy.before.emptyShown &&
      hierarchy.before.messagesHidden &&
      hierarchy.before.promptCount === 4 &&
      hierarchy.before.hintSingleLine &&
      hierarchy.before.inputCompact &&
      hierarchy.before.noContextToggles &&
      hierarchy.shiftKept &&
      hierarchy.enterSent,
    hierarchy,
  );
  r.check(
    '点击上方快捷指令直接发送执行，不覆盖输入草稿且禁用项不触发',
    hierarchy.quickDirect.hasEnabled &&
      hierarchy.quickDirect.hasDisabled &&
      hierarchy.quickDirect.textMatchesPrompt &&
      hierarchy.quickDirect.label === '续写' &&
      hierarchy.quickDirect.keepsDraft &&
      hierarchy.quickDirect.includeSelection &&
      hierarchy.quickDirect.includeDocument &&
      hierarchy.quickDirect.disabledBlocked,
    hierarchy.quickDirect,
  );
  r.check(
    '对话后隐藏空状态并展示消息列表，清空后恢复空状态',
    hierarchy.after.emptyHidden &&
      hierarchy.after.messagesShown &&
      hierarchy.after.hasActions &&
      hierarchy.after.actionIconButtons &&
      hierarchy.after.userCopyAction &&
      hierarchy.after.finalBold &&
      hierarchy.after.finalTable &&
      hierarchy.cleared,
    hierarchy,
  );
  r.check(
    '用户消息与 AI 消息下方均展示时间（HH:mm）',
    hierarchy.after.timestamps.length === 2 &&
      hierarchy.after.timestamps.every(
        (item) =>
          /^\d{2}:\d{2}$/.test(item.text) &&
          !!item.datetime &&
          !!item.title &&
          item.role === (hierarchy.after.timestamps.indexOf(item) === 0 ? 'user' : 'assistant'),
      ),
    hierarchy.after.timestamps,
  );
  r.check(
    '流式输出实时渲染 Markdown，操作按钮读取原始 Markdown',
    hierarchy.streaming.bold && hierarchy.streaming.linkBlank && hierarchy.streaming.noRawStars && hierarchy.streamingTable && hierarchy.rawApplied,
    hierarchy,
  );

  // 专注模式保留工具栏 AI 按钮；英文语言同步
  const misc = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const psr = panel.shadowRoot;
    const toolbar = el.shadowRoot.querySelector('ink-toolbar');
    el.configure({ focusMode: true, locale: 'en-US' });
    await new Promise((res) => setTimeout(res, 140));
    const btn = toolbar.shadowRoot.querySelector('button[data-command="view.ai"]');
    const toolbarVisible = !!btn && getComputedStyle(btn).display !== 'none' && btn.getBoundingClientRect().width > 20;
    const enBtnLabel = btn?.getAttribute('aria-label');
    const enTitle = psr.querySelector('.ai-title').textContent;
    el.configure({ focusMode: false, locale: 'zh-CN' });
    await new Promise((res) => setTimeout(res, 140));
    return {
      toolbarVisible,
      enBtnLabel,
      enTitle,
      dialogHidden: psr.querySelector('.ai-dialog').hidden,
      noBall: !psr.querySelector('.ai-ball'),
    };
  });
  r.check('专注模式下保留工具栏 AI 按钮并支持英文文案', misc.toolbarVisible && misc.enBtnLabel === 'AI assistant' && misc.enTitle === 'AI Assistant' && misc.dialogHidden && misc.noBall, misc);

  // 会话持久化：刷新回显 + 新建会话清除并开启新会话
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.toggleAi(true);
    await new Promise((res) => setTimeout(res, 220));
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    panel.addUserMessage('持久化用户消息');
    panel.beginAssistantMessage();
    panel.appendAssistantChunk('**持久化回答**');
    await new Promise((res) => setTimeout(res, 140));
    panel.endAssistantMessage();
    await new Promise((res) => setTimeout(res, 140));
    el.toggleAi(false);
    await new Promise((res) => setTimeout(res, 80));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('ink-mark', { timeout: 20000 });
  await wait(1200);
  const restored = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.toggleAi(true);
    await new Promise((res) => setTimeout(res, 260));
    const psr = el.shadowRoot.querySelector('ink-ai-panel').shadowRoot;
    const msgs = [...psr.querySelectorAll('.ai-msg')];
    const stored = localStorage.getItem('ink-mark:ai-conversation');
    return {
      count: msgs.length,
      user: msgs[0]?.querySelector('.ai-msg-content')?.textContent,
      strong: !!msgs[1]?.querySelector('.ai-msg-content strong'),
      hasActions: !!msgs[1]?.querySelector('.ai-msg-actions'),
      hasStored: !!stored,
    };
  });
  r.check(
    '刷新页面后回显本地持久化会话、Markdown 渲染与操作栏',
    restored.count === 2 && restored.user === '持久化用户消息' && restored.strong && restored.hasActions && restored.hasStored,
    restored,
  );
  const cleared = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const psr = el.shadowRoot.querySelector('ink-ai-panel').shadowRoot;
    psr.querySelector('.ai-new').click();
    await new Promise((res) => setTimeout(res, 140));
    return {
      empty: !psr.querySelector('.ai-empty').hidden,
      noMsgs: psr.querySelectorAll('.ai-msg').length === 0,
      stored: localStorage.getItem('ink-mark:ai-conversation'),
    };
  });
  r.check('点击新建会话清除当前会话与本地存储', cleared.empty && cleared.noMsgs && cleared.stored === null, cleared);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('ink-mark', { timeout: 20000 });
  await wait(1000);
  const afterNewReload = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.toggleAi(true);
    await new Promise((res) => setTimeout(res, 240));
    const psr = el.shadowRoot.querySelector('ink-ai-panel').shadowRoot;
    return {
      noMsgs: psr.querySelectorAll('.ai-msg').length === 0,
      empty: !psr.querySelector('.ai-empty').hidden,
      stored: localStorage.getItem('ink-mark:ai-conversation'),
    };
  });
  r.check('新建会话后刷新不再回显旧会话', afterNewReload.noMsgs && afterNewReload.empty && afterNewReload.stored === null, afterNewReload);
  const selectionReplace = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    el.toggleAi(false);
    el.setValue('旧选区块 尾部');
    const view = el.cmView;
    view.dispatch({ selection: { anchor: 0, head: 4 } });
    el.replaceSelection('新内容');
    const replaced = el.getSelection();
    view.dispatch({ selection: { anchor: 0, head: 0 } });
    el.insertText('前缀');
    const inserted = el.getSelection();
    return { replaced, inserted, doc: el.getValue() };
  });
  r.check(
    '替换选区后重新选中新的选区块，空光标插入仍保持折叠光标',
    selectionReplace.replaced.from === 0 &&
      selectionReplace.replaced.to === 3 &&
      selectionReplace.replaced.text === '新内容' &&
      selectionReplace.inserted.from === 2 &&
      selectionReplace.inserted.to === 2 &&
      selectionReplace.inserted.text === '' &&
      selectionReplace.doc === '前缀新内容 尾部',
    selectionReplace,
  );
  // AI 按钮按工具栏配置加载（与其他工具一致：toolbar 数组包含/排除 view.ai）
  const toolbarConfig = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const toolbar = el.shadowRoot.querySelector('ink-toolbar');
    const hasAi = () => !!toolbar.shadowRoot.querySelector('button[data-command="view.ai"]');
    const initial = hasAi();
    el.configure({ toolbar: ['edit.undo', 'view.ai', 'mode.live'] });
    await new Promise((res) => setTimeout(res, 100));
    const included = hasAi();
    el.configure({ toolbar: ['edit.undo', 'mode.live'] });
    await new Promise((res) => setTimeout(res, 100));
    const excluded = !hasAi();
    el.configure({ toolbar: true });
    await new Promise((res) => setTimeout(res, 100));
    const restored = hasAi();
    return { initial, included, excluded, restored };
  });
  r.check(
    'AI 按钮按 toolbar 配置加载（默认包含、数组可增删、恢复默认）',
    toolbarConfig.initial && toolbarConfig.included && toolbarConfig.excluded && toolbarConfig.restored,
    toolbarConfig,
  );
  // 选区变化实时同步历史消息气泡上「替换选区」按钮的禁用态
  const actionSelectionSync = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.toggleAi(true);
    await new Promise((res) => setTimeout(res, 220));
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    panel.addUserMessage('同步选区状态');
    panel.beginAssistantMessage();
    panel.appendAssistantChunk('好的');
    await new Promise((res) => setTimeout(res, 80));
    panel.endAssistantMessage();
    await new Promise((res) => setTimeout(res, 120));
    const replaceBtn = () => panel.shadowRoot.querySelector('.ai-msg-actions button[data-action="replace"]');
    const view = el.cmView;
    const initial = replaceBtn()?.disabled;
    view.dispatch({ selection: { anchor: 0, head: 4 } });
    await new Promise((res) => setTimeout(res, 60));
    const afterSelect = replaceBtn()?.disabled;
    view.dispatch({ selection: { anchor: 0, head: 0 } });
    await new Promise((res) => setTimeout(res, 60));
    const afterCollapse = replaceBtn()?.disabled;
    el.toggleAi(false);
    return { initial, afterSelect, afterCollapse };
  });
  r.check(
    '编辑器选区变化实时同步历史消息「替换选区」按钮禁用态',
    actionSelectionSync.initial === true &&
      actionSelectionSync.afterSelect === false &&
      actionSelectionSync.afterCollapse === true,
    actionSelectionSync,
  );
  // 思考过程内容区粘性触底自动滚动：流式自动跟随底部；用户上滚暂停；滚回底部恢复
  const thinkingScroll = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    el.toggleAi(true);
    await wait(220);
    panel.addUserMessage('长思考滚动测试');
    panel.beginAssistantMessage();
    const longReasoning = Array.from({ length: 60 }, (_, i) => '第 ' + (i + 1) + ' 步分析思考内容').join('\n');
    panel.appendAssistantReasoning(longReasoning);
    await wait(60);
    const read = () => {
      const node = panel.shadowRoot.querySelector('.ai-thinking-content');
      return {
        scrollTop: Math.round(node.scrollTop),
        scrollHeight: Math.round(node.scrollHeight),
        clientHeight: Math.round(node.clientHeight),
        distance: Math.round(node.scrollHeight - node.scrollTop - node.clientHeight),
      };
    };
    const initial = read();
    panel.appendAssistantReasoning('\n追加一段很长的思考内容'.repeat(20));
    await wait(40);
    const afterAppend = read();
    const content = panel.shadowRoot.querySelector('.ai-thinking-content');
    content.scrollTop = 10;
    content.dispatchEvent(new Event('scroll'));
    await wait(20);
    panel.appendAssistantReasoning('\n这一行出现时不应强制滚动'.repeat(10));
    await wait(40);
    const afterManual = read();
    content.scrollTop = content.scrollHeight;
    content.dispatchEvent(new Event('scroll'));
    await wait(20);
    panel.appendAssistantReasoning('\n滚回底部后继续自动跟随最新内容');
    await wait(40);
    const resumed = read();
    panel.endAssistantMessage();
    el.toggleAi(false);
    return { initial, afterAppend, afterManual, resumed };
  });
  r.check(
    '思考过程内容区粘性触底自动滚动（流式跟随 / 上滚暂停 / 回底恢复）',
    thinkingScroll.initial.scrollHeight > thinkingScroll.initial.clientHeight &&
      thinkingScroll.initial.distance < 16 &&
      thinkingScroll.afterAppend.distance < 16 &&
      thinkingScroll.afterManual.distance > 100 &&
      thinkingScroll.resumed.distance < 16,
    thinkingScroll,
  );
  // 思考过程结束后自动收起：开始输出正文时收起，回复完成后重绘仍保持收起
  const thinkingCollapse = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    el.toggleAi(true);
    await wait(220);
    panel.clearConversation();
    panel.addUserMessage('思考收起测试');
    panel.beginAssistantMessage();
    panel.appendAssistantReasoning('先分析问题，再整理答案。');
    await wait(40);
    const during = panel.shadowRoot.querySelector('.ai-msg-thinking')?.open;
    const hasThinkingIcon = !!panel.shadowRoot.querySelector('.ai-thinking-summary .ai-thinking-icon svg');
    panel.appendAssistantChunk('这是正文答案。');
    await wait(80);
    const afterContent = panel.shadowRoot.querySelector('.ai-msg-thinking')?.open;
    panel.endAssistantMessage();
    await wait(120);
    const afterEnd = panel.shadowRoot.querySelector('.ai-msg-thinking')?.open;
    el.toggleAi(false);
    return { during, hasThinkingIcon, afterContent, afterEnd };
  });
  r.check(
    '思考过程结束后自动收起（开始输出正文收起 / 完成后保持收起）',
    thinkingCollapse.during === true && thinkingCollapse.hasThinkingIcon && thinkingCollapse.afterContent === false && thinkingCollapse.afterEnd === false,
    thinkingCollapse,
  );
  // 消息复制按钮：用户/AI 气泡下方悬浮显示，复制成功后图标变为绿色打勾并短暂恢复
  const messageCopy = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    try {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.resolve() },
        configurable: true,
      });
    } catch {
      /* ignore */
    }
    panel.clearConversation();
    el.toggleAi(true);
    await wait(220);
    panel.addUserMessage('用户复制文本');
    panel.beginAssistantMessage();
    panel.appendAssistantChunk('AI 复制文本');
    await wait(100);
    panel.endAssistantMessage();
    await wait(100);
    const psr = panel.shadowRoot;
    const userMsg = psr.querySelector('.ai-msg-user');
    const aiMsg = psr.querySelector('.ai-msg-assistant');
    const userActions = userMsg.querySelector('.ai-msg-actions');
    const userBtn = userMsg.querySelector('.ai-msg-actions button[data-action="copy"]');
    const aiBtn = aiMsg.querySelector('.ai-msg-actions button[data-action="copy"]');
    const defaultOpacity = getComputedStyle(userActions).opacity;
    userBtn.focus();
    await wait(220);
    const focusOpacity = getComputedStyle(userActions).opacity;
    userBtn.click();
    aiBtn.click();
    await wait(260);
    const copied = {
      userClass: userBtn.classList.contains('is-copied'),
      aiClass: aiBtn.classList.contains('is-copied'),
      color: getComputedStyle(userBtn).color,
      copyIconHidden: getComputedStyle(userBtn.querySelector('.ai-action-icon-copy')).display === 'none',
      checkIconShown: getComputedStyle(userBtn.querySelector('.ai-action-icon-check')).display !== 'none',
      title: userBtn.title,
    };
    await wait(1400);
    const reset = {
      userClass: userBtn.classList.contains('is-copied'),
      title: userBtn.title,
      copyIconShown: getComputedStyle(userBtn.querySelector('.ai-action-icon-copy')).display !== 'none',
      checkIconHidden: getComputedStyle(userBtn.querySelector('.ai-action-icon-check')).display === 'none',
    };
    el.toggleAi(false);
    return { defaultOpacity, focusOpacity, copied, reset };
  });
  r.check(
    '用户消息悬浮展示复制按钮，复制成功后图标变为绿色打勾并恢复',
    messageCopy.defaultOpacity === '0' &&
      messageCopy.focusOpacity === '1' &&
      messageCopy.copied.userClass &&
      messageCopy.copied.aiClass &&
      messageCopy.copied.color === 'rgb(22, 163, 74)' &&
      messageCopy.copied.copyIconHidden &&
      messageCopy.copied.checkIconShown &&
      messageCopy.copied.title === '已复制' &&
      !messageCopy.reset.userClass &&
      messageCopy.reset.title === '复制' &&
      messageCopy.reset.copyIconShown &&
      messageCopy.reset.checkIconHidden,
    messageCopy,
  );
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
