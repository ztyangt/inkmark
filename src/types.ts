import type { MarkdownIt } from 'markdown-it';

/**
 * InkMark 公共类型定义
 * 所有对外暴露的配置、事件、扩展接口集中在此文件，便于类型提示与维护。
 */

/** 编辑器视图模式：实时预览（所见即所得）/ 源码 / 阅读 */
export type InkMarkMode = 'live' | 'source' | 'reading';

/** 正文行宽预设 */
export type InkMarkLineWidth = 'narrow' | 'standard' | 'wide' | 'full';

/** 内置界面语言 */
export type InkMarkLocale = 'zh-CN' | 'en-US';

/** 大纲布局模式：靠左 / 靠右 / 悬浮 */
export type InkMarkOutlineMode = 'left' | 'right' | 'floating';

/** 章节刻度所在侧 */
export type InkMarkRailSide = 'left' | 'right';

/** 页脚（底部状态栏）内置内容项 */
export type InkMarkFooterItemKey = 'stats' | 'focus' | 'position' | 'mode';

/** 页脚自定义项的渲染上下文 */
export interface InkMarkFooterRenderContext {
  editor: InkMarkEditorApi;
  locale: InkMarkLocale;
}

/** 外部表情包条目：注入的表情都按图片处理（选择后插入标准 Markdown 图片 ![name](url)） */
export interface InkMarkEmojiItem {
  /** 表情名称（用于搜索、悬浮提示与插入后的 alt 文本） */
  name: string;
  /** 图片链接（http(s) / data:image / blob: / 相对路径） */
  url: string;
  /** 可选短码 / 别名（用于搜索与提示） */
  code?: string;
  /** 额外搜索关键词（空格分隔） */
  keywords?: string;
}

/** 外部表情包分组（通过 configure({ emojiGroups }) 注入，显示在表情选择器分组标签中） */
export interface InkMarkEmojiGroup {
  /** 分组唯一 id（重复 id 仅保留首个；缺省时自动生成） */
  id: string;
  /** 分组名称（显示在分组标签） */
  name: string;
  /** 分组图标：文本 / emoji，或图片链接；省略时使用首项图片缩略图（无条目时用名称首字） */
  icon?: string;
  /** 该组表情条目（图片链接非法的条目会被忽略） */
  items: InkMarkEmojiItem[];
}

/** 页脚自定义项（插件或 API 注册） */
export interface InkMarkFooterItem {
  /** 唯一 id */
  id: string;
  /** 位于页脚左侧或右侧，默认 left */
  align?: 'left' | 'right';
  /** 排序值（越小越靠前；内置项沿用 footerItems 顺序） */
  order?: number;
  /** 渲染内容：返回纯文本或 DOM 元素；返回 null/undefined 时不渲染 */
  render: (context: InkMarkFooterRenderContext) => string | HTMLElement | null | undefined;
}

/**
 * 可单独注入自定义样式的界面块（样式作用域）：
 * - all：注入到主 Shadow DOM 与全部子组件 Shadow DOM（默认）
 * - root：主 Shadow DOM（编辑区/阅读区/块手柄/弹层宿主）
 * - toolbar / outline / outline-rail / statusbar / search / command-palette / ai / slash / pickers / context-menu
 */
export type InkMarkStyleTarget =
  | 'all'
  | 'root'
  | 'toolbar'
  | 'outline'
  | 'outline-rail'
  | 'statusbar'
  | 'search'
  | 'command-palette'
  | 'ai'
  | 'slash'
  | 'pickers'
  | 'context-menu';

/** AI 服务配置（默认 OpenAI /v1/chat/completions 协议，可通过 provider 接入自定义适配器） */
export interface InkMarkAiConfig {
  /** 接口根地址，兼容 /v1 形式，例如 https://api.openai.com/v1 */
  baseURL: string;
  /** API Key；本地 Ollama 等可留空 */
  apiKey: string;
  /** 模型名称 */
  model: string;
  /** 采样温度 0-2 */
  temperature: number;
  /** 系统提示词；留空或未设置时回退内置 DEFAULT_AI_SYSTEM_PROMPT */
  systemPrompt: string;
  /** 附加请求头（可选） */
  headers?: Record<string, string>;
  /** AI Provider 名称（默认 'openai'，对应内置 OpenAI 兼容协议；可用 registerAiProvider 注册自定义协议适配器） */
  provider?: string;
  /** 单次请求超时时间（ms，默认 60000，范围 1000–600000） */
  timeoutMs?: number;
  /** 失败自动重试次数（默认 1，范围 0–5；仅在尚未输出任何内容前重试网络错误、超时、408/409/425/429/5xx） */
  maxRetries?: number;
  /** 外接 HTTP MCP 服务列表：自动握手、发现 tools/list 并合并到内置工具循环 */
  mcpServers?: InkMarkAiMcpServer[];
  /** 可选：多模型快速切换列表（同一 Provider 下的模型名列表；面板标题栏可切换当前 model） */
  models?: string[];
}

/** 外接 HTTP MCP 服务配置（Streamable HTTP / JSON-RPC 2.0） */
export interface InkMarkAiMcpServer {
  /** 服务名称（用于工具命名空间 mcp__<name>__<tool>，缺省自动生成） */
  name?: string;
  /** MCP HTTP 端点地址（POST JSON-RPC） */
  url: string;
  /** 附加请求头（如 Authorization） */
  headers?: Record<string, string>;
  /** 单次 MCP 请求超时（ms，默认 15000，范围 1000–120000） */
  timeoutMs?: number;
}

/** AI 多模态内容片段（OpenAI 兼容 content 数组） */
export type InkMarkAiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } };

/** AI 消息（支持 OpenAI 风格的 tool_calls / tool 结果消息与多模态 content 数组） */
export interface InkMarkAiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | InkMarkAiContentPart[];
  /** assistant 发起的工具调用（可选） */
  tool_calls?: InkMarkAiToolCall[];
  /** role=tool 对应的调用 id（可选） */
  tool_call_id?: string;
  /** role=tool 对应的工具名称（可选） */
  name?: string;
}

/** AI 工具调用（OpenAI function calling 风格） */
export interface InkMarkAiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    /** JSON 字符串形式的参数 */
    arguments: string;
  };
}

/** AI 工具定义（OpenAI function calling 风格） */
export interface InkMarkAiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
}

/** AI Provider 单次对话请求 */
export interface InkMarkAiProviderRequest {
  config: InkMarkAiConfig;
  messages: InkMarkAiMessage[];
  tools?: InkMarkAiToolDefinition[];
  signal?: AbortSignal;
  onDelta?: (delta: string, full: string) => void;
  /** 思考过程（reasoning_content / reasoning）流式增量回调 */
  onReasoning?: (delta: string, full: string) => void;
}

/** AI Provider 单次对话结果 */
export interface InkMarkAiProviderResult {
  content: string;
  /** 思考过程（reasoning_content / reasoning）；无则为空 */
  reasoning?: string;
  toolCalls?: InkMarkAiToolCall[];
  finishReason?: string;
}

/** AI Provider 协议适配器（默认内置 'openai'，自定义协议可通过 registerAiProvider 注册） */
export interface InkMarkAiProvider {
  chat(request: InkMarkAiProviderRequest): Promise<InkMarkAiProviderResult>;
}

/** AI 快捷指令 */
export interface InkMarkAiPrompt {
  label: string;
  prompt: string;
  /** 结果应用方式：replace 替换选区 / insert 插入光标处 / append 追加文末 */
  apply?: 'replace' | 'insert' | 'append';
  /** 是否隐藏（快捷指令管理面板中可切换显示/隐藏） */
  hidden?: boolean;
}

/** AI @ 引用上下文条目（文档块 / 选区 / 标题 / 摘要 / 全文） */
export interface InkMarkAiMention {
  id: string;
  label: string;
  kind: 'document' | 'selection' | 'title' | 'abstract' | 'heading' | 'block';
  content: string;
  detail?: string;
}

/** AI 对话附件（文本内容或图片 data URL） */
export interface InkMarkAiAttachment {
  id: string;
  name: string;
  kind: 'text' | 'image';
  content: string;
  mime?: string;
  size?: number;
}

/** 嵌入解析结果：用于 ![[...]] 或图片解析 */
export interface InkMarkEmbedResult {
  title?: string;
  /** 安全的 HTML 片段（会经过 DOMPurify 清洗） */
  html?: string;
  /** 图片/媒体 URL */
  url?: string;
  /** 点击后打开的链接 */
  href?: string;
}

/** 文件大类（用于选择专属 SVG 图标与类型名称） */
export type InkMarkFileKind =
  | 'pdf'
  | 'word'
  | 'excel'
  | 'ppt'
  | 'archive'
  | 'audio'
  | 'video'
  | 'image'
  | 'markdown'
  | 'text'
  | 'html'
  | 'code'
  | 'font'
  | 'design'
  | 'ebook'
  | 'package'
  | 'file';

/** 文件块解析结果（由 resolveFile 回调返回） */
export interface InkMarkFileResult {
  /** 下载 / 打开地址 */
  url?: string;
  /** 覆盖显示的文件名 */
  name?: string;
  /** 文件大小（字节），用于卡片元信息展示 */
  size?: number;
}

/** 文件块信息（事件与回调中携带） */
export interface InkMarkFileInfo {
  /** 文件名 */
  name: string;
  /** 下载 / 打开地址（已解析） */
  url: string;
  /** 源码中的原始目标（文件名或地址） */
  target: string;
  /** 扩展名（小写，不含点） */
  ext: string;
  /** 文件大类 */
  kind: InkMarkFileKind;
  /** 文件大小（字节，可选） */
  size?: number;
}

/** 标题（大纲条目） */
export interface InkMarkHeading {
  level: number;
  text: string;
  /** 文档内偏移 */
  pos: number;
  /** 阅读模式渲染后的 DOM id */
  id: string;
}

/** 上传上下文：上传函数可在上传过程中调用 onProgress 上报 0–100 的进度 */
export interface InkMarkUploadContext {
  onProgress?: (percent: number) => void;
}

/** 媒体上传回调（图片 / 文件 / 视频通用签名） */
export type InkMarkUploadHandler = (
  file: File,
  editor: InkMarkEditorApi,
  context: InkMarkUploadContext,
) => Promise<string> | string;

/** 编辑器完整配置（所有字段都有默认值） */
export interface InkMarkOptions {
  /** 初始 Markdown 内容 */
  value: string;
  /** 占位提示 */
  placeholder: string;
  /** 初始视图模式 */
  mode: InkMarkMode;
  /** 顶层主题 class，默认 'ink-theme-default'；传入自定义类名可切换到自定义主题 */
  theme: string;
  /** 是否只读 */
  readonly: boolean;
  /** 工具栏：true 默认 / false 隐藏 / 字符串数组配置要加载的命令 id 列表（'-' 表示分隔符） */
  toolbar: boolean | string[];
  /** 是否加载独立的文章标题块（位于内容区最顶部，与正文 Markdown 内容分离） */
  titleBlock: boolean;
  /** 文章标题块内容（纯文本，与正文 value 分离；可通过 getTitle / setTitle 读写） */
  title: string;
  /** 是否加载独立的文章摘要区（位于标题块下方、正文内容区上方，与正文 Markdown 内容分离） */
  abstractBlock: boolean;
  /** 文章摘要区内容（纯文本，可多行，与正文 value 分离；可通过 getAbstract / setAbstract 读写） */
  abstract: string;
  /** 文章摘要区是否收起（仅在摘要内容超过 --ink-abstract-collapsed-height 时出现展开/收起切换） */
  abstractCollapsed: boolean;
  /** 是否启用编辑器右键菜单 */
  contextMenu: boolean;
  /** 正文行宽预设：narrow 窄 / standard 标准 / wide 宽 / full 满宽 */
  lineWidth: InkMarkLineWidth;
  /** 是否显示大纲侧栏 */
  outline: boolean;
  /** 大纲宽度（px） */
  outlineWidth: number;
  /** 大纲布局模式：left 靠左 / right 靠右 / floating 悬浮 */
  outlineMode: InkMarkOutlineMode;
  /** 大纲是否收起（三种布局模式均支持收起/展开） */
  outlineCollapsed: boolean;
  /** 是否显示章节刻度条 */
  outlineRail: boolean;
  /** 刻度长度：等长 / 按标题层级 */
  outlineRailLength: 'uniform' | 'level';
  /** 刻度所在侧：left 靠左 / right 靠右（配合 outlineRail: false 可隐藏） */
  outlineRailSide: InkMarkRailSide;
  /** 是否显示页脚（底部状态栏） */
  footer: boolean;
  /** 页脚展示哪些内置内容项（按数组顺序排列） */
  footerItems: InkMarkFooterItemKey[];
  /** AI 助手配置 */
  aiConfig: InkMarkAiConfig;
  /** AI 对话弹窗是否默认展开 */
  aiOpen: boolean;
  /** 是否向模型开放内置编辑器工具（读取文档/选区、替换选区、插入光标、追加文末；默认 true，只读模式仅开放读取工具） */
  aiTools: boolean;
  /** AI 快捷指令 */
  aiPrompts: InkMarkAiPrompt[];
  /** 外部表情包分组（注入的表情全部作为图片处理，选中后插入标准 Markdown 图片） */
  emojiGroups: InkMarkEmojiGroup[];
  /** 专注模式（F8）：只亮当前块，其余段落以 0.32 透明度淡化，并隐藏左右侧栏 */
  focusMode: boolean;
  /** 打字机模式（F9）：输入或键盘移动时把光标行保持在视口固定比例位置 */
  typewriter: boolean;
  /** 打字机模式下光标行所处视口比例 0-1 */
  typewriterRatio: number;
  /** 高亮当前行（F10），默认 false */
  highlightActiveLine: boolean;
  /** 显示行号 */
  lineNumbers: boolean;
  /** 自动换行 */
  lineWrapping: boolean;
  /** 字体大小（px），不传则跟随 CSS 变量 --ink-font-size */
  fontSize?: number;
  /** Tab 宽度 */
  tabSize: number;
  /** 拼写检查 */
  spellcheck: boolean;
  /** 中文排版总开关：智能标点 + 自动配对 */
  chineseTypography: boolean;
  /** 智能标点：弯引号、破折号、省略号 */
  smartPunctuation: boolean;
  /** 英文括号/引号自动配对 */
  autoPair: boolean;
  /** 中文全角括号/引号自动配对 */
  autoPairChinese: boolean;
  /** 两端对齐（中文排版常用） */
  justify: boolean;
  /** 实时预览（所见即所得） */
  livePreview: boolean;
  /** 代码高亮 */
  highlightCode: boolean;
  /** Mermaid 主题：default / dark / forest / neutral / base */
  mermaidTheme: string;
  /** 自定义 CSS（注入到组件 Shadow DOM 中） */
  customCss: string;
  /** 界面语言 */
  locale: InkMarkLocale;
  /** 保存快捷键（Mod-S）是否触发 onSave / ink:save 事件 */
  saveShortcut: boolean;
  /** 输入防抖（ms），用于状态栏/大纲刷新 */
  debounce: number;
  /** 可访问性标签 */
  ariaLabel: string;
  /** 嵌入内容解析回调（用于 ![[note]] / ![[image.png]]） */
  resolveEmbed?: (target: string, editor: InkMarkEditorApi) => InkMarkEmbedResult | null | undefined;
  /** 链接解析回调（用于 [[target]] 与相对图片地址） */
  resolveLink?: (target: string, editor: InkMarkEditorApi) => string | null | undefined;
  /** 文件块解析回调（用于 `> [!FILE] 文件名` 无地址时解析下载地址 / 名称 / 大小） */
  resolveFile?: (target: string, editor: InkMarkEditorApi) => InkMarkFileResult | string | null | undefined;
  /**
   * 图片上传回调：接收本地图片文件、编辑器 API 与上传上下文（可在上下文中调用 onProgress 上报进度 0–100），
   * 返回最终可访问的图片链接（直链）。配置后，图片块编辑弹窗、插入图片对话框会显示「从本地上传」按钮
   * 并展示上传进度，`fmt.imageLocal` 也优先调用它；未配置时隐藏上传按钮，`fmt.imageLocal` 回退为 data URL。
   */
  uploadImage?: InkMarkUploadHandler;
  /**
   * 文件上传回调：接收本地文件、编辑器 API 与上传上下文（可调用 onProgress 上报进度 0–100），
   * 返回最终可访问的下载链接。配置后，插入文件对话框显示「从本地上传文件」按钮与上传进度；
   * 未配置时隐藏上传按钮，仅支持填入远程 URL。
   */
  uploadFile?: InkMarkUploadHandler;
  /**
   * 视频上传回调：接收本地视频文件、编辑器 API 与上传上下文（可调用 onProgress 上报进度 0–100），
   * 返回最终可访问的视频链接。配置后，插入视频对话框与视频块编辑弹窗显示「从本地上传视频」按钮与上传进度；
   * 未配置时隐藏上传按钮，仅支持填入远程 URL。
   */
  uploadVideo?: InkMarkUploadHandler;
  /** 内容变化回调 */
  onChange?: (value: string, editor: InkMarkEditorApi) => void;
  /** 文章标题块内容变化回调 */
  onTitleChange?: (title: string, editor: InkMarkEditorApi) => void;
  /** 文章摘要区内容变化回调 */
  onAbstractChange?: (abstract: string, editor: InkMarkEditorApi) => void;
  /** 模式变化回调 */
  onModeChange?: (mode: InkMarkMode, editor: InkMarkEditorApi) => void;
  /** 主题变化回调 */
  onThemeChange?: (theme: string, editor: InkMarkEditorApi) => void;
  /** 选区变化回调 */
  onSelectionChange?: (selection: { from: number; to: number; text: string }, editor: InkMarkEditorApi) => void;
  /** 保存回调（Mod-S 或保存命令） */
  onSave?: (value: string, editor: InkMarkEditorApi) => void;
  /** 双链点击回调 */
  onLinkClick?: (target: string, editor: InkMarkEditorApi, event: MouseEvent) => void;
  /** 文件卡片下载回调；返回 false 时阻止默认下载行为 */
  onFileDownload?: (file: InkMarkFileInfo, editor: InkMarkEditorApi, event: Event) => boolean | void;
  /** 文件卡片点击回调（点击卡片主体）；返回 false 时阻止默认打开行为 */
  onFileClick?: (file: InkMarkFileInfo, editor: InkMarkEditorApi, event: Event) => boolean | void;
  /** 命令执行回调 */
  onCommand?: (id: string, editor: InkMarkEditorApi) => void;
}

/** 部分配置，用于 configure() 和 HTML 属性 */
export type InkMarkPartialOptions = Partial<Omit<InkMarkOptions, 'aiConfig'>> & {
  aiConfig?: Partial<InkMarkAiConfig>;
};

/** 命令定义 */
export interface InkMarkCommand {
  /** 唯一 id，例如 fmt.bold */
  id: string;
  /** 中文名称 */
  label: string;
  /** 英文名称（多语言） */
  labelEn?: string;
  /** 搜索关键词 */
  keywords?: string;
  /** 图标名称（内置 icon 映射） */
  icon?: string;
  /** 快捷键提示文字，例如 Mod-B */
  hotkey?: string;
  /** 是否在命令面板显示（默认显示） */
  palette?: boolean;
  /**
   * 是否修改文档内容（只读模式下会阻止执行）。
   * 内置命令已自动标注；插件/自定义命令不传时默认按「会修改文档」处理以保护只读模式，
   * 纯界面/只读操作请显式传 false。
   */
  mutating?: boolean;
  /** 执行函数 */
  run: (editor: InkMarkEditorApi, payload?: unknown) => void | Promise<void>;
}

/** 工具栏渲染项 */
export interface InkMarkToolbarItem {
  type: 'button' | 'separator' | 'mode' | 'spacer';
  command?: string;
  label?: string;
  icon?: string;
  active?: boolean;
}

/** 斜杠命令 */
export interface InkMarkSlashCommand {
  id: string;
  label: string;
  labelEn?: string;
  description?: string;
  icon?: string;
  keywords?: string;
  /** 触发后插入的文本（可含 ${cursor} 占位）或自定义动作 */
  template?: string;
  run?: (editor: InkMarkEditorApi) => void;
}

/** 自定义块：行匹配上下文 */
export interface InkMarkCustomBlockMatchContext {
  /** 当前行索引（从 0 开始） */
  lineIndex: number;
  /** 当前行号（从 1 开始） */
  lineNumber: number;
  /** 文档全部行（不含换行符） */
  lines: readonly string[];
  /** 是否文档第一行 */
  isFirstLine: boolean;
}

/** 自定义块：渲染上下文（实时预览与阅读模式共用） */
export interface InkMarkCustomBlockRenderContext {
  /** 自定义块名称 */
  name: string;
  /** 整个块的 Markdown 源码（不含末尾换行） */
  source: string;
  /** 块内各行（等价于 source.split('\n')） */
  lines: readonly string[];
  /** 除首行外的正文行，以 \n 连接；单行块为空字符串 */
  body: string;
  /** 块在文档中的起始偏移 */
  from: number;
  /** 块在文档中的结束偏移（不含） */
  to: number;
  /** 块起始行（从 0 开始） */
  line: number;
  /** 块结束行（从 0 开始，包含） */
  endLine: number;
  /** 当前渲染模式 */
  mode: 'live' | 'reading';
  /** 当前界面语言 */
  locale: InkMarkLocale;
  /** 是否只读 */
  readOnly: boolean;
  /** 编辑器 API（通过编辑器插件注册时始终提供；纯展示阅读器 inkmark-editor/reader 中为 undefined） */
  editor?: InkMarkEditorApi;
  /**
   * 用新源码替换当前块（实时预览保持撤销历史；只读模式与纯展示阅读器忽略）。
   * 纯展示阅读器没有可写编辑器，如需静态展示直接使用 source / lines / body 即可。
   */
  update(nextSource: string): void;
  /** 请求重新渲染自定义块（实时预览 + 编辑器阅读模式 + 纯展示阅读器） */
  refresh(): void;
}

/** 自定义块定义（通过 ctx.registerCustomBlock / editor.registerCustomBlock 注册） */
export interface InkMarkCustomBlockDefinition {
  /** 唯一名称：小写字母开头，仅含小写字母、数字、-、_ */
  name: string;
  /** 可选显示名，用于文档 / 调试 */
  label?: string;
  /**
   * 行匹配器：返回 true 表示从该行开始一个自定义块。
   * 不会在 frontmatter 或围栏代码块内部调用；多个自定义块按注册顺序匹配，首个命中生效。
   */
  match(line: string, context: InkMarkCustomBlockMatchContext): boolean;
  /**
   * 可选：返回块的结束行索引（从 0 开始的闭区间），默认仅匹配单行；
   * 返回 -1 表示放弃本次匹配（例如缺少闭合标记），该行继续按普通 Markdown 处理。
   */
  endLine?: (startLine: number, lines: readonly string[]) => number;
  /** 光标进入块时是否显示 Markdown 源码（默认 true）；false 表示始终显示渲染结果 */
  cursorSensitive?: boolean;
  /** 实时预览渲染：返回 HTMLElement 或 HTML 字符串；未提供 renderReading 时也作为阅读模式回退 */
  render?: (context: InkMarkCustomBlockRenderContext) => HTMLElement | string | null | undefined;
  /** 阅读模式渲染：返回 HTML 字符串或 HTMLElement（优先于 render） */
  renderReading?: (context: InkMarkCustomBlockRenderContext) => string | HTMLElement | null | undefined;
  /** 阅读模式额外放行的自定义标签名（DOMPurify ADD_TAGS），例如 ['my-card'] */
  allowedTags?: string[];
  /** 阅读模式额外放行的属性名（DOMPurify ADD_ATTR），例如 ['variant'] */
  allowedAttributes?: string[];
  /** 实时预览 Widget 从 DOM 移除时调用，用于清理定时器 / 手动绑定的事件等 */
  destroy?: (element: HTMLElement) => void;
}

/** 标题层级条目（大纲/命令） */

/** 事件映射 */
export interface InkMarkEventMap {
  change: { value: string };
  'title-change': { title: string };
  'abstract-change': { abstract: string };
  'abstract-collapse-change': { collapsed: boolean };
  'mode-change': { mode: InkMarkMode };
  'line-width-change': { width: InkMarkLineWidth };
  'theme-change': { theme: string; previous: string };
  'focus-change': { focusMode: boolean };
  'typewriter-change': { typewriter: boolean };
  'active-line-change': { highlightActiveLine: boolean };
  'outline-change': { outline: boolean };
  'outline-mode-change': { mode: InkMarkOutlineMode };
  'outline-collapse-change': { collapsed: boolean };
  'outline-rail-side-change': { side: InkMarkRailSide; visible: boolean };
  'footer-change': { footer: boolean; items: InkMarkFooterItemKey[] };
  'ai-toggle': { open: boolean };
  'selection-change': { from: number; to: number; text: string };
  save: { value: string };
  'link-click': { target: string };
  'file-click': InkMarkFileInfo;
  'file-download': InkMarkFileInfo;
  'command': { id: string; payload?: unknown };
  'ai-message': { role: 'user' | 'assistant'; content: string };
  'ai-stream': { content: string; delta: string };
  'ai-error': { message: string };
  'ai-tool-call': { id: string; name: string; arguments: string };
  'ai-tool-result': { id: string; name: string; result: string; error: boolean };
  'ai-mcp-error': { server: string; message: string };
  'ai-applied': { mode: 'replace' | 'insert' | 'append' };
  'table-commit': { source: string };
}

/** 插件/扩展上下文：通过它向编辑器注册能力 */
export interface InkMarkPluginContext {
  editor: InkMarkEditorApi;
  /** 注册命令 */
  registerCommand(command: InkMarkCommand): () => void;
  /** 注册斜杠命令 */
  registerSlashCommand(command: InkMarkSlashCommand): () => void;
  /** 注册命令面板/工具栏可用按钮 */
  addToolbarItem(item: InkMarkToolbarItem, after?: string): () => void;
  /** 添加额外的 CSS（默认注入主 Shadow DOM 与全部子组件 Shadow DOM；可用 target 限定界面块），返回取消函数 */
  addStyle(css: string, target?: InkMarkStyleTarget | InkMarkStyleTarget[]): () => void;
  /** 注册页脚自定义内容项，返回取消函数 */
  registerFooterItem(item: InkMarkFooterItem): () => void;
  /** 添加 markdown-it 插件 */
  addMarkdownPlugin(plugin: (md: MarkdownIt) => void): () => void;
  /** 注册自定义内容块（实时预览 + 阅读模式 + 清洗放行），返回取消函数 */
  registerCustomBlock(block: InkMarkCustomBlockDefinition): () => void;
  /** 监听事件 */
  on<K extends keyof InkMarkEventMap>(type: K, handler: (detail: InkMarkEventMap[K]) => void): () => void;
  /** 访问宿主 DOM（高级用法） */
  host: HTMLElement;
}

/** 插件定义 */
export interface InkMarkPlugin {
  /** 唯一名称 */
  name: string;
  /** 安装：返回清理函数 */
  install(context: InkMarkPluginContext): void | (() => void);
}

/** 搜索选项 */
export interface InkMarkSearchOptions {
  search: string;
  replace?: string;
  caseSensitive?: boolean;
  regexp?: boolean;
  wholeWord?: boolean;
}

/** 供插件/回调使用的编辑器 API（与 InkMarkEditor 控制器对齐） */
export interface InkMarkEditorApi {
  getValue(): string;
  setValue(value: string, emit?: boolean): void;
  /** 获取文章标题块内容（与正文 value 分离） */
  getTitle(): string;
  /** 设置文章标题块内容（emit=false 时不触发 title-change / onTitleChange） */
  setTitle(title: string, emit?: boolean): void;
  /** 获取文章摘要区内容（与正文 value 分离） */
  getAbstract(): string;
  /** 设置文章摘要区内容（emit=false 时不触发 abstract-change / onAbstractChange） */
  setAbstract(abstract: string, emit?: boolean): void;
  /** 设置文章摘要区展开/收起状态 */
  setAbstractCollapsed(collapsed: boolean): void;
  /** 切换文章摘要区展开/收起状态；不传 force 时取反 */
  toggleAbstractCollapsed(force?: boolean): void;
  getMode(): InkMarkMode;
  setMode(mode: InkMarkMode): void;
  getTheme(): string;
  setTheme(theme: string): void;
  getLineWidth(): InkMarkLineWidth;
  setLineWidth(width: InkMarkLineWidth): void;
  configure(options: InkMarkPartialOptions): void;
  executeCommand(id: string, payload?: unknown): Promise<void> | void;
  registerCommand(command: InkMarkCommand): () => void;
  unregisterCommand(id: string): void;
  getCommands(): InkMarkCommand[];
  registerSlashCommand(command: InkMarkSlashCommand): () => void;
  /** 注册自定义内容块（实时预览 + 阅读模式 + 清洗放行），返回取消函数 */
  registerCustomBlock(block: InkMarkCustomBlockDefinition): () => void;
  registerPlugin(plugin: InkMarkPlugin): () => void;
  openSearch(): void;
  closeSearch(): void;
  openCommandPalette(): void;
  closeCommandPalette(): void;
  toggleFocusMode(force?: boolean): void;
  toggleTypewriter(force?: boolean): void;
  toggleActiveLineHighlight(force?: boolean): void;
  toggleOutline(force?: boolean): void;
  setOutlineMode(mode: InkMarkOutlineMode): void;
  setOutlineCollapsed(collapsed: boolean): void;
  toggleOutlineCollapsed(force?: boolean): void;
  setOutlineRailSide(side: InkMarkRailSide): void;
  registerFooterItem(item: InkMarkFooterItem): () => void;
  toggleAi(force?: boolean): void;
  toggleFullscreen(force?: boolean): Promise<void> | void;
  promptText(options?: { title?: string; placeholder?: string; value?: string; confirmLabel?: string }): Promise<string | null>;
  openTablePicker(): Promise<{ rows: number; cols: number } | null>;
  openEmojiPicker(): Promise<string | null>;
  pickLocalImages(): Promise<File[]>;
  /** 上传本地图片：调用 configure({ uploadImage }) 定义的上传方法并返回最终图片链接 */
  uploadImage(file: File, onProgress?: (percent: number) => void): Promise<string>;
  /** 上传本地文件：调用 configure({ uploadFile }) 定义的上传方法并返回最终下载链接 */
  uploadFile(file: File, onProgress?: (percent: number) => void): Promise<string>;
  /** 上传本地视频：调用 configure({ uploadVideo }) 定义的上传方法并返回最终视频链接 */
  uploadVideo(file: File, onProgress?: (percent: number) => void): Promise<string>;
  /** 打开系统文件选择器（不限类型），用于插入文件块 */
  pickLocalFiles(): Promise<File[]>;
  /** 打开系统视频选择器（video/*），用于插入本地视频块 */
  pickLocalVideos(): Promise<File[]>;
  aiChat(
    prompt: string,
    options?: {
      includeDocument?: boolean;
      includeSelection?: boolean;
      signal?: AbortSignal;
      mentions?: InkMarkAiMention[];
      attachments?: InkMarkAiAttachment[];
    },
  ): Promise<string>;
  setAiConfig(config: Partial<InkMarkAiConfig>): void;
  /** 读取当前 AI 快捷指令配置副本 */
  getAiPrompts(): InkMarkAiPrompt[];
  /** 覆盖设置 AI 快捷指令（自动过滤非法项；也可用 configure({ aiPrompts })） */
  setAiPrompts(prompts: InkMarkAiPrompt[]): void;
  /** 新增一条快捷指令（可指定插入下标） */
  addAiPrompt(prompt: InkMarkAiPrompt, index?: number): void;
  /** 更新指定下标快捷指令（部分字段） */
  updateAiPrompt(index: number, patch: Partial<InkMarkAiPrompt>): void;
  /** 删除指定下标快捷指令 */
  removeAiPrompt(index: number): void;
  /** 上移/下移指定下标快捷指令（delta 为 -1 / 1） */
  moveAiPrompt(index: number, delta: number): void;
  /** 恢复默认快捷指令 */
  resetAiPrompts(): void;
  getSelection(): { from: number; to: number; text: string };
  replaceSelection(text: string): void;
  insertText(text: string): void;
  appendText(text: string): void;
  focus(): void;
  refreshOutline(): void;
  /**
   * 运行时追加自定义样式（返回取消函数）。
   * @param css 任意 CSS（选择器直接写目标块内部类名，如 `.toolbar`、`.outline-item`）
   * @param target 作用界面块；默认 `'all'`（主 Shadow DOM + 全部子组件 Shadow DOM），也可传字符串或数组限定
   */
  addStyle(css: string, target?: InkMarkStyleTarget | InkMarkStyleTarget[]): () => void;
  on<K extends keyof InkMarkEventMap>(type: K, handler: (detail: InkMarkEventMap[K]) => void): () => void;
  emit<K extends keyof InkMarkEventMap>(type: K, detail: InkMarkEventMap[K]): void;
}
