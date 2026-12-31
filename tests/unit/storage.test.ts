import { describe, expect, it } from 'vitest';
import {
  readStorageJson,
  removeStorageItem,
  resolveStorage,
  writeStorageJson,
  type StorageLike,
} from '../../src/utils/storage';

function memoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('本地存储通用助手', () => {
  it('读写/解析/删除 JSON', () => {
    const storage = memoryStorage();
    expect(readStorageJson('k', storage)).toBeNull();
    expect(writeStorageJson('k', { a: 1 }, storage)).toBe(true);
    expect(readStorageJson('k', storage)).toEqual({ a: 1 });
    expect(storage.getItem('k')).toBe('{"a":1}');
    removeStorageItem('k', storage);
    expect(storage.getItem('k')).toBeNull();
  });

  it('损坏 JSON 返回 null，写入/访问异常静默降级', () => {
    const storage = memoryStorage();
    storage.setItem('bad', '{oops');
    expect(readStorageJson('bad', storage)).toBeNull();
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(readStorageJson('x', throwing)).toBeNull();
    expect(writeStorageJson('x', 1, throwing)).toBe(false);
    expect(() => removeStorageItem('x', throwing)).not.toThrow();
    expect(resolveStorage(null)).toBeNull();
    expect(resolveStorage(storage)).toBe(storage);
  });
});
