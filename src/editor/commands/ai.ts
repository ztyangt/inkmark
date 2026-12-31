/**
 * 内置命令模块：ai
 */
import type { InkMarkEditor } from '../../core/editor';
import type { CommandRegistrar } from './context';

export function registerAiCommands(register: CommandRegistrar, _editor: InkMarkEditor): void {
  register({
    id: 'ai.continue',
    label: 'AI：续写',
    labelEn: 'AI: Continue writing',
    icon: 'ai',
    keywords: 'ai continue 续写 继续写',
    run: (e) => (e as InkMarkEditor).runAiPreset('continue'),
  });
  register({
    id: 'ai.polish',
    label: 'AI：润色选区',
    labelEn: 'AI: Polish selection',
    icon: 'ai',
    keywords: 'ai polish 润色 选区',
    run: (e) => (e as InkMarkEditor).runAiPreset('polish'),
  });
  register({
    id: 'ai.translate',
    label: 'AI：翻译选区',
    labelEn: 'AI: Translate selection',
    icon: 'ai',
    keywords: 'ai translate 翻译 选区',
    run: (e) => (e as InkMarkEditor).runAiPreset('translate'),
  });
  register({
    id: 'ai.explain',
    label: 'AI：解释选区',
    labelEn: 'AI: Explain selection',
    icon: 'ai',
    keywords: 'ai explain 解释 说明 选区',
    run: (e) => (e as InkMarkEditor).runAiPreset('explain'),
  });
  register({
    id: 'ai.summarize',
    label: 'AI：总结',
    labelEn: 'AI: Summarize',
    icon: 'ai',
    keywords: 'ai summarize summary 总结 要点 摘要',
    run: (e) => (e as InkMarkEditor).runAiPreset('summarize'),
  });
  register({
    id: 'ai.title',
    label: 'AI：生成标题',
    labelEn: 'AI: Generate title',
    icon: 'ai',
    keywords: 'ai title 生成标题 标题',
    run: (e) => (e as InkMarkEditor).runAiPreset('title'),
  });
  register({
    id: 'ai.abstract',
    label: 'AI：总结摘要',
    labelEn: 'AI: Summarize abstract',
    icon: 'ai',
    keywords: 'ai abstract summary 摘要 总结摘要',
    run: (e) => (e as InkMarkEditor).runAiPreset('abstract'),
  });
  register({
    id: 'ai.ask',
    label: '带选区问 AI',
    labelEn: 'Ask AI with selection',
    icon: 'ai',
    keywords: 'ai ask 询问 选区',
    run: (e) => (e as InkMarkEditor).runAiPreset('ask'),
  });
}
