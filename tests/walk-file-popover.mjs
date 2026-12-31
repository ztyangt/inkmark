import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 文件卡片编辑弹窗 e2e（与图片 / 视频块一致的编辑方式）：
 * - 卡片提供编辑（铅笔）/ 源码按钮；点击编辑打开居中覆盖的文件编辑弹窗（文件名 + 文件地址）
 * - 支持应用 / 取消 / 在文中编辑；配置 uploadFile 时显示本地上传按钮并回填名称与地址
 * - 非法地址校验阻止应用；源码按钮进入源码行编辑
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });

try {
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({
      mode: 'live',
      livePreview: true,
      titleBlock: false,
      abstractBlock: false,
      readonly: false,
      customCss: '',
    });
    el.setValue('> [!FILE] [示例文件.pdf](https://example.com/files/a.pdf)\n\n结尾段落', false);
    await new Promise((res) => setTimeout(res, 260));
  });

  const opened = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const card = sr.querySelector('.ink-file-card');
    card.scrollIntoView({ block: 'center' });
    await new Promise((res) => setTimeout(res, 100));
    const br = card.getBoundingClientRect();
    card.querySelector('.ink-file-edit')?.click();
    await new Promise((res) => setTimeout(res, 200));
    const pop = sr.querySelector('.ink-file-popover');
    const pr = pop?.getBoundingClientRect();
    return {
      cardButtons: [...card.querySelectorAll('.ink-file-actions .ink-file-btn')].map((b) => b.className),
      open: !!pop,
      role: pop?.getAttribute('role'),
      aria: pop?.getAttribute('aria-label'),
      title: pop?.querySelector('.ink-file-popover-title-input')?.value || '',
      url: pop?.querySelector('.ink-file-popover-url-input')?.value || '',
      uploadHidden: !pop?.querySelector('.ink-file-popover-upload-btn'),
      centered: !!pr && Math.abs(pr.left + pr.width / 2 - (br.left + br.width / 2)) < 12,
    };
  });
  r.check(
    '文件卡片有编辑/源码按钮，点击编辑打开居中文件编辑弹窗',
    opened.cardButtons.some((c) => c.includes('ink-file-edit')) &&
      opened.cardButtons.some((c) => c.includes('ink-file-source')) &&
      opened.open &&
      opened.role === 'dialog' &&
      opened.aria === '编辑文件' &&
      opened.title === '示例文件.pdf' &&
      opened.url === 'https://example.com/files/a.pdf' &&
      opened.uploadHidden &&
      opened.centered,
    opened,
  );

  const applied = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const pop = sr.querySelector('.ink-file-popover');
    const title = pop.querySelector('.ink-file-popover-title-input');
    const url = pop.querySelector('.ink-file-popover-url-input');
    title.value = '新文件名.pdf';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    url.value = 'https://example.com/files/b.pdf';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    pop.querySelector('.ink-file-popover-apply')?.click();
    await new Promise((res) => setTimeout(res, 120));
    const card = sr.querySelector('.ink-file-card');
    return {
      value: el.getValue(),
      closed: !sr.querySelector('.ink-file-popover'),
      cardName: card?.dataset.fileName,
      cardUrl: card?.dataset.fileUrl,
    };
  });
  r.check(
    '文件编辑弹窗应用后更新文件名与地址并重渲染文件卡片',
    applied.value.startsWith('> [!FILE] [新文件名.pdf](https://example.com/files/b.pdf)') &&
      applied.closed &&
      applied.cardName === '新文件名.pdf' &&
      applied.cardUrl === 'https://example.com/files/b.pdf',
    applied,
  );

  const invalid = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    sr.querySelector('.ink-file-card .ink-file-edit')?.click();
    await new Promise((res) => setTimeout(res, 160));
    const pop = sr.querySelector('.ink-file-popover');
    const url = pop.querySelector('.ink-file-popover-url-input');
    url.value = 'javascript:alert(1)';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    const errorText = pop.querySelector('.ink-file-popover-status')?.textContent || '';
    const errorClass = pop.querySelector('.ink-file-popover-status')?.classList.contains('is-error');
    pop.querySelector('.ink-file-popover-apply')?.click();
    await new Promise((res) => setTimeout(res, 100));
    const unchanged = el.getValue().startsWith('> [!FILE] [新文件名.pdf](https://example.com/files/b.pdf)');
    pop.querySelector('.ink-file-popover-cancel')?.click();
    await new Promise((res) => setTimeout(res, 80));
    return { errorText, errorClass, unchanged, closed: !sr.querySelector('.ink-file-popover') };
  });
  r.check(
    '文件地址非法时提示错误并阻止应用，取消关闭弹窗',
    invalid.errorClass && invalid.errorText.includes('文件地址无效') && invalid.unchanged && invalid.closed,
    invalid,
  );

  const sourceMode = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    sr.querySelector('.ink-file-card .ink-file-source')?.click();
    await new Promise((res) => setTimeout(res, 140));
    const activeLine = sr.querySelector('.cm-line.ink-file-line.is-active');
    return {
      cardGone: !sr.querySelector('.ink-file-card'),
      hasActiveLine: !!activeLine,
      text: activeLine?.textContent || '',
      cursorAtEnd: el.cmView.state.selection.main.head === el.cmView.state.doc.line(1).to,
    };
  });
  r.check(
    '点击源码按钮进入文件块源码行编辑',
    sourceMode.cardGone && sourceMode.hasActiveLine && sourceMode.text.includes('[!FILE]') && sourceMode.cursorAtEnd,
    sourceMode,
  );

  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({
      uploadFile: async (file, _api, ctx) => {
        ctx?.onProgress?.(50);
        return `https://cdn.example.com/files/${encodeURIComponent(file.name)}`;
      },
    });
    el.setValue('> [!FILE] 无地址文件.pdf\n\n结尾', false);
    await new Promise((res) => setTimeout(res, 220));
  });

  const upload = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    sr.querySelector('.ink-file-card .ink-file-edit')?.click();
    await new Promise((res) => setTimeout(res, 160));
    const pop = sr.querySelector('.ink-file-popover');
    const uploadBtn = pop.querySelector('.ink-file-popover-upload-btn');
    const input = pop.querySelector('.ink-file-popover-file-input');
    const dt = new DataTransfer();
    dt.items.add(new File(['pdf'], '上传文件.pdf', { type: 'application/pdf' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((res) => setTimeout(res, 180));
    const status = pop.querySelector('.ink-file-popover-status')?.textContent || '';
    const filledUrl = pop.querySelector('.ink-file-popover-url-input')?.value || '';
    const filledTitle = pop.querySelector('.ink-file-popover-title-input')?.value || '';
    pop.querySelector('.ink-file-popover-apply')?.click();
    await new Promise((res) => setTimeout(res, 120));
    return { uploadVisible: !!uploadBtn, status, filledUrl, filledTitle, value: el.getValue() };
  });
  r.check(
    '配置 uploadFile 时显示从本地上传按钮，上传完成回填文件地址/文件名并可应用',
    upload.uploadVisible &&
      upload.status.includes('上传完成') &&
      upload.filledUrl === 'https://cdn.example.com/files/%E4%B8%8A%E4%BC%A0%E6%96%87%E4%BB%B6.pdf' &&
      upload.filledTitle === '无地址文件.pdf' &&
      upload.value.includes('[无地址文件.pdf](https://cdn.example.com/files/%E4%B8%8A%E4%BC%A0%E6%96%87%E4%BB%B6.pdf)'),
    upload,
  );

  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
