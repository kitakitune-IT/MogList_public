/** 指定したミリ秒だけ待つ。UI上の最低表示時間などに使用する。 */
export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
