/**
 * 内置命令模块：view
 */
import type { InkMarkEditor } from '../../core/editor';
import type { CommandRegistrar } from './context';

export function registerViewCommands(register: CommandRegistrar, _editor: InkMarkEditor): void {
  register({
    id: 'mode.live',
    label: '实时预览模式',
    labelEn: 'Live preview',
    icon: 'live',
    keywords: 'wysiwyg live preview 实时预览 所见即所得',
    run: (e) => e.setMode('live'),
  });
  register({
    id: 'mode.source',
    label: '源码模式',
    labelEn: 'Source mode',
    icon: 'source',
    hotkey: 'Mod-/',
    keywords: 'source markdown 源码',
    run: (e) => e.setMode('source'),
  });
  register({
    id: 'mode.reading',
    label: '阅读模式',
    labelEn: 'Reading mode',
    icon: 'reading',
    hotkey: 'Mod-E',
    keywords: 'reading preview 阅读',
    run: (e) => e.setMode('reading'),
  });
  register({
    id: 'view.commandPalette',
    label: '打开命令面板',
    labelEn: 'Command palette',
    icon: 'command',
    hotkey: 'Mod-P',
    keywords: 'command palette 命令面板',
    run: (e) => (e as InkMarkEditor).openCommandPalette(),
  });
  register({
    id: 'view.focus',
    label: '专注模式',
    labelEn: 'Focus mode',
    icon: 'focus',
    hotkey: 'F8',
    keywords: 'focus 专注 zhuanzhumoshi zzms',
    run: (e) => e.toggleFocusMode(),
  });
  register({
    id: 'view.fullscreen',
    label: '全屏',
    labelEn: 'Fullscreen',
    icon: 'fullscreen',
    hotkey: 'F11',
    keywords: 'fullscreen 全屏 最大化',
    run: (e) => (e as InkMarkEditor).toggleFullscreen(),
  });
  register({
    id: 'view.typewriter',
    label: '打字机模式',
    labelEn: 'Typewriter mode',
    icon: 'typewriter',
    hotkey: 'F9',
    keywords: 'typewriter 打字机 dazijimoshi dzjms',
    run: (e) => e.toggleTypewriter(),
  });
  register({
    id: 'view.activeLine',
    label: '高亮当前行',
    labelEn: 'Highlight current line',
    icon: 'highlight',
    hotkey: 'F10',
    keywords: 'active line highlight 高亮当前行 当前行高亮 gaoliang',
    run: (e) => e.toggleActiveLineHighlight(),
  });
  register({
    id: 'view.outline',
    label: '切换大纲',
    labelEn: 'Toggle outline',
    icon: 'outline',
    hotkey: 'Mod-Shift-O',
    keywords: 'outline 大纲',
    run: (e) => e.toggleOutline(),
  });
  register({
    id: 'view.outlineToggle',
    label: '展开 / 收起大纲',
    labelEn: 'Toggle outline collapse',
    icon: 'outlineLeft',
    palette: false,
    mutating: false,
    keywords: 'outline collapse expand 大纲 收起 展开',
    run: (e) => e.toggleOutlineCollapsed(),
  });
  register({
    id: 'view.outlineExpand',
    label: '展开大纲',
    labelEn: 'Expand outline',
    icon: 'outlineLeft',
    palette: false,
    mutating: false,
    keywords: 'outline expand 大纲 展开',
    run: (e) => e.setOutlineCollapsed(false),
  });
  register({
    id: 'view.ai',
    label: '打开 AI 助手',
    labelEn: 'AI assistant',
    icon: 'ai',
    hotkey: 'Mod-Shift-A',
    keywords: 'ai assistant 助手 人工智能',
    run: (e) => {
      if ((e as InkMarkEditor).options.aiOpen) (e as InkMarkEditor).focusAiInput();
      else e.toggleAi(true);
    },
  });

  register({
    id: 'view.widthNarrow',
    label: '窄',
    labelEn: 'Narrow',
    keywords: 'width narrow 行宽 窄',
    run: (e) => (e as InkMarkEditor).setLineWidth('narrow'),
  });
  register({
    id: 'view.widthStandard',
    label: '标准',
    labelEn: 'Standard',
    keywords: 'width standard 行宽 标准',
    run: (e) => (e as InkMarkEditor).setLineWidth('standard'),
  });
  register({
    id: 'view.widthWide',
    label: '宽',
    labelEn: 'Wide',
    keywords: 'width wide 行宽 宽',
    run: (e) => (e as InkMarkEditor).setLineWidth('wide'),
  });
  register({
    id: 'view.widthFull',
    label: '满宽',
    labelEn: 'Full width',
    keywords: 'width full 行宽 满宽',
    run: (e) => (e as InkMarkEditor).setLineWidth('full'),
  });
}
