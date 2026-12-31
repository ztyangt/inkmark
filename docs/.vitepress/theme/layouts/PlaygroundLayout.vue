<script setup lang="ts">
/**
 * VitePress 自定义布局：Playground 在线示例体验页（layout: playground）
 * - 全屏沉浸式工作台：左侧实时 InkMark 编辑器，右侧控制面板
 * - 仅在客户端 onMounted 动态导入库，SSR 阶段只输出骨架结构
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue';
import type { InkMarkElement, InkMarkAiPrompt, InkMarkEmojiGroup } from 'inkmark-editor';
import { withBase } from 'vitepress';
import demoMarkdown from '../data/feature-demo.md?raw';
import meetingMarkdown from '../data/meeting-demo.md?raw';
import longDocBlock from '../data/long-doc-block.md?raw';
import { DOUYIN_EMOJI_GROUP } from '../data/douyin-emoji';
import { DOUYIN_LARGE_EMOJI_GROUP } from '../data/douyin-large-emoji';
import { BILIBILI_TV_EMOJI_GROUP } from '../data/bilibili-tv-emoji';
import { DEMO_AI_API_KEY, DEMO_AI_BASE_URL, DEMO_AI_MODEL, DEMO_AI_MODELS } from '../data/demo-ai';
import '../styles/playground.css';

const editorRef = ref<HTMLElement | null>(null);
const instance = shallowRef<InkMarkElement | null>(null);
const ready = ref(false);
const settingsOpen = ref(false);
const settingsDialog = ref<HTMLDialogElement | null>(null);
const pluginInstalled = ref(false);
const copied = ref(false);
let footerPluginDispose: (() => void) | null = null;

const themes = [
  { id: 'ink-theme-default', name: '默认主题', dot: '#ffffff' },
  { id: 'pg-theme-aurora', name: '极光（自定义示例）', dot: 'linear-gradient(135deg,#0f172a,#38bdf8)' },
  { id: 'pg-theme-sakura', name: '樱粉（自定义示例）', dot: 'linear-gradient(135deg,#ffe4ec,#d6557c)' },
  { id: 'pg-theme-forest', name: '森绿（自定义示例）', dot: 'linear-gradient(135deg,#e8f3ec,#2f7d5b)' },
  { id: 'pg-theme-sunset', name: '暖阳（自定义示例）', dot: 'linear-gradient(135deg,#fdf8ef,#b45309)' },
  { id: 'pg-theme-violet', name: '紫夜（自定义示例）', dot: 'linear-gradient(135deg,#151122,#a78bfa)' },
];

const modes = [
  { id: 'live', name: '实时预览' },
  { id: 'source', name: '源码' },
  { id: 'reading', name: '阅读' },
] as const;

const outlineModes = [
  { id: 'left', name: '靠左' },
  { id: 'right', name: '靠右' },
  { id: 'floating', name: '悬浮' },
] as const;

const railSides = [
  { id: 'left', name: '靠左' },
  { id: 'right', name: '靠右' },
] as const;

const toolbarModes = [
  { id: 'default', name: '默认' },
  { id: 'compact', name: '精简' },
  { id: 'custom', name: '自定义' },
  { id: 'hidden', name: '隐藏' },
] as const;

// 顺序与 DEFAULT_TOOLBAR 保持一致（自定义模式按此顺序渲染，并包含默认工具栏全部功能项）
const toolbarFeatureOptions = [
  { id: 'edit.undo', name: '撤销' },
  { id: 'edit.redo', name: '重做' },
  { id: 'para.h2', name: '标题 H2' },
  { id: 'para.h3', name: '标题 H3' },
  { id: 'group.heading', name: '标题菜单' },
  { id: 'fmt.bold', name: '加粗' },
  { id: 'fmt.italic', name: '斜体' },
  { id: 'fmt.highlight', name: '高亮' },
  { id: 'para.bulletList', name: '无序列表' },
  { id: 'para.orderedList', name: '有序列表' },
  { id: 'para.taskList', name: '任务列表' },
  { id: 'para.quote', name: '引用' },
  { id: 'para.callout', name: '标注' },
  { id: 'para.table', name: '表格' },
  { id: 'fmt.imageBlock', name: '图片' },
  { id: 'para.file', name: '文件' },
  { id: 'para.video', name: '视频' },
  { id: 'para.toc', name: '目录' },
  { id: 'edit.emoji', name: '表情' },
  { id: 'para.code', name: '代码块' },
  { id: 'para.yaml', name: 'YAML' },
  { id: 'group.format', name: '格式菜单' },
  { id: 'fmt.clear', name: '清除格式' },
  { id: 'view.focus', name: '专注' },
  { id: 'view.fullscreen', name: '全屏' },
  { id: 'view.ai', name: 'AI 助手' },
  { id: 'mode.live', name: '实时预览' },
  { id: 'mode.source', name: '源码' },
  { id: 'mode.reading', name: '阅读' },
] as const;

const fullToolbarItems: string[] = toolbarFeatureOptions.map((item) => item.id);
const compactToolbarItems: string[] = [
  'edit.undo',
  'edit.redo',
  'fmt.bold',
  'fmt.italic',
  'fmt.highlight',
  'para.callout',
  'para.table',
  'mode.live',
  'mode.source',
  'mode.reading',
];

const footerItemOptions = [
  { id: 'stats', name: '字数统计' },
  { id: 'position', name: '行列位置' },
  { id: 'mode', name: '视图模式' },
  { id: 'focus', name: '专注徽标' },
] as const;

interface SettingsSection {
  id: string;
  label: string;
  group: string;
  title: string;
  subtitle: string;
  icon: string;
  keywords: string;
}

const settingsSections: SettingsSection[] = [
  {
    id: 'view',
    label: '视图与体验',
    group: '常规',
    title: '视图与体验',
    subtitle: '切换编辑视图模式与专注、打字机、行宽等写作辅助开关。',
    icon: 'M4 5h16v10H4zM9 19h6M12 15v4',
    keywords: '模式 实时预览 源码 阅读 只读 专注 打字机 打字机比例 行宽 当前行高亮 AI 助手 打开 AI 对话',
    // 视图与体验也包含 AI 打开开关
  },
  {
    id: 'editing',
    label: '编辑体验',
    group: '常规',
    title: '编辑体验',
    subtitle: '行号、换行、字号、Tab、拼写检查、占位符与输入体验。',
    icon: 'M5 6h14M5 12h9M5 18h12',
    keywords: '占位符 placeholder 行号 换行 字号 fontSize Tab tabSize 拼写 spellcheck 防抖 debounce 保存快捷键 contextMenu 右键菜单 ariaLabel 无障碍',
  },
  {
    id: 'content',
    label: '标题与摘要',
    group: '常规',
    title: '标题与摘要',
    subtitle: '配置文章顶部独立的标题块与摘要区内容及收起状态。',
    icon: 'M6 5h12M8 5v14M16 5v14M8 12h8',
    keywords: 'titleBlock title 标题 abstractBlock abstract 摘要 abstractCollapsed 收起',
  },
  {
    id: 'outline',
    label: '大纲与章节刻度',
    group: '常规',
    title: '大纲与章节刻度',
    subtitle: '调整大纲布局、收起状态、刻度位置与刻度长度。',
    icon: 'M5 7h14M5 12h14M5 17h9',
    keywords: '大纲 章节刻度 宽度 收起 展开 布局 靠左 靠右 悬浮 刻度长度 等长 层级',
  },
  {
    id: 'toolbar',
    label: '工具栏与页脚',
    group: '常规',
    title: '工具栏与页脚',
    subtitle: '配置工具栏显示的功能、页脚内容与示例插件。',
    icon: 'M5 7h14M5 17h14M9 5v4M15 15v4',
    keywords: '工具栏 页脚 功能列表 插件 字数 行列 状态栏 图片 文件 视频 AI 助手 默认 精简 自定义 隐藏',
  },
  {
    id: 'theme',
    label: '主题与语言',
    group: '外观与扩展',
    title: '主题与语言',
    subtitle: '选择主题类名、界面语言、图表主题与代码高亮。',
    icon: 'M12 4a8 8 0 1 0 8 8h-2.5a5.5 5.5 0 1 1-5.5-5.5z',
    keywords: '主题 配色 默认 极光 樱粉 森绿 暖阳 紫夜 locale 语言 中文 英文 mermaidTheme Mermaid 代码高亮',
  },
  {
    id: 'typography',
    label: '中文排版',
    group: '外观与扩展',
    title: '中文排版',
    subtitle: '智能标点、括号引号配对与两端对齐。',
    icon: 'M4 7h16M4 12h10M4 17h16',
    keywords: '中文排版 chineseTypography 智能标点 smartPunctuation 自动配对 autoPair autoPairChinese 两端对齐 justify',
  },
  {
    id: 'emoji',
    label: '表情包分组',
    group: '外观与扩展',
    title: '表情包分组',
    subtitle: '控制 Playground 注入的外部图片表情包分组（emojiGroups）。',
    icon: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9 10h.01M15 10h.01M8.5 14a4 4 0 0 0 7 0',
    keywords: '表情 emoji emojiGroups 抖音 大表情 B站 分组',
  },
  {
    id: 'css',
    label: '自定义 CSS',
    group: '外观与扩展',
    title: '自定义 CSS',
    subtitle: '通过 customCss 注入 Shadow DOM 自定义样式。',
    icon: 'M9 8l-4 4 4 4M15 8l4 4-4 4',
    keywords: 'css customCss 自定义 样式 注入',
  },
  {
    id: 'ai',
    label: 'AI 助手配置',
    group: '数据与智能',
    title: 'AI 助手配置',
    subtitle: '连接 OpenAI 兼容接口或本地 Ollama，配置多模型切换、内置工具、MCP 服务、快捷指令与对话布局。',
    icon: 'M12 4l1.8 4.2L18 10l-4.2 1.8L12 16l-1.8-4.2L6 10l4.2-1.8z',
    keywords: 'ai baseurl apikey model models 模型 多模型 切换 温度 provider timeout 超时 重试 retries headers 请求头 mcp mcpServers 系统提示词 systemPrompt aiTools 工具 aiPrompts 快捷指令 /ai 模板变量 思考 reasoning 停靠 附件 引用 全文 翻译 总结',
  },
  {
    id: 'integrations',
    label: '回调与解析',
    group: '数据与智能',
    title: '回调与解析示例',
    subtitle: '切换演示用解析器、本地上传与事件回调（resolve* / upload* / on*），覆盖文件卡片/图片/视频块编辑与插入。',
    icon: 'M8 12h8M12 8v8M4 6h16v12H4z',
    keywords: 'resolveEmbed resolveLink resolveFile 解析 uploadImage uploadFile uploadVideo 上传 回调 onChange onSave onSelectionChange 等',
  },
  {
    id: 'actions',
    label: '示例内容与快捷操作',
    group: '数据与智能',
    title: '示例内容与快捷操作',
    subtitle: '载入演示文档（value 文档内容）、复制 Markdown 或注册示例插件。',
    icon: 'M8 5l10 7-10 7z',
    keywords: '示例 演示 文档 value 会议纪要 长文档 快捷操作 复制 插件',
  },
  {
    id: 'events',
    label: '实时事件',
    group: '数据与智能',
    title: '实时事件',
    subtitle: '查看编辑器触发的变更、模式、主题等事件日志。',
    icon: 'M4 12h4l2-5 4 10 2-5h4',
    keywords: '事件 日志 event log',
  },
];
const activeSettings = ref('view');
const settingsQuery = ref('');
const settingsGroups = computed(() => {
  const q = settingsQuery.value.trim().toLowerCase();
  const groups: Array<{ label: string; items: SettingsSection[] }> = [];
  for (const section of settingsSections) {
    const haystack = `${section.label} ${section.title} ${section.subtitle} ${section.keywords}`.toLowerCase();
    if (q && !haystack.includes(q)) continue;
    let group = groups.find((g) => g.label === section.group);
    if (!group) {
      group = { label: section.group, items: [] };
      groups.push(group);
    }
    group.items.push(section);
  }
  return groups;
});
const activeSettingsSection = computed(
  () => settingsSections.find((section) => section.id === activeSettings.value) ?? settingsSections[0],
);

const PLAYGROUND_ABSTRACT =
  '这份演示文档展示了 InkMark 的核心能力：实时预览、源码与阅读模式、标注、表格、公式、图表、代码块、搜索替换、AI 助手、大纲刻度与主题定制。你可以在右侧设置面板实时切换配置，或直接点击任意位置开始编辑。';

const lineWidthOptions = [
  { id: 'narrow', name: '窄' },
  { id: 'standard', name: '标准' },
  { id: 'wide', name: '宽' },
  { id: 'full', name: '满宽' },
] as const;

const localeOptions = [
  { id: 'zh-CN', name: '中文' },
  { id: 'en-US', name: 'English' },
] as const;

const mermaidThemeOptions = ['default', 'dark', 'forest', 'neutral', 'base'] as const;

const railLengthOptions = [
  { id: 'uniform', name: '等长' },
  { id: 'level', name: '按层级' },
] as const;

function withBaseGroup(group: InkMarkEmojiGroup): InkMarkEmojiGroup {
  const fix = (url: string) => (url.startsWith('/') ? withBase(url) : url);
  return {
    ...group,
    ...(group.icon ? { icon: fix(group.icon) } : {}),
    items: group.items.map((item) => ({ ...item, url: fix(item.url) })),
  };
}

const emojiGroupOptions = [
  { id: 'douyin', name: '抖音表情', group: withBaseGroup(DOUYIN_EMOJI_GROUP) },
  { id: 'douyin-large', name: '抖音大表情', group: withBaseGroup(DOUYIN_LARGE_EMOJI_GROUP) },
  { id: 'bilibili-tv', name: 'B站小电视', group: withBaseGroup(BILIBILI_TV_EMOJI_GROUP) },
] as const;

const callbackOptions = [
  { id: 'onChange', name: 'onChange' },
  { id: 'onTitleChange', name: 'onTitleChange' },
  { id: 'onAbstractChange', name: 'onAbstractChange' },
  { id: 'onModeChange', name: 'onModeChange' },
  { id: 'onThemeChange', name: 'onThemeChange' },
  { id: 'onSelectionChange', name: 'onSelectionChange' },
  { id: 'onSave', name: 'onSave' },
  { id: 'onLinkClick', name: 'onLinkClick' },
  { id: 'onFileDownload', name: 'onFileDownload' },
  { id: 'onFileClick', name: 'onFileClick' },
  { id: 'onCommand', name: 'onCommand' },
] as const;

const state = reactive({
  theme: 'ink-theme-default',
  mode: 'live',
  readonly: false,
  placeholder: '开始写作… 输入 / 唤起斜杠命令，按 Ctrl/⌘+P 打开命令面板',
  lineWidth: 'standard' as 'narrow' | 'standard' | 'wide' | 'full',
  contextMenu: true,
  titleBlock: true,
  title: 'InkMark Playground · 全功能演示',
  abstractBlock: true,
  abstract: PLAYGROUND_ABSTRACT,
  abstractCollapsed: false,
  focus: false,
  typewriter: false,
  typewriterRatio: 0.5,
  highlightActiveLine: false,
  outline: true,
  outlineMode: 'left' as 'left' | 'right' | 'floating',
  outlineCollapsed: false,
  outlineWidth: 220,
  outlineRail: true,
  outlineRailSide: 'left' as 'left' | 'right',
  outlineRailLength: 'uniform' as 'uniform' | 'level',
  toolbarMode: 'default' as 'default' | 'compact' | 'custom' | 'hidden',
  toolbarItems: [...fullToolbarItems],
  footer: true,
  footerItems: ['stats', 'focus', 'position', 'mode'] as string[],
  footerPlugin: false,
  aiOpen: false,
  aiTools: true,
  chinese: true,
  smartPunctuation: true,
  autoPair: true,
  autoPairChinese: true,
  justify: false,
  livePreview: true,
  highlightCode: true,
  lineNumbers: false,
  lineWrapping: true,
  fontSize: '' as number | '',
  tabSize: 2,
  spellcheck: false,
  mermaidTheme: 'default',
  locale: 'zh-CN' as 'zh-CN' | 'en-US',
  saveShortcut: true,
  debounce: 120,
  ariaLabel: 'InkMark Markdown 编辑器',
  emojiGroups: emojiGroupOptions.map((item) => item.id) as string[],
  resolveEmbed: true,
  resolveLink: true,
  resolveFile: true,
  uploadImage: false,
  uploadFile: false,
  uploadVideo: false,
  callbacks: [] as string[],
});

/** Playground 演示默认接入 DeepSeek flash（与首页 Hero 共用展示用配置） */
const DEEPSEEK_BASE_URL = DEMO_AI_BASE_URL;
const DEEPSEEK_MODEL = DEMO_AI_MODEL;
const DEEPSEEK_API_KEY = DEMO_AI_API_KEY;
const DEEPSEEK_MODELS_TEXT = DEMO_AI_MODELS.join(', ');

const aiForm = reactive({
  baseURL: DEEPSEEK_BASE_URL,
  apiKey: DEEPSEEK_API_KEY,
  model: DEEPSEEK_MODEL,
  modelsText: DEEPSEEK_MODELS_TEXT,
  temperature: 0.7,
  systemPrompt: '',
  provider: 'openai',
  timeoutMs: 60000,
  maxRetries: 1,
  headersText: '',
  mcpServersText: '',
  prompts: [] as Array<{ label: string; prompt: string; apply?: 'replace' | 'insert' | 'append' | ''; hidden?: boolean }>,
});

const customCss = ref(`.ink-root {
  --ink-content-width: 780px;
}
.ink-reading-host h1 {
  letter-spacing: -0.02em;
}`);

const eventLog = ref<Array<{ time: string; text: string }>>([]);
const stats = reactive({ chars: 0, lines: 0, events: 0 });

const designPreview =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="220"><rect width="480" height="220" rx="16" fill="#eef4ff"/><rect x="44" y="52" width="160" height="116" rx="12" fill="#0066ff"/><rect x="240" y="54" width="190" height="16" rx="8" fill="#b9c9e8"/><rect x="240" y="86" width="136" height="14" rx="7" fill="#cedbf2"/><circle cx="410" cy="166" r="32" fill="#00b4ff"/></svg>`,
  );

const longDocBuilder = () => {
  return meetingMarkdown + '\n' + longDocBlock.repeat(1000);
};

function log(text: string) {
  const now = new Date();
  const time = now.toLocaleTimeString('zh-CN', { hour12: false });
  eventLog.value = [{ time, text }, ...eventLog.value].slice(0, 30);
  stats.events++;
}

function refreshStats() {
  if (!instance.value) return;
  const value: string = instance.value.getValue();
  stats.chars = value.length;
  stats.lines = value ? value.split('\n').length : 0;
}

function openSettings() {
  const dialog = settingsDialog.value;
  if (!dialog || dialog.open) return;
  settingsOpen.value = true;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}

function closeSettings() {
  const dialog = settingsDialog.value;
  if (!dialog) return;
  if (dialog.open && typeof dialog.close === 'function') dialog.close();
  else {
    dialog.removeAttribute('open');
    settingsOpen.value = false;
  }
}

function toggleSettings() {
  if (settingsOpen.value) closeSettings();
  else openSettings();
}

function onSettingsClose() {
  settingsOpen.value = false;
}

function onSettingsBackdropClick(event: MouseEvent) {
  const dialog = settingsDialog.value;
  if (!dialog || event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  const inside =
    event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
  if (!inside) closeSettings();
}

function onThemeChange(theme: string) {
  state.theme = theme;
  instance.value?.setTheme(theme);
}

function onModeChange(mode: string) {
  state.mode = mode;
  instance.value?.setMode(mode);
}

const optionKeyMap: Record<string, string> = {
  chinese: 'chineseTypography',
  focus: 'focusMode',
};

function toggleOption(key: string) {
  if (!instance.value) return;
  const el = instance.value;
  if (key === 'focus') {
    state.focus = !state.focus;
    el.toggleFocusMode(state.focus);
    log(`专注模式：${state.focus ? '开启' : '关闭'}`);
    return;
  }
  if (key === 'typewriter') {
    state.typewriter = !state.typewriter;
    el.toggleTypewriter(state.typewriter);
    log(`打字机：${state.typewriter ? '开启' : '关闭'}`);
    return;
  }
  if (key === 'outline') {
    state.outline = !state.outline;
    el.toggleOutline(state.outline);
    log(`大纲：${state.outline ? '显示' : '隐藏'}`);
    return;
  }
  if (key === 'ai') {
    state.aiOpen = !state.aiOpen;
    el.toggleAi(state.aiOpen);
    return;
  }
  const store = state as unknown as Record<string, unknown>;
  store[key] = !store[key];
  const option = optionKeyMap[key] || key;
  el.configure({ [option]: store[key] } as any);
  log(`配置 ${option}：${store[key] ? '开启' : '关闭'}`);
}

function configureOption(patch: Record<string, unknown>, message?: string) {
  if (!instance.value) return;
  instance.value.configure(patch as any);
  if (message) log(message);
}

function applyLineWidth() {
  configureOption({ lineWidth: state.lineWidth }, `正文行宽：${state.lineWidth}`);
}

function applyPlaceholder() {
  configureOption({ placeholder: state.placeholder });
}

function applyAriaLabel() {
  configureOption({ ariaLabel: state.ariaLabel });
}

function applyTitle() {
  configureOption({ title: state.title });
}

function applyAbstract() {
  configureOption({ abstract: state.abstract });
}

function applyFontSize() {
  const raw = state.fontSize;
  const value = raw === '' || raw === null || !Number.isFinite(Number(raw)) ? undefined : Number(raw);
  configureOption({ fontSize: value }, value ? `字号：${value}px` : '字号：跟随主题变量');
}

function applyTabSize() {
  configureOption({ tabSize: Number(state.tabSize) }, `Tab 宽度：${state.tabSize}`);
}

function applyDebounce() {
  configureOption({ debounce: Number(state.debounce) }, `防抖：${state.debounce}ms`);
}

function applyTypewriterRatio() {
  configureOption({ typewriterRatio: Number(state.typewriterRatio) }, `打字机比例：${state.typewriterRatio}`);
}

function applyLocale() {
  configureOption({ locale: state.locale }, `界面语言：${state.locale}`);
}

function applyMermaidTheme() {
  configureOption({ mermaidTheme: state.mermaidTheme }, `Mermaid 主题：${state.mermaidTheme}`);
}

function applyOutlineRailLength() {
  configureOption({ outlineRailLength: state.outlineRailLength }, `刻度长度：${state.outlineRailLength}`);
}

function toggleEmojiGroup(id: string) {
  if (!instance.value) return;
  state.emojiGroups = state.emojiGroups.includes(id)
    ? state.emojiGroups.filter((item) => item !== id)
    : [...state.emojiGroups, id];
  const groups = emojiGroupOptions
    .filter((item) => state.emojiGroups.includes(item.id))
    .map((item) => item.group);
  instance.value.configure({ emojiGroups: groups });
  log(`表情包分组：${groups.map((g) => g.name).join(' / ') || '（无）'}`);
}

function demoResolveEmbed(target: string) {
  return target === '设计稿.png' ? { title: '设计稿.png', url: designPreview } : { title: target };
}

function demoResolveLink(target: string) {
  return target === 'ink-mark-preview.svg' ? designPreview : null;
}

function demoResolveFile(target: string) {
  if (target === '设计规范.pdf') {
    return {
      url:
        'data:text/plain;charset=utf-8,' +
        encodeURIComponent('InkMark 设计规范示例文件\n可在实际项目中替换为真实文件地址。\n'),
      name: '设计规范.pdf',
      size: 20480,
    };
  }
  return null;
}

function buildResolverPatch() {
  return {
    resolveEmbed: state.resolveEmbed ? demoResolveEmbed : undefined,
    resolveLink: state.resolveLink ? demoResolveLink : undefined,
    resolveFile: state.resolveFile ? demoResolveFile : undefined,
  };
}

function toggleResolver(key: 'resolveEmbed' | 'resolveLink' | 'resolveFile') {
  state[key] = !state[key];
  configureOption(buildResolverPatch(), `${key}：${state[key] ? '开启' : '关闭'}`);
}

async function demoUpload(
  file: File,
  _api?: unknown,
  context?: { onProgress?: (percent: number) => void },
) {
  for (const percent of [20, 45, 70, 90]) {
    context?.onProgress?.(percent);
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  context?.onProgress?.(100);
  const url = URL.createObjectURL(file);
  log(`上传回调：${file.name} → ${url}`);
  return url;
}

function buildUploadPatch() {
  return {
    uploadImage: state.uploadImage ? demoUpload : undefined,
    uploadFile: state.uploadFile ? demoUpload : undefined,
    uploadVideo: state.uploadVideo ? demoUpload : undefined,
  };
}

function toggleUpload(key: 'uploadImage' | 'uploadFile' | 'uploadVideo') {
  state[key] = !state[key];
  configureOption(buildUploadPatch(), `${key}：${state[key] ? '已配置演示上传回调' : '已关闭'}`);
}

function buildCallbackPatch() {
  const enabled = (id: string) => state.callbacks.includes(id);
  return {
    onChange: enabled('onChange') ? (value: string) => log(`onChange：${value.length} 字符`) : undefined,
    onTitleChange: enabled('onTitleChange') ? (title: string) => log(`onTitleChange：${title}`) : undefined,
    onAbstractChange: enabled('onAbstractChange')
      ? (abstract: string) => log(`onAbstractChange：${abstract.slice(0, 24)}…`)
      : undefined,
    onModeChange: enabled('onModeChange') ? (mode: string) => log(`onModeChange：${mode}`) : undefined,
    onThemeChange: enabled('onThemeChange') ? (theme: string) => log(`onThemeChange：${theme}`) : undefined,
    onSelectionChange: enabled('onSelectionChange')
      ? (selection: { from: number; to: number }) => log(`onSelectionChange：${selection.from}-${selection.to}`)
      : undefined,
    onSave: enabled('onSave') ? (value: string) => log(`onSave：${value.length} 字符`) : undefined,
    onLinkClick: enabled('onLinkClick') ? (target: string) => log(`onLinkClick：${target}`) : undefined,
    onFileDownload: enabled('onFileDownload') ? (file: { name: string }) => log(`onFileDownload：${file.name}`) : undefined,
    onFileClick: enabled('onFileClick') ? (file: { name: string }) => log(`onFileClick：${file.name}`) : undefined,
    onCommand: enabled('onCommand') ? (id: string) => log(`onCommand：${id}`) : undefined,
  };
}

function toggleCallback(id: string) {
  state.callbacks = state.callbacks.includes(id)
    ? state.callbacks.filter((item) => item !== id)
    : [...state.callbacks, id];
  configureOption(buildCallbackPatch(), `回调 ${id}：${state.callbacks.includes(id) ? '已配置' : '已关闭'}`);
}

function setOutlineMode(mode: 'left' | 'right' | 'floating') {
  state.outlineMode = mode;
  instance.value?.setOutlineMode(mode);
  log(`大纲布局：${mode}`);
}

function setOutlineRailSide(side: 'left' | 'right') {
  state.outlineRailSide = side;
  instance.value?.setOutlineRailSide(side);
  log(`章节刻度位置：${side}`);
}

function toggleOutlineCollapsed() {
  if (!instance.value) return;
  state.outlineCollapsed = !state.outlineCollapsed;
  instance.value.setOutlineCollapsed(state.outlineCollapsed);
  log(`大纲${state.outlineCollapsed ? '收起' : '展开'}`);
}

function toggleOutlineRail() {
  if (!instance.value) return;
  state.outlineRail = !state.outlineRail;
  instance.value.configure({ outlineRail: state.outlineRail });
  log(`章节刻度：${state.outlineRail ? '显示' : '隐藏'}`);
}

function applyOutlineWidth() {
  instance.value?.configure({ outlineWidth: Number(state.outlineWidth) });
}

function setToolbarMode(mode: 'default' | 'compact' | 'custom' | 'hidden') {
  if (!instance.value) return;
  state.toolbarMode = mode;
  const el = instance.value;
  if (mode === 'default') {
    state.toolbarItems = [...fullToolbarItems];
    el.configure({ toolbar: true });
    log('工具栏：默认完整配置');
  } else if (mode === 'hidden') {
    el.configure({ toolbar: false });
    log('工具栏：已隐藏');
  } else if (mode === 'compact') {
    state.toolbarItems = [...compactToolbarItems];
    el.configure({ toolbar: [...compactToolbarItems] });
    log('工具栏：精简配置');
  } else {
    el.configure({ toolbar: state.toolbarItems.length ? [...state.toolbarItems] : false });
    log(`工具栏：自定义功能列表（${state.toolbarItems.length} 项）`);
  }
}

function toggleToolbarItem(id: string) {
  if (!instance.value) return;
  const next = state.toolbarItems.includes(id)
    ? state.toolbarItems.filter((item) => item !== id)
    : fullToolbarItems.filter((key) => state.toolbarItems.includes(key) || key === id);
  state.toolbarItems = next;
  state.toolbarMode = next.length ? 'custom' : 'hidden';
  instance.value.configure({ toolbar: next.length ? [...next] : false });
  log(`工具栏功能列表已更新：${next.length} 项`);
}

function toggleFooter() {
  if (!instance.value) return;
  state.footer = !state.footer;
  instance.value.configure({ footer: state.footer });
  log(`页脚：${state.footer ? '显示' : '隐藏'}`);
}

function toggleFooterItem(id: string) {
  if (!instance.value) return;
  const next = state.footerItems.includes(id)
    ? state.footerItems.filter((item) => item !== id)
    : ['stats', 'focus', 'position', 'mode'].filter(
        (key) => state.footerItems.includes(key) || key === id,
      );
  state.footerItems = next;
  instance.value.configure({ footerItems: next as any });
  log(`页脚内容已更新：${next.join(' / ') || '（空）'}`);
}

function toggleFooterPlugin() {
  if (!instance.value) return;
  if (state.footerPlugin) {
    footerPluginDispose?.();
    footerPluginDispose = null;
    state.footerPlugin = false;
    log('页脚示例插件：已卸载');
    return;
  }
  if (!state.footer) {
    state.footer = true;
    instance.value.configure({ footer: true });
  }
  footerPluginDispose = instance.value.registerPlugin({
    name: 'playground-footer-plugin',
    install(ctx: any) {
      const badge = document.createElement('span');
      badge.className = 'pg-footer-plugin-badge';
      const update = (value: string) => {
        badge.textContent = `✦ 页脚插件 · ${value.length} 字符`;
      };
      update(instance.value?.getValue() || '');
      ctx.addStyle(
        '.pg-footer-plugin-badge { color: var(--ink-primary, #0066ff); font-weight: 600; }',
      );
      ctx.registerFooterItem({
        id: 'pg-footer-demo',
        align: 'right',
        order: 800,
        render: () => badge,
      });
      const off = ctx.on('change', ({ value }: { value: string }) => update(value));
      return () => off();
    },
  });
  state.footerPlugin = true;
  log('页脚示例插件：已通过 registerFooterItem 注册自定义页脚内容');
}

function parseJsonOption<T>(text: string, label: string): T | undefined | null {
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text) as T;
  } catch {
    log(`AI 配置错误：${label} 不是合法 JSON`);
    return null;
  }
}

function parseAiModelsText(text: string): string[] | undefined {
  const seen = new Set<string>();
  const models: string[] = [];
  for (const raw of (text || '').split(/[\n,，]+/)) {
    const name = raw.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    models.push(name);
  }
  return models.length ? models : undefined;
}

function buildAiConfigPatch() {
  const headers = parseJsonOption<Record<string, string>>(aiForm.headersText, 'headers');
  if (headers === null) return null;
  const mcpServers = parseJsonOption<unknown[]>(aiForm.mcpServersText, 'mcpServers');
  if (mcpServers === null) return null;
  return {
    baseURL: aiForm.baseURL.trim(),
    apiKey: aiForm.apiKey.trim(),
    model: aiForm.model.trim() || DEEPSEEK_MODEL,
    models: parseAiModelsText(aiForm.modelsText),
    temperature: Number(aiForm.temperature) || 0.7,
    systemPrompt: aiForm.systemPrompt.trim(),
    provider: aiForm.provider.trim() || 'openai',
    timeoutMs: Number(aiForm.timeoutMs) || 60000,
    maxRetries: Number.isFinite(Number(aiForm.maxRetries)) ? Number(aiForm.maxRetries) : 1,
    headers: headers || undefined,
    mcpServers: (mcpServers as any) || [],
  };
}

function cleanAiPromptDraft(): InkMarkAiPrompt[] {
  return aiForm.prompts
    .map((item) => ({
      label: (item.label || '').trim(),
      prompt: typeof item.prompt === 'string' ? item.prompt : '',
      ...(item.apply ? { apply: item.apply } : {}),
      ...(item.hidden ? { hidden: true } : {}),
    }))
    .filter((item) => item.label.length > 0);
}

function addAiPromptItem() {
  aiForm.prompts.push({ label: '新指令', prompt: '' });
  log('AI 快捷指令：新增一条（点击「应用配置」生效）');
}

function removeAiPromptItem(index: number) {
  if (index < 0 || index >= aiForm.prompts.length) return;
  aiForm.prompts.splice(index, 1);
  log('AI 快捷指令：已删除一条（点击「应用配置」生效）');
}

function moveAiPromptItem(index: number, delta: number) {
  const target = index + delta;
  if (index < 0 || index >= aiForm.prompts.length || target < 0 || target >= aiForm.prompts.length) return;
  [aiForm.prompts[index], aiForm.prompts[target]] = [aiForm.prompts[target], aiForm.prompts[index]];
  log('AI 快捷指令：顺序已调整（点击「应用配置」生效）');
}

function toggleAiPromptVisible(index: number, event: Event) {
  const checked = (event.target as HTMLInputElement).checked;
  if (index < 0 || index >= aiForm.prompts.length) return;
  if (checked) delete aiForm.prompts[index].hidden;
  else aiForm.prompts[index].hidden = true;
}

function resetAiPromptItems() {
  const el = instance.value;
  if (el) {
    el.resetAiPrompts();
    aiForm.prompts = el.getAiPrompts().map((item) => ({ ...item, apply: item.apply || '' }));
  } else {
    aiForm.prompts = [];
  }
  log('AI 快捷指令：已恢复默认并立即生效');
}

function applyAiConfig() {
  const el = instance.value;
  if (!el) return;
  const config = buildAiConfigPatch();
  if (!config) return;
  el.setAiConfig(config as any);
  const prompts = cleanAiPromptDraft();
  el.setAiPrompts(prompts);
  log(`AI 配置已更新：${config.baseURL} / ${config.model} / 快捷指令 ${prompts.length} 条`);
}

function usePreset(name: 'deepseek' | 'openai' | 'ollama') {
  if (name === 'deepseek') {
    aiForm.baseURL = DEEPSEEK_BASE_URL;
    aiForm.model = DEEPSEEK_MODEL;
    aiForm.modelsText = DEEPSEEK_MODELS_TEXT;
    aiForm.apiKey = DEEPSEEK_API_KEY;
    aiForm.temperature = 0.7;
  } else if (name === 'openai') {
    aiForm.baseURL = 'https://api.openai.com/v1';
    aiForm.model = 'gpt-4o-mini';
    aiForm.modelsText = 'gpt-4o-mini, gpt-4o';
    aiForm.apiKey = '';
    aiForm.temperature = 0.7;
  } else {
    aiForm.baseURL = 'http://127.0.0.1:11434/v1';
    aiForm.model = 'qwen2.5:7b';
    aiForm.modelsText = 'qwen2.5:7b';
    aiForm.apiKey = '';
    aiForm.temperature = 0.7;
  }
  applyAiConfig();
}

function openAiPanel() {
  if (!state.aiOpen) toggleOption('ai');
}

function loadDemo(kind: 'feature' | 'meeting' | 'long') {
  if (!instance.value) return;
  if (kind === 'long') {
    const doc = longDocBuilder();
    const t0 = performance.now();
    instance.value.setValue(doc);
    const cost = (performance.now() - t0).toFixed(1);
    log(`已载入约 ${Math.round(doc.length / 10000)} 万字符长文档，setValue 耗时 ${cost} ms`);
  } else {
    instance.value.setValue(kind === 'meeting' ? meetingMarkdown : demoMarkdown);
    log(kind === 'meeting' ? '已载入「会议纪要」示例' : '已恢复默认功能演示');
  }
  if (state.mode === 'reading') {
    // 阅读模式会在内容更新后自动重新渲染
  }
  refreshStats();
}

async function execute(id: string) {
  if (!instance.value) return;
  if (state.mode === 'reading' && ['para.callout', 'fmt.bold'].includes(id)) {
    // update local mode state when command switches to live automatically
  }
  await instance.value.executeCommand(id);
  refreshStats();
}

async function copyMarkdown() {
  if (!instance.value) return;
  const md: string = instance.value.getValue();
  try {
    await navigator.clipboard.writeText(md);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
    log(`已复制 Markdown 到剪贴板（${md.length} 字符）`);
  } catch {
    log('复制失败，请检查浏览器剪贴板权限');
  }
}

function applyCustomCss() {
  instance.value?.configure({ customCss: customCss.value });
  log('自定义 CSS 已应用到 Shadow DOM');
}

function installPlugin() {
  if (!instance.value || pluginInstalled.value) return;
  instance.value.registerPlugin({
    name: 'playground-demo-plugin',
    install(ctx: any) {
      ctx.registerCommand({
        id: 'pg.signature',
        label: '插入署名（示例插件）',
        icon: 'paragraph',
        keywords: 'signature 署名 示例 插件',
        run: (api: any) => api.appendText('\n\n---\n\n*由 InkMark Playground 示例插件生成*'),
      });
      ctx.registerSlashCommand({
        id: 'signature',
        label: '插入署名',
        description: '示例插件注册的斜杠命令',
        icon: 'paragraph',
        keywords: 'signature 署名',
        template: '\n\n*—— ${cursor}署名*\n',
      });
      ctx.addStyle('.ink-root { --ink-radius-lg: 12px; }');
    },
  });
  pluginInstalled.value = true;
  log('示例插件已安装：新增命令「insertSignature」与斜杠命令 /signature');
}

onMounted(async () => {
  try {
    await import('inkmark-editor');
    await nextTick();
    const el = editorRef.value as any;
    if (!el) return;
    // 等待自定义元素完成升级
    await new Promise((resolve) => setTimeout(resolve, 0));
    instance.value = el;
    const initialOptions = el.options || {};
    if (Array.isArray(initialOptions.aiPrompts)) {
      aiForm.prompts = initialOptions.aiPrompts.map((item: any) => ({ ...item, apply: item.apply || '' }));
    }
    if (Array.isArray(initialOptions.aiConfig?.models)) {
      aiForm.modelsText = initialOptions.aiConfig.models.join(', ');
    }
    if (initialOptions.aiConfig?.headers) aiForm.headersText = JSON.stringify(initialOptions.aiConfig.headers, null, 2);
    if (initialOptions.aiConfig?.mcpServers?.length) {
      aiForm.mcpServersText = JSON.stringify(initialOptions.aiConfig.mcpServers, null, 2);
    }
    const selectedEmojiGroups = emojiGroupOptions
      .filter((item) => state.emojiGroups.includes(item.id))
      .map((item) => item.group);
    const initialAiConfig = buildAiConfigPatch();
    el.configure({
      value: demoMarkdown,
      placeholder: state.placeholder,
      mode: state.mode,
      theme: state.theme,
      readonly: state.readonly,
      titleBlock: state.titleBlock,
      title: state.title,
      abstractBlock: state.abstractBlock,
      abstract: state.abstract,
      abstractCollapsed: state.abstractCollapsed,
      contextMenu: state.contextMenu,
      lineWidth: state.lineWidth,
      outline: state.outline,
      outlineMode: state.outlineMode,
      outlineCollapsed: state.outlineCollapsed,
      outlineWidth: state.outlineWidth,
      outlineRail: state.outlineRail,
      outlineRailSide: state.outlineRailSide,
      outlineRailLength: state.outlineRailLength,
      footer: state.footer,
      footerItems: [...state.footerItems] as any,
      emojiGroups: selectedEmojiGroups,
      customCss: customCss.value,
      aiConfig: initialAiConfig as any,
      aiOpen: false,
      aiTools: state.aiTools,
      focusMode: state.focus,
      typewriter: state.typewriter,
      typewriterRatio: state.typewriterRatio,
      highlightActiveLine: state.highlightActiveLine,
      lineNumbers: state.lineNumbers,
      lineWrapping: state.lineWrapping,
      ...(state.fontSize !== '' ? { fontSize: Number(state.fontSize) } : {}),
      tabSize: state.tabSize,
      spellcheck: state.spellcheck,
      chineseTypography: state.chinese,
      smartPunctuation: state.smartPunctuation,
      autoPair: state.autoPair,
      autoPairChinese: state.autoPairChinese,
      justify: state.justify,
      livePreview: state.livePreview,
      highlightCode: state.highlightCode,
      mermaidTheme: state.mermaidTheme,
      locale: state.locale,
      saveShortcut: state.saveShortcut,
      debounce: state.debounce,
      ariaLabel: state.ariaLabel,
      ...buildResolverPatch(),
      ...buildUploadPatch(),
      ...buildCallbackPatch(),
    });
    // 将初始光标放在正文段落（避免停在 frontmatter 内导致属性面板处于源码态）
    const bodyAnchor = demoMarkdown.indexOf('支持 **加粗**');
    const view = el.cmView;
    if (view && bodyAnchor > 0) {
      view.dispatch({ selection: { anchor: bodyAnchor + 2 } });
    }
    el.on('change', ({ value }: { value: string }) => {
      stats.chars = value.length;
      stats.lines = value ? value.split('\n').length : 0;
      if (stats.events < 6) log(`内容变化：${value.length} 字符`);
    });
    el.on('mode-change', ({ mode }: { mode: string }) => {
      state.mode = mode;
      log(`视图切换：${mode}`);
    });
    el.on('theme-change', ({ theme, previous }: { theme: string; previous: string }) => {
      state.theme = theme;
      log(`主题切换：${previous} → ${theme}`);
    });
    el.on('ai-toggle', ({ open }: { open: boolean }) => {
      state.aiOpen = open;
    });
    el.on('focus-change', ({ focusMode }: { focusMode: boolean }) => {
      state.focus = focusMode;
      log(`专注模式：${focusMode ? '开启' : '关闭'}`);
    });
    el.on('typewriter-change', ({ typewriter }: { typewriter: boolean }) => {
      state.typewriter = typewriter;
    });
    el.on('outline-mode-change', ({ mode }: { mode: any }) => {
      state.outlineMode = mode;
    });
    el.on('outline-collapse-change', ({ collapsed }: { collapsed: boolean }) => {
      state.outlineCollapsed = collapsed;
    });
    el.on('outline-rail-side-change', ({ side, visible }: { side: any; visible: boolean }) => {
      state.outlineRailSide = side;
      state.outlineRail = visible;
    });
    el.on('footer-change', ({ footer, items }: { footer: boolean; items: string[] }) => {
      state.footer = footer;
      state.footerItems = [...items];
    });
    el.on('title-change', ({ title }: { title: string }) => {
      state.title = title;
    });
    el.on('abstract-change', ({ abstract }: { abstract: string }) => {
      state.abstract = abstract;
    });
    el.on('abstract-collapse-change', ({ collapsed }: { collapsed: boolean }) => {
      state.abstractCollapsed = collapsed;
    });
    el.on('active-line-change', ({ highlightActiveLine }: { highlightActiveLine: boolean }) => {
      state.highlightActiveLine = highlightActiveLine;
    });
    el.on('line-width-change', ({ width }: { width: any }) => {
      state.lineWidth = width;
    });
    el.on('outline-change', ({ outline }: { outline: boolean }) => {
      state.outline = outline;
    });
    el.on('ai-message', ({ role, content }: { role: string; content: string }) => {
      log(`${role === 'user' ? '你' : 'AI'}：${content.slice(0, 42)}${content.length > 42 ? '…' : ''}`);
    });
    el.on('ai-error', ({ message }: { message: string }) => log(`AI 错误：${message}`));
    el.on('link-click', ({ target }: { target: string }) => log(`点击双链 / 嵌入：${target}`));
    el.on('file-click', ({ name }: { name: string }) => log(`点击文件卡片：${name}`));
    el.on('file-download', ({ name }: { name: string }) => log(`下载文件：${name}`));
    el.on('command', ({ id }: { id: string }) => log(`执行命令：${id}`));
    ready.value = true;
    refreshStats();
    log('Playground 已就绪，可开始体验所有功能');
  } catch (error) {
    console.error('[playground] mount failed', error);
    log('编辑器加载失败，请查看控制台日志');
  }
});

onBeforeUnmount(() => {
  footerPluginDispose?.();
  footerPluginDispose = null;
  instance.value = null;
});
</script>

<template>
  <div class="pg-layout">
    <div class="pg-backdrop" aria-hidden="true">
      <span class="pg-orb orb-1"></span>
      <span class="pg-orb orb-2"></span>
      <span class="pg-grid"></span>
    </div>

    <section class="pg-intro">
      <div>
        <span class="pg-eyebrow">LIVE PLAYGROUND · 无需安装</span>
        <h1>在线体验 <em>InkMark</em></h1>
        <p>
          下面是一个真实的 <code>&lt;ink-mark&gt;</code> Web Component 实例，默认文档全量展示了 InkMark 的全部功能：独立文章标题与摘要区、标题与折叠、行内格式与彩色高亮、全部 15 种标注、列表与任务、双链与嵌入、公式、Mermaid、表格、代码高亮、脚注、目录、右键菜单与快捷键等。切换主题、模式、注入自定义 CSS、配置 AI 接口，所有改动即时生效。
        </p>
      </div>
      <div class="pg-metrics">
        <div class="pg-metric"><b>{{ stats.chars.toLocaleString() }}</b><span>字符</span></div>
        <div class="pg-metric"><b>{{ stats.lines.toLocaleString() }}</b><span>行数</span></div>
        <div class="pg-metric"><b>{{ stats.events }}</b><span>事件</span></div>
      </div>
    </section>

    <main class="pg-workspace">
      <h1 class="pg-sr-only">InkMark Playground 在线体验</h1>
      <section class="pg-stage">
        <div class="pg-window">
          <div class="pg-editor-shell" :class="{ 'is-focused': state.focus }">
            <ink-mark ref="editorRef" class="pg-editor" theme="ink-theme-default"></ink-mark>
            <div v-if="!ready" class="pg-loading" role="status" aria-live="polite" aria-label="编辑器加载中">
              <span class="pg-loading-spinner" aria-hidden="true"></span>
              <span class="pg-loading-text">正在加载…</span>
            </div>
          </div>
        </div>
        <div class="pg-stage-foot">
          <span>💡 试试：在编辑器中输入 <code>/</code> 唤起斜杠命令，按 <code>Ctrl/⌘ + P</code> 打开命令面板</span>
          <span class="pg-foot-hint">数据仅在本地浏览器内存中，不会上传</span>
        </div>
      </section>

      <dialog
        id="pg-settings-dialog"
        ref="settingsDialog"
        class="pg-panel pg-settings-dialog"
        aria-label="编辑器设置"
        @close="onSettingsClose"
        @click="onSettingsBackdropClick"
      >
        <div class="pg-settings-shell">
          <aside class="pg-settings-nav">
            <div class="pg-settings-search">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4 4" />
              </svg>
              <input v-model="settingsQuery" type="text" placeholder="搜索设置项" aria-label="搜索设置项" />
            </div>
            <nav class="pg-settings-nav-list" aria-label="设置分类">
              <template v-for="group in settingsGroups" :key="group.label">
                <div class="pg-settings-group">{{ group.label }}</div>
                <button
                  v-for="item in group.items"
                  :key="item.id"
                  type="button"
                  class="pg-settings-nav-item"
                  :class="{ active: activeSettings === item.id }"
                  :aria-current="activeSettings === item.id ? 'true' : undefined"
                  @click="activeSettings = item.id"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path :d="item.icon" />
                  </svg>
                  <span>{{ item.label }}</span>
                </button>
              </template>
              <div v-if="!settingsGroups.length" class="pg-settings-empty">无匹配设置项</div>
            </nav>
          </aside>
          <section class="pg-settings-content">
            <button type="button" class="pg-dialog-close pg-settings-close" aria-label="关闭设置" @click="closeSettings">×</button>
            <header class="pg-settings-head">
              <h2 class="pg-dialog-title pg-settings-title">{{ activeSettingsSection.title }}</h2>
              <p class="pg-settings-subtitle">{{ activeSettingsSection.subtitle }}</p>
            </header>
            <div class="pg-dialog-body">
        <!-- 主题 -->
        <section v-show="activeSettings === 'theme'" class="pg-card">
          <h2>主题与语言<small>主题类名 / locale / mermaidTheme / highlightCode</small></h2>
          <div class="pg-theme-grid">
            <button
              v-for="t in themes"
              :key="t.id"
              type="button"
              class="pg-theme-btn"
              :class="{ active: state.theme === t.id }"
              @click="onThemeChange(t.id)"
            >
              <span class="pg-theme-dot" :style="{ background: t.dot }"></span>
              {{ t.name }}
            </button>
          </div>
          <div class="pg-switches">
            <button type="button" class="pg-switch" :class="{ on: state.highlightCode }" title="highlightCode：代码高亮" @click="toggleOption('highlightCode')">
              代码高亮
            </button>
          </div>
          <div class="pg-form">
            <label>
              <span>界面语言（locale）</span>
              <div class="pg-segmented">
                <button
                  v-for="loc in localeOptions"
                  :key="loc.id"
                  type="button"
                  :class="{ active: state.locale === loc.id }"
                  @click="state.locale = loc.id; applyLocale()"
                >
                  {{ loc.name }}
                </button>
              </div>
            </label>
            <label>
              <span>Mermaid 主题（mermaidTheme）</span>
              <select v-model="state.mermaidTheme" @change="applyMermaidTheme">
                <option v-for="m in mermaidThemeOptions" :key="m" :value="m">{{ m }}</option>
              </select>
            </label>
          </div>
        </section>

        <!-- 中文排版 -->
        <section v-show="activeSettings === 'typography'" class="pg-card">
          <h2>中文排版<small>chineseTypography / smartPunctuation / autoPair / autoPairChinese / justify</small></h2>
          <div class="pg-switches">
            <button type="button" class="pg-switch" :class="{ on: state.chinese }" title="chineseTypography：中文排版总开关" @click="toggleOption('chinese')">
              中文排版总开关
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.smartPunctuation }" title="smartPunctuation：智能标点" @click="toggleOption('smartPunctuation')">
              智能标点
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.autoPair }" title="autoPair：英文括号/引号自动配对" @click="toggleOption('autoPair')">
              英文括号配对
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.autoPairChinese }" title="autoPairChinese：中文全角括号/引号自动配对" @click="toggleOption('autoPairChinese')">
              中文括号配对
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.justify }" title="justify：两端对齐" @click="toggleOption('justify')">
              两端对齐
            </button>
          </div>
        </section>

        <!-- 表情包分组 -->
        <section v-show="activeSettings === 'emoji'" class="pg-card">
          <h2>表情包分组<small>emojiGroups（外部图片表情包）</small></h2>
          <div class="pg-switches">
            <button
              v-for="item in emojiGroupOptions"
              :key="item.id"
              type="button"
              class="pg-switch"
              :class="{ on: state.emojiGroups.includes(item.id) }"
              @click="toggleEmojiGroup(item.id)"
            >
              {{ item.name }}
            </button>
          </div>
          <p class="pg-note">关闭分组后会通过 <code>configure({ emojiGroups })</code> 即时移除对应分组；全部关闭时表情选择器仅保留基础表情。</p>
        </section>



        <!-- 模式与开关 -->
        <section v-show="activeSettings === 'view'" class="pg-card">
          <h2>视图与模式<small>mode / readonly / 行宽 / 专注 / 打字机 / 当前行</small></h2>
          <div class="pg-segmented">
            <button
              v-for="m in modes"
              :key="m.id"
              type="button"
              :class="{ active: state.mode === m.id }"
              @click="onModeChange(m.id)"
            >
              {{ m.name }}
            </button>
          </div>
          <div class="pg-switches">
            <button type="button" class="pg-switch" :class="{ on: state.readonly }" title="readonly：只读模式" @click="toggleOption('readonly')">
              只读
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.livePreview }" title="livePreview：实时预览（live-preview）" @click="toggleOption('livePreview')">
              实时预览
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.focus }" title="只亮当前块，其余淡化 (F8)" @click="toggleOption('focus')">
              专注模式 (F8)
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.typewriter }" title="光标保持在视野指定比例处 (F9)" @click="toggleOption('typewriter')">
              打字机 (F9)
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.highlightActiveLine }" title="highlightActiveLine：高亮当前行 (F10)" @click="toggleOption('highlightActiveLine')">
              高亮当前行 (F10)
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.aiOpen }" @click="toggleOption('ai')">
              AI 助手
            </button>
          </div>
          <div class="pg-form">
            <label>
              <span>正文行宽（lineWidth）</span>
              <div class="pg-segmented">
                <button
                  v-for="w in lineWidthOptions"
                  :key="w.id"
                  type="button"
                  :class="{ active: state.lineWidth === w.id }"
                  @click="state.lineWidth = w.id; applyLineWidth()"
                >
                  {{ w.name }}
                </button>
              </div>
            </label>
            <label>
              <span>打字机光标比例 {{ Number(state.typewriterRatio).toFixed(2) }}（typewriterRatio）</span>
              <input v-model.number="state.typewriterRatio" type="range" min="0.4" max="0.7" step="0.05" @input="applyTypewriterRatio" />
            </label>
          </div>
        </section>

        <!-- 编辑体验 -->
        <section v-show="activeSettings === 'editing'" class="pg-card">
          <h2>编辑体验<small>行号 / 换行 / 字号 / Tab / 拼写 / 占位符 / 防抖</small></h2>
          <div class="pg-switches">
            <button type="button" class="pg-switch" :class="{ on: state.lineNumbers }" title="lineNumbers：显示行号" @click="toggleOption('lineNumbers')">
              显示行号
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.lineWrapping }" title="lineWrapping：自动换行" @click="toggleOption('lineWrapping')">
              自动换行
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.spellcheck }" title="spellcheck：拼写检查" @click="toggleOption('spellcheck')">
              拼写检查
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.saveShortcut }" title="saveShortcut：保存快捷键" @click="toggleOption('saveShortcut')">
              保存快捷键
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.contextMenu }" title="contextMenu：右键菜单" @click="toggleOption('contextMenu')">
              右键菜单
            </button>
          </div>
          <div class="pg-form">
            <label>
              <span>空文档占位文本（placeholder）</span>
              <input v-model="state.placeholder" type="text" spellcheck="false" @input="applyPlaceholder" />
            </label>
            <label>
              <span>编辑器字号 px（fontSize，留空跟随主题变量）</span>
              <input v-model.number="state.fontSize" type="number" min="12" max="28" step="1" placeholder="跟随主题" @input="applyFontSize" />
            </label>
            <label>
              <span>Tab 宽度（tabSize，1–8）</span>
              <input v-model.number="state.tabSize" type="number" min="1" max="8" step="1" @input="applyTabSize" />
            </label>
            <label>
              <span>刷新防抖 ms（debounce，0–2000）</span>
              <input v-model.number="state.debounce" type="number" min="0" max="2000" step="10" @input="applyDebounce" />
            </label>
            <label>
              <span>编辑区无障碍标签（ariaLabel）</span>
              <input v-model="state.ariaLabel" type="text" spellcheck="false" @input="applyAriaLabel" />
            </label>
          </div>
        </section>

        <!-- 标题与摘要 -->
        <section v-show="activeSettings === 'content'" class="pg-card">
          <h2>标题与摘要<small>titleBlock / title / abstractBlock / abstract / abstractCollapsed</small></h2>
          <div class="pg-switches">
            <button type="button" class="pg-switch" :class="{ on: state.titleBlock }" title="titleBlock：独立文章标题块" @click="toggleOption('titleBlock')">
              显示标题块
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.abstractBlock }" title="abstractBlock：独立文章摘要区" @click="toggleOption('abstractBlock')">
              显示摘要区
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.abstractCollapsed }" title="abstractCollapsed：摘要区收起" @click="toggleOption('abstractCollapsed')">
              摘要收起
            </button>
          </div>
          <div class="pg-form">
            <label>
              <span>标题内容（title）</span>
              <input v-model="state.title" type="text" spellcheck="false" @input="applyTitle" />
            </label>
            <label class="pg-field-wide">
              <span>摘要内容（abstract）</span>
              <textarea
                v-model="state.abstract"
                class="pg-ai-prompt-input"
                rows="4"
                spellcheck="false"
                @input="applyAbstract"
              ></textarea>
            </label>
          </div>
          <p class="pg-note">标题块与摘要区内容独立于正文 Markdown（可通过 <code>getTitle / setTitle / getAbstract / setAbstract</code> 读写）。</p>
        </section>





        <!-- 大纲与刻度 -->
        <section v-show="activeSettings === 'outline'" class="pg-card">
          <h2>大纲与章节刻度<small>显示 / 布局 / 收起展开 / 刻度位置与长度</small></h2>
          <div class="pg-switches">
            <button type="button" class="pg-switch" :class="{ on: state.outline }" @click="toggleOption('outline')">
              显示大纲
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.outlineCollapsed }" @click="toggleOutlineCollapsed">
              {{ state.outlineCollapsed ? '展开大纲' : '收起大纲' }}
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.outlineRail }" @click="toggleOutlineRail">
              显示章节刻度
            </button>
          </div>
          <div class="pg-form">
            <label>
              <span>大纲布局（三种模式均可收起展开）</span>
              <div class="pg-segmented">
                <button
                  v-for="m in outlineModes"
                  :key="m.id"
                  type="button"
                  :class="{ active: state.outlineMode === m.id }"
                  @click="setOutlineMode(m.id)"
                >
                  {{ m.name }}
                </button>
              </div>
            </label>
            <label>
              <span>章节刻度位置（隐藏请关闭「显示章节刻度」）</span>
              <div class="pg-segmented">
                <button
                  v-for="side in railSides"
                  :key="side.id"
                  type="button"
                  :class="{ active: state.outlineRailSide === side.id }"
                  @click="setOutlineRailSide(side.id)"
                >
                  {{ side.name }}
                </button>
              </div>
            </label>
            <label>
              <span>刻度长度（outlineRailLength）</span>
              <div class="pg-segmented">
                <button
                  v-for="len in railLengthOptions"
                  :key="len.id"
                  type="button"
                  :class="{ active: state.outlineRailLength === len.id }"
                  @click="state.outlineRailLength = len.id; applyOutlineRailLength()"
                >
                  {{ len.name }}
                </button>
              </div>
            </label>
            <label>
              <span>大纲宽度 {{ Number(state.outlineWidth) }} px</span>
              <input v-model.number="state.outlineWidth" type="range" min="160" max="360" step="10" @input="applyOutlineWidth" />
            </label>
          </div>
        </section>

        <!-- 工具栏与页脚 -->
        <section v-show="activeSettings === 'toolbar'" class="pg-card">
          <h2>工具栏与页脚<small>功能列表 / 展示内容 / 自定义插件</small></h2>
          <div class="pg-form">
            <label>
              <span>工具栏配置（选择加载哪些功能列表，「自定义」可逐项开关）</span>
              <div class="pg-segmented">
                <button
                  v-for="m in toolbarModes"
                  :key="m.id"
                  type="button"
                  :class="{ active: state.toolbarMode === m.id }"
                  @click="setToolbarMode(m.id)"
                >
                  {{ m.name }}
                </button>
              </div>
            </label>
          </div>
          <div v-if="state.toolbarMode === 'custom'" class="pg-switches">
            <button
              v-for="item in toolbarFeatureOptions"
              :key="item.id"
              type="button"
              class="pg-switch"
              :class="{ on: state.toolbarItems.includes(item.id) }"
              @click="toggleToolbarItem(item.id)"
            >
              {{ item.name }}
            </button>
          </div>
          <div class="pg-switches">
            <button type="button" class="pg-switch" :class="{ on: state.footer }" @click="toggleFooter">
              显示页脚
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.footerPlugin }" @click="toggleFooterPlugin">
              页脚示例插件
            </button>
          </div>
          <div class="pg-switches">
            <button
              v-for="item in footerItemOptions"
              :key="item.id"
              type="button"
              class="pg-switch"
              :class="{ on: state.footerItems.includes(item.id) }"
              @click="toggleFooterItem(item.id)"
            >
              {{ item.name }}
            </button>
          </div>
          <p class="pg-note">页脚支持配置显示/隐藏与展示内容；示例插件通过 <code>ctx.registerFooterItem()</code> 添加自定义页脚项。</p>
        </section>

        <!-- AI 配置 -->
        <section v-show="activeSettings === 'ai'" class="pg-card">
          <h2>AI 助手配置<small>aiConfig（含 models）/ aiTools / aiPrompts / aiOpen</small></h2>
          <div class="pg-switches">
            <button type="button" class="pg-switch" :class="{ on: state.aiOpen }" title="aiOpen：打开 AI 对话弹窗" @click="toggleOption('ai')">
              打开 AI 对话弹窗
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.aiTools }" title="aiTools：向模型开放内置编辑器工具" @click="toggleOption('aiTools')">
              开放内置编辑器工具
            </button>
          </div>
          <div class="pg-form">
            <label>
              <span>baseURL</span>
              <input v-model="aiForm.baseURL" type="text" spellcheck="false" placeholder="https://api.deepseek.com" />
            </label>
            <label>
              <span>API Key</span>
              <input v-model="aiForm.apiKey" type="password" spellcheck="false" autocomplete="off" placeholder="sk-...（本地可留空）" />
            </label>
            <label>
              <span>Provider（provider）</span>
              <input v-model="aiForm.provider" type="text" spellcheck="false" placeholder="openai" />
            </label>
            <div class="pg-form-row">
              <label>
                <span>模型（model）</span>
                <input v-model="aiForm.model" type="text" spellcheck="false" placeholder="deepseek-flash" />
              </label>
              <label class="pg-temp">
                <span>温度 {{ Number(aiForm.temperature).toFixed(1) }}（temperature）</span>
                <input v-model.number="aiForm.temperature" type="range" min="0" max="2" step="0.1" />
              </label>
            </div>
            <label class="pg-field-wide">
              <span>多模型切换列表（models，逗号或换行分隔；至少两个时弹窗标题栏显示模型切换按钮）</span>
              <input
                v-model="aiForm.modelsText"
                type="text"
                spellcheck="false"
                placeholder="例如：deepseek-flash, deepseek-chat, deepseek-reasoner"
              />
            </label>
            <div class="pg-form-row">
              <label>
                <span>请求超时 ms（timeoutMs）</span>
                <input v-model.number="aiForm.timeoutMs" type="number" min="1000" max="600000" step="1000" />
              </label>
              <label>
                <span>最大重试次数（maxRetries）</span>
                <input v-model.number="aiForm.maxRetries" type="number" min="0" max="5" step="1" />
              </label>
            </div>
            <label class="pg-field-wide">
              <span>系统提示词（systemPrompt，留空使用内置默认）</span>
              <textarea
                v-model="aiForm.systemPrompt"
                class="pg-ai-prompt-input"
                rows="4"
                spellcheck="false"
                placeholder="留空则回退内置系统提示词（已包含 InkMark 扩展语法说明）；填写后将完全覆盖内置提示词"
              ></textarea>
            </label>
            <label class="pg-field-wide">
              <span>附加请求头 JSON（headers）</span>
              <textarea
                v-model="aiForm.headersText"
                class="pg-ai-prompt-input pg-compact-input"
                rows="2"
                spellcheck="false"
                placeholder='例如：{"X-Tenant":"demo"}'
              ></textarea>
            </label>
            <label class="pg-field-wide">
              <span>MCP 服务 JSON（mcpServers）</span>
              <textarea
                v-model="aiForm.mcpServersText"
                class="pg-ai-prompt-input pg-compact-input"
                rows="3"
                spellcheck="false"
                placeholder='例如：[{"name":"demo","url":"https://example.com/mcp"}]'
              ></textarea>
            </label>
            <div class="pg-field-wide pg-ai-prompts-field">
              <span class="pg-ai-prompts-title" v-pre>AI 快捷指令（aiPrompts：新增 / 编辑 / 显示隐藏 / 排序 / 删除 / 恢复默认，支持 {{ selection }} / {{ document }} / {{ title }} / {{ abstract }} / {{ input }} 模板变量与 /ai 斜杠命令）</span>
              <div class="pg-ai-prompts">
                <div v-if="!aiForm.prompts.length" class="pg-ai-prompts-empty">暂无快捷指令，点击下方「新增快捷指令」添加。</div>
                <div v-for="(item, index) in aiForm.prompts" :key="index" class="pg-ai-prompt-row" :class="{ 'is-hidden': item.hidden }">
                  <div class="pg-ai-prompt-head">
                    <input v-model="item.label" type="text" placeholder="显示名称" aria-label="快捷指令名称" />
                    <select v-model="item.apply" aria-label="应用方式">
                      <option value="">仅输出</option>
                      <option value="replace">替换选区</option>
                      <option value="insert">插入光标</option>
                      <option value="append">追加文末</option>
                    </select>
                    <label class="pg-ai-prompt-show">
                      <input type="checkbox" :checked="!item.hidden" @change="toggleAiPromptVisible(index, $event)" />
                      显示
                    </label>
                    <div class="pg-ai-prompt-btns">
                      <button type="button" :disabled="index === 0" title="上移" aria-label="上移" @click="moveAiPromptItem(index, -1)">↑</button>
                      <button type="button" :disabled="index === aiForm.prompts.length - 1" title="下移" aria-label="下移" @click="moveAiPromptItem(index, 1)">↓</button>
                      <button type="button" title="删除" aria-label="删除" @click="removeAiPromptItem(index)">×</button>
                    </div>
                  </div>
                  <textarea
                    v-model="item.prompt"
                    class="pg-ai-prompt-input pg-ai-prompt-prompt"
                    rows="2"
                    spellcheck="false"
                    placeholder="提示词内容，支持 {{selection}} / {{document}} / {{title}} / {{abstract}} / {{input}}"
                  ></textarea>
                </div>
              </div>
              <div class="pg-ai-prompts-actions">
                <button type="button" @click="addAiPromptItem">+ 新增快捷指令</button>
                <button type="button" @click="resetAiPromptItems">恢复默认</button>
              </div>
            </div>
          </div>
          <div class="pg-presets">
            <button type="button" @click="usePreset('deepseek')">DeepSeek 预设</button>
            <button type="button" @click="usePreset('openai')">OpenAI 预设</button>
            <button type="button" @click="usePreset('ollama')">Ollama 预设</button>
            <button type="button" class="primary" @click="applyAiConfig">应用配置</button>
            <button type="button" @click="openAiPanel">打开 AI 对话</button>
          </div>
          <p class="pg-note">演示默认接入 DeepSeek <code>deepseek-flash</code>（与首页 Hero 预览共用展示用配置，额度受限），可在「多模型切换列表」中配置多个模型并在对话弹窗标题栏快速切换；对话弹窗支持自由拖拽 / 左右停靠侧栏并限制宽度（<code>--ink-ai-dock-min-width</code> / <code>--ink-ai-dock-max-width</code>）。Key 仅保存在当前页面内存中，不会写入 localStorage 或日志。前端源码中的 Key 会随演示页面公开，生产环境请改用后端代理。</p>
        </section>

        <!-- 回调与解析 -->
        <section v-show="activeSettings === 'integrations'" class="pg-card">
          <h2>回调与解析示例<small>resolve* / upload* / on*</small></h2>
          <p class="pg-note">解析器回调（演示文档中的双链、嵌入与文件卡片解析）：</p>
          <div class="pg-switches">
            <button type="button" class="pg-switch" :class="{ on: state.resolveEmbed }" @click="toggleResolver('resolveEmbed')">
              resolveEmbed
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.resolveLink }" @click="toggleResolver('resolveLink')">
              resolveLink
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.resolveFile }" @click="toggleResolver('resolveFile')">
              resolveFile
            </button>
          </div>
          <p class="pg-note">媒体上传回调（开启后图片/文件/视频插入对话框与编辑弹窗显示本地上传按钮，演示使用临时 <code>blob:</code> 链接并通过 <code>context.onProgress</code> 模拟 0–100% 上传进度）：</p>
          <div class="pg-switches">
            <button type="button" class="pg-switch" :class="{ on: state.uploadImage }" @click="toggleUpload('uploadImage')">
              uploadImage
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.uploadFile }" @click="toggleUpload('uploadFile')">
              uploadFile
            </button>
            <button type="button" class="pg-switch" :class="{ on: state.uploadVideo }" @click="toggleUpload('uploadVideo')">
              uploadVideo
            </button>
          </div>
          <p class="pg-note">事件回调（开启后触发时写入右侧事件日志）：</p>
          <div class="pg-switches">
            <button
              v-for="item in callbackOptions"
              :key="item.id"
              type="button"
              class="pg-switch"
              :class="{ on: state.callbacks.includes(item.id) }"
              @click="toggleCallback(item.id)"
            >
              {{ item.name }}
            </button>
          </div>
        </section>



        <!-- 示例内容 & 命令 -->
        <section v-show="activeSettings === 'actions'" class="pg-card">
          <h2>示例内容与快捷操作<small>value 文档内容 / 快捷操作 / 示例插件</small></h2>
          <div class="pg-presets">
            <button type="button" @click="loadDemo('feature')">功能演示</button>
            <button type="button" @click="loadDemo('meeting')">会议纪要</button>
            <button type="button" @click="loadDemo('long')">长文档性能（约 50 万字符）</button>
          </div>
          <div class="pg-presets">
            <button type="button" @click="execute('para.callout')">插入标注</button>
            <button type="button" @click="execute('fmt.bold')">加粗选区</button>
            <button type="button" @click="execute('para.mermaid')">插入 Mermaid</button>
            <button type="button" @click="execute('para.table')">插入表格</button>
            <button type="button" @click="execute('fmt.imageBlock')">插入图片</button>
            <button type="button" @click="execute('fmt.videoLocal')">插入视频</button>
            <button type="button" @click="execute('fmt.fileLocal')">插入文件</button>
            <button type="button" @click="copyMarkdown">{{ copied ? '✓ 已复制 Markdown' : '复制 Markdown' }}</button>
            <button type="button" :disabled="pluginInstalled" @click="installPlugin">
              {{ pluginInstalled ? '示例插件已安装' : '注册示例插件' }}
            </button>
          </div>
        </section>

        <!-- 自定义 CSS -->
        <section v-show="activeSettings === 'css'" class="pg-card">
          <h2>自定义 CSS<small>通过 customCss 注入 Shadow DOM</small></h2>
          <textarea v-model="customCss" class="pg-css" rows="5" spellcheck="false" aria-label="自定义 CSS"></textarea>
          <div class="pg-presets">
            <button type="button" class="primary" @click="applyCustomCss">应用自定义 CSS</button>
          </div>
        </section>

        <!-- 事件日志 -->
        <section v-show="activeSettings === 'events'" class="pg-card">
          <h2>
            实时事件
            <small>{{ eventLog.length }} 条</small>
          </h2>
          <div class="pg-log">
            <div v-if="!eventLog.length" class="pg-log-empty">等待事件…</div>
            <div v-for="(item, index) in eventLog" :key="index" class="pg-log-row">
              <span class="pg-log-time">{{ item.time }}</span>
              <span class="pg-log-text">{{ item.text }}</span>
            </div>
          </div>
        </section>
            </div>
          </section>
        </div>
      </dialog>
    </main>

    <button
      class="pg-settings-toggle pg-settings-floating"
      type="button"
      aria-haspopup="dialog"
      aria-controls="pg-settings-dialog"
      :aria-expanded="settingsOpen"
      title="编辑器设置"
      @click="toggleSettings"
    >
      <svg class="pg-settings-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>
        <circle cx="12" cy="12" r="3"/>
      </svg>
      设置
    </button>

    <footer class="pg-footer">
      <span>InkMark Playground · <code>inkmark-editor</code></span>
      <span>MIT © 2026 ztyangt</span>
    </footer>
  </div>
</template>
