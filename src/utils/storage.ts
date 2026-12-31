/**
 * 本地存储（localStorage）通用助手：
 * - 统一处理无 localStorage（SSR / 隐私模式 / 配额异常）时的静默降级
 * - 封装读取/写入/清除与 JSON 解析，供各业务 store 复用
 */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** 解析 localStorage：显式传入时直接使用，否则安全访问全局 localStorage */
export function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/** 读取并解析 JSON；无记录 / 解析失败 / 存储不可用时返回 null */
export function readStorageJson(key: string, storage?: StorageLike | null): unknown {
  const store = resolveStorage(storage);
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** 写入 JSON；失败（配额/隐私模式等）时返回 false */
export function writeStorageJson(key: string, value: unknown, storage?: StorageLike | null): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** 删除记录；失败时静默忽略 */
export function removeStorageItem(key: string, storage?: StorageLike | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(key);
  } catch {
    /* ignore */
  }
}
