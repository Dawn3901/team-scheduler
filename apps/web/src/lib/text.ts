/** 按 Unicode 码点计数，和 Python 后端的 len() 保持一致。 */
export function countChars(value: string): number {
  return Array.from(value).length;
}

/** 与后端 len() 同口径：超过上限即阻止提交，不依赖 maxLength 的 UTF-16 计数。 */
export function exceedsCharLimit(value: string, max: number): boolean {
  return countChars(value) > max;
}
