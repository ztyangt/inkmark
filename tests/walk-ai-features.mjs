import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * AI 助手进阶功能 e2e：
 * @ 引用上下文、附件、模板变量/参数弹窗、快捷指令管理、选区快捷工具条、/ai 斜杠命令、
 * 模型切换与 Token 估算、右侧停靠与尺寸拖拽持久化、高风险操作确认、工具轨迹、全文分段翻译。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession();
const modulePath = `/@fs${process.cwd().replace(/\\/g, '/')}/src/index.ts`;

try {
  const flow = await page.evaluate(async (modPath) => {
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const mod = await import(modPath);
    const el = document.querySelector('ink-mark');
    el.setValue('# 标题\n\n第一段内容\n\n第二段内容', false);
    el.configure({
      aiOpen: true,
      aiPrompts: [
        { label: '扩写', prompt: '扩写：{{input}}｜{{selection}}' },
        { label: '润色', prompt: '润色：{{selection}}', apply: 'replace' },
      ],
    });
    await wait(260);
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const psr = panel.shadowRoot;
    const input = psr.querySelector('.ai-input');
    const origSend = panel.onSend;
    const mentionIcon = psr.querySelector('.ai-mention-btn svg');
    const attachIcon = psr.querySelector('.ai-attach-btn svg');
    const toolIconSizes = {
      mention: mentionIcon ? [Math.round(mentionIcon.getBoundingClientRect().width), Math.round(mentionIcon.getBoundingClientRect().height)] : [],
      attach: attachIcon ? [Math.round(attachIcon.getBoundingClientRect().width), Math.round(attachIcon.getBoundingClientRect().height)] : [],
    };
    const quickRowWrap = psr.querySelector('.ai-quick-row');
    const quickRow = psr.querySelector('.ai-quick-actions');
    const quickPrev = psr.querySelector('.ai-quick-prev');
    const quickNext = psr.querySelector('.ai-quick-next');
    const quickChildren = [...quickRow.children].filter((node) => !node.hidden && node.offsetParent !== null);
    await wait(60);
    const quickBefore = {
      overflowClass: quickRowWrap.classList.contains('has-overflow'),
      arrowDisplay: getComputedStyle(quickNext).display,
      prevDisabled: quickPrev.disabled,
      nextDisabled: quickNext.disabled,
      scrollLeft: quickRow.scrollLeft,
    };
    quickNext.click();
    await wait(320);
    const quickAfterScroll = {
      scrollLeft: Math.round(quickRow.scrollLeft),
      prevDisabled: quickPrev.disabled,
    };
    quickPrev.click();
    await wait(320);
    const quickNoWrap = {
      flexWrap: getComputedStyle(quickRow).flexWrap,
      promptsWrap: getComputedStyle(psr.querySelector('.ai-prompts')).flexWrap,
      childCount: quickChildren.length,
      uniqueTops: new Set(quickChildren.map((node) => Math.round(node.getBoundingClientRect().top))).size,
      quickBefore,
      quickAfterScroll,
      backToStart: quickRow.scrollLeft <= 1,
    };

    // 1) @ 引用
    let sent = null;
    panel.onSend = (text, options) => {
      sent = { text, options };
    };
    input.focus();
    input.value = '@';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(50);
    const mentionItems = [...psr.querySelectorAll('.ai-mention-menu button[data-mention-index]')];
    mentionItems[0]?.click();
    await wait(30);
    const mentionChips = [...psr.querySelectorAll('.ai-context-chips .ai-context-chip')].map((c) => c.textContent);
    input.value = '请参考 ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await wait(30);
    const mention = {
      itemCount: mentionItems.length,
      chips: mentionChips,
      sentText: sent?.text,
      mentions: sent?.options?.mentions?.map((m) => m.kind),
      cleanedInput: input.value,
    };

    // 2) 文本附件 + Token 估算
    panel.onSend = (text, options) => {
      sent = { text, options };
    };
    const dt = new DataTransfer();
    dt.items.add(new File(['附件正文内容'], 'note.txt', { type: 'text/plain' }));
    const attachInput = psr.querySelector('.ai-attach-input');
    attachInput.files = dt.files;
    attachInput.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(120);
    const attachChips = [...psr.querySelectorAll('.ai-context-chips .ai-context-chip')].map((c) => c.textContent);
    input.value = '看附件';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(30);
    const tokenHint = psr.querySelector('.ai-token-hint');
    const tokenText = tokenHint.textContent;
    const tokenInHeader = !!tokenHint.closest('.ai-head') && !tokenHint.closest('.ai-input-wrap');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await wait(30);
    const attachment = {
      chips: attachChips,
      tokenVisible: !tokenHint.hidden && /tokens/.test(tokenText),
      tokenText,
      tokenInHeader,
      sentAttachments: sent?.options?.attachments?.map((a) => ({ name: a.name, kind: a.kind })),
    };

    // 3) 模板变量 + {{input}} 参数输入弹窗
    const view = el.cmView;
    view.dispatch({ selection: { anchor: 8, head: 12 } });
    await wait(60);
    sent = null;
    panel.onSend = (text, options) => {
      sent = { text, options };
    };
    psr.querySelector('.ai-prompts .ai-prompt-chip')?.click();
    await wait(90);
    const promptDialog = el.shadowRoot.querySelector('ink-prompt-dialog');
    const dialogOpen = promptDialog?.shadowRoot.querySelector('.picker-backdrop')?.hidden === false;
    const dialogInput = promptDialog?.shadowRoot.querySelector('.prompt-input');
    if (dialogInput) {
      dialogInput.value = '补充要求';
      dialogInput.dispatchEvent(new Event('input', { bubbles: true }));
      promptDialog.shadowRoot.querySelector('.prompt-ok')?.click();
    }
    await wait(80);
    const template = { dialogOpen, text: sent?.text };

    // 4) 快捷指令管理已移至代码层 AI 配置 API（对话界面不提供管理面板）
    const labelList = () => el.getAiPrompts().map((p) => p.label);
    const initialLabels = labelList();
    el.addAiPrompt({ label: '新指令', prompt: '做 {{input}}' });
    const afterAdd = labelList();
    el.updateAiPrompt(0, { hidden: true });
    await wait(20);
    const chipsAfterHidden = [...psr.querySelectorAll('.ai-prompts .ai-prompt-chip .ai-prompt-label')].map((n) => n.textContent);
    el.moveAiPrompt(2, -1);
    const afterMove = labelList();
    el.removeAiPrompt(0);
    const afterRemove = labelList();
    el.resetAiPrompts();
    await wait(20);
    const afterReset = labelList();
    const defaultChipCount = psr.querySelectorAll('.ai-prompts .ai-prompt-chip').length;
    const prompts = {
      noManageUi: !psr.querySelector('.ai-prompts-manage') && !psr.querySelector('.ai-prompts-prompts-panel') && !psr.querySelector('.ai-prompts-panel'),
      initialLabels,
      afterAdd,
      hiddenWorked: !chipsAfterHidden.includes('扩写'),
      afterMove,
      afterRemove,
      afterReset,
      defaultChipCount,
      elLabels: el.options.aiPrompts.map((p) => p.label),
    };

    // 5) 选区快捷工具条 + /ai 斜杠命令
    sent = null;
    panel.onSend = (text, options) => {
      sent = { text, options };
    };
    el.toggleAi(false);
    await wait(80);
    view.dispatch({ selection: { anchor: 8, head: 12 } });
    view.focus();
    await wait(120);
    const selBar = el.shadowRoot.querySelector('.ink-ai-selection-toolbar');
    const selVisible = !!selBar && !selBar.hidden;
    const selActions = [...selBar.querySelectorAll('button')].map((b) => b.dataset.aiSelectionAction);
    selBar.querySelector('button[data-ai-selection-action="polish"]')?.click();
    await wait(120);
    const selection = {
      visible: selVisible,
      actions: selActions,
      hiddenAfterOpen: !!(el.shadowRoot.querySelector('.ink-ai-selection-toolbar')?.hidden),
      sentText: sent?.text,
      includeSelection: sent?.options?.includeSelection === true,
    };
    el.toggleAi(false);
    await wait(60);

    el.setValue('正文内容', false);
    const v2 = el.cmView;
    v2.focus();
    v2.dispatch({ selection: { anchor: 0 } });
    v2.dispatch({ changes: { from: 0, insert: '/ai 润色' } });
    v2.dispatch({ selection: { anchor: 6 } });
    await wait(140);
    const slashItem = el.shadowRoot.querySelector('ink-slash-menu')?.shadowRoot?.querySelector('.slash-item');
    const slashLabel = slashItem?.textContent || '';
    v2.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await wait(120);
    const slash = { label: slashLabel, sentText: sent?.text, doc: el.getValue() };
    el.toggleAi(false);
    await wait(60);

    // 6) 模型切换 / 停靠 / 尺寸拖拽与持久化
    el.setAiConfig({ model: 'm1', models: ['m1', 'm2'] });
    el.configure({ aiOpen: true });
    await wait(160);
    const modelWrap = psr.querySelector('.ai-model-wrap');
    const modelBefore = psr.querySelector('.ai-model-label')?.textContent;
    psr.querySelector('.ai-model-btn')?.click();
    await wait(20);
    const modelOptions = [...psr.querySelectorAll('.ai-model-menu .ai-model-option')].map((b) => b.dataset.model);
    psr.querySelector('.ai-model-menu button[data-model="m2"]')?.click();
    await wait(30);
    const modelAfter = psr.querySelector('.ai-model-label')?.textContent;
    const dialog = psr.querySelector('.ai-dialog');
    const handle = psr.querySelector('.ai-resize-handle');
    const rootEl = el.shadowRoot.querySelector('.ink-root');
    const mainEl = el.shadowRoot.querySelector('.ink-main');
    const mainWidthBeforeDock = mainEl.getBoundingClientRect().width;
    const rect0 = dialog.getBoundingClientRect();
    const hRect = handle.getBoundingClientRect();
    const pointer = (type, x, y) =>
      handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 5, clientX: x, clientY: y, button: 0 }));
    pointer('pointerdown', hRect.left + 5, hRect.top + 5);
    pointer('pointermove', hRect.left + 75, hRect.top + 45);
    pointer('pointerup', hRect.left + 75, hRect.top + 45);
    await wait(80);
    const rect1 = dialog.getBoundingClientRect();
    // 极限缩小仍受最小宽高限制
    const h2 = handle.getBoundingClientRect();
    const minPointer = (type, x, y) =>
      handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 6, clientX: x, clientY: y, button: 0 }));
    minPointer('pointerdown', h2.left + 5, h2.top + 5);
    minPointer('pointermove', h2.left - 600, h2.top - 600);
    minPointer('pointerup', h2.left - 600, h2.top - 600);
    await wait(80);
    const minRect = dialog.getBoundingClientRect();
    const minSize = {
      width: Math.round(minRect.width),
      height: Math.round(minRect.height),
      cssMinWidth: getComputedStyle(dialog).minWidth,
      cssMinHeight: getComputedStyle(dialog).minHeight,
    };
    // 再恢复到较大尺寸用于后续停靠断言
    const h3 = handle.getBoundingClientRect();
    const growPointer = (type, x, y) =>
      handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, clientX: x, clientY: y, button: 0 }));
    growPointer('pointerdown', h3.left + 5, h3.top + 5);
    growPointer('pointermove', h3.left + 155, h3.top + 125);
    growPointer('pointerup', h3.left + 155, h3.top + 125);
    await wait(80);
    psr.querySelector('.ai-dock')?.click();
    await wait(120);
    const mainRectAfter = mainEl.getBoundingClientRect();
    const dialogRectAfter = dialog.getBoundingClientRect();
    const layout = {
      modelWrapHidden: modelWrap?.hidden,
      modelBefore,
      modelOptions,
      modelAfter,
      configModel: el.aiConfig.model,
      widthDelta: Math.round(rect1.width - rect0.width),
      heightDelta: Math.round(rect1.height - rect0.height),
      minSize,
      docked: dialog.classList.contains('is-docked'),
      stored: JSON.parse(localStorage.getItem('ink-mark:ai-panel-layout') || '{}'),
      mainWidthBeforeDock: Math.round(mainWidthBeforeDock),
      mainWidthAfterDock: Math.round(mainRectAfter.width),
      editorShrunk: mainRectAfter.width < mainWidthBeforeDock - 100,
      panelInFlow:
        rootEl.classList.contains('ink-ai-docked') &&
        rootEl.classList.contains('ink-ai-docked-right') &&
        getComputedStyle(panel).position === 'relative',
      noOverlap: dialogRectAfter.left >= mainRectAfter.right - 2,
      dialogLeft: Math.round(dialogRectAfter.left),
      mainRight: Math.round(mainRectAfter.right),
    };
    // 侧栏拖拽调整宽度并受最小/最大宽度限制
    const dockedHandle = psr.querySelector('.ai-resize-handle');
    const dragDock = (fromX, toX) => {
      const r = dockedHandle.getBoundingClientRect();
      const cy = r.top + r.height / 2;
      const mk = (type, x) =>
        dockedHandle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 11, clientX: x, clientY: cy, button: 0 }));
      mk('pointerdown', fromX);
      mk('pointermove', toX);
      mk('pointerup', toX);
    };
    const dockedWidth0 = Math.round(dialog.getBoundingClientRect().width);
    dragDock(dialog.getBoundingClientRect().left + 4, dialog.getBoundingClientRect().left - 96);
    await wait(80);
    const dockedWidthWider = Math.round(dialog.getBoundingClientRect().width);
    dragDock(dialog.getBoundingClientRect().left + 4, dialog.getBoundingClientRect().left + 900);
    await wait(80);
    const dockedWidthMin = Math.round(dialog.getBoundingClientRect().width);
    dragDock(dialog.getBoundingClientRect().left + 4, dialog.getBoundingClientRect().left - 1200);
    await wait(80);
    const dockedWidthMax = Math.round(dialog.getBoundingClientRect().width);
    const rootStyles = getComputedStyle(rootEl);
    const dockedResize = {
      before: dockedWidth0,
      wider: dockedWidthWider,
      minWidth: dockedWidthMin,
      maxWidth: dockedWidthMax,
      cssMin: rootStyles.getPropertyValue('--ink-ai-dock-min-width').trim(),
      cssMax: rootStyles.getPropertyValue('--ink-ai-dock-max-width').trim(),
      storedWidth: JSON.parse(localStorage.getItem('ink-mark:ai-panel-layout') || '{}').width,
    };
    layout.dockedResize = dockedResize;
    // 取消停靠后编辑区恢复完整宽度
    psr.querySelector('.ai-dock')?.click();
    await wait(100);
    layout.undockedRestored = Math.abs(mainEl.getBoundingClientRect().width - mainWidthBeforeDock) < 2;
    // 左侧停靠：面板在左边、编辑区被挤压到右侧且不重叠
    psr.querySelector('.ai-dock-left')?.click();
    await wait(120);
    const leftMainRect = mainEl.getBoundingClientRect();
    const leftDialogRect = dialog.getBoundingClientRect();
    const leftWidthBefore = Math.round(leftDialogRect.width);
    dragDock(leftDialogRect.right - 4, leftDialogRect.right - 84);
    await wait(80);
    const leftWidthAfter = Math.round(dialog.getBoundingClientRect().width);
    layout.leftDock = {
      resizeDelta: leftWidthAfter - leftWidthBefore,
      sideClass: rootEl.classList.contains('ink-ai-docked-left'),
      dockedLeftClass: dialog.classList.contains('is-docked-left'),
      editorShrunk: leftMainRect.width < mainWidthBeforeDock - 100,
      noOverlap: leftDialogRect.right <= leftMainRect.left + 2,
      dialogRight: Math.round(leftDialogRect.right),
      mainLeft: Math.round(leftMainRect.left),
      stored: JSON.parse(localStorage.getItem('ink-mark:ai-panel-layout') || '{}'),
      leftPressed: psr.querySelector('.ai-dock-left')?.getAttribute('aria-pressed') === 'true',
      rightPressed: psr.querySelector('.ai-dock')?.getAttribute('aria-pressed') === 'true',
    };
    // 直接切换到右侧停靠，验证继续持久化右侧状态
    psr.querySelector('.ai-dock')?.click();
    await wait(100);
    panel.onSend = origSend;
    el.toggleAi(false);
    await wait(60);

    // 7) 高风险确认 / 工具轨迹（内置工具通过 Provider 触发）
    let round = 0;
    const off = mod.registerAiProvider('unit-walk-confirm', {
      async chat() {
        round++;
        if (round === 1) {
          return {
            content: '',
            toolCalls: [
              { id: 'c1', type: 'function', function: { name: 'insert_at_cursor', arguments: '{"text":"插入词"}' } },
              { id: 'c2', type: 'function', function: { name: 'replace_document', arguments: '{"content":"整篇重写"}' } },
            ],
          };
        }
        return { content: '完成' };
      },
    });
    el.setAiConfig({ provider: 'unit-walk-confirm', baseURL: 'https://unit.test/v1', apiKey: 'x', model: 'm' });
    await wait(120);
    const input2 = psr.querySelector('.ai-input');
    input2.value = '执行工具';
    input2.dispatchEvent(new Event('input', { bubbles: true }));
    input2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await wait(360);
    const confirmVisible = !psr.querySelector('.ai-confirm').hidden;
    const confirmText = psr.querySelector('.ai-confirm-detail')?.textContent || '';
    psr.querySelector('.ai-confirm-cancel')?.click();
    await wait(320);
    const traceSteps = [...psr.querySelectorAll('.ai-tool-step')].map((d) => ({
      summary: d.querySelector('summary')?.textContent || '',
      hasIcon: !!d.querySelector('.ai-tool-step-summary .ai-tool-step-icon svg'),
      args: d.querySelector('.ai-tool-step-args')?.textContent || '',
      result: d.querySelector('.ai-tool-step-result')?.textContent || '',
      error: d.classList.contains('is-error'),
    }));
    const confirmFlow = {
      confirmVisible,
      confirmText,
      docAfterCancel: el.getValue(),
      traceSteps,
    };
    off();

    // 8) 全文分段翻译任务
    let calls = 0;
    el.setValue(('# 章节\n\n段落内容。\n\n').repeat(700), false);
    const offFull = mod.registerAiProvider('unit-walk-full', {
      async chat() {
        calls++;
        await wait(20);
        return { content: `译文片段${calls}` };
      },
    });
    el.setAiConfig({ provider: 'unit-walk-full', baseURL: 'https://unit.test/v1', apiKey: 'x', model: 'm' });
    await wait(80);
    psr.querySelector('.ai-full-translate')?.click();
    await wait(70);
    const progressVisible = !!psr.querySelector('.ai-progress') && !psr.querySelector('.ai-progress').hidden;
    await wait(500);
    const fullTask = {
      progressVisible,
      calls,
      result: [...psr.querySelectorAll('.ai-msg-assistant .ai-msg-content')].pop()?.textContent?.trim().slice(0, 60) || '',
      progressHidden: psr.querySelector('.ai-progress').hidden,
    };
    offFull();
    el.toggleAi(false);
    return { toolIconSizes, quickNoWrap, mention, attachment, template, prompts, selection, slash, layout, confirmFlow, fullTask };
  }, modulePath);

  r.check(
    '输入框 @ 按钮与附件按钮图标尺寸一致',
    flow.toolIconSizes.mention.length === 2 &&
      flow.toolIconSizes.mention.every((v) => v === 14) &&
      flow.toolIconSizes.attach.join(',') === flow.toolIconSizes.mention.join(','),
    flow.toolIconSizes,
  );
  r.check(
    '输入框上方快捷指令单行不换行，横向滚动带左右箭头（与表情分组一致）',
    flow.quickNoWrap.flexWrap === 'nowrap' &&
      flow.quickNoWrap.promptsWrap === 'nowrap' &&
      flow.quickNoWrap.childCount >= 4 &&
      flow.quickNoWrap.uniqueTops === 1 &&
      flow.quickNoWrap.quickBefore.overflowClass &&
      flow.quickNoWrap.quickBefore.arrowDisplay !== 'none' &&
      flow.quickNoWrap.quickBefore.prevDisabled === true &&
      flow.quickNoWrap.quickBefore.nextDisabled === false &&
      flow.quickNoWrap.quickAfterScroll.scrollLeft > 0 &&
      flow.quickNoWrap.quickAfterScroll.prevDisabled === false &&
      flow.quickNoWrap.backToStart,
    flow.quickNoWrap,
  );
  r.check(
    '@ 引用：候选菜单可筛选并插入上下文 chip，发送时附带引用且清理输入',
    flow.mention.itemCount > 0 &&
      flow.mention.chips.some((text) => text.includes('@')) &&
      flow.mention.sentText === '请参考' &&
      flow.mention.mentions.includes('title') &&
      flow.mention.cleanedInput === '',
    flow.mention,
  );
  r.check(
    '附件与顶栏 Token 估算：文本附件 chip、发送参数与提示正常',
    flow.attachment.chips.some((text) => text.includes('note.txt')) &&
      flow.attachment.tokenVisible &&
      flow.attachment.tokenInHeader &&
      /tokens/.test(flow.attachment.tokenText) &&
      flow.attachment.sentAttachments?.[0]?.name === 'note.txt' &&
      flow.attachment.sentAttachments?.[0]?.kind === 'text',
    flow.attachment,
  );
  r.check(
    '快捷指令模板变量与 {{input}} 参数弹窗正常展开',
    flow.template.dialogOpen && flow.template.text.startsWith('扩写：补充要求｜段内容'),
    flow.template,
  );
  r.check(
    '快捷指令管理在代码层 API 完成（无对话界面管理面板），新增/隐藏/排序/删除/恢复默认生效',
    flow.prompts.noManageUi &&
      flow.prompts.initialLabels.join(',') === '扩写,润色' &&
      flow.prompts.afterAdd.join(',') === '扩写,润色,新指令' &&
      flow.prompts.hiddenWorked &&
      flow.prompts.afterMove.join(',') === '扩写,新指令,润色' &&
      flow.prompts.afterRemove.join(',') === '新指令,润色' &&
      flow.prompts.afterReset.join(',') === '续写,润色,总结,翻译' &&
      flow.prompts.defaultChipCount === 4 &&
      flow.prompts.elLabels.join(',') === '续写,润色,总结,翻译',
    flow.prompts,
  );
  r.check(
    '选区快捷工具条展示 5 项操作（不含生成标题），点击直接发送并携带选区',
    flow.selection.visible &&
      flow.selection.actions.join(',') === 'polish,translate,explain,continue,summarize' &&
      flow.selection.hiddenAfterOpen &&
      flow.selection.sentText.includes('润色') &&
      flow.selection.includeSelection,
    flow.selection,
  );
  r.check(
    '/ai 润色 斜杠命令直接执行快捷指令并移除命令文本',
    flow.slash.label.includes('AI：润色') && flow.slash.sentText.includes('润色') && flow.slash.doc === '正文内容',
    flow.slash,
  );
  r.check(
    '模型切换、Token 估算、左右停靠真实挤压编辑区（不遮挡）与尺寸拖拽持久化',
    flow.layout.modelWrapHidden === false &&
      flow.layout.modelBefore === 'm1' &&
      flow.layout.modelOptions.join(',') === 'm1,m2' &&
      flow.layout.modelAfter === 'm2' &&
      flow.layout.configModel === 'm2' &&
      flow.layout.widthDelta > 40 &&
      flow.layout.heightDelta > 20 &&
      flow.layout.minSize.width >= 320 &&
      flow.layout.minSize.height >= 360 &&
      flow.layout.minSize.cssMinWidth.includes('320px') &&
      flow.layout.minSize.cssMinHeight.includes('360px') &&
      flow.layout.dockedResize.wider > flow.layout.dockedResize.before + 40 &&
      flow.layout.dockedResize.minWidth === 320 &&
      flow.layout.dockedResize.maxWidth === 640 &&
      flow.layout.dockedResize.cssMin === '320px' &&
      flow.layout.dockedResize.cssMax === '640px' &&
      flow.layout.dockedResize.storedWidth === flow.layout.dockedResize.maxWidth &&
      flow.layout.docked &&
      flow.layout.stored.dockSide === 'right' &&
      flow.layout.stored.width > 0 &&
      flow.layout.editorShrunk &&
      flow.layout.panelInFlow &&
      flow.layout.noOverlap &&
      flow.layout.dialogLeft >= flow.layout.mainRight - 2 &&
      flow.layout.undockedRestored &&
      flow.layout.leftDock.sideClass &&
      flow.layout.leftDock.dockedLeftClass &&
      flow.layout.leftDock.editorShrunk &&
      flow.layout.leftDock.noOverlap &&
      flow.layout.leftDock.stored.dockSide === 'left' &&
      flow.layout.leftDock.leftPressed &&
      !flow.layout.leftDock.rightPressed,
    flow.layout,
  );
  r.check(
    '高风险工具显示确认弹窗，取消后不改文档并记录可展开工具轨迹',
    flow.confirmFlow.confirmVisible &&
      flow.confirmFlow.confirmText.includes('replace_document') &&
      flow.confirmFlow.docAfterCancel.includes('插入词') &&
      !flow.confirmFlow.docAfterCancel.includes('整篇重写') &&
      flow.confirmFlow.traceSteps.length === 2 &&
      flow.confirmFlow.traceSteps[0].summary.includes('insert_at_cursor') &&
      flow.confirmFlow.traceSteps[0].hasIcon &&
      flow.confirmFlow.traceSteps[1].hasIcon &&
      flow.confirmFlow.traceSteps[0].args.includes('插入词') &&
      flow.confirmFlow.traceSteps[0].result.includes('ok') &&
      flow.confirmFlow.traceSteps[1].error === true,
    flow.confirmFlow,
  );
  r.check(
    '全文翻译按分块执行并展示进度，结果作为 AI 消息输出',
    flow.fullTask.calls >= 2 &&
      flow.fullTask.result.includes('译文片段1') &&
      flow.fullTask.result.includes('译文片段2') &&
      flow.fullTask.progressHidden,
    flow.fullTask,
  );
  const metaVisibility = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const panel = el.shadowRoot.querySelector('ink-ai-panel');
    const psr = panel.shadowRoot;
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const snapshot = () => {
      const t = psr.querySelector('.ai-gen-title');
      const a = psr.querySelector('.ai-gen-abstract');
      return {
        titleHidden: t.hidden,
        titleDisplay: getComputedStyle(t).display,
        abstractHidden: a.hidden,
        abstractDisplay: getComputedStyle(a).display,
        emptySub: psr.querySelector('.ai-empty-sub').textContent || '',
      };
    };
    el.configure({ titleBlock: false, abstractBlock: false, aiOpen: true });
    await wait(140);
    const none = snapshot();
    el.configure({ titleBlock: true, abstractBlock: false });
    await wait(120);
    const titleOnly = snapshot();
    el.configure({ titleBlock: false, abstractBlock: true });
    await wait(120);
    const abstractOnly = snapshot();
    el.configure({ titleBlock: true, abstractBlock: true });
    await wait(120);
    const both = snapshot();
    // 右键菜单 AI 子菜单在未加载标题块/摘要区时不包含对应项
    el.configure({ titleBlock: false, abstractBlock: false });
    await wait(80);
    const host = el.shadowRoot.querySelector('.cm-content');
    const rect = host.getBoundingClientRect();
    host.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rect.left + 12, clientY: rect.top + 12, button: 2 }));
    await wait(120);
    const menu = el.shadowRoot.querySelector('ink-context-menu');
    const aiTrigger = menu?.shadowRoot?.querySelector('[data-id="sub.ai"]');
    aiTrigger?.click();
    await wait(80);
    const cmdsNone = [...(menu?.shadowRoot?.querySelectorAll('[data-command]') || [])].map((n) => n.dataset.command);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    el.configure({ titleBlock: true, abstractBlock: true });
    await wait(80);
    return { none, titleOnly, abstractOnly, both, cmdsNone };
  });
  r.check(
    '未加载标题块/摘要区时 AI 快捷按钮、空状态说明与右键菜单不展示生成标题/总结摘要',
    metaVisibility.none.titleHidden &&
      metaVisibility.none.titleDisplay === 'none' &&
      metaVisibility.none.abstractHidden &&
      metaVisibility.none.abstractDisplay === 'none' &&
      !metaVisibility.none.emptySub.includes('生成标题') &&
      !metaVisibility.none.emptySub.includes('摘要') &&
      !metaVisibility.none.emptySub.includes('abstract') &&
      metaVisibility.none.emptySub.includes('续写') &&
      !metaVisibility.cmdsNone.includes('ai.title') &&
      !metaVisibility.cmdsNone.includes('ai.abstract') &&
      metaVisibility.cmdsNone.includes('ai.polish') &&
      metaVisibility.titleOnly.titleHidden === false &&
      metaVisibility.titleOnly.titleDisplay !== 'none' &&
      metaVisibility.titleOnly.abstractHidden &&
      metaVisibility.titleOnly.emptySub.includes('生成标题') &&
      !metaVisibility.titleOnly.emptySub.includes('摘要') &&
      metaVisibility.abstractOnly.titleHidden &&
      metaVisibility.abstractOnly.abstractHidden === false &&
      metaVisibility.abstractOnly.abstractDisplay !== 'none' &&
      metaVisibility.abstractOnly.emptySub.includes('总结摘要') &&
      !metaVisibility.abstractOnly.emptySub.includes('生成标题') &&
      metaVisibility.both.titleHidden === false &&
      metaVisibility.both.abstractHidden === false &&
      metaVisibility.both.emptySub.includes('生成标题与摘要'),
    metaVisibility,
  );
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
