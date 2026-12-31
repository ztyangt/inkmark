/**
 * <ink-video-player> 轻量主题化视频播放器（Web Component）
 *
 * 设计目标：替代第三方重型播放器依赖，基于原生 <video> 仅补充约几 KB 的统一主题皮肤：
 * - 不依赖任何播放器库；浅色/深色主题通过 `--ink-video-*` / `--ink-*` 变量自动适配；
 * - 渐进增强：light DOM 中的 <video controls> 在组件未加载/未定义时可作为原生播放器降级；
 *   组件升级后移除原生 controls，改用 Shadow DOM 内的统一控制条；
 * - 控件：居中播放按钮、播放/暂停、时间、进度拖拽、静音、音量、倍速、画中画（支持时）、全屏；
 * - 键盘：Space/K 播放暂停、←/→ 快退快进 5s、↑/↓ 音量、M 静音、F 全屏；
 * - 保留原生 media 事件与无障碍 aria-label；支持 `locale` 属性（zh-CN / en-US）。
 */
import { applyShadowStyles } from '../utils/styles';
import { HTMLElementBase } from '../utils/ssr';
import videoPlayerCss from '../styles/components/video-player.css?inline';

export const INK_VIDEO_PLAYER_TAG = 'ink-video-player';
const RATE_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const RATE_CHECK_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"></path></svg>';

function formatRate(rate: number): string {
  return `${Number(rate.toFixed(2))}×`;
}

export class InkVideoPlayerElement extends HTMLElementBase {
  private root: ShadowRoot;
  private video: HTMLVideoElement | null = null;
  private abort: AbortController | null = null;
  private lastVolume = 1;
  private loadingTimer: ReturnType<typeof setTimeout> | null = null;
  private rateMenu: HTMLElement | null = null;
  private rateMenuAbort: AbortController | null = null;
  private rateButton: HTMLButtonElement | null = null;
  private labels = {
    player: '视频播放器',
    play: '播放',
    pause: '暂停',
    mute: '静音',
    unmute: '取消静音',
    seek: '播放进度',
    volume: '音量',
    rate: '播放速度',
    pip: '画中画',
    fullscreen: '全屏',
    exitFullscreen: '退出全屏',
    loading: '加载中',
    error: '视频加载失败，请检查网络或视频地址',
    retry: '重试',
  };

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    applyShadowStyles(this.root, videoPlayerCss);
    this.root.innerHTML = `
      <div class="stage" part="stage">
        <slot></slot>
        <button type="button" class="big-play" part="big-play" aria-label="播放">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"></path></svg>
        </button>
        <div class="loading" part="loading" aria-hidden="true"></div>
        <div class="error" part="error" role="status">
          <span class="error-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="13" height="14" rx="2"></rect><path d="m16 9.5 5-3v11l-5-3z"></path><path d="m5 5 14 14"></path></svg></span>
          <span class="error-text"></span>
          <button type="button" class="retry" part="retry" aria-label="重试">重试</button>
        </div>
        <div class="controls" part="controls">
          <button type="button" class="btn play" part="play" aria-label="播放">
            <svg class="icon-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"></path></svg>
            <svg class="icon-pause" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1" fill="currentColor"></rect><rect x="13.5" y="5" width="4" height="14" rx="1" fill="currentColor"></rect></svg>
          </button>
          <span class="time" part="time">0:00 / 0:00</span>
          <input class="range seek" part="seek" type="range" min="0" max="1000" step="1" value="0" aria-label="播放进度" />
          <button type="button" class="btn mute" part="mute" aria-label="静音">
            <svg class="icon-on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" stroke="none"></path><path d="M16 9.5a3.5 3.5 0 0 1 0 5M18.5 7a7 7 0 0 1 0 10"></path></svg>
            <svg class="icon-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" stroke="none"></path><path d="m16.5 9.5 5 5m0-5-5 5"></path></svg>
          </button>
          <input class="range volume" part="volume" type="range" min="0" max="1" step="0.05" value="1" aria-label="音量" />
          <button type="button" class="btn rate" part="rate" aria-label="播放速度" aria-haspopup="menu" aria-expanded="false" title="播放速度">
            <span class="rate-value">1×</span>
            <svg class="rate-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>
          </button>
          <button type="button" class="btn pip" part="pip" aria-label="画中画" hidden>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"></rect><rect x="12" y="11" width="7" height="5" rx="1" fill="currentColor" stroke="none"></rect></svg>
          </button>
          <button type="button" class="btn fullscreen" part="fullscreen" aria-label="全屏">
            <svg class="icon-enter" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path></svg>
            <svg class="icon-exit" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"></path></svg>
          </button>
        </div>
      </div>`.trim();
    this.root.addEventListener('mousedown', (event) => {
      const target = event.target as HTMLElement;
      if (target.closest('button')) event.preventDefault();
      event.stopPropagation();
    });
    this.root.addEventListener('click', (event) => event.stopPropagation());
  }

  static get observedAttributes(): string[] {
    return ['locale'];
  }

  attributeChangedCallback(): void {
    if (this.root) this.applyLocale();
  }

  connectedCallback(): void {
    if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '0');
    this.applyLocale();
    const video = this.querySelector<HTMLVideoElement>('video');
    if (!video) return;
    this.video = video;
    this.abort?.abort();
    this.abort = new AbortController();
    const signal = this.abort.signal;
    const listen = <K extends keyof HTMLElementEventMap>(
      target: EventTarget,
      type: K | string,
      handler: EventListenerOrEventListenerObject,
      options: AddEventListenerOptions = {},
    ) => target.addEventListener(type, handler, { ...options, signal });

    // 升级后由统一皮肤接管控制条；未加载自定义元素时原生 controls 仍可用（渐进增强）
    video.removeAttribute('controls');
    video.setAttribute('playsinline', '');
    if (!video.hasAttribute('preload')) video.setAttribute('preload', 'metadata');

    const q = <T extends Element>(selector: string) => this.root.querySelector<T>(selector)!;
    const stage = q<HTMLElement>('.stage');
    const playBtn = q<HTMLButtonElement>('.play');
    const bigPlayBtn = q<HTMLButtonElement>('.big-play');
    const muteBtn = q<HTMLButtonElement>('.mute');
    const rateBtn = q<HTMLButtonElement>('.rate');
    this.rateButton = rateBtn;
    rateBtn.setAttribute('aria-haspopup', 'menu');
    rateBtn.setAttribute('aria-expanded', 'false');
    const pipBtn = q<HTMLButtonElement>('.pip');
    const fsBtn = q<HTMLButtonElement>('.fullscreen');
    const seek = q<HTMLInputElement>('.seek');
    const volume = q<HTMLInputElement>('.volume');
    const timeEl = q<HTMLElement>('.time');
    const errorTextEl = q<HTMLElement>('.error-text');
    const retryBtn = q<HTMLButtonElement>('.retry');

    const togglePlay = () => {
      if (video.paused || video.ended) {
        const p = video.play();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      } else {
        video.pause();
      }
    };
    const toggleMute = () => {
      if (video.muted || video.volume === 0) {
        video.muted = false;
        video.volume = this.lastVolume > 0.02 ? this.lastVolume : 1;
      } else {
        this.lastVolume = video.volume;
        video.muted = true;
      }
      this.syncVolume(video, muteBtn, volume);
    };
    const toggleFullscreen = () => {
      const action = this.isFullscreen()
        ? this.ownerDocument?.exitFullscreen?.()
        : this.requestFullscreen?.();
      if (action && typeof action.catch === 'function') action.catch(() => undefined);
    };
    const togglePip = () => {
      if (document.pictureInPictureElement === video) {
        document.exitPictureInPicture?.().catch(() => undefined);
      } else if (typeof video.requestPictureInPicture === 'function') {
        video.requestPictureInPicture().catch(() => undefined);
      }
    };

    listen(playBtn, 'click', togglePlay);
    listen(bigPlayBtn, 'click', togglePlay);
    listen(muteBtn, 'click', toggleMute);
    listen(fsBtn, 'click', toggleFullscreen);
    listen(video, 'click', togglePlay);
    // 双击播放区域（视频或居中大播放按钮）切换全屏：自行按点击间隔/位移识别，
    // 不用原生 dblclick，避免在同一位置连续快速点击时浏览器把第 3/4 次点击判为三击/四击而丢失后续双击。
    const DOUBLE_CLICK_MS = 320;
    const DOUBLE_CLICK_DISTANCE = 12;
    let lastStageClick: { time: number; x: number; y: number } | null = null;
    listen(stage, 'click', (event) => {
      const mouseEvent = event as MouseEvent;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('.controls, .error')) {
        lastStageClick = null;
        return;
      }
      // 忽略键盘触发的合成点击（detail=0 且无坐标）
      if (mouseEvent.detail === 0 && mouseEvent.clientX === 0 && mouseEvent.clientY === 0) return;
      const now = mouseEvent.timeStamp || performance.now();
      const previous = lastStageClick;
      const isDoubleClick =
        !!previous &&
        now - previous.time <= DOUBLE_CLICK_MS &&
        Math.hypot(mouseEvent.clientX - previous.x, mouseEvent.clientY - previous.y) <= DOUBLE_CLICK_DISTANCE;
      if (!isDoubleClick) {
        lastStageClick = { time: now, x: mouseEvent.clientX, y: mouseEvent.clientY };
        return;
      }
      lastStageClick = null;
      mouseEvent.preventDefault();
      toggleFullscreen();
    });
    listen(rateBtn, 'click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.rateMenu) {
        this.closeRateMenu();
        return;
      }
      this.openRateMenu(video, rateBtn);
    });
    listen(rateBtn, 'keydown', (event) => {
      const keyEvent = event as KeyboardEvent;
      if (keyEvent.key !== 'ArrowDown' && keyEvent.key !== 'ArrowUp') return;
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      if (this.rateMenu) {
        const options = [...this.rateMenu.querySelectorAll<HTMLButtonElement>('.rate-option')];
        if (!options.length) return;
        const active = options.indexOf(this.root.activeElement as HTMLButtonElement);
        const next = active < 0 ? 0 : (active + (keyEvent.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        options[next].focus();
        return;
      }
      this.openRateMenu(video, rateBtn, keyEvent.key === 'ArrowUp' ? 'last' : 'current');
    });
    listen(seek, 'input', () => {
      if (!Number.isFinite(video.duration) || video.duration <= 0) return;
      video.currentTime = (Number(seek.value) / 1000) * video.duration;
      this.syncTime(video, seek, timeEl);
    });
    listen(volume, 'input', () => {
      const next = Math.max(0, Math.min(1, Number(volume.value)));
      video.muted = false;
      video.volume = next;
      if (next > 0) this.lastVolume = next;
      this.syncVolume(video, muteBtn, volume);
    });
    listen(pipBtn, 'click', togglePip);
    listen(this, 'keydown', (event) => {
      const keyEvent = event as KeyboardEvent;
      const target = keyEvent.target as HTMLElement | null;
      if (target?.closest?.('input, button, select, textarea')) return;
      if (keyEvent.key === ' ' || keyEvent.key.toLowerCase() === 'k') {
        keyEvent.preventDefault();
        togglePlay();
      } else if (keyEvent.key === 'ArrowLeft') {
        keyEvent.preventDefault();
        if (Number.isFinite(video.duration)) video.currentTime = Math.max(0, video.currentTime - 5);
      } else if (keyEvent.key === 'ArrowRight') {
        keyEvent.preventDefault();
        if (Number.isFinite(video.duration)) video.currentTime = Math.min(video.duration, video.currentTime + 5);
      } else if (keyEvent.key === 'ArrowUp') {
        keyEvent.preventDefault();
        video.muted = false;
        video.volume = Math.min(1, video.volume + 0.1);
        this.syncVolume(video, muteBtn, volume);
      } else if (keyEvent.key === 'ArrowDown') {
        keyEvent.preventDefault();
        video.volume = Math.max(0, video.volume - 0.1);
        if (video.volume === 0) video.muted = true;
        this.syncVolume(video, muteBtn, volume);
      } else if (keyEvent.key.toLowerCase() === 'm') {
        keyEvent.preventDefault();
        toggleMute();
      } else if (keyEvent.key.toLowerCase() === 'f') {
        keyEvent.preventDefault();
        toggleFullscreen();
      }
    });

    const showError = () => {
      this.classList.remove('is-loading');
      this.classList.add('has-error');
      errorTextEl.textContent = this.labels.error;
      this.syncPlayState(video, playBtn, bigPlayBtn);
    };
    const setLoading = (loading: boolean) => {
      this.classList.toggle('is-loading', loading);
      if (this.loadingTimer) {
        clearTimeout(this.loadingTimer);
        this.loadingTimer = null;
      }
      if (loading && video.readyState === 0) {
        this.loadingTimer = setTimeout(() => {
          this.loadingTimer = null;
          if (!this.isConnected || video.readyState > 0 || this.classList.contains('has-error')) return;
          showError();
        }, 12000);
      }
    };
    listen(retryBtn, 'click', () => {
      this.classList.remove('has-error');
      errorTextEl.textContent = '';
      setLoading(true);
      video.load();
    });

    listen(video, 'play', () => this.syncPlayState(video, playBtn, bigPlayBtn));
    listen(video, 'pause', () => this.syncPlayState(video, playBtn, bigPlayBtn));
    listen(video, 'ended', () => this.syncPlayState(video, playBtn, bigPlayBtn));
    listen(video, 'timeupdate', () => this.syncTime(video, seek, timeEl));
    listen(video, 'loadedmetadata', () => {
      this.syncTime(video, seek, timeEl);
      setLoading(false);
    });
    listen(video, 'durationchange', () => this.syncTime(video, seek, timeEl));
    listen(video, 'volumechange', () => this.syncVolume(video, muteBtn, volume));
    listen(video, 'loadstart', () => {
      this.classList.remove('has-error');
      setLoading(true);
    });
    listen(video, 'waiting', () => setLoading(true));
    listen(video, 'canplay', () => setLoading(false));
    listen(video, 'playing', () => setLoading(false));
    listen(video, 'error', () => {
      setLoading(false);
      showError();
    });
    listen(document, 'fullscreenchange', () => {
      const active = this.isFullscreen();
      this.classList.toggle('is-fullscreen', active);
      const label = active ? this.labels.exitFullscreen : this.labels.fullscreen;
      fsBtn.setAttribute('aria-label', label);
      fsBtn.title = label;
    });
    listen(video, 'enterpictureinpicture', () => this.classList.add('is-pip'));
    listen(video, 'leavepictureinpicture', () => this.classList.remove('is-pip'));

    if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
      pipBtn.hidden = false;
    }
    this.syncPlayState(video, playBtn, bigPlayBtn);
    this.syncTime(video, seek, timeEl);
    this.syncVolume(video, muteBtn, volume);
    this.syncRate(rateBtn, video.playbackRate || 1);
    if (video.error) showError();
    else this.classList.remove('has-error');
  }

  disconnectedCallback(): void {
    this.closeRateMenu();
    this.rateButton = null;
    this.abort?.abort();
    this.abort = null;
    if (this.loadingTimer) {
      clearTimeout(this.loadingTimer);
      this.loadingTimer = null;
    }
  }

  /**
   * 判断当前播放器是否处于全屏：
   * 播放器位于编辑器 Shadow DOM 内，浏览器会把 document.fullscreenElement 重定向为外层宿主，
   * 因此以 :fullscreen 伪类为主，并兼容逐层向上映射宿主与直接比较 document.fullscreenElement。
   */
  private isFullscreen(): boolean {
    try {
      if (this.matches(':fullscreen')) return true;
    } catch {
      /* ignore */
    }
    const doc = this.ownerDocument;
    if (!doc) return false;
    if (doc.fullscreenElement === this) return true;
    const initialRoot = this.getRootNode();
    let host: Node | null =
      typeof ShadowRoot !== 'undefined' && initialRoot instanceof ShadowRoot ? initialRoot.host : null;
    while (host) {
      if (doc.fullscreenElement === host) return true;
      const parentRoot = host.getRootNode();
      host = typeof ShadowRoot !== 'undefined' && parentRoot instanceof ShadowRoot ? parentRoot.host : null;
    }
    return false;
  }

  private applyLocale(): void {
    const en = (this.getAttribute('locale') || 'zh-CN').toLowerCase().startsWith('en');
    this.labels = en
      ? {
          player: 'Video player',
          play: 'Play',
          pause: 'Pause',
          mute: 'Mute',
          unmute: 'Unmute',
          seek: 'Seek',
          volume: 'Volume',
          rate: 'Playback speed',
          pip: 'Picture in picture',
          fullscreen: 'Fullscreen',
          exitFullscreen: 'Exit fullscreen',
          loading: 'Loading',
          error: 'Failed to load video. Check the network or source URL.',
          retry: 'Retry',
        }
      : {
          player: '视频播放器',
          play: '播放',
          pause: '暂停',
          mute: '静音',
          unmute: '取消静音',
          seek: '播放进度',
          volume: '音量',
          rate: '播放速度',
          pip: '画中画',
          fullscreen: '全屏',
          exitFullscreen: '退出全屏',
          loading: '加载中',
          error: '视频加载失败，请检查网络或视频地址',
          retry: '重试',
        };
    if (!this.isConnected) return;
    this.closeRateMenu();
    this.setAttribute('aria-label', this.labels.player);
    const q = <T extends Element>(selector: string) => this.root.querySelector<T>(selector);
    const seek = q<HTMLInputElement>('.seek');
    const volume = q<HTMLInputElement>('.volume');
    const rate = q<HTMLButtonElement>('.rate');
    const pip = q<HTMLButtonElement>('.pip');
    const fs = q<HTMLButtonElement>('.fullscreen');
    const error = q<HTMLElement>('.error-text');
    const retry = q<HTMLButtonElement>('.retry');
    if (seek) seek.setAttribute('aria-label', this.labels.seek);
    if (volume) volume.setAttribute('aria-label', this.labels.volume);
    if (rate) rate.title = this.labels.rate;
    if (pip) {
      pip.title = this.labels.pip;
      pip.setAttribute('aria-label', this.labels.pip);
    }
    if (fs) {
      const active = this.classList.contains('is-fullscreen');
      const label = active ? this.labels.exitFullscreen : this.labels.fullscreen;
      fs.title = label;
      fs.setAttribute('aria-label', label);
    }
    if (this.classList.contains('has-error') && error) error.textContent = this.labels.error;
    if (retry) {
      retry.textContent = this.labels.retry;
      retry.setAttribute('aria-label', this.labels.retry);
    }
    const video = this.video;
    if (video) {
      const playBtn = q<HTMLButtonElement>('.play');
      const bigPlay = q<HTMLButtonElement>('.big-play');
      const mute = q<HTMLButtonElement>('.mute');
      const rateBtn = q<HTMLButtonElement>('.rate');
      if (playBtn && bigPlay) this.syncPlayState(video, playBtn, bigPlay);
      if (mute && volume) this.syncVolume(video, mute, volume);
      if (rateBtn) this.syncRate(rateBtn, video.playbackRate || 1);
    }
  }

  private syncPlayState(video: HTMLVideoElement, playBtn: HTMLButtonElement, bigPlayBtn: HTMLButtonElement): void {
    const playing = !video.paused && !video.ended;
    this.classList.toggle('is-playing', playing);
    const label = playing ? this.labels.pause : this.labels.play;
    playBtn.setAttribute('aria-label', label);
    playBtn.title = label;
    bigPlayBtn.setAttribute('aria-label', this.labels.play);
    bigPlayBtn.title = this.labels.play;
  }

  private syncTime(video: HTMLVideoElement, seek: HTMLInputElement, timeEl: HTMLElement): void {
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const ratio = duration > 0 ? Math.max(0, Math.min(1, current / duration)) : 0;
    seek.value = String(Math.round(ratio * 1000));
    seek.style.setProperty('--fill', `${(ratio * 100).toFixed(2)}%`);
    const text = `${this.formatTime(current)} / ${this.formatTime(duration)}`;
    timeEl.textContent = text;
    seek.setAttribute('aria-valuetext', text);
  }

  private syncVolume(video: HTMLVideoElement, muteBtn: HTMLButtonElement, volume: HTMLInputElement): void {
    const muted = video.muted || video.volume === 0;
    this.classList.toggle('is-muted', muted);
    const label = muted ? this.labels.unmute : this.labels.mute;
    muteBtn.setAttribute('aria-label', label);
    muteBtn.title = label;
    const value = muted ? 0 : video.volume;
    volume.value = String(value);
    volume.style.setProperty('--fill', `${(value * 100).toFixed(1)}%`);
  }

  private syncRate(rateBtn: HTMLButtonElement, rate: number): void {
    const shown = formatRate(rate);
    const valueEl = rateBtn.querySelector<HTMLElement>('.rate-value');
    if (valueEl) valueEl.textContent = shown;
    else rateBtn.textContent = shown;
    rateBtn.setAttribute('aria-label', `${this.labels.rate} ${shown}`);
    rateBtn.title = `${this.labels.rate} ${shown}`;
    if (this.rateMenu) this.updateRateMenuSelection(rate);
  }

  private updateRateMenuSelection(rate: number): void {
    if (!this.rateMenu) return;
    this.rateMenu.querySelectorAll<HTMLButtonElement>('.rate-option').forEach((option) => {
      const value = Number(option.dataset.rate);
      option.setAttribute('aria-checked', String(Number.isFinite(value) && Math.abs(value - rate) < 0.01));
    });
  }

  private positionRateMenu(menu: HTMLElement): void {
    const btn = this.rateButton;
    if (!btn || !menu.isConnected) return;
    const rect = btn.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const margin = 8;
    const left = Math.max(margin, Math.min(rect.right - menuRect.width, window.innerWidth - menuRect.width - margin));
    let top = rect.top - menuRect.height - 6;
    if (top < margin) top = Math.min(window.innerHeight - menuRect.height - margin, rect.bottom + 6);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(Math.max(margin, top))}px`;
  }

  private closeRateMenu(restoreFocus = false): void {
    const menu = this.rateMenu;
    this.rateMenu = null;
    this.rateMenuAbort?.abort();
    this.rateMenuAbort = null;
    if (menu) menu.remove();
    if (this.rateButton) {
      this.rateButton.setAttribute('aria-expanded', 'false');
      if (restoreFocus) this.rateButton.focus();
    }
  }

  private openRateMenu(
    video: HTMLVideoElement,
    rateBtn: HTMLButtonElement,
    focusTarget: 'current' | 'first' | 'last' = 'current',
  ): void {
    this.closeRateMenu();
    const current = Number.isFinite(video.playbackRate) ? video.playbackRate : 1;
    const menu = document.createElement('div');
    menu.className = 'rate-menu';
    menu.setAttribute('part', 'rate-menu');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', this.labels.rate);
    menu.innerHTML = RATE_OPTIONS.map((rate) => {
      const checked = Math.abs(rate - current) < 0.01;
      return (
        `<button type="button" class="rate-option" part="rate-option" role="menuitemradio" aria-checked="${checked}" data-rate="${rate}" tabindex="-1">` +
        `<span class="rate-option-label">${formatRate(rate)}</span>` +
        `<span class="rate-option-check" aria-hidden="true">${RATE_CHECK_SVG}</span>` +
        `</button>`
      );
    }).join('');
    menu.style.visibility = 'hidden';
    this.root.appendChild(menu);
    this.rateMenu = menu;
    const abort = new AbortController();
    this.rateMenuAbort = abort;
    const signal = abort.signal;
    const options = [...menu.querySelectorAll<HTMLButtonElement>('.rate-option')];
    const choose = (option: HTMLButtonElement) => {
      const rate = Number(option.dataset.rate);
      if (Number.isFinite(rate)) {
        video.playbackRate = rate;
        this.syncRate(rateBtn, rate);
      }
      this.closeRateMenu(true);
    };
    options.forEach((option) => {
      option.addEventListener(
        'click',
        (event) => {
          event.preventDefault();
          event.stopPropagation();
          choose(option);
        },
        { signal },
      );
      option.addEventListener(
        'mousedown',
        (event) => {
          event.preventDefault();
          event.stopPropagation();
        },
        { signal },
      );
    });
    menu.addEventListener(
      'keydown',
      (event) => {
        const keyEvent = event as KeyboardEvent;
        const key = keyEvent.key;
        const active = options.indexOf(this.root.activeElement as HTMLButtonElement);
        if (key === 'ArrowDown' || key === 'ArrowUp') {
          keyEvent.preventDefault();
          keyEvent.stopPropagation();
          const next = active < 0 ? 0 : (active + (key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
          options[next]?.focus();
        } else if (key === 'Home') {
          keyEvent.preventDefault();
          options[0]?.focus();
        } else if (key === 'End') {
          keyEvent.preventDefault();
          options[options.length - 1]?.focus();
        } else if (key === ' ' || key === 'Enter') {
          keyEvent.preventDefault();
          keyEvent.stopPropagation();
          if (active >= 0) choose(options[active]);
        } else if (key === 'Escape' || key === 'Tab') {
          keyEvent.preventDefault();
          keyEvent.stopPropagation();
          this.closeRateMenu(true);
        }
      },
      { signal },
    );
    document.addEventListener(
      'pointerdown',
      (event) => {
        const path = event.composedPath ? event.composedPath() : [];
        if (path.includes(menu) || path.includes(rateBtn)) return;
        this.closeRateMenu();
      },
      { capture: true, signal },
    );
    const reposition = () => this.positionRateMenu(menu);
    window.addEventListener('resize', reposition, { signal });
    window.addEventListener('scroll', reposition, { capture: true, signal });
    rateBtn.setAttribute('aria-expanded', 'true');
    this.positionRateMenu(menu);
    menu.style.visibility = '';
    const selected = options.find((option) => option.getAttribute('aria-checked') === 'true');
    const target =
      focusTarget === 'first' ? options[0] : focusTarget === 'last' ? options[options.length - 1] : selected || options[0];
    target?.focus();
  }

  private formatTime(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.floor(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }
}

export function defineVideoPlayer(): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(INK_VIDEO_PLAYER_TAG)) customElements.define(INK_VIDEO_PLAYER_TAG, InkVideoPlayerElement);
}

defineVideoPlayer();
