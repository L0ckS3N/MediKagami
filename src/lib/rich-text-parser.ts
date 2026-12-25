/**
 * 解析有序列表行：英文句点后必须存在至少一个空白字符，
 * 避免把 "1.5g 游离糖"、"0.3g 反式脂肪"、"39.2g 已超标" 等行首小数误拆成序号与残余数字。
 */
export function parseOrderedListLine(
  line: string
): { marker: string; content: string } | null {
  const dotMatch = line.match(/^(\d+\.)\s+(.+)$/);
  if (dotMatch) {
    return { marker: dotMatch[1], content: dotMatch[2] };
  }
  const dunMatch = line.match(/^(\d+、)\s*(.+)$/);
  if (dunMatch) {
    return { marker: dunMatch[1], content: dunMatch[2] };
  }
  return null;
}
