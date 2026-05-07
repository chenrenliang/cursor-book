/**
 * 主题编辑器 - 常量定义
 *
 * 注意：以下 import 路径需要根据项目实际目录结构调整
 */

/**
 * 基准版本，当前运营数据是以OS14000数据为蓝本
 */
export const baseOsVersion = 14000

export const oldOsVersionMap = {
  desktop: '6.0',
  12000: '12.0'
}

export const editableTypeMap = {
  1: 'image', // 图片
  7: 'image', // 应用图标
  2: 'color', // 颜色
  4: 'color', // 主题色
  3: 'options', //
  15: 'options', // 整型
  6: 'packed', // 数据包
  17: 'video' // 视频
}

export const uneditableTypeMap = {
  5: 'tips',
  10: 'tips',
  11: 'tips',
  110: 'tips'
}

export const groupTitleMap = {
  1: '图片', // 图片
  2: '颜色', // 颜色
  3: '选单', //
  4: '主题色', // 主题色
  5: '提示-文本',
  6: '数据包', // 数据包
  7: '三方图标', // 三方图标
  10: '提示-图片',
  11: '提示-气泡框',
  15: '选单', // 整型
  17: '视频', // 视频
  110: '模块全局设置提醒'
}

/**
 * 13,14都使用14的菜单数据
 */
export const versionAlias = {
  6: 'desktop',
  12000: 'global', // 12000
  13000: 'global',
  14000: 'global',
  15000: 'global',
  16000: 'global'
}

export const markMap = {
  wallpaper: 'static_wallpaper'
}

export const typeMap = {
  static_wallpaper: 'wallpaper',
  static_lockscreen: 'lockscreen_wallpaper'
}

export const deviceTypeMap = {
  '1': 'global',
  '0': 'desktop'
}

