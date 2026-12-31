/**
 * inkmark-editor 公共入口
 * 使用：
 *   import 'inkmark-editor';
 *   <ink-mark theme="ink-theme-default" value="# Hello"></ink-mark>
 * 或按需使用 JS API：
 *   import { InkMarkElement, InkMarkEditor } from 'inkmark-editor';
 */
// 先注册所有内部子组件，再注册主元素 <ink-mark>
import './elements/ink-toolbar';
import './elements/ink-outline';
import './elements/ink-outline-rail';
import './elements/ink-search-panel';
import './elements/ink-command-palette';
import './elements/ink-ai-panel';
import './elements/ink-slash-menu';
import './elements/ink-status-bar';
import './elements/ink-pickers';
import './elements/ink-context-menu';
import './elements/ink-video-player';
import './elements/ink-mark';

export { InkMarkElement, INK_MARK_TAG } from './elements/ink-mark';
export { InkToolbarElement } from './elements/ink-toolbar';
export type { ToolbarRenderItem } from './elements/ink-toolbar';
export { InkOutlineElement } from './elements/ink-outline';
export { InkOutlineRailElement } from './elements/ink-outline-rail';
export type { RailSide, RailForm, RailTickLength, RailHoverBehavior } from './elements/ink-outline-rail';
export { InkSearchPanelElement } from './elements/ink-search-panel';
export type { SearchPanelState } from './elements/ink-search-panel';
export { InkCommandPaletteElement } from './elements/ink-command-palette';
export type { PaletteItem } from './elements/ink-command-palette';
export { InkAiPanelElement } from './elements/ink-ai-panel';
export { InkSlashMenuElement } from './elements/ink-slash-menu';
export type { SlashMenuItem } from './elements/ink-slash-menu';
export { InkStatusBarElement } from './elements/ink-status-bar';
export { InkEmojiPickerElement, InkTablePickerElement, InkPromptDialogElement } from './elements/ink-pickers';
export { InkVideoPlayerElement, INK_VIDEO_PLAYER_TAG, defineVideoPlayer } from './elements/ink-video-player';
export { InkContextMenuElement } from './elements/ink-context-menu';
export type { ContextMenuItem } from './elements/ink-context-menu';

export { InkMarkEditor } from './core/editor';
export { CommandRegistry } from './core/command-registry';
export {
  DEFAULT_OPTIONS,
  DEFAULT_AI_CONFIG,
  DEFAULT_AI_PROMPTS,
  DEFAULT_AI_SYSTEM_PROMPT,
  resolveAiSystemPrompt,
  BUILTIN_THEMES,
  DEFAULT_TOOLBAR,
  DEFAULT_FOOTER_ITEMS,
} from './config/defaults';
export {
  renderMarkdown,
  createMarkdownRenderer,
  postProcessReading,
  renderKatex,
  hasMermaid,
  useMarkdownPlugin,
} from './renderer/markdown';
export { openMathPopover, closeMathPopover, MATH_SYMBOLS, MATH_SYMBOL_GROUPS, MATH_SPACE_COMMANDS } from './editor/math-popover';
export type { MathPaletteItem, MathSymbolGroup, MathPopoverLabels } from './editor/math-popover';
export { scanInlineMath, selectionStrictlyInsideCursor } from './editor/math-syntax';
export type { RenderMarkdownOptions, RenderMarkdownResult, MarkdownRenderer } from './renderer/markdown';
export {
  renderMermaid,
  renderMermaidIn,
  renderDiagram,
  detectDiagramLang,
  convertDiagramSource,
  type DiagramLang,
  type DiagramRenderResult,
} from './renderer/mermaid';
export {
  parseMarkdownTable,
  serializeMarkdownTable,
  createEmptyTable,
  splitTableRow,
  isTableDelimiter,
  parseAligns,
} from './utils/table';
export {
  extractHeadings,
  extractFrontmatter,
  slugify,
  stripInlineMarkdown,
} from './utils/markdown-text';
export { codeLangLabel, highlightCodeHtml, codeCopyButtonHtml, flashCopied } from './utils/code';
export { streamChatCompletion, chatCompletion } from './ai/client';
export type { ChatStreamCallbacks } from './ai/client';
export { AiRequestError, isAiRequestError, isAbortLike, formatAiError } from './ai/errors';
export type { AiErrorCode } from './ai/errors';
export { registerAiProvider, listAiProviders, DEFAULT_AI_PROVIDER } from './ai/provider';
export { iconSvg, ICON_NAMES } from './ui/icons';
export {
  CALLOUT_TYPES,
  CALLOUT_COLORS,
  CALLOUT_ALIASES,
  CALLOUT_ICON_PATHS,
  DEFAULT_CALLOUT_COLOR,
  normalizeCalloutType,
  calloutColor,
  calloutDefaultTitle,
  calloutTypeDef,
  calloutIconSvg,
  calloutMenuLabel,
} from './utils/callout';
export type { CalloutTypeDef } from './utils/callout';
export {
  FILE_KIND_LABELS,
  FILE_ICON_PATHS,
  getFileExt,
  getFileKind,
  fileIconSvg,
  fileKindLabel,
  formatFileSize,
  parseFileBlockContent,
  buildFileBlockMarkdown,
  resolveFileBlock,
  fileMetaText,
} from './utils/file';

export type {
  InkMarkMode,
  InkMarkOutlineMode,
  InkMarkRailSide,
  InkMarkLineWidth,
  InkMarkFooterItemKey,
  InkMarkFooterItem,
  InkMarkEmojiGroup,
  InkMarkEmojiItem,
  InkMarkStyleTarget,
  InkMarkFooterRenderContext,
  InkMarkLocale,
  InkMarkAiConfig,
  InkMarkAiMessage,
  InkMarkAiContentPart,
  InkMarkAiMention,
  InkMarkAiAttachment,
  InkMarkAiPrompt,
  InkMarkAiToolCall,
  InkMarkAiToolDefinition,
  InkMarkAiProvider,
  InkMarkAiProviderRequest,
  InkMarkAiProviderResult,
  InkMarkAiMcpServer,
  InkMarkEmbedResult,
  InkMarkHeading,
  InkMarkOptions,
  InkMarkPartialOptions,
  InkMarkCommand,
  InkMarkToolbarItem,
  InkMarkSlashCommand,
  InkMarkEventMap,
  InkMarkPlugin,
  InkMarkPluginContext,
  InkMarkCustomBlockDefinition,
  InkMarkCustomBlockMatchContext,
  InkMarkCustomBlockRenderContext,
  InkMarkEditorApi,
  InkMarkSearchOptions,
  InkMarkFileKind,
  InkMarkFileResult,
  InkMarkFileInfo,
  InkMarkUploadContext,
  InkMarkUploadHandler,
} from './types';
