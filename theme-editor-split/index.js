/**
 * 主题编辑器中间层 - 统一入口
 *
 * 原 a.js 拆分为以下模块：
 * - constants.js       — 常量 & 类型映射
 * - utils.js           — Electron 桥接、性能工具
 * - cross-version-mapping.js — 跨版本映射 & key 查找
 * - item-data.js       — 元素数据处理 & 默认值
 * - menu-data.js       — 菜单生成 & 数据聚合
 * - initialization.js  — 初始化逻辑
 * - color-set.js       — 套色 & 颜色管理
 * - theme-crud.js      — 主题增删改查
 * - theme-operations.js — 主题操作（编辑包、裁切、预览等）
 */

// ========== 初始化 ==========
export { initializeUserData, initializeBusinessData } from './initialization'

// ========== 菜单 & 搜索 ==========
export { getMenuData, clearMenuDataCache, searchItems } from './menu-data'

// ========== 主题 CRUD ==========
export {
  getThemesSync,
  getThemeDataByIDSync,
  setThemeDataByID,
  deleteThemeByID,
  copyTheme,
  getCreateValidVersionsSync,
  getOutputValidVersionsSync
} from './theme-crud'

// ========== 主题操作 ==========
export {
  editPackage,
  openFile,
  closeServer,
  autoCrop,
  openDefaultImage,
  openLocalImage,
  openTheme,
  closeTheme,
  activeTheme,
  inactiveTheme,
  getOpenedThemes,
  getActivedThemes,
  syncThemeFromWeb,
  getCloudDevice,
  previewOnCloudDevice,
  closeCloudDevice
} from './theme-operations'

// ========== 套色 & 颜色 ==========
export {
  writeSetData,
  getColorSetsData,
  applyColorSetsData,
  getRecentColors,
  setRecentColors
} from './color-set'

// ========== 跨版本映射（供外部使用） ==========
export {
  getCodeIdMap,
  getOrCreateKeyInTE,
  getModuleMap,
  findKeyInTE
} from './cross-version-mapping'

// ========== 从其他现有模块重新导出 ==========
// 创建主题
export { createTheme } from './create'
// 导入主题
export { inputThemes } from './input'
// 导出主题
export { outputTheme } from './output'
// 编辑主题
export {
  importFile,
  editProperty,
  replacingImageColor,
  batchImportingFiles,
  batchReplacingImagesColor,
  importZip,
  importPack,
  editPreview,
  resetItem,
  saveNinePatchData,
  saveColorReplacedImage
} from './edit'
// 本地预览
export { checkAdbEnv, installAdb, listDevices, previewByUSB, previewByLAN } from './localPreview'
// 从远端导入主题
export { syncThemeFromRemote } from './sync'
// 预览图
export { getPreviews, genAllPreviewData, genAllPreviewImage } from './picturePreview'
// 实时预览数据
export { getPreviewData, getThumbnails } from './preview'

