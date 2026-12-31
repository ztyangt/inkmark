import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeClipboard } from '../../src/utils/clipboard';

function stubClipboard(value: unknown): void {
  Object.defineProperty(navigator, 'clipboard', {
    value,
    configurable: true,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  delete (document as unknown as { execCommand?: unknown }).execCommand;
  stubClipboard(undefined);
});

describe('剪贴板写入容错', () => {
  it('优先使用 Clipboard API', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard({ writeText });
    await expect(writeClipboard('hello')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('Clipboard API 不可用或被拒绝时降级 execCommand 并恢复焦点', async () => {
    stubClipboard({
      writeText: vi.fn().mockRejectedValue(new Error('denied')),
    });
    const execCommand = vi.fn(() => true);
    (document as unknown as { execCommand: typeof execCommand }).execCommand = execCommand;
    const button = document.createElement('button');
    document.body.appendChild(button);
    button.focus();
    await expect(writeClipboard('fallback')).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(document.body.querySelectorAll('textarea')).toHaveLength(0);
    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it('全部失败时返回 false 且清理临时节点', async () => {
    stubClipboard({
      writeText: vi.fn().mockRejectedValue(new Error('denied')),
    });
    (document as unknown as { execCommand: () => boolean }).execCommand = () => {
      throw new Error('not supported');
    };
    await expect(writeClipboard('fail')).resolves.toBe(false);
    expect(document.body.querySelectorAll('textarea')).toHaveLength(0);
  });
});
