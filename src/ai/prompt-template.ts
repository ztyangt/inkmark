/** AI 快捷指令模板变量展开（{{selection}} / {{document}} / {{title}} / {{abstract}} / {{input}}） */
export interface AiPromptTemplateContext {
  selection?: string;
  document?: string;
  title?: string;
  abstract?: string;
  input?: string;
}

export function expandAiPromptTemplate(template: string, context: AiPromptTemplateContext = {}): string {
  const source = typeof template === 'string' ? template : '';
  return source.replace(/\{\{\s*(selection|document|title|abstract|input)\s*\}\}/gi, (match, key: string) => {
    const name = key.toLowerCase() as keyof AiPromptTemplateContext;
    const value = context[name];
    return typeof value === 'string' ? value : match;
  });
}

/** 模板是否包含 {{input}} 参数占位符（需要在发送前弹出输入框） */
export function hasPromptInputVariable(template: string): boolean {
  return /\{\{\s*input\s*\}\}/i.test(typeof template === 'string' ? template : '');
}
