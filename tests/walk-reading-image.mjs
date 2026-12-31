import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 阅读模式图片 / 嵌入卡片样式回归：
 * - 嵌入图片卡片宽度不超过正文内容宽度（不再相对阅读区宽度撑到 1076px 等超宽尺寸）；
 * - 小图按原始尺寸居中显示，不被 flex 列拉伸放大；大图等比缩小并受 max-height 约束；
 * - 嵌入笔记卡片与正文同宽；Markdown 直接图片居中不放大；圆角统一 6px。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1440, height: 900 } });
const svgSmall = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="220"><rect width="480" height="220" fill="#eef4ff"/></svg>');
const svgLarge = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="800"><rect width="1600" height="800" fill="#dbeafe"/></svg>');
const DOC = `# 图片样式\n\n![[small.png]]\n\n![[large.png]]\n\n![[note]]\n\n![直接图片](direct.svg)\n\n正文段落。`;

try {
  await page.evaluate(async ({ doc, small, large }) => {
    const el = document.querySelector('ink-mark');
    el.configure({
      mode: 'reading',
      titleBlock: false,
      abstractBlock: false,
      customCss: '',
      resolveEmbed: (target) => {
        if (target === 'small.png') return { title: '小图.png', url: small };
        if (target === 'large.png') return { title: '大图.png', url: large };
        return { title: '另一篇笔记' };
      },
      resolveLink: (target) => (target === 'direct.svg' ? small : null),
    });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 950));
  }, { doc: DOC, small: svgSmall, large: svgLarge });

  const info = await page.evaluate(() => {
    const host = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-reading-host');
    const rc = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, radius: cs.borderTopLeftRadius };
    };
    const para = [...host.querySelectorAll('p')].find((p) => p.textContent.includes('正文段落'));
    const embeds = [...host.querySelectorAll('.ink-embed-image')];
    const [small, large] = embeds;
    const smallImg = small?.querySelector('img');
    const largeImg = large?.querySelector('img');
    const note = host.querySelector('.ink-embed-note');
    const direct = host.querySelector('img.ink-image');
    return {
      para: rc(para),
      small: rc(small),
      smallImg: { ...rc(smallImg), nw: smallImg?.naturalWidth || 0, nh: smallImg?.naturalHeight || 0 },
      large: rc(large),
      largeImg: { ...rc(largeImg), nw: largeImg?.naturalWidth || 0, nh: largeImg?.naturalHeight || 0 },
      note: rc(note),
      direct: rc(direct),
      hostX: host.getBoundingClientRect().x,
      hostW: host.getBoundingClientRect().width,
    };
  });
  const contentW = info.para?.w || 0;
  const contentCenter = info.para ? info.para.x + info.para.w / 2 : 0;
  r.check(
    '嵌入图片卡片与正文内容同宽（不超过 820px 内容宽度），不再撑满阅读区',
    info.small &&
      info.large &&
      info.small.w <= contentW + 1 &&
      info.large.w <= contentW + 1 &&
      Math.abs(info.small.w - contentW) <= 2 &&
      Math.abs(info.large.w - contentW) <= 2 &&
      info.note &&
      Math.abs(info.note.w - contentW) <= 2,
    { contentW, small: info.small, large: info.large, note: info.note },
  );
  r.check(
    '小图保持原始 480×220 居中显示，不被拉伸放大；圆角 6px',
    info.smallImg &&
      Math.abs(info.smallImg.w - 480) <= 1 &&
      Math.abs(info.smallImg.h - 220) <= 1 &&
      Math.abs(info.smallImg.x + info.smallImg.w / 2 - contentCenter) <= 2 &&
      info.smallImg.radius === '6px' &&
      info.small.radius === '6px',
    info.smallImg,
  );
  r.check(
    '大图按比例缩小（宽度受卡片约束、高度 ≤ 460px）且不溢出；直接 Markdown 图片居中不放大',
    info.largeImg &&
      info.largeImg.w <= contentW - 20 &&
      info.largeImg.h <= 460 + 1 &&
      Math.abs(info.largeImg.w / info.largeImg.h - info.largeImg.nw / info.largeImg.nh) < 0.03 &&
      info.largeImg.radius === '6px' &&
      info.direct &&
      Math.abs(info.direct.w - 480) <= 1 &&
      Math.abs(info.direct.x + info.direct.w / 2 - contentCenter) <= 2 &&
      info.direct.radius === '6px',
    { largeImg: info.largeImg, direct: info.direct },
  );
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
