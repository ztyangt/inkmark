/** 粗略估算文本 token 数（中文/日韩字符约 1 token，其它字符约 4 字符 1 token） */
export function estimateTextTokens(text: string): number {
  const source = typeof text === 'string' ? text : '';
  if (!source) return 0;
  let cjk = 0;
  let other = 0;
  for (const ch of source) {
    if (/[\u3000-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(ch)) cjk++;
    else other++;
  }
  return cjk + Math.ceil(other / 4);
}
