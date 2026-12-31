import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 图片块（标准 Markdown 图片语法 ![描述](地址)）+ 上传 + 灯箱 e2e：
 * - fmt.imageBlock 打开插入图片对话框（单张照片，无拼图布局）：标题/图片地址/预览/校验；
 * - 配置 uploadImage 时显示「从本地上传」按钮并写回上传返回的图片链接；未配置时隐藏上传按钮；
 * - 独立成行的标准 Markdown 图片 ![描述](地址) 在实时预览渲染为图片块（.ink-image-block，与视频块一致的悬停编辑/源码按钮与编辑弹窗），编辑模式下点击图片不打开灯箱；
 * - 右上角悬停编辑/源码按钮与视频块一致；点击编辑打开居中覆盖的图片编辑弹窗（标题 + 图片地址 + 配置上传时的上传按钮），
 *   支持非法链接校验、重新上传、应用、在文中编辑、取消、Enter/Ctrl⌘+Enter/Esc；
 * - 空地址图片块显示占位并可点击打开编辑弹窗上传；光标进入或点击源码按钮恢复标准 Markdown 图片源码；
 * - 阅读模式与纯展示阅读器渲染标准 img.ink-image[data-ink-lightbox]（空地址图片显示占位），支持跨图片灯箱切换。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });
const wait = (ms) => page.waitForTimeout(ms);
const readerModulePath = `/@fs${process.cwd().replace(/\\/g, '/')}/src/reader/index.ts`;

const PNG_DATA =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=';
const IMG1 = `${PNG_DATA}#A`;
const IMG2 = `${PNG_DATA}#B`;

const READING_DOC = [
  '# 图片块阅读',
  '',
  `![示例图片](${IMG1})`,
  '',
  '![空占位]()',
  '',
  `![标准图片](${IMG2})`,
  '',
  '结尾段落',
].join('\n');

try {
  // 配置 uploadImage 上传方法并打开插入图片对话框
  await page.evaluate(async (pngData) => {
    const el = document.querySelector('ink-mark');
    window.__uploadCalls = [];
    window.__pngData = pngData;
    el.configure({
      mode: 'live',
      livePreview: true,
      titleBlock: false,
      abstractBlock: false,
      customCss: '',
      readonly: false,
      uploadImage: async (file, api) => {
        window.__uploadCalls.push({ name: file.name, type: file.type, hasEditor: typeof api?.uploadImage === 'function' });
        return `${window.__pngData}#upload-${file.name}`;
      },
    });
    el.setValue('', false);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await el.executeCommand('fmt.imageBlock');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }, PNG_DATA);

  const dialog = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const root = sr.querySelector('.ink-image-dialog');
    return {
      open: !!root,
      title: root?.querySelector('.ink-image-dialog-title')?.textContent || '',
      hasTitle: !!root?.querySelector('.ink-image-dialog-title-input'),
      hasUrl: !!root?.querySelector('.ink-image-dialog-url'),
      uploadVisible: !!root?.querySelector('.ink-image-dialog-upload'),
      layoutCount: root?.querySelectorAll('.ink-image-dialog-layout, [data-layout]').length || 0,
      previewHidden: !!root?.querySelector('.ink-image-dialog-preview')?.hidden,
      status: root?.querySelector('.ink-image-dialog-status')?.textContent || '',
    };
  });
  r.check(
    'fmt.imageBlock 打开单张图片插入对话框（标题/地址/上传按钮，无拼图布局控件）',
    dialog.open &&
      dialog.title === '插入图片' &&
      dialog.hasTitle &&
      dialog.hasUrl &&
      dialog.uploadVisible &&
      dialog.layoutCount === 0 &&
      dialog.previewHidden &&
      /http|留空/.test(dialog.status),
    dialog,
  );

  // 非法地址拒绝、合法直链预览并插入
  const singleInsert = await page.evaluate(async (img1) => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const d = sr.querySelector('.ink-image-dialog');
    const title = d.querySelector('.ink-image-dialog-title-input');
    const url = d.querySelector('.ink-image-dialog-url');
    const insert = d.querySelector('.ink-image-dialog-insert');
    title.value = '第一张图片';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    url.value = 'javascript:alert(1)';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    insert.click();
    await new Promise((r) => setTimeout(r, 80));
    const invalid = {
      status: d.querySelector('.ink-image-dialog-status')?.textContent || '',
      stillOpen: !!sr.querySelector('.ink-image-dialog'),
      previewHidden: !!d.querySelector('.ink-image-dialog-preview')?.hidden,
    };
    url.value = img1;
    url.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 80));
    const preview = d.querySelector('.ink-image-dialog-preview img');
    const valid = { previewHidden: !!d.querySelector('.ink-image-dialog-preview')?.hidden, previewSrc: preview?.getAttribute('src') || '' };
    insert.click();
    await new Promise((r) => setTimeout(r, 600));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((r) => setTimeout(r, 350));
    return { invalid, valid, closed: !sr.querySelector('.ink-image-dialog'), value: el.getValue() };
  }, IMG1);
  r.check(
    '插入对话框拒绝 javascript: 链接并提示；合法直链显示预览后插入标准 Markdown 图片块',
    /无效|Invalid/.test(singleInsert.invalid.status) &&
      singleInsert.invalid.stillOpen &&
      singleInsert.invalid.previewHidden &&
      !singleInsert.valid.previewHidden &&
      singleInsert.valid.previewSrc === IMG1 &&
      singleInsert.closed &&
      singleInsert.value.trim() === `![第一张图片](${IMG1})`,
    singleInsert,
  );

  const live = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const block = sr.querySelector('.ink-image-block');
    const frame = block?.querySelector('.ink-image-frame');
    const img = block?.querySelector('img.ink-image-block-img');
    const edit = block?.querySelector('.ink-image-edit-toggle');
    const source = block?.querySelector('.ink-image-source-toggle');
    const cs = (el) => (el ? getComputedStyle(el) : null);
    const bcs = cs(block);
    const fcs = cs(frame);
    const imgcs = cs(img);
    const ecs = cs(edit);
    return {
      hasBlock: !!block,
      name: block?.dataset.imageName || '',
      url: block?.dataset.imageUrl || '',
      aria: block?.getAttribute('aria-label') || '',
      hasImg: !!img,
      src: img?.getAttribute('src') || '',
      lightboxAttr: img?.hasAttribute('data-ink-lightbox') || false,
      imgCursor: imgcs?.cursor || '',
      hasEdit: !!edit,
      hasSource: !!source,
      hasCaption: !!sr.querySelector('.ink-image-caption, .ink-image-block figcaption'),
      radius: bcs?.borderTopLeftRadius || '',
      bg: bcs?.backgroundColor || '',
      imgRadius: imgcs?.borderTopLeftRadius || '',
      frameBg: fcs?.backgroundColor || '',
      editOpacity: ecs?.opacity || '',
      editPointer: ecs?.pointerEvents || '',
      editSize: `${ecs?.width || ''}x${ecs?.height || ''}`,
      editRadius: ecs?.borderTopLeftRadius || '',
      editBorder: ecs?.borderTopWidth || '',
      activeLine: !!sr.querySelector('.cm-line.ink-image-line.is-active'),
    };
  });
  r.check(
    '实时预览渲染单张图片块（data-image-name/url、编辑态 img 无灯箱标记、无下方标题、6px 圆角/淡背景）',
    live.hasBlock &&
      live.name === '第一张图片' &&
      live.url === IMG1 &&
      live.aria === '第一张图片 · 图片块' &&
      live.hasImg &&
      live.src === IMG1 &&
      !live.lightboxAttr &&
      live.imgCursor === 'default' &&
      live.hasEdit &&
      live.hasSource &&
      !live.hasCaption &&
      live.radius === '6px' &&
      live.imgRadius === '6px' &&
      live.bg !== 'rgba(0, 0, 0, 0)' &&
      live.frameBg === 'rgba(0, 0, 0, 0)' &&
      !live.activeLine,
    live,
  );
  r.check(
    '图片块右上角编辑/源码按钮默认隐藏（22px 白底小方块/5px 圆角/1px 边框，与视频块一致）',
    live.editOpacity === '0' && live.editPointer === 'none' && live.editSize === '22pxx22px' && live.editRadius === '5px' && live.editBorder === '1px',
    live,
  );

  // 悬停显示按钮 + 编辑模式点击图片不打开灯箱
  const hoverRect = await page.evaluate(() => {
    const block = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-image-block');
    const rect = block?.getBoundingClientRect();
    return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
  });
  if (hoverRect) {
    await page.mouse.move(hoverRect.x, hoverRect.y);
    await wait(180);
  }
  const hovered = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const b = sr.querySelector('.ink-image-block');
    const edit = b?.querySelector('.ink-image-edit-toggle');
    const source = b?.querySelector('.ink-image-source-toggle');
    b?.querySelector('img.ink-image-block-img')?.click();
    return {
      editOpacity: edit ? getComputedStyle(edit).opacity : '',
      editPointer: edit ? getComputedStyle(edit).pointerEvents : '',
      sourceOpacity: source ? getComputedStyle(source).opacity : '',
    };
  });
  await wait(180);
  const liveNoLightbox = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    return {
      hasLightbox: !!el.shadowRoot.querySelector('.ink-image-lightbox'),
      stillImageBlock: !!el.shadowRoot.querySelector('.ink-image-block'),
    };
  });
  r.check('悬停图片块显示编辑/源码按钮；编辑模式点击图片块不打开灯箱',
    hovered.editOpacity === '1' && hovered.editPointer === 'auto' && hovered.sourceOpacity === '1' &&
      !liveNoLightbox.hasLightbox && liveNoLightbox.stillImageBlock,
    { hovered, liveNoLightbox },
  );
  await wait(120);

  // 编辑弹窗：字段、校验、应用、居中覆盖
  const popoverOpen = await page.evaluate(async (img1) => {
    const el = document.querySelector('ink-mark');
    const block = el.shadowRoot.querySelector('.ink-image-block');
    block.scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 160));
    const br = block.getBoundingClientRect();
    block.querySelector('.ink-image-edit-toggle').click();
    await new Promise((r) => setTimeout(r, 220));
    const sr = el.shadowRoot;
    const pop = sr.querySelector('.ink-image-popover');
    const pr = pop?.getBoundingClientRect();
    return {
      open: !!pop,
      role: pop?.getAttribute('role') || '',
      aria: pop?.getAttribute('aria-label') || '',
      titleValue: pop?.querySelector('.ink-image-popover-title-input')?.value || '',
      urlValue: pop?.querySelector('.ink-image-popover-url-input')?.value || '',
      uploadBtn: !!pop?.querySelector('.ink-image-popover-upload-btn'),
      fileInput: !!pop?.querySelector('.ink-image-popover-file-input'),
      docUnchangedByClick: el.getValue().trim() === `![第一张图片](${img1})`,
      centered: !!pr && Math.abs(pr.left + pr.width / 2 - (br.left + br.width / 2)) < 12 && pr.top >= 10 && pr.top <= 24,
    };
  }, IMG1);
  r.check(
    '点击编辑按钮打开图片编辑弹窗（居中覆盖图片块，标题/地址字段 + 配置上传时的本地上传按钮）',
    popoverOpen.open &&
      popoverOpen.role === 'dialog' &&
      popoverOpen.aria === '编辑图片' &&
      popoverOpen.titleValue === '第一张图片' &&
      popoverOpen.urlValue === IMG1 &&
      popoverOpen.uploadBtn &&
      popoverOpen.fileInput &&
      popoverOpen.docUnchangedByClick &&
      popoverOpen.centered,
    popoverOpen,
  );

  const popoverEdit = await page.evaluate(async (img2) => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const pop = sr.querySelector('.ink-image-popover');
    const title = pop.querySelector('.ink-image-popover-title-input');
    const url = pop.querySelector('.ink-image-popover-url-input');
    const status = pop.querySelector('.ink-image-popover-status');
    const apply = pop.querySelector('.ink-image-popover-apply');
    url.value = 'javascript:alert(1)';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    const invalidStatus = status.textContent || '';
    apply.click();
    await new Promise((r) => setTimeout(r, 100));
    const invalidBlocked = { open: !!sr.querySelector('.ink-image-popover'), value: el.getValue() };
    title.value = '改标题';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    url.value = img2;
    url.dispatchEvent(new Event('input', { bubbles: true }));
    apply.click();
    await new Promise((r) => setTimeout(r, 550));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((r) => setTimeout(r, 350));
    const block = sr.querySelector('.ink-image-block');
    return {
      invalidStatus,
      invalidBlocked,
      closed: !sr.querySelector('.ink-image-popover'),
      value: el.getValue(),
      name: block?.dataset.imageName || '',
      src: block?.querySelector('img.ink-image-block-img')?.getAttribute('src') || '',
      aria: block?.getAttribute('aria-label') || '',
    };
  }, IMG2);
  r.check(
    '图片编辑弹窗拒绝非法地址，修改标题/地址后应用写回 Markdown 并更新实时预览',
    /无效|Invalid/.test(popoverEdit.invalidStatus) &&
      popoverEdit.invalidBlocked.open &&
      popoverEdit.invalidBlocked.value.includes(IMG1) &&
      popoverEdit.closed &&
      popoverEdit.value.trim() === `![改标题](${IMG2})` &&
      popoverEdit.name === '改标题' &&
      popoverEdit.src === IMG2 &&
      popoverEdit.aria === '改标题 · 图片块',
    popoverEdit,
  );

  // 编辑弹窗内自定义上传（配置了 uploadImage）
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.shadowRoot.querySelector('.ink-image-block .ink-image-edit-toggle').click();
    await new Promise((r) => setTimeout(r, 200));
    const sr = el.shadowRoot;
    const pop = sr.querySelector('.ink-image-popover');
    const fileInput = pop.querySelector('.ink-image-popover-file-input');
    const dt = new DataTransfer();
    dt.items.add(new File(['fake-image'], 'pop2.png', { type: 'image/png' }));
    fileInput.files = dt.files;
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(
    () => (document.querySelector('ink-mark')?.shadowRoot?.querySelector('.ink-image-popover-url-input')?.value || '').includes('#upload-pop2.png'),
    undefined,
    { timeout: 4000 },
  );
  await wait(150);
  const popoverUpload = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const pop = sr.querySelector('.ink-image-popover');
    const urlValue = pop.querySelector('.ink-image-popover-url-input')?.value || '';
    const titleValue = pop.querySelector('.ink-image-popover-title-input')?.value || '';
    const status = pop.querySelector('.ink-image-popover-status')?.textContent || '';
    pop.querySelector('.ink-image-popover-apply')?.click();
    await new Promise((r) => setTimeout(r, 550));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((r) => setTimeout(r, 350));
    const block = sr.querySelector('.ink-image-block');
    return {
      urlValue,
      titleValue,
      status,
      value: el.getValue(),
      src: block?.querySelector('img.ink-image-block-img')?.getAttribute('src') || '',
      calls: window.__uploadCalls || [],
    };
  });
  r.check(
    '图片编辑弹窗本地上传调用编辑器 uploadImage，返回链接填入地址框并在应用后写回图片块',
    popoverUpload.urlValue === `${PNG_DATA}#upload-pop2.png` &&
      popoverUpload.titleValue === '改标题' &&
      /上传完成|Uploaded/.test(popoverUpload.status) &&
      popoverUpload.value.trim() === `![改标题](${PNG_DATA}#upload-pop2.png)` &&
      popoverUpload.src === `${PNG_DATA}#upload-pop2.png` &&
      popoverUpload.calls.some((c) => c.name === 'pop2.png' && c.hasEditor),
    popoverUpload,
  );

  // 源码按钮 / 光标进入 / 移出恢复
  const sourceBtn = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    sr.querySelector('.ink-image-source-toggle')?.click();
    await new Promise((r) => setTimeout(r, 380));
    const active = sr.querySelector('.cm-line.ink-image-line.is-active');
    return {
      widgets: sr.querySelectorAll('.ink-image-block').length,
      text: sr.querySelector('.cm-content')?.textContent || '',
      active: !!active,
      selectionLineEnd: el.cmView.state.selection.main.head === el.cmView.state.doc.line(1).to,
    };
  });
  r.check(
    '点击源码按钮进入标准 Markdown 图片源码行（活动源码行样式、无图片 Widget、光标位于行尾）',
    sourceBtn.widgets === 0 && sourceBtn.text.includes('![改标题]') && sourceBtn.active && sourceBtn.selectionLineEnd,
    sourceBtn,
  );

  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    const pos = view.state.doc.length;
    view.dispatch({ selection: { anchor: pos } });
    await new Promise((r) => setTimeout(r, 380));
  });
  const restored = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    return { widgets: sr.querySelectorAll('.ink-image-block').length, src: sr.querySelector('img.ink-image-block-img')?.getAttribute('src') || '' };
  });
  r.check('光标移出源码行后恢复图片块 Widget', restored.widgets === 1 && restored.src === `${PNG_DATA}#upload-pop2.png`, restored);

  // 空地址占位：编辑弹窗上传并应用；插入对话框留空插入占位
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setValue('![空占位]()\n', false);
    await new Promise((r) => setTimeout(r, 650));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((r) => setTimeout(r, 350));
  });
  const emptyState = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const block = sr.querySelector('.ink-image-block');
    return {
      empty: block?.classList.contains('is-empty') || false,
      text: block?.querySelector('.ink-image-empty')?.textContent || '',
      hasImg: !!block?.querySelector('img'),
      frameEmpty: !!block?.querySelector('.ink-image-frame.is-empty'),
      aria: block?.getAttribute('aria-label') || '',
    };
  });
  r.check(
    '空地址图片块显示占位（未设置图片地址、16:9 占位框、无 img）',
    emptyState.empty && emptyState.text.includes('未设置图片地址') && !emptyState.hasImg && emptyState.frameEmpty && emptyState.aria === '空占位 · 图片块',
    emptyState,
  );
  const emptyUpload = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const frame = sr.querySelector('.ink-image-block .ink-image-frame');
    frame.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 220));
    const pop = sr.querySelector('.ink-image-popover');
    const opened = {
      open: !!pop,
      title: pop?.querySelector('.ink-image-popover-title-input')?.value || '',
      url: pop?.querySelector('.ink-image-popover-url-input')?.value || '',
      uploadBtn: !!pop?.querySelector('.ink-image-popover-upload-btn'),
    };
    const fileInput = pop?.querySelector('.ink-image-popover-file-input');
    if (fileInput) {
      const dt = new DataTransfer();
      dt.items.add(new File(['fake-image'], 'pop3.png', { type: 'image/png' }));
      fileInput.files = dt.files;
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await new Promise((r) => setTimeout(r, 350));
    return opened;
  });
  r.check(
    '点击空占位打开图片编辑弹窗，可标题输入 + 本地上传',
    emptyUpload.open && emptyUpload.title === '空占位' && emptyUpload.url === '' && emptyUpload.uploadBtn,
    emptyUpload,
  );
  await page.waitForFunction(
    () => (document.querySelector('ink-mark')?.shadowRoot?.querySelector('.ink-image-popover-url-input')?.value || '').includes('#upload-pop3.png'),
    undefined,
    { timeout: 4000 },
  );
  const emptyApplied = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const pop = sr.querySelector('.ink-image-popover');
    const url = pop.querySelector('.ink-image-popover-url-input').value;
    const title = pop.querySelector('.ink-image-popover-title-input').value;
    pop.querySelector('.ink-image-popover-apply')?.click();
    await new Promise((r) => setTimeout(r, 550));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((r) => setTimeout(r, 350));
    return { url, title, value: el.getValue(), src: sr.querySelector('img.ink-image-block-img')?.getAttribute('src') || '' };
  });
  r.check(
    '空占位上传后自动填入标题与图片链接，应用后变为已填充图片块',
    emptyApplied.url === `${PNG_DATA}#upload-pop3.png` &&
      emptyApplied.title === '空占位' &&
      emptyApplied.value.trim() === `![空占位](${PNG_DATA}#upload-pop3.png)` &&
      emptyApplied.src === `${PNG_DATA}#upload-pop3.png`,
    emptyApplied,
  );

  // 未配置 uploadImage：插入对话框 / 编辑弹窗不显示上传按钮
  const noUploader = await page.evaluate(async () => {
    const el2 = document.createElement('ink-mark');
    el2.style.cssText = 'display:block;width:900px;height:500px;margin:10px auto;';
    document.body.appendChild(el2);
    el2.configure({ mode: 'live', livePreview: true, titleBlock: false, abstractBlock: false, readonly: false });
    el2.setValue('![无上传]()', false);
    await new Promise((r) => setTimeout(r, 650));
    const view = el2.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((r) => setTimeout(r, 350));
    const sr = el2.shadowRoot;
    sr.querySelector('.ink-image-block .ink-image-edit-toggle')?.click();
    await new Promise((r) => setTimeout(r, 220));
    const popUpload = sr.querySelector('.ink-image-popover .ink-image-popover-upload-btn');
    sr.querySelector('.ink-image-popover-cancel')?.click();
    await new Promise((r) => setTimeout(r, 120));
    await el2.executeCommand('fmt.imageBlock');
    await new Promise((r) => setTimeout(r, 220));
    const dlg = sr.querySelector('.ink-image-dialog');
    const result = {
      popUpload: !!popUpload,
      dlgOpen: !!dlg,
      dlgUpload: !!dlg?.querySelector('.ink-image-dialog-upload'),
      dlgUrl: !!dlg?.querySelector('.ink-image-dialog-url'),
    };
    dlg?.querySelector('.ink-image-dialog-cancel')?.click();
    el2.remove();
    return result;
  });
  r.check(
    '未配置 uploadImage 时隐藏上传按钮（图片编辑弹窗与插入图片对话框仍可输入直链/留空占位）',
    !noUploader.popUpload && noUploader.dlgOpen && !noUploader.dlgUpload && noUploader.dlgUrl,
    noUploader,
  );

  // 编辑模式下段落内的行内 Markdown 图片点击也不打开灯箱（点击进入源码编辑）
  await page.evaluate(async (img1) => {
    const el = document.querySelector('ink-mark');
    el.setValue(`前文 ![内联图片](${img1}) 后文\n\n结尾段落`, false);
    await new Promise((r) => setTimeout(r, 650));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((r) => setTimeout(r, 350));
  }, IMG1);
  const stdRect = await page.evaluate(() => {
    const img = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-image-widget img');
    const r = img?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, attr: img.hasAttribute('data-ink-lightbox') } : null;
  });
  if (stdRect) {
    await page.mouse.click(stdRect.x, stdRect.y);
    await wait(380);
  }
  const liveStandardState = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    return {
      hasLightbox: !!sr.querySelector('.ink-image-lightbox'),
      sourceVisible: (sr.querySelector('.cm-content')?.textContent || '').includes('![内联图片]'),
    };
  });
  r.check(
    '编辑模式点击段落内标准 Markdown 图片不打开灯箱（恢复源码编辑）',
    !!stdRect && !stdRect.attr && !liveStandardState.hasLightbox && liveStandardState.sourceVisible,
    { stdRect, liveStandardState },
  );

  // 阅读模式渲染 + 灯箱切换
  await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    el.setValue(doc, false);
    el.setMode('reading');
    await new Promise((r) => setTimeout(r, 900));
  }, READING_DOC);
  const reading = await page.evaluate(({ img1, img2 }) => {
    const el = document.querySelector('ink-mark');
    const host = el.shadowRoot.querySelector('.ink-reading-host');
    const imgs = [...host.querySelectorAll('img.ink-image[data-ink-lightbox]')];
    const empty = host.querySelector('.ink-image-empty-inline');
    return {
      imgCount: imgs.length,
      firstSrc: imgs[0]?.getAttribute('src') || '',
      firstAlt: imgs[0]?.getAttribute('alt') || '',
      secondSrc: imgs[1]?.getAttribute('src') || '',
      secondAlt: imgs[1]?.getAttribute('alt') || '',
      firstLightbox: imgs[0]?.hasAttribute('data-ink-lightbox') || false,
      emptyText: empty?.textContent || '',
      hasBlockFigure: !!host.querySelector('figure.ink-image-block'),
      radius: imgs[0] ? getComputedStyle(imgs[0]).borderTopLeftRadius : '',
      display: imgs[0] ? getComputedStyle(imgs[0]).display : '',
      expected1: img1,
      expected2: img2,
    };
  }, { img1: IMG1, img2: IMG2 });
  r.check(
    '阅读模式按标准 Markdown 渲染图片（img.ink-image[data-ink-lightbox]，空地址渲染占位）',
    reading.imgCount === 2 &&
      reading.firstSrc === IMG1 &&
      reading.firstAlt === '示例图片' &&
      reading.secondSrc === IMG2 &&
      reading.secondAlt === '标准图片' &&
      reading.firstLightbox &&
      reading.emptyText.includes('未设置图片地址') &&
      !reading.hasBlockFigure &&
      reading.radius === '6px' &&
      reading.display === 'block',
    reading,
  );

  await page.evaluate(async () => {
    document.querySelector('ink-mark').shadowRoot.querySelector('.ink-reading-host img.ink-image[data-ink-lightbox]').click();
    await new Promise((r) => setTimeout(r, 220));
  });
  const lbOpen = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const lb = sr.querySelector('.ink-image-lightbox');
    return {
      has: !!lb,
      role: lb?.getAttribute('role') || '',
      src: lb?.querySelector('.ink-image-lightbox-img')?.getAttribute('src') || '',
      counter: lb?.querySelector('.ink-image-lightbox-counter')?.textContent || '',
      total: lb?.dataset.total || '',
      prevHidden: !!lb?.querySelector('.ink-image-lightbox-prev')?.hidden,
    };
  });
  r.check(
    '阅读模式点击图片打开内置灯箱，可在文档图片间切换（1 / 2）',
    lbOpen.has && lbOpen.role === 'dialog' && lbOpen.src === IMG1 && lbOpen.counter === '1 / 2' && lbOpen.total === '2' && !lbOpen.prevHidden,
    lbOpen,
  );
  await page.keyboard.press('ArrowRight');
  await wait(140);
  const lbNext = await page.evaluate(() => {
    const lb = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-image-lightbox');
    return { src: lb?.querySelector('.ink-image-lightbox-img')?.getAttribute('src') || '', counter: lb?.querySelector('.ink-image-lightbox-counter')?.textContent || '' };
  });
  r.check('灯箱方向键 → 切换到下一张图片（2 / 2）', lbNext.src === IMG2 && lbNext.counter === '2 / 2', lbNext);
  await page.keyboard.press('Escape');
  await wait(140);
  r.check('Esc 关闭灯箱', await page.evaluate(() => !document.querySelector('ink-mark').shadowRoot.querySelector('.ink-image-lightbox')));

  // 纯展示阅读器复用标准图片渲染与灯箱
  const readerResult = await page.evaluate(async ({ modulePath, doc, img1, img2 }) => {
    const mod = await import(modulePath);
    const wrap = document.createElement('div');
    wrap.id = 'image-reader-wrap';
    wrap.style.cssText = 'width: 940px; margin: 16px auto;';
    document.body.appendChild(wrap);
    const reader = mod.createReader('#image-reader-wrap', { content: doc });
    await reader.whenRendered();
    await new Promise((r) => setTimeout(r, 120));
    const sr = reader.shadowRoot;
    const imgs = [...sr.querySelectorAll('img.ink-image[data-ink-lightbox]')];
    const empty = sr.querySelector('.ink-image-empty-inline');
    imgs[0]?.click();
    await new Promise((r) => setTimeout(r, 220));
    const lb = sr.querySelector('.ink-image-lightbox');
    const opened = {
      imgs: imgs.length,
      firstSrc: imgs[0]?.getAttribute('src') || '',
      emptyText: empty?.textContent || '',
      lightbox: !!lb,
      src: lb?.querySelector('.ink-image-lightbox-img')?.getAttribute('src') || '',
      counter: lb?.querySelector('.ink-image-lightbox-counter')?.textContent || '',
      noEditor: !sr.querySelector('.cm-editor'),
    };
    lb?.querySelector('.ink-image-lightbox-next')?.click();
    await new Promise((r) => setTimeout(r, 100));
    const nextSrc = sr.querySelector('.ink-image-lightbox-img')?.getAttribute('src') || '';
    sr.querySelector('.ink-image-lightbox-close')?.click();
    return { opened, nextSrc, closed: !sr.querySelector('.ink-image-lightbox'), expected1: img1, expected2: img2 };
  }, { modulePath: readerModulePath, doc: READING_DOC, img1: IMG1, img2: IMG2 });
  r.check(
    '纯展示阅读器同样渲染标准 Markdown 图片并使用内置灯箱切换（无 CodeMirror）',
    readerResult.opened.imgs === 2 &&
      readerResult.opened.firstSrc === IMG1 &&
      readerResult.opened.emptyText.includes('未设置图片地址') &&
      readerResult.opened.lightbox &&
      readerResult.opened.src === IMG1 &&
      readerResult.opened.counter === '1 / 2' &&
      readerResult.opened.noEditor &&
      readerResult.nextSrc === IMG2 &&
      readerResult.closed,
    readerResult,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
