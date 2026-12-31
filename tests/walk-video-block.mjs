import { createSession, makeReporter } from './qa-lib.mjs';

/**
 * 视频块 e2e：
 * - `@video[标题](地址)`（唯一视频块语法）在实时预览渲染为 `<ink-video-player>` 轻量主题播放器；旧 `> [!VIDEO]` 引用语法不再兼容；
 * - 右上角与公式块一致：源码按钮进入源码编辑、编辑按钮打开弹窗编辑标题与地址（校验/取消/在文中编辑）；
 * - 光标位于视频行时显示源码，移出后恢复视频；点击标题也打开编辑弹窗；
 * - 点击视频主体不触发源码展开（原生控件可用）；
 * - 旧 `> [!VIDEO]` 引用语法按普通引用内容显示，不生成视频块；
 * - 空地址显示占位；命令 para.video payload 写入视频块；工具栏按钮与本地视频选择器存在；
 * - 阅读模式渲染 figure/ink-video-block，拒绝 javascript: 地址，保留 data:video。
 */
const r = makeReporter();
const { browser, page, errors } = await createSession({ viewport: { width: 1280, height: 900 } });
const wait = (ms) => page.waitForTimeout(ms);
const URL1 = 'data:video/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAUcEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEkTbuMU6uEHFO7a1OsggUG7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDBXQYxMYXZmNjEuNy4xMDBEiYhAj0AAAAAAABZUrmvJrgEAAAAAAABA14EBc8WIswrfDEBqATicgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QE95DV4JGwggFAuoG0moECVbCEVbmBARJUw2f7c3OfY8CAZ8iZRaOHRU5DT0RFUkSHjExhdmY2MS43LjEwMHNz1mPAi2PFiLMK3wxAagE4Z8ihRaOHRU5DT0RFUkSHlExhdmM2MS4xOS4xMDEgbGlidnB4Z8ihRaOIRFVSQVRJT05Eh5MwMDowMDowMS4wMDAwMDAwMDAAH0O2dUNc54EAo0ClgQAAgNAPAJ0BKkABtAACRwiFhYiZhIgMggLsugP4AgaTkKXgohOKWlQnFAJ8AdUXlrzhpNc5w0muc4aTXOcNJrnOGk1znDSa5zhpNc5w0muc4aTXOcNJrnOGk1znDSa5zhpNc5w0muc4aTXOcNJrnOGk1znDSa5zhpNc5w0muc4aTXOcNJrnOGk1wwD+7kMf/1wH5wH5wH8y3/8guWF1xdKUx2AAo92BAFMA0QgADBGcABgAGG/0DAABWaq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWAP7Lt/ImJHpJEA0ZjkWOPQCj4oEApwDxCAAMEWgAGAAYn/QMAAQUBAWACr8BAWACsAFgArABYAKwAWACsAFgArABYAKwAWACsAFgArABYAKwAWACsAFgArABYAKwAWACoP7UmXtxmQ4ZFY+8ocixx6Sndtw0o9+BAPoA0QgADBE4ABgAGG/0DAABWaq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWqq1VWAP7aJv4mZzCJzE3DyoD8PD8N0KO+gQFNABEFAAwRCAAYB0/4GjPzDRn5hoaAAxSpVSqlVKqVUqpVSqlVKqVUqpVSqjD+34A/q7UOjSCfXeXXRQCjqIEBoQBRAgAMEOQAGAAYb/QMC/oL+gPxBXj+4cN/521XuCpf6+D7KJCjqYEB9ADxAQAMELAAGAAYb/QMAAPxBXj+54v//G8ft3/bvt5/oUkaRbUAo6qBAkcA8QEADBCEABgAGG/0DAAD8QV4/uuOX/56Z/4//4/8zP/cfAeqvECjs4ECmwBxAgAMEGAAGAdICBpn8w0AC9ApKyQg/u5DH/9cB+cB+cB/Mt//ILlhdcXSlMdgAKOsgQLuAPEBAAwQRAAYABhv9AwAA/EFeP7vmsf/cHHsHHsHH71v/5sCua59zQCjr4EDQQDxAQAMEDAAGAAYb/QMAAPxBXj+8Por/8Ka+FNfCmv+FNf/TSPGkeNI+U0Ao7aBA5UAUQIADBAgABgIANJRHt0kAPwCkrJC/vXmf/+p0+p0+p0/+p0//t2frs/XZ/1d5briT4AcU7trkbuPs4EAt4r3gQHxggGk8IED';
const DOC = `# 视频标题\n\n@video[演示视频](${URL1})\n\n正文段落`;

try {
  // 1) 实时预览视频块渲染
  await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'live', livePreview: true, titleBlock: false, abstractBlock: false, customCss: '', readonly: false });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const view = el.cmView;
    const last = view.state.doc.line(view.state.doc.lines);
    view.dispatch({ selection: { anchor: last.to } });
    await new Promise((resolve) => setTimeout(resolve, 300));
  }, DOC);
  const live = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const block = sr.querySelector('.ink-video-block');
    const player = block?.querySelector('ink-video-player');
    const video = player?.querySelector('video.ink-video-player');
    const edit = sr.querySelector('.ink-video-edit-toggle');
    const source = sr.querySelector('.ink-video-source-toggle');
    const line = sr.querySelector('.cm-line.ink-video-line');
    const root = player?.shadowRoot;
    return {
      hasBlock: !!block,
      hasLine: !!line,
      radius: (() => {
        const frame = sr.querySelector('.ink-video-frame');
        return {
          block: block ? getComputedStyle(block).borderTopLeftRadius : '',
          frame: frame ? getComputedStyle(frame).borderTopLeftRadius : '',
        };
      })(),
      cornerBg: (() => {
        const frame = sr.querySelector('.ink-video-frame');
        const stage = player?.shadowRoot?.querySelector('.stage');
        return {
          card: getComputedStyle(block).backgroundColor,
          frame: frame ? getComputedStyle(frame).backgroundColor : '',
          player: player ? getComputedStyle(player).backgroundColor : '',
          stage: stage ? getComputedStyle(stage).backgroundColor : '',
        };
      })(),
      active: !!sr.querySelector('.cm-line.ink-video-line.is-active'),
      playerDefined: !!customElements.get('ink-video-player'),
      hasPlayer: !!player,
      tag: video?.tagName || '',
      controlsAttr: video?.hasAttribute('controls') === true,
      playsInline: video?.hasAttribute('playsinline') === true,
      preload: video?.getAttribute('preload'),
      src: video?.getAttribute('src'),
      dataUrl: block?.dataset.videoUrl || '',
      hasEdit: !!edit,
      editLabel: edit?.getAttribute('aria-label') || '',
      sourceLabel: source?.getAttribute('aria-label') || '',
      hasActionsGroup: !!sr.querySelector('.ink-video-actions'),
      btnStyle: (() => {
        const cs = (el) => getComputedStyle(el);
        const ecs = cs(edit);
        const scs = cs(source);
        const esvg = edit.querySelector('svg');
        return {
          eOpacity: ecs.opacity,
          sOpacity: scs.opacity,
          ePointer: ecs.pointerEvents,
          w: ecs.width,
          h: ecs.height,
          r: ecs.borderTopLeftRadius,
          borderW: ecs.borderTopWidth,
          borderStyle: ecs.borderTopStyle,
          bg: ecs.backgroundColor,
          color: ecs.color,
          shadow: ecs.boxShadow,
          sw: scs.width,
          sh: scs.height,
          sr: scs.borderTopLeftRadius,
          sBg: scs.backgroundColor,
          sColor: scs.color,
          iconW: esvg?.getAttribute('width') || '',
          iconH: esvg?.getAttribute('height') || '',
          iconStroke: esvg?.getAttribute('stroke-width') || '',
        };
      })(),
      hasCaption: !!sr.querySelector('.ink-video-caption'),
      flush: (() => {
        const b = block?.getBoundingClientRect();
        const f = sr.querySelector('.ink-video-frame')?.getBoundingClientRect();
        return !!b && !!f && Math.abs(b.left - f.left) <= 1 && Math.abs(b.right - f.right) <= 1 && Math.abs(b.top - f.top) <= 1 && Math.abs(b.bottom - f.bottom) <= 1;
      })(),
      blockRole: block?.getAttribute('role'),
      hasShadowControls: !!root?.querySelector('.controls'),
      bigPlay: root?.querySelector('.big-play')?.getAttribute('aria-label') || '',
      playLabel: root?.querySelector('.play')?.getAttribute('aria-label') || '',
      seekLabel: root?.querySelector('.seek')?.getAttribute('aria-label') || '',
      muteLabel: root?.querySelector('.mute')?.getAttribute('aria-label') || '',
      rateLabel: root?.querySelector('.rate')?.getAttribute('aria-label') || '',
      fsLabel: root?.querySelector('.fullscreen')?.getAttribute('aria-label') || '',
      hasPip: root?.querySelector('.pip')?.hasAttribute('hidden') === false,
      timeText: root?.querySelector('.time')?.textContent || '',
      aspect: (() => {
        const frame = sr.querySelector('.ink-video-frame')?.getBoundingClientRect();
        const playerRect = player?.getBoundingClientRect();
        return {
          frameRatio: frame ? Math.round((frame.width / frame.height) * 1000) / 1000 : 0,
          playerRatio: playerRect ? Math.round((playerRect.width / playerRect.height) * 1000) / 1000 : 0,
          frameAspectCss: sr.querySelector('.ink-video-frame') ? getComputedStyle(sr.querySelector('.ink-video-frame')).aspectRatio : '',
        };
      })(),
    };
  });
  r.check(
    '实时预览渲染轻量主题播放器：<ink-video-player> 接管原生 video，提供自定义主题控制条',
    live.hasBlock &&
      live.hasLine &&
      !live.active &&
      live.playerDefined &&
      live.hasPlayer &&
      live.tag === 'VIDEO' &&
      !live.controlsAttr &&
      live.playsInline &&
      live.preload === 'metadata' &&
      live.src === URL1 &&
      live.dataUrl === URL1 &&
      live.hasEdit &&
      live.editLabel === '编辑视频' &&
      live.sourceLabel === '源码' &&
      !live.hasActionsGroup &&
      live.btnStyle.eOpacity === '0' &&
      live.btnStyle.sOpacity === '0' &&
      live.btnStyle.ePointer === 'none' &&
      live.btnStyle.w === '22px' &&
      live.btnStyle.h === '22px' &&
      live.btnStyle.r === '5px' &&
      live.btnStyle.borderW === '1px' &&
      live.btnStyle.borderStyle === 'solid' &&
      live.btnStyle.bg === 'rgb(255, 255, 255)' &&
      live.btnStyle.color === 'rgb(139, 148, 158)' &&
      live.btnStyle.shadow === 'none' &&
      live.btnStyle.sw === '22px' &&
      live.btnStyle.sh === '22px' &&
      live.btnStyle.sr === '5px' &&
      live.btnStyle.sBg === 'rgb(255, 255, 255)' &&
      live.btnStyle.sColor === 'rgb(139, 148, 158)' &&
      live.btnStyle.iconW === '14' &&
      live.btnStyle.iconH === '14' &&
      live.btnStyle.iconStroke === '1.8' &&
      !live.hasCaption &&
      live.flush &&
      live.blockRole === 'group' &&
      live.hasShadowControls &&
      live.bigPlay === '播放' &&
      live.playLabel === '播放' &&
      live.seekLabel === '播放进度' &&
      live.muteLabel === '静音' &&
      live.rateLabel.includes('播放速度') &&
      live.fsLabel === '全屏' &&
      live.aspect.frameAspectCss === '16 / 9' &&
      Math.abs(live.aspect.frameRatio - 16 / 9) < 0.02 &&
      Math.abs(live.aspect.playerRatio - 16 / 9) < 0.02,
    live,
  );

  const interaction = await page.evaluate(async () => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const player = sr.querySelector('ink-video-player');
    const video = player.querySelector('video');
    const root = player.shadowRoot;
    const play = root.querySelector('.play');
    const seek = root.querySelector('.seek');
    const mute = root.querySelector('.mute');
    const rate = root.querySelector('.rate');
    play.click();
    await new Promise((r) => setTimeout(r, 420));
    const played = {
      playingClass: player.classList.contains('is-playing'),
      paused: video.paused,
      currentTime: video.currentTime,
      duration: video.duration,
      timeText: root.querySelector('.time').textContent,
      playLabelPlaying: play.getAttribute('aria-label'),
    };
    play.click();
    await new Promise((r) => setTimeout(r, 80));
    const pausedAfter = video.paused;
    mute.click();
    const muted = { muted: video.muted, classMuted: player.classList.contains('is-muted'), label: mute.getAttribute('aria-label') };
    mute.click();
    rate.click();
    await new Promise((r) => setTimeout(r, 80));
    const menu = root.querySelector('.rate-menu');
    const options = menu ? [...menu.querySelectorAll('.rate-option')] : [];
    const rateMenu = {
      exists: !!menu,
      role: menu?.getAttribute('role') || '',
      aria: menu?.getAttribute('aria-label') || '',
      labels: options.map((o) => o.querySelector('.rate-option-label')?.textContent || ''),
      checked: options.filter((o) => o.getAttribute('aria-checked') === 'true').map((o) => o.dataset.rate),
      expanded: rate.getAttribute('aria-expanded'),
      caret: !!rate.querySelector('.rate-caret'),
      menuAbove: (() => {
        if (!menu) return false;
        const mr = menu.getBoundingClientRect();
        const br = rate.getBoundingClientRect();
        return mr.bottom <= br.top + 1 && mr.left >= 0 && mr.right <= window.innerWidth;
      })(),
      nativeSelect: !!root.querySelector('select'),
      fixed: menu ? getComputedStyle(menu).position : '',
      radius: menu ? getComputedStyle(menu).borderTopLeftRadius : '',
      border: menu ? getComputedStyle(menu).borderTopWidth : '',
    };
    options.find((o) => o.dataset.rate === '1.25')?.click();
    await new Promise((r) => setTimeout(r, 60));
    const rateAfter = {
      rate: video.playbackRate,
      text: root.querySelector('.rate-value')?.textContent || '',
      menuClosed: !root.querySelector('.rate-menu'),
      expanded: rate.getAttribute('aria-expanded'),
      label: rate.getAttribute('aria-label'),
    };
    rate.focus();
    rate.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await new Promise((r) => setTimeout(r, 50));
    const kbMenu = root.querySelector('.rate-menu');
    const kbOpen = {
      exists: !!kbMenu,
      activeRate: root.activeElement?.dataset?.rate || '',
      activeTag: root.activeElement?.className || '',
    };
    root.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));
    const kbMoved = root.activeElement?.dataset?.rate || '';
    root.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));
    const kbClosed = {
      closed: !root.querySelector('.rate-menu'),
      focusRate: root.activeElement === rate,
      expanded: rate.getAttribute('aria-expanded'),
    };
    if (Number.isFinite(video.duration) && video.duration > 0) {
      seek.value = '500';
      seek.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const seeked = video.currentTime;
    const themeDoc = document.querySelector('ink-mark');
    themeDoc.configure({ customCss: '.ink-root { --ink-video-control-color: rgb(10, 20, 30); }' });
    await new Promise((r) => setTimeout(r, 120));
    const themedColor = getComputedStyle(root.querySelector('.controls')).color;
    themeDoc.configure({ customCss: '' });
    await new Promise((r) => setTimeout(r, 80));
    return { played, pausedAfter, muted, rateMenu, rateAfter, kbOpen, kbMoved, kbClosed, seeked, themedColor };
  });
  r.check(
    '轻量播放器交互可用：播放/暂停、进度拖拽、静音，且继承主题变量',
    interaction.played.playingClass &&
      !interaction.played.paused &&
      interaction.played.currentTime > 0 &&
      interaction.played.timeText.includes('0:0') &&
      interaction.played.playLabelPlaying === '暂停' &&
      interaction.pausedAfter === true &&
      interaction.muted.muted === true &&
      interaction.muted.classMuted === true &&
      interaction.muted.label === '取消静音' &&
      interaction.seeked > 0.2 &&
      interaction.themedColor === 'rgb(10, 20, 30)',
    interaction,
  );
  r.check(
    '倍速按钮打开自定义选择列表：0.5×~2× 选项、当前项勾选、浮层在按钮上方且无边框小圆角',
    interaction.rateMenu.exists &&
      interaction.rateMenu.role === 'menu' &&
      interaction.rateMenu.aria === '播放速度' &&
      interaction.rateMenu.labels.join(',') === '0.5×,0.75×,1×,1.25×,1.5×,2×' &&
      interaction.rateMenu.checked.join(',') === '1' &&
      interaction.rateMenu.expanded === 'true' &&
      interaction.rateMenu.caret &&
      interaction.rateMenu.menuAbove &&
      !interaction.rateMenu.nativeSelect &&
      interaction.rateMenu.fixed === 'fixed' &&
      interaction.rateMenu.radius === '6px' &&
      interaction.rateMenu.border === '0px',
    interaction.rateMenu,
  );
  r.check(
    '选择倍速列表项生效并关闭；键盘方向键导航、Esc 关闭并归还焦点',
    interaction.rateAfter.rate === 1.25 &&
      interaction.rateAfter.text === '1.25×' &&
      interaction.rateAfter.menuClosed &&
      interaction.rateAfter.expanded === 'false' &&
      interaction.rateAfter.label.includes('1.25×') &&
      interaction.kbOpen.exists &&
      interaction.kbOpen.activeRate === '1.25' &&
      interaction.kbOpen.activeTag.includes('rate-option') &&
      interaction.kbMoved === '1.5' &&
      interaction.kbClosed.closed &&
      interaction.kbClosed.focusRate &&
      interaction.kbClosed.expanded === 'false',
    { rateAfter: interaction.rateAfter, kbOpen: interaction.kbOpen, kbMoved: interaction.kbMoved, kbClosed: interaction.kbClosed },
  );

  // 2) 点击视频主体不展开源码
  const point = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const frame = sr.querySelector('.ink-video-frame').getBoundingClientRect();
    return { x: frame.left + frame.width * 0.2, y: frame.top + frame.height * 0.25 };
  });
  await page.mouse.click(point.x, point.y);
  await wait(220);
  const afterVideoClick = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const view = document.querySelector('ink-mark').cmView;
    return {
      active: !!sr.querySelector('.cm-line.ink-video-line.is-active'),
      hasBlock: !!sr.querySelector('.ink-video-block'),
      doc: view.state.doc.toString(),
      focusClass: sr.activeElement?.className || '',
    };
  });
  r.check(
    '点击视频主体保持视频块展示（不切换到源码，也不改动文档）',
    !afterVideoClick.active && afterVideoClick.hasBlock && afterVideoClick.doc === DOC,
    afterVideoClick,
  );

  // 2.1) 与公式块按钮一致：默认隐藏，鼠标悬浮视频块才显示（编辑左 / 源码右）
  await page.mouse.move(4, 4);
  await wait(180);
  const hiddenButtons = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const edit = sr.querySelector('.ink-video-edit-toggle');
    const source = sr.querySelector('.ink-video-source-toggle');
    return {
      editOpacity: getComputedStyle(edit).opacity,
      sourceOpacity: getComputedStyle(source).opacity,
      editPointer: getComputedStyle(edit).pointerEvents,
      sourcePointer: getComputedStyle(source).pointerEvents,
    };
  });
  r.check(
    '视频块右上角按钮默认隐藏（与公式块一致，鼠标悬浮才展示）',
    hiddenButtons.editOpacity === '0' &&
      hiddenButtons.sourceOpacity === '0' &&
      hiddenButtons.editPointer === 'none' &&
      hiddenButtons.sourcePointer === 'none',
    hiddenButtons,
  );

  const hoverPoint = await page.evaluate(() => {
    const r = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-video-frame').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(hoverPoint.x, hoverPoint.y);
  await wait(180);
  const hoverButtons = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const edit = sr.querySelector('.ink-video-edit-toggle');
    const source = sr.querySelector('.ink-video-source-toggle');
    const e = edit.getBoundingClientRect();
    const s = source.getBoundingClientRect();
    const cs = (el) => getComputedStyle(el);
    return {
      editOpacity: cs(edit).opacity,
      sourceOpacity: cs(source).opacity,
      editPointer: cs(edit).pointerEvents,
      sourcePointer: cs(source).pointerEvents,
      editLeftOfSource: e.left < s.left,
      topAligned: Math.abs(e.top - s.top) <= 1,
      rightGap: Math.round(source.parentElement.getBoundingClientRect().right - s.right) || 0,
      topGap: Math.round(s.top - source.parentElement.getBoundingClientRect().top) || 0,
    };
  });
  r.check(
    '悬浮视频块时显示公式块同款两个小按钮（编辑在左、源码在右，22px 白底小方块）',
    hoverButtons.editOpacity === '1' &&
      hoverButtons.sourceOpacity === '1' &&
      hoverButtons.editPointer === 'auto' &&
      hoverButtons.sourcePointer === 'auto' &&
      hoverButtons.editLeftOfSource &&
      hoverButtons.topAligned,
    hoverButtons,
  );

  const formulaStyleMatch = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.configure({
      customCss:
        '.ink-root { --ink-bg: rgb(1, 2, 3); --ink-border: rgb(4, 5, 6); --ink-border-strong: rgb(7, 8, 9); --ink-radius-xs: 7px; --ink-text-muted: rgb(10, 11, 12); --ink-text: rgb(13, 14, 15); }',
    });
    await new Promise((r) => setTimeout(r, 150));
    const sr = el.shadowRoot;
    const edit = sr.querySelector('.ink-video-edit-toggle');
    const source = sr.querySelector('.ink-video-source-toggle');
    const cs = (node) => getComputedStyle(node);
    const ecs = cs(edit);
    const scs = cs(source);
    const res = {
      edit: {
        w: ecs.width,
        h: ecs.height,
        r: ecs.borderTopLeftRadius,
        borderW: ecs.borderTopWidth,
        borderColor: ecs.borderTopColor,
        bg: ecs.backgroundColor,
        color: ecs.color,
      },
      source: {
        w: scs.width,
        h: scs.height,
        r: scs.borderTopLeftRadius,
        borderW: scs.borderTopWidth,
        borderColor: scs.borderTopColor,
        bg: scs.backgroundColor,
        color: scs.color,
      },
    };
    el.configure({ customCss: '' });
    await new Promise((r) => setTimeout(r, 100));
    return res;
  });
  r.check(
    '视频块按钮完全复用公式块按钮样式令牌（--ink-bg/border/radius-xs/text-muted，22px / 1px 边框 / 5px 圆角）',
    formulaStyleMatch.edit.w === '22px' &&
      formulaStyleMatch.edit.h === '22px' &&
      formulaStyleMatch.edit.r === '7px' &&
      formulaStyleMatch.edit.borderW === '1px' &&
      formulaStyleMatch.edit.borderColor === 'rgb(4, 5, 6)' &&
      formulaStyleMatch.edit.bg === 'rgb(1, 2, 3)' &&
      formulaStyleMatch.edit.color === 'rgb(10, 11, 12)' &&
      formulaStyleMatch.source.w === '22px' &&
      formulaStyleMatch.source.h === '22px' &&
      formulaStyleMatch.source.r === '7px' &&
      formulaStyleMatch.source.borderW === '1px' &&
      formulaStyleMatch.source.borderColor === 'rgb(4, 5, 6)' &&
      formulaStyleMatch.source.bg === 'rgb(1, 2, 3)' &&
      formulaStyleMatch.source.color === 'rgb(10, 11, 12)',
    formulaStyleMatch,
  );

  // 3) 点击右上角「源码」按钮进入源码编辑
  await page.evaluate(() => {
    document.querySelector('ink-mark').shadowRoot.querySelector('.ink-video-source-toggle')?.click();
  });
  await wait(260);
  const editing = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const view = document.querySelector('ink-mark').cmView;
    return {
      active: !!sr.querySelector('.cm-line.ink-video-line.is-active'),
      hasBlock: !!sr.querySelector('.ink-video-block'),
      focusClass: sr.activeElement?.className || '',
      doc: view.state.doc.toString(),
      selected: view.state.selection.main.head === view.state.doc.line(3).to,
    };
  });
  r.check(
    '点击右上角「源码」按钮：光标落到视频块行尾并显示源码',
    editing.active && !editing.hasBlock && editing.focusClass.includes('cm-content') && editing.doc === DOC && editing.selected,
    editing,
  );

  // 4) 光标移出后恢复视频块
  await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
  });
  await wait(300);
  const restored = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    return {
      active: !!sr.querySelector('.cm-line.ink-video-line.is-active'),
      hasBlock: !!sr.querySelector('.ink-video-block'),
      src: sr.querySelector('video.ink-video-player')?.getAttribute('src'),
    };
  });
  r.check(
    '光标移出视频块后恢复 video 渲染',
    !restored.active && restored.hasBlock && restored.src === URL1,
    restored,
  );

  // 4.1) 点击标题打开编辑弹窗，修改标题与应用写回 Markdown
  await page.evaluate(() => {
    document.querySelector('ink-mark').shadowRoot.querySelector('.ink-video-edit-toggle')?.click();
  });
  await wait(260);
  const popoverOpen = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const pop = sr.querySelector('.ink-video-popover');
    const block = sr.querySelector('.ink-video-block');
    const pr = pop?.getBoundingClientRect();
    const br = block?.getBoundingClientRect();
    return {
      open: !!pop,
      role: pop?.getAttribute('role') || '',
      aria: pop?.getAttribute('aria-label') || '',
      titleValue: pop?.querySelector('.ink-video-popover-title-input')?.value || '',
      urlValue: pop?.querySelector('.ink-video-popover-url-input')?.value || '',
      hasCancel: !!pop?.querySelector('.ink-video-popover-cancel'),
      hasApply: !!pop?.querySelector('.ink-video-popover-apply'),
      hasEditInDoc: !!pop?.querySelector('.ink-video-popover-doc'),
      activeSource: !!sr.querySelector('.cm-line.ink-video-line.is-active'),
      hasBlock: !!block,
      overBlock:
        !!pr &&
        !!br &&
        pr.left >= br.left - 1 &&
        pr.right <= br.right + 1 &&
        pr.top >= br.top - 1 &&
        pr.bottom <= br.bottom + 1 &&
        Math.abs(pr.left + pr.width / 2 - (br.left + br.width / 2)) <= 2 &&
        Math.abs(pr.top + pr.height / 2 - (br.top + br.height / 2)) <= 2,
      popRect: pr ? { x: Math.round(pr.x), y: Math.round(pr.y), w: Math.round(pr.width), h: Math.round(pr.height) } : null,
      blockRect: br ? { x: Math.round(br.x), y: Math.round(br.y), w: Math.round(br.width), h: Math.round(br.height) } : null,
    };
  });
  r.check(
    '点击编辑按钮打开视频编辑弹窗并直接居中覆盖在视频块上（标题/地址预填、取消/应用/在文中编辑按钮），不切换源码',
    popoverOpen.open &&
      popoverOpen.role === 'dialog' &&
      popoverOpen.aria === '编辑视频' &&
      popoverOpen.titleValue === '演示视频' &&
      popoverOpen.urlValue === URL1 &&
      popoverOpen.hasCancel &&
      popoverOpen.hasApply &&
      popoverOpen.hasEditInDoc &&
      !popoverOpen.activeSource &&
      popoverOpen.hasBlock &&
      popoverOpen.overBlock,
    popoverOpen,
  );

  await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const pop = sr.querySelector('.ink-video-popover');
    const title = pop.querySelector('.ink-video-popover-title-input');
    title.value = '更新后的标题';
    title.dispatchEvent(new Event('input', { bubbles: true }));
    pop.querySelector('.ink-video-popover-apply')?.click();
  });
  await wait(360);
  const applied = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    const block = sr.querySelector('.ink-video-block');
    return {
      doc: el.getValue(),
      popover: !!sr.querySelector('.ink-video-popover'),
      dataName: block?.dataset.videoName || '',
      ariaLabel: block?.getAttribute('aria-label') || '',
      hasCaption: !!sr.querySelector('.ink-video-caption'),
      hasBlock: !!sr.querySelector('.ink-video-block'),
    };
  });
  r.check(
    '编辑弹窗修改标题并应用：写回 Markdown，弹窗关闭，视频块标题元数据立即更新且不显示下方标题',
    applied.doc === `# 视频标题\n\n@video[更新后的标题](${URL1})\n\n正文段落` &&
      !applied.popover &&
      applied.dataName === '更新后的标题' &&
      applied.ariaLabel.includes('更新后的标题') &&
      !applied.hasCaption &&
      applied.hasBlock,
    applied,
  );

  // 4.2) 非法协议即时校验、阻止应用；取消关闭不改文档
  await page.evaluate(() => {
    document.querySelector('ink-mark').shadowRoot.querySelector('.ink-video-edit-toggle')?.click();
  });
  await wait(220);
  const beforeInvalid = await page.evaluate(() => document.querySelector('ink-mark').getValue());
  await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const pop = sr.querySelector('.ink-video-popover');
    const url = pop.querySelector('.ink-video-popover-url-input');
    url.value = 'javascript:alert(1)';
    url.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await wait(120);
  const invalidStatus = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const pop = sr.querySelector('.ink-video-popover');
    const status = pop.querySelector('.ink-video-popover-status');
    return { isError: status.classList.contains('is-error'), text: status.textContent || '', invalid: pop.querySelector('.ink-video-popover-url-input').value };
  });
  await page.evaluate(() => {
    document.querySelector('ink-mark').shadowRoot.querySelector('.ink-video-popover-apply')?.click();
  });
  await wait(160);
  const afterInvalidApply = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    return { doc: el.getValue(), popoverStillOpen: !!el.shadowRoot.querySelector('.ink-video-popover') };
  });
  await page.evaluate(() => {
    document.querySelector('ink-mark').shadowRoot.querySelector('.ink-video-popover-cancel')?.click();
  });
  await wait(160);
  const afterCancel = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    return { doc: el.getValue(), popover: !!el.shadowRoot.querySelector('.ink-video-popover') };
  });
  r.check(
    '编辑弹窗校验非法视频地址（javascript:）并阻止应用，取消关闭不改文档',
    invalidStatus.isError &&
      invalidStatus.text.includes('视频地址无效') &&
      afterInvalidApply.doc === beforeInvalid &&
      afterInvalidApply.popoverStillOpen &&
      afterCancel.doc === beforeInvalid &&
      !afterCancel.popover,
    { invalidStatus, afterInvalidApply, afterCancel },
  );

  // 4.3) 弹窗「在文中编辑」关闭并进入源码行
  await page.evaluate(() => {
    document.querySelector('ink-mark').shadowRoot.querySelector('.ink-video-edit-toggle')?.click();
  });
  await wait(220);
  await page.evaluate(() => {
    document.querySelector('ink-mark').shadowRoot.querySelector('.ink-video-popover-doc')?.click();
  });
  await wait(260);
  const editInDoc = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const view = document.querySelector('ink-mark').cmView;
    return {
      active: !!sr.querySelector('.cm-line.ink-video-line.is-active'),
      popover: !!sr.querySelector('.ink-video-popover'),
      hasBlock: !!sr.querySelector('.ink-video-block'),
      atLineEnd: view.state.selection.main.head === view.state.doc.line(3).to,
    };
  });
  r.check(
    '编辑弹窗「在文中编辑」：关闭弹窗并定位到源码行尾',
    editInDoc.active && !editInDoc.popover && !editInDoc.hasBlock && editInDoc.atLineEnd,
    editInDoc,
  );
  await page.evaluate(() => {
    const view = document.querySelector('ink-mark').cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
  });
  await wait(260);

  // 5) 旧 > [!VIDEO] 引用语法不再兼容：实时预览按普通引用内容显示，不生成视频块/播放器
  await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'live', livePreview: true });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 450));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((resolve) => setTimeout(resolve, 280));
  }, `> [!VIDEO] 演示视频 | ${URL1}\n\n下一段`);
  const legacy = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const sr = el.shadowRoot;
    return {
      hasBlock: !!sr.querySelector('.ink-video-block'),
      hasPlayer: !!sr.querySelector('ink-video-player'),
      hasCallout: !!sr.querySelector('.ink-callout-line'),
      text: sr.querySelector('.cm-content')?.textContent || '',
      value: el.getValue(),
    };
  });
  r.check(
    '旧 > [!VIDEO] 引用语法不再兼容：按普通引用内容显示，不生成视频块/Callout/播放器',
    !legacy.hasBlock &&
      !legacy.hasPlayer &&
      !legacy.hasCallout &&
      legacy.text.includes('[!VIDEO]') &&
      legacy.text.includes('下一段') &&
      legacy.value.startsWith('> [!VIDEO]'),
    legacy,
  );

  // 6) 空地址占位
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setValue('@video[待补充视频]()\n\n正文', false);
    await new Promise((resolve) => setTimeout(resolve, 420));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((resolve) => setTimeout(resolve, 260));
  });
  const empty = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const frame = sr.querySelector('.ink-video-frame')?.getBoundingClientRect();
    return {
      isEmpty: !!sr.querySelector('.ink-video-block.is-empty'),
      text: sr.querySelector('.ink-video-empty')?.textContent || '',
      hasVideo: !!sr.querySelector('video'),
      hasCaption: !!sr.querySelector('.ink-video-caption'),
      frameRatio: frame ? Math.round((frame.width / frame.height) * 1000) / 1000 : 0,
    };
  });
  r.check(
    '空视频地址渲染占位提示（无 video 元素）并保留标题',
    empty.isEmpty && empty.text.includes('未设置视频地址') && !empty.hasVideo && !empty.hasCaption && Math.abs(empty.frameRatio - 16 / 9) < 0.02,
    empty,
  );

  // 7) 命令写入、工具栏按钮与本地视频选择器
  const commandRes = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setValue('', false);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await el.executeCommand('para.video', { name: '命令视频', url: 'data:video/mp4;base64,BBBB' });
    await new Promise((resolve) => setTimeout(resolve, 420));
    const sr = el.shadowRoot;
    return {
      doc: el.getValue(),
      toolbarBtn: !!sr.querySelector('ink-toolbar')?.shadowRoot?.querySelector('.toolbar-btn[data-command="para.video"]'),
      pickerApi: typeof el.pickLocalVideos === 'function',
      inputAccept: sr.querySelector('input.ink-video-input')?.getAttribute('accept') || '',
      inputMultiple: sr.querySelector('input.ink-video-input')?.hasAttribute('multiple') === true,
    };
  });
  r.check(
    'para.video 命令可写入视频块；工具栏含视频按钮；pickLocalVideos 与 video/* 文件选择器就绪',
    commandRes.doc.includes('@video[命令视频](data:video/mp4;base64,BBBB)') &&
      commandRes.toolbarBtn &&
      commandRes.pickerApi &&
      commandRes.inputAccept === 'video/*' &&
      commandRes.inputMultiple,
    commandRes,
  );

  // 7.1) 无法解码/加载失败时显示明确错误态、重试按钮，并保留编辑入口
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setValue('@video[坏视频](data:video/webm;base64,AAAA)\n\n正文', false);
    await new Promise((resolve) => setTimeout(resolve, 450));
    const view = el.cmView;
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    await new Promise((resolve) => setTimeout(resolve, 650));
  });
  const errorState = await page.evaluate(() => {
    const sr = document.querySelector('ink-mark').shadowRoot;
    const player = sr.querySelector('ink-video-player');
    const root = player?.shadowRoot;
    return {
      hasErrorClass: player?.classList.contains('has-error') === true,
      errorText: root?.querySelector('.error-text')?.textContent || '',
      errorDisplay: root ? getComputedStyle(root.querySelector('.error')).display : '',
      hasRetry: !!root?.querySelector('.retry'),
      retryText: root?.querySelector('.retry')?.textContent || '',
      hasEdit: !!sr.querySelector('.ink-video-edit-toggle'),
      hasSource: !!sr.querySelector('.ink-video-source-toggle'),
      hasCaption: !!sr.querySelector('.ink-video-caption'),
    };
  });
  r.check(
    '视频加载失败显示明确错误提示与重试按钮，同时保留编辑源码入口',
    errorState.hasErrorClass &&
      errorState.errorText.includes('视频加载失败') &&
      errorState.errorDisplay === 'flex' &&
      errorState.hasRetry &&
      errorState.retryText === '重试' &&
      errorState.hasEdit &&
      errorState.hasSource &&
      !errorState.hasCaption,
    errorState,
  );

  // 8) 阅读模式渲染
  await page.evaluate(async (doc) => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'reading' });
    el.setValue(doc, false);
    await new Promise((resolve) => setTimeout(resolve, 950));
  }, DOC);
  const reading = await page.evaluate(() => {
    const host = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-reading-host');
    const block = host.querySelector('.ink-video-block');
    const player = block?.querySelector('ink-video-player');
    const video = player?.querySelector('video.ink-video-player');
    const h1 = host.querySelector('h1')?.getBoundingClientRect();
    const figRect = block?.getBoundingClientRect();
    return {
      centerDiff: h1 && figRect ? Math.round(Math.abs((h1.left + h1.width / 2) - (figRect.left + figRect.width / 2))) : 999,
      hasBlock: !!block,
      hasPlayer: !!player,
      hasVideo: !!video,
      controlsAttr: video?.hasAttribute('controls') === true,
      hasShadowControls: !!player?.shadowRoot?.querySelector('.controls'),
      playsInline: video?.hasAttribute('playsinline') === true,
      preload: video?.getAttribute('preload'),
      src: video?.getAttribute('src'),
      hasCaption: !!host.querySelector('figcaption, .ink-video-caption'),
      ariaLabel: block?.getAttribute('aria-label') || '',
      hasEditBtn: !!host.querySelector('.ink-video-edit-toggle, .ink-video-source-toggle'),
      role: block?.getAttribute('role'),
      dataUrl: block?.dataset.videoUrl || '',
      frameRatio: (() => {
        const frame = host.querySelector('.ink-video-frame')?.getBoundingClientRect();
        return frame ? Math.round((frame.width / frame.height) * 1000) / 1000 : 0;
      })(),
    };
  });
  r.check(
    '阅读模式渲染轻量主题播放器：figure + ink-video-player + video，居中且无编辑按钮',
    reading.hasBlock &&
      reading.hasPlayer &&
      reading.hasVideo &&
      !reading.controlsAttr &&
      reading.hasShadowControls &&
      reading.playsInline &&
      reading.preload === 'metadata' &&
      reading.src === URL1 &&
      !reading.hasCaption &&
      reading.ariaLabel.includes('演示视频') &&
      !reading.hasEditBtn &&
      reading.role === 'group' &&
      reading.dataUrl === URL1 &&
      reading.centerDiff <= 2 &&
      Math.abs(reading.frameRatio - 16 / 9) < 0.02,
    reading,
  );

  // 9) 阅读模式拒绝危险地址，保留 data:video
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setValue('@video[坏地址](<javascript:alert(1)>)', false);
    await new Promise((resolve) => setTimeout(resolve, 900));
  });
  const unsafe = await page.evaluate(() => {
    const host = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-reading-host');
    return { html: host.innerHTML, text: host.textContent || '' };
  });
  r.check(
    '阅读模式拒绝 javascript: 视频地址并显示空占位',
    unsafe.html.includes('ink-video-block is-empty') &&
      !unsafe.html.includes('javascript:') &&
      !unsafe.html.includes('<video') &&
      unsafe.text.includes('未设置视频地址'),
    unsafe.html.slice(0, 300),
  );

  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    el.setValue('@video[本地视频](data:video/mp4;base64,AAAA)', false);
    await new Promise((resolve) => setTimeout(resolve, 900));
  });
  const dataVideo = await page.evaluate(() => {
    const host = document.querySelector('ink-mark').shadowRoot.querySelector('.ink-reading-host');
    return host.querySelector('video.ink-video-player')?.getAttribute('src') || '';
  });
  r.check('阅读模式保留 data:video 地址', dataVideo === 'data:video/mp4;base64,AAAA', dataVideo);

  // 10) 纯展示阅读器入口同样内置轻量主题播放器（不依赖编辑器主入口）
  const readerModulePath = `/@fs${process.cwd().replace(/\\/g, '/')}/src/reader/index.ts`;
  const readerPlayer = await page.evaluate(async ({ modulePath, u }) => {
    const mod = await import(modulePath);
    const wrap = document.createElement('div');
    wrap.style.cssText = 'width:860px;margin:10px auto;';
    document.body.appendChild(wrap);
    const reader = mod.createReader(wrap, {
      content: `# Reader Video\n\n@video[Reader clip](${u})`,
      theme: 'ink-theme-default',
      locale: 'en-US',
    });
    await reader.whenRendered();
    await new Promise((resolve) => setTimeout(resolve, 120));
    const sr = reader.shadowRoot;
    const player = sr.querySelector('ink-video-player');
    const video = player?.querySelector('video');
    const root = player?.shadowRoot;
    const result = {
      defined: !!customElements.get('ink-video-player'),
      hasPlayer: !!player,
      hasVideo: !!video,
      controlsAttr: video?.hasAttribute('controls') === true,
      hasControls: !!root?.querySelector('.controls'),
      playLabel: root?.querySelector('.play')?.getAttribute('aria-label') || '',
      seekLabel: root?.querySelector('.seek')?.getAttribute('aria-label') || '',
      hasCaption: !!sr.querySelector('.ink-video-caption, figcaption'),
      src: video?.getAttribute('src') || '',
    };
    wrap.remove();
    return result;
  }, { modulePath: readerModulePath, u: URL1 });
  r.check(
    '纯展示阅读器入口渲染视频块时同样升级为轻量主题播放器（en-US 文案）',
    readerPlayer.defined &&
      readerPlayer.hasPlayer &&
      readerPlayer.hasVideo &&
      !readerPlayer.controlsAttr &&
      readerPlayer.hasControls &&
      readerPlayer.playLabel === 'Play' &&
      readerPlayer.seekLabel === 'Seek' &&
      !readerPlayer.hasCaption &&
      readerPlayer.src === URL1,
    readerPlayer,
  );

  // 11) 全屏按钮：进入全屏后再次点击可退出（Shadow DOM 内 document.fullscreenElement 指向宿主）
  const fullscreen = await page.evaluate(async (u) => {
    const el = document.querySelector('ink-mark');
    el.configure({ mode: 'live', livePreview: true, readonly: false });
    el.setValue(`@video[全屏测试](${u})\n\n尾部段落`, false);
    await new Promise((res) => setTimeout(res, 600));
    const view = el.cmView;
    const last = view.state.doc.line(view.state.doc.lines);
    view.dispatch({ selection: { anchor: last.to } });
    await new Promise((res) => setTimeout(res, 300));
    const player = el.shadowRoot.querySelector('ink-video-player');
    if (!player) return { hasPlayer: false };
    const fsBtn = player.shadowRoot.querySelector('.fullscreen');
    fsBtn.click();
    await new Promise((res) => setTimeout(res, 350));
    const entered = {
      matches: player.matches(':fullscreen'),
      classOn: player.classList.contains('is-fullscreen'),
      label: fsBtn.getAttribute('aria-label'),
      title: fsBtn.title,
      hostFs: document.fullscreenElement !== null,
    };
    fsBtn.click();
    await new Promise((res) => setTimeout(res, 350));
    const exited = {
      matches: player.matches(':fullscreen'),
      classOn: player.classList.contains('is-fullscreen'),
      label: fsBtn.getAttribute('aria-label'),
      title: fsBtn.title,
      hostFs: document.fullscreenElement !== null,
    };
    return { hasPlayer: true, entered, exited };
  }, URL1);
  // 11b) 全屏下双击播放区域（含居中大播放按钮）退出全屏
  const dblFullscreen = await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const player = el.shadowRoot.querySelector('ink-video-player');
    if (!player) return { hasPlayer: false };
    const fsBtn = player.shadowRoot.querySelector('.fullscreen');
    fsBtn.click();
    await new Promise((res) => setTimeout(res, 350));
    return {
      hasPlayer: true,
      entered: player.matches(':fullscreen') && player.classList.contains('is-fullscreen'),
      centerX: Math.round(window.innerWidth / 2),
      centerY: Math.round(window.innerHeight / 2),
    };
  });
  if (dblFullscreen.hasPlayer && dblFullscreen.entered) {
    await page.mouse.dblclick(dblFullscreen.centerX, dblFullscreen.centerY);
    await wait(350);
  }
  const dblExited = await page.evaluate(() => {
    const el = document.querySelector('ink-mark');
    const player = el.shadowRoot.querySelector('ink-video-player');
    if (!player) return { hasPlayer: false };
    const fsBtn = player.shadowRoot.querySelector('.fullscreen');
    return {
      hasPlayer: true,
      matches: player.matches(':fullscreen'),
      classOn: player.classList.contains('is-fullscreen'),
      label: fsBtn.getAttribute('aria-label'),
    };
  });
  // 在同一位置连续反复双击：每次双击都能正常进入/退出全屏（自定义双击识别不受三击/四击影响）
  const repeatedDbl = [];
  for (let round = 0; round < 3; round++) {
    const before = await page.evaluate(() => {
      const el = document.querySelector('ink-mark');
      const player = el.shadowRoot.querySelector('ink-video-player');
      return !!player && player.matches(':fullscreen');
    });
    await page.mouse.dblclick(dblFullscreen.centerX, dblFullscreen.centerY);
    await wait(360);
    const after = await page.evaluate(() => {
      const el = document.querySelector('ink-mark');
      const player = el.shadowRoot.querySelector('ink-video-player');
      const fsBtn = player?.shadowRoot.querySelector('.fullscreen');
      return {
        fullscreen: !!player && player.matches(':fullscreen'),
        classOn: !!player && player.classList.contains('is-fullscreen'),
        label: fsBtn?.getAttribute('aria-label') || '',
      };
    });
    repeatedDbl.push({ before, after });
  }
  await page.evaluate(async () => {
    const el = document.querySelector('ink-mark');
    const player = el.shadowRoot.querySelector('ink-video-player');
    if (player?.matches(':fullscreen')) {
      player.shadowRoot.querySelector('.fullscreen')?.click();
      await new Promise((res) => setTimeout(res, 320));
    }
  });
  r.check(
    '同一位置连续反复双击可稳定切换全屏（不会因多击计数失效）',
    repeatedDbl.every(
      (item) =>
        item.after.fullscreen === !item.before &&
        item.after.classOn === item.after.fullscreen &&
        item.after.label === (item.after.fullscreen ? '退出全屏' : '全屏'),
    ),
    repeatedDbl,
  );
  r.check(
    '全屏下双击播放区域（含居中大播放按钮）可退出全屏',
    dblFullscreen.hasPlayer &&
      dblFullscreen.entered &&
      dblExited.hasPlayer &&
      !dblExited.matches &&
      !dblExited.classOn &&
      dblExited.label === '全屏',
    { dblFullscreen, dblExited },
  );
  r.check(
    '视频播放器进入全屏后点击全屏按钮可退出并同步图标状态',
    fullscreen.hasPlayer &&
      fullscreen.entered.matches &&
      fullscreen.entered.classOn &&
      fullscreen.entered.label === '退出全屏' &&
      fullscreen.entered.title === '退出全屏' &&
      fullscreen.entered.hostFs &&
      !fullscreen.exited.matches &&
      !fullscreen.exited.classOn &&
      fullscreen.exited.label === '全屏' &&
      fullscreen.exited.title === '全屏' &&
      !fullscreen.exited.hostFs,
    fullscreen,
  );
  r.check('无页面错误', errors.length === 0, errors);
} finally {
  await browser.close();
}
process.exit(r.summary() ? 0 : 1);
