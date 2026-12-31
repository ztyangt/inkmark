/**
 * 统一非致命错误上报：默认对相同「作用域 + 消息」只告警一次，避免交互循环刷屏。
 * 预期内的降级失败（如剪贴板权限、pointer capture）可以继续静默处理并写明注释；
 * 其它异常统一走本工具，便于定位问题。
 */
const reported = new Set<string>();

export function reportError(scope: string, error: unknown, options: { once?: boolean } = {}): void {
  const message = error instanceof Error ? error.message : String(error);
  const key = `${scope}::${message}`;
  if (options.once !== false) {
    if (reported.has(key)) return;
    reported.add(key);
  }
  console.warn(`[ink-mark] ${scope}:`, error);
}

/** 仅用于测试：清空已上报记录 */
export function resetReportedErrors(): void {
  reported.clear();
}
