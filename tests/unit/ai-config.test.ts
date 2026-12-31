import { describe, expect, it } from 'vitest';
import { isAiConfigured, isLocalAiEndpoint } from '../../src/ai/config';

describe('AI 配置判定', () => {
  it('baseURL 非空且有 API Key 视为已配置', () => {
    expect(isAiConfigured({ baseURL: 'https://api.example.com/v1', apiKey: 'sk-1' })).toBe(true);
    expect(isAiConfigured({ baseURL: 'https://api.example.com/v1', apiKey: '   ' })).toBe(false);
    expect(isAiConfigured({ baseURL: '   ', apiKey: 'sk-1' })).toBe(false);
    expect(isAiConfigured(null)).toBe(false);
  });

  it('本地地址无需 API Key；非本地地址需要 Key', () => {
    expect(isLocalAiEndpoint('http://127.0.0.1:11434/v1')).toBe(true);
    expect(isLocalAiEndpoint('http://localhost:8080/v1')).toBe(true);
    expect(isLocalAiEndpoint('https://api.example.com/v1')).toBe(false);
    expect(isAiConfigured({ baseURL: 'http://127.0.0.1:11434/v1', apiKey: '' })).toBe(true);
    expect(isAiConfigured({ baseURL: 'https://api.example.com/v1', apiKey: '' })).toBe(false);
  });
});
