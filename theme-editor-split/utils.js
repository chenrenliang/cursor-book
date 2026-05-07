/**
 * 主题编辑器 - 工具函数
 * 包含 Electron 桥接、性能监测等通用工具
 */

/**
 * 仅在 `window.electron` 就绪后再调用 preload 的 `callMain`。
 * 用于避免桥接层短暂不可用（或非 Electron 环境）导致的崩溃（例如「我的」→「去编辑」）。
 */
export async function callMainWhenAvailable(funName, params) {
  const w = typeof window !== 'undefined' ? window : undefined
  const bridge = w && w.electron
  if (!bridge || typeof bridge.callMain !== 'function') {
    return { code: 9999, message: 'Electron bridge unavailable' }
  }
  return bridge.callMain(funName, params)
}

/**
 * 性能打点辅助函数
 * @param {string} name - 打点名称
 */
export const perfMark = (name) => {
  if (typeof performance !== 'undefined' && performance.mark) {
    performance.mark(name)
  }
}

/**
 * 性能耗时统计辅助函数
 * @param {string} name - 统计名称
 * @param {string} startMark - 起始打点名称
 * @param {string} endMark - 结束打点名称
 */
export const perfMeasure = (name, startMark, endMark) => {
  if (typeof performance !== 'undefined' && performance.measure) {
    try {
      performance.measure(name, startMark, endMark)
      const measure = performance.getEntriesByName(name, 'measure')[0]
      if (measure) {
        console.log(`[Performance] ${name}: ${measure.duration.toFixed(2)}ms`)
      }
    } catch (err) {
      // 某些打点可能尚未存在，直接忽略
    }
  }
}

