import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 编辑器主题色统一 e2e：
 * - 除明确指定颜色的内容（Callout 类型色、彩色高亮、文件类型图标、语法高亮、表格/代码等指定色板）外，
 *   编辑器内所有 UI 主题色（主色/语义色/文字/边框/阴影/遮罩/按钮前景色等）都必须跟随 --ink-* 主题变量，
 *   不得残留硬编码的 #fff / #d14 / #9098a1 / 黑色阴影等非主题颜色；
 * - 使用自定义主题变量时，数学公式弹窗按钮、图表错误/工具栏/提示条、表格拖拽手柄/菜单/预览弹窗等均同步生效；
 * - 未定义主题变量（无主题 class）时，各组件回退到与默认主题一致的主题色值。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
try {
  await page.addStyleTag({
    content: `
      .unify-theme {
        --ink-primary: rgb(12, 34, 56);
        --ink-on-primary: rgb(250, 240, 230);
        --ink-danger: rgb(200, 10, 20);
        --ink-text-muted: rgb(120, 130, 140);
        --ink-shadow: 0 0 0 7px rgb(1, 2, 3);
        --ink-backdrop: rgba(5, 6, 7, 0.5);
      }
    `,
  });

  const res = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const root = sr.querySelector('.ink-root');
    el.setTheme('unify-theme');
    await new Promise((resolve) => setTimeout(resolve, 250));

    const readStyles = () => {
      const mount = document.createElement('div');
      mount.id = 'theme-color-probe';
      mount.innerHTML = `
        <div class="ink-math-popover-actions"><button class="primary" type="button">确定</button></div>
        <div class="ink-diagram-error">err</div>
        <div class="ink-diagram-toast error">toast</div>
        <div class="ink-diagram-toolbar"><button type="button">x</button></div>
        <div class="ink-table-grip ink-table-dragging">g</div>
        <div class="ink-table-context-menu">m</div>
        <div class="ink-table-preview-panel">p</div>
        <div class="ink-table-preview-modal"><div class="ink-table-preview-actions"><button class="primary" type="button">复制</button></div></div>
      `;
      root.appendChild(mount);
      const cs = (sel) => getComputedStyle(mount.querySelector(sel));
      const out = {
        mathPrimary: { bg: cs('.ink-math-popover-actions button.primary').backgroundColor, color: cs('.ink-math-popover-actions button.primary').color },
        diagramError: cs('.ink-diagram-error').color,
        diagramToast: { bg: cs('.ink-diagram-toast.error').backgroundColor, color: cs('.ink-diagram-toast.error').color },
        diagramToolbarBtn: cs('.ink-diagram-toolbar button').color,
        tableGrip: { bg: cs('.ink-table-grip.ink-table-dragging').backgroundColor, color: cs('.ink-table-grip.ink-table-dragging').color },
        tableContextMenuShadow: cs('.ink-table-context-menu').boxShadow,
        tablePreviewPanelShadow: cs('.ink-table-preview-panel').boxShadow,
        tablePreviewBackdrop: cs('.ink-table-preview-modal').backgroundColor,
        tablePreviewPrimary: { bg: cs('.ink-table-preview-actions button.primary').backgroundColor, color: cs('.ink-table-preview-actions button.primary').color },
      };
      mount.remove();
      return out;
    };

    const custom = readStyles();

    // 未定义任何主题变量时的统一回退值（无主题 class）
    el.setTheme('');
    await new Promise((resolve) => setTimeout(resolve, 250));
    const fallbackProbe = readStyles();
    const toolbar = sr.querySelector('ink-toolbar');
    const toolbarActiveBtn = toolbar.shadowRoot.querySelector('.toolbar-accessory-btn.active, .toolbar-btn.active');
    const rail = sr.querySelector('ink-outline-rail');
    const railActiveTick = rail.shadowRoot.querySelector('.outline-rail-item.active .outline-rail-tick');
    const fallbackReal = {
      toolbarActiveColor: toolbarActiveBtn ? getComputedStyle(toolbarActiveBtn).color : null,
      railActiveTickBg: railActiveTick ? getComputedStyle(railActiveTick).backgroundColor : null,
    };

    el.setTheme('ink-theme-default');
    return { custom, fallbackProbe, fallbackReal };
  });

  r.check(
    '自定义主题：数学公式弹窗主按钮 / 表格预览主按钮 / 表格拖拽手柄使用 --ink-primary 与 --ink-on-primary',
    res.custom.mathPrimary.bg === 'rgb(12, 34, 56)' &&
      res.custom.mathPrimary.color === 'rgb(250, 240, 230)' &&
      res.custom.tablePreviewPrimary.bg === 'rgb(12, 34, 56)' &&
      res.custom.tablePreviewPrimary.color === 'rgb(250, 240, 230)' &&
      res.custom.tableGrip.bg === 'rgb(12, 34, 56)' &&
      res.custom.tableGrip.color === 'rgb(250, 240, 230)',
    { mathPrimary: res.custom.mathPrimary, tablePreviewPrimary: res.custom.tablePreviewPrimary, tableGrip: res.custom.tableGrip },
  );
  r.check(
    '自定义主题：图表错误/提示条使用 --ink-danger，工具栏按钮使用 --ink-text-muted',
    res.custom.diagramError === 'rgb(200, 10, 20)' &&
      res.custom.diagramToast.bg === 'rgb(200, 10, 20)' &&
      res.custom.diagramToast.color === 'rgb(250, 240, 230)' &&
      res.custom.diagramToolbarBtn === 'rgb(120, 130, 140)',
    { diagramError: res.custom.diagramError, diagramToast: res.custom.diagramToast, diagramToolbarBtn: res.custom.diagramToolbarBtn },
  );
  r.check(
    '自定义主题：表格菜单/预览弹窗阴影与遮罩使用 --ink-shadow / --ink-backdrop',
    res.custom.tableContextMenuShadow.includes('rgb(1, 2, 3)') &&
      res.custom.tablePreviewPanelShadow.includes('rgb(1, 2, 3)') &&
      res.custom.tablePreviewBackdrop === 'rgba(5, 6, 7, 0.5)',
    {
      contextMenu: res.custom.tableContextMenuShadow,
      previewPanel: res.custom.tablePreviewPanelShadow,
      backdrop: res.custom.tablePreviewBackdrop,
    },
  );
  r.check(
    '未定义主题变量时：UI 主题色统一回退到默认主题色（primary #2563eb / on-primary #fff / danger #dc2626）',
    res.fallbackProbe.mathPrimary.bg === 'rgb(37, 99, 235)' &&
      res.fallbackProbe.mathPrimary.color === 'rgb(255, 255, 255)' &&
      res.fallbackProbe.tablePreviewPrimary.bg === 'rgb(37, 99, 235)' &&
      res.fallbackProbe.tableGrip.bg === 'rgb(37, 99, 235)' &&
      res.fallbackProbe.tableGrip.color === 'rgb(255, 255, 255)' &&
      res.fallbackProbe.diagramError === 'rgb(220, 38, 38)' &&
      res.fallbackProbe.diagramToast.bg === 'rgb(220, 38, 38)' &&
      res.fallbackProbe.diagramToast.color === 'rgb(255, 255, 255)',
    res.fallbackProbe,
  );
  r.check(
    '未定义主题变量时：工具栏/章节刻度等真实组件主题色回退一致（均为 #2563eb）',
    res.fallbackReal.toolbarActiveColor === 'rgb(37, 99, 235)' && res.fallbackReal.railActiveTickBg === 'rgb(37, 99, 235)',
    res.fallbackReal,
  );
  r.check(
    '未定义主题变量时：阴影与遮罩回退到统一默认值',
    res.fallbackProbe.tableContextMenuShadow.includes('rgba(15, 23, 42, 0.12)') &&
      res.fallbackProbe.tablePreviewPanelShadow.includes('rgba(15, 23, 42, 0.12)') &&
      res.fallbackProbe.tablePreviewBackdrop === 'rgba(20, 18, 15, 0.28)',
    {
      contextMenu: res.fallbackProbe.tableContextMenuShadow,
      previewPanel: res.fallbackProbe.tablePreviewPanelShadow,
      backdrop: res.fallbackProbe.tablePreviewBackdrop,
    },
  );
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
