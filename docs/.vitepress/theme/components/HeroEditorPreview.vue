<script setup lang="ts">
/**
 * 首页 Hero 实景编辑器预览
 * 仅展示编辑器核心（工具栏与正文），不展示文件管理、侧栏等外围界面。
 * 仅在客户端 onMounted 动态导入，避免 SSR 阶段访问 DOM / customElements。
 */
import { onMounted, ref, watch } from 'vue';
import { DEMO_AI_API_KEY, DEMO_AI_BASE_URL, DEMO_AI_MODEL, DEMO_AI_MODELS } from '../data/demo-ai';

const props = defineProps<{ dark?: boolean }>();

const editorRef = ref<HTMLElement | null>(null);
const ready = ref(false);

/** 朱自清《荷塘月色》节选（1927 年作，公版），文字据清华大学刊本核对 */
const demo = `# 荷塘月色

> [!TIP] 朱自清 · 节选
> 这几天心里颇不宁静。今晚在院子里坐着乘凉，忽然想起日日走过的荷塘，在这满月的光里，总该另有一番样子吧。

## 月下荷塘

曲曲折折的荷塘上面，弥望的是**田田的叶子**。叶子出水很高，像亭亭的舞女的裙。层层的叶子中间，零星地点缀着些白花，有袅娜地开着的，有羞涩地打着朵儿的；正如一粒粒的明珠，又如碧天里的星星，又如刚出浴的美人。微风过处，送来==缕缕清香==，仿佛远处高楼上渺茫的歌声似的。

## 塘中月色

月光如流水一般，静静地泻在这一片叶子和花上。*薄薄的青雾*浮起在荷塘里。叶子和花仿佛在牛乳中洗过一样；又像笼着轻纱的梦。虽然是满月，天上却有一层淡淡的云，所以不能朗照；但我以为这恰是到了好处——酣眠固不可少，小睡也别有风味的。月光是隔了树照过来的，高处丛生的灌木，落下参差的斑驳的黑影，峭楞楞如鬼一般；弯弯的杨柳的稀疏的倩影，却又像是画在荷叶上。塘中的月色并不均匀；但光与影有着和谐的旋律，如梵婀玲上奏着的名曲。
`;

/** 首页实景预览的专属细节：与首页一致的冷调浅色 / 夜间深色主题、略高的工具栏与更轻的边界线 */
const previewCss = `
/* 允许编辑器滚动到边界后把滚轮交给页面，避免首页预览卡住滚动 */
:host .ink-root .cm-scroller {
  overscroll-behavior: auto;
  overscroll-behavior-y: auto;
}
:host(.ink-theme-home-light) .ink-root.ink-theme-home-light {
  --ink-toolbar-height: 48px;
  --ink-radius-lg: 18px;
}
:host(.ink-theme-home-dark) .ink-root.ink-theme-home-dark {
  --ink-toolbar-height: 48px;
  --ink-radius-lg: 18px;
}
`;

const HOME_LIGHT_THEME = 'ink-theme-home-light';
const HOME_DARK_THEME = 'ink-theme-home-dark';

let editorEl: any = null;

onMounted(async () => {
  try {
    await import('inkmark-editor');
    const el = editorRef.value as any;
    if (!el) return;
    editorEl = el;
    await new Promise((resolve) => setTimeout(resolve, 0));
    el.configure({
      value: demo,
      mode: 'live',
      theme: props.dark ? HOME_DARK_THEME : HOME_LIGHT_THEME,
      customCss: previewCss,
      outline: false,
      outlineRail: true,
      lineNumbers: false,
      highlightActiveLine: false,
      aiOpen: false,
      aiTools: true,
      aiConfig: {
        baseURL: DEMO_AI_BASE_URL,
        apiKey: DEMO_AI_API_KEY,
        model: DEMO_AI_MODEL,
        models: [...DEMO_AI_MODELS],
        temperature: 0.7,
      },
    });
    const caret = demo.indexOf('曲曲折折的荷塘');
    if (el.cmView && caret > 0) {
      el.cmView.dispatch({ selection: { anchor: caret } });
    }
    ready.value = true;
  } catch (error) {
    console.warn('[ink-mark preview] failed to mount', error);
  }
});

watch(
  () => props.dark,
  (dark) => {
    if (!editorEl) return;
    const theme = dark ? HOME_DARK_THEME : HOME_LIGHT_THEME;
    editorEl.setAttribute('theme', theme);
    editorEl.configure({ theme });
  },
);
</script>

<template>
  <div class="im-window">
    <div class="im-window-editor">
      <ink-mark ref="editorRef" :theme="dark ? 'ink-theme-home-dark' : 'ink-theme-home-light'"></ink-mark>
      <div v-if="!ready" class="im-window-skeleton" aria-hidden="true">
        <div class="sk sk-title"></div>
        <div class="sk sk-callout"></div>
        <div class="sk"></div>
        <div class="sk sk-short"></div>
        <div class="sk"></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.im-window {
  position: relative;
  height: 800px;
  border-radius: 18px;
  overflow: hidden;
  background: var(--im-win-bg);
  color: var(--im-win-text);
  box-shadow:
    inset 0 1px 0 var(--im-win-rim),
    0 48px 110px -32px var(--im-shadow-lg),
    0 16px 36px -16px var(--im-shadow),
    0 0 88px -28px color-mix(in srgb, var(--im-accent) 26%, transparent);
  transition: background-color 0.35s var(--im-ease), box-shadow 0.35s var(--im-ease);
}

.im-window::after {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 1px;
  pointer-events: none;
  background: linear-gradient(90deg, transparent 4%, var(--im-win-sheen) 50%, transparent 96%);
}

.im-window-editor {
  position: relative;
  height: 100%;
  overflow: hidden;
  background: var(--im-win-bg);
}

.im-window-editor ink-mark {
  display: block;
  --ink-height: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}

.im-window-editor ink-mark::part(root) {
  border: 0;
  border-radius: 0;
}

.im-window-editor ink-mark::part(statusbar) {
  display: none;
}

.im-window-skeleton {
  position: absolute;
  inset: 0;
  padding: 28px 34px;
  background: var(--im-win-bg);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sk {
  height: 11px;
  border-radius: 4px;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--im-win-text) 7%, var(--im-win-bg)),
    color-mix(in srgb, var(--im-win-text) 13%, var(--im-win-bg)),
    color-mix(in srgb, var(--im-win-text) 7%, var(--im-win-bg))
  );
  background-size: 200% 100%;
  animation: sk-shimmer 1.6s linear infinite;
}
.sk-title { height: 26px; width: 55%; }
.sk-callout { height: 44px; width: 90%; }
.sk-short { width: 48%; }

@keyframes sk-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

@media (max-width: 960px) {
  .im-window { height: 720px; }
}

@media (max-width: 680px) {
  .im-window { height: 560px; border-radius: 14px; }
}

@media (prefers-reduced-motion: reduce) {
  .sk { animation: none; }
}
</style>
