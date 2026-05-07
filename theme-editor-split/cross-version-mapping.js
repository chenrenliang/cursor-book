/**
 * 主题编辑器 - 跨版本映射模块
 * 处理不同 OS 版本间的 resourceName / moduleName / resourcePath 映射
 * 以及已编辑数据的跨版本 key 查找
 */
import { get } from 'idb-keyval'
import { getThemeByID } from './common'
import { baseOsVersion } from './constants'

// ===================== 缓存变量 =====================

let codeIdMapCache = null
let rawModuleMapCache = null

// findKeyInTE 查找缓存，用于避免重复计算
// key 格式：`${themeID}_${item.resourcePath}_${item.resourceName}_${item.itemType}_${item.itemCode}`
const findKeyInTECache = new Map()
const MAX_CACHE_SIZE = 10000 // 限制缓存大小，避免内存占用过高

// ===================== 缓存读取 =====================

/**
 * 从 IndexedDB 获取 codeIdMap
 * @returns {Promise<object>} - CodeIdMap：{ itemCode: { osVersion: resourceName } }
 */
export const getCodeIdMap = async() => {
  if (codeIdMapCache) {
    return codeIdMapCache
  }
  try {
    codeIdMapCache = (await get('item_code_id')) || {}
    return codeIdMapCache
  } catch (error) {
    console.warn('Failed to get codeIdMap from IndexedDB:', error)
    return {}
  }
}

/**
 * 从 IndexedDB 获取 raw moduleMap（带缓存）
 * @returns {Promise<object>} - Raw moduleMap：{ "module_key": { "14000": "module_name_v14", "12000": "module_name_v12", ... } }
 */
export const getRawModuleMap = async() => {
  if (rawModuleMapCache) {
    return rawModuleMapCache
  }
  try {
    rawModuleMapCache = (await get('module_map')) || {}
    return rawModuleMapCache
  } catch (error) {
    console.warn('Failed to get rawModuleMap from IndexedDB:', error)
    return {}
  }
}

/**
 * 获取模块map
 * @param {*} themeID
 */
export const getModuleMap = async (themeID) => {
  const theme = getThemeByID(themeID)
  const osVersion = theme.osVersion
  const moduleMap = await getRawModuleMap() // 使用缓存版本提升性能
  const obj = {}
  if (baseOsVersion !== osVersion) {
    for (const m in moduleMap) {
      if (moduleMap[m][baseOsVersion] && moduleMap[m][osVersion]) {
        obj[moduleMap[m][baseOsVersion]] = moduleMap[m][osVersion]
      }
    }
  }
  return {
    code: 0,
    message: 'SUCCESS',
    data: {
      moduleMap: obj
    }
  }
}

/**
 * 根据themeID获取元素名映射关系
 * @param {*} themeID
 * @returns
 */
export const getItemMapByThemeID = async (themeID) => {
  const theme = getThemeByID(themeID)
  const osVersion = theme.osVersion
  const obj = {}
  if (baseOsVersion !== osVersion) {
    const itemCodeId = await get('item_code_id')
    for (const m in itemCodeId) {
      if (itemCodeId[m][baseOsVersion] && itemCodeId[m][osVersion]) {
        obj[itemCodeId[m][baseOsVersion]] = itemCodeId[m][osVersion]
      }
    }
  }
  return {
    code: 0,
    message: 'SUCCESS',
    data: {
      itemMap: obj
    }
  }
}

/**
 * 根据osVersion获取元素名映射关系
 * @param {*} osVersion
 * @returns
 */
export const getItemMapByOsVersion = async (osVersion) => {
  const obj = {}
  if (baseOsVersion !== osVersion) {
    const itemCodeId = await get('item_code_id')
    for (const m in itemCodeId) {
      if (itemCodeId[m][baseOsVersion] && itemCodeId[m][osVersion]) {
        obj[itemCodeId[m][baseOsVersion]] = itemCodeId[m][osVersion]
      }
    }
  }
  return {
    code: 0,
    message: 'SUCCESS',
    data: {
      itemMap: obj
    }
  }
}

// ===================== key 构建 =====================

/**
 * 使用 resourcePath / resourceName 构建 TE${themeID} 对应的 key
 * @param {string} resourcePath - 资源路径
 * @param {string} resourceName - 资源名或属性名
 * @param {number|string} itemType - 元素类型
 * @returns {string} - TE${themeID} 中的 key
 */
export const buildKeyFromResourcePath = (resourcePath, resourceName, itemType) => {
  const itemTypeNum = parseInt(String(itemType || 0))
  // 可编辑类型的 key 规则：
  // 2: color, 3: options, 4: theme color => resourcePath + '|' + resourceName
  // 注意：item_type=5（tips）不可编辑，所以不在此范围内
  if ([2, 3, 4].includes(itemTypeNum)) {
    return resourcePath + '|' + resourceName
  } else if ([1, 7, 17].includes(itemTypeNum)) {
    // 图片/视频类型：key 为 resourcePath（同时规整双斜杠）
    return resourcePath.replace(/\/\//g, '/')
  } else if (itemTypeNum === 6) {
    // 数据包类型：key 为 resourcePath
    return resourcePath
  } else {
    // 未知类型：兜底使用 resourcePath
    return resourcePath
  }
}

// ===================== 跨版本 key 查找 =====================

/**
 * 清空 findKeyInTE 缓存（当 editedItems 发生变化时调用）
 */
export const clearFindKeyInTECache = () => {
  findKeyInTECache.clear()
}

/**
 * 在 TE${themeID} 中查找与指定元素对应的 key（支持跨版本匹配）
 *
 * @param {string} themeID - 主题ID
 * @param {object} item - 当前元素对象
 * @param {object} codeIdMap - ItemCode 到各版本 resourceName 的映射表
 * @param {object} moduleMap - 模块名映射表（可选）
 * @param {object} editedItems - TE${themeID} 对象
 * @returns {string|null} - 在 TE${themeID} 中找到的 key，如果未找到则返回 null
 */
export const findKeyInTE = (
  themeID,
  item,
  codeIdMap,
  moduleMap = {},
  editedItems
) => {
  // ========== 参数验证 ==========
  // 如果 editedItems 为空或未定义，直接返回 null
  if (!editedItems || typeof editedItems !== 'object' || Object.keys(editedItems).length === 0) {
    return null
  }

  // 如果 item 缺少必要字段，返回 null
  if (!item || (!item.resourcePath && !item.propertyName)) {
    return null
  }

  const itemType = parseInt(item.itemType || 0)
  const currentResourceName = item.resourceName || item.propertyName
  const currentResourcePath = item.resourcePath || ''

  // 如果 resourcePath 和 resourceName 都为空，无法构建 key
  if (!currentResourcePath && !currentResourceName) {
    return null
  }

  // 性能优化：优先查缓存
  const cacheKey = `${themeID}_${currentResourcePath}_${currentResourceName}_${itemType}_${item.itemCode || ''}`
  if (findKeyInTECache.has(cacheKey)) {
    const cachedResult = findKeyInTECache.get(cacheKey)
    // 校验缓存的 key 仍然存在于 editedItems 中
    if (cachedResult && editedItems[cachedResult]) {
      return cachedResult
    } else {
      // 缓存失效，移除
      findKeyInTECache.delete(cacheKey)
    }
  }

  // 安全地提取模块名（处理 resourcePath 中没有 '/' 的情况）
  const slashIndex = currentResourcePath.indexOf('/')
  const currentModuleName = slashIndex > 0 ? currentResourcePath.substring(0, slashIndex) : ''

  // 从 resourcePath 中提取文件名（最后一个 '/' 之后的部分）
  const getFileNameFromPath = (path) => {
    if (!path) return ''
    const lastSlashIndex = path.lastIndexOf('/')
    return lastSlashIndex >= 0 ? path.substring(lastSlashIndex + 1) : path
  }

  // ========== 策略一：直接匹配 ==========
  let result = null
  if (currentResourcePath || currentResourceName) {
    const directKey = buildKeyFromResourcePath(currentResourcePath, currentResourceName, itemType)
    if (directKey && editedItems[directKey]) {
      result = directKey
      // 写入缓存
      if (findKeyInTECache.size < MAX_CACHE_SIZE) {
        findKeyInTECache.set(cacheKey, result)
      }
      return result
    }
  }

  // ========== 策略二：通过 itemCode 反向查找 ==========
  if (!item.itemCode || !codeIdMap || typeof codeIdMap !== 'object' || !codeIdMap[item.itemCode]) {
    return null
  }

  const resourceNameMap = codeIdMap[item.itemCode]
  if (!resourceNameMap || typeof resourceNameMap !== 'object') {
    return null
  }

  // 转义正则表达式特殊字符的工具函数
  const escapeRegExp = (string) => {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  // 判断是否为图片/视频类型（key 就是 resourcePath）
  const isImageOrVideoType = [1, 7, 17].includes(itemType)
  // 判断是否为颜色/选项类型（key 是 resourcePath + '|' + resourceName）
  const isColorOrOptionsType = [2, 3, 4].includes(itemType)

  // 遍历所有版本的 resourceName，构建可能的 key
  for (const osVersion in resourceNameMap) {
    const possibleResourceName = resourceNameMap[osVersion]

    // 跳过无效的 resourceName
    if (!possibleResourceName || typeof possibleResourceName !== 'string') {
      continue
    }

    // 跳过当前 resourceName（已在策略一中尝试过）
    if (possibleResourceName === currentResourceName) {
      continue
    }

    // 构建可能的 resourcePath
    let possibleResourcePath = currentResourcePath

    if (currentResourcePath) {
      if (isImageOrVideoType) {
        // 对于图片/视频类型，key 就是 resourcePath，需要替换文件名部分
        const currentFileName = getFileNameFromPath(currentResourcePath)
        if (currentFileName && currentFileName === currentResourceName) {
          const lastSlashIndex = currentResourcePath.lastIndexOf('/')
          if (lastSlashIndex >= 0) {
            possibleResourcePath = currentResourcePath.substring(0, lastSlashIndex + 1) + possibleResourceName
          } else {
            possibleResourcePath = possibleResourceName
          }
        } else {
          const lastIndex = currentResourcePath.lastIndexOf(currentResourceName)
          if (lastIndex !== -1) {
            possibleResourcePath = currentResourcePath.substring(0, lastIndex) +
                                  possibleResourceName +
                                  currentResourcePath.substring(lastIndex + currentResourceName.length)
          } else {
            const lastSlashIndex = currentResourcePath.lastIndexOf('/')
            if (lastSlashIndex >= 0) {
              possibleResourcePath = currentResourcePath.substring(0, lastSlashIndex + 1) + possibleResourceName
            } else {
              possibleResourcePath = possibleResourceName
            }
          }
        }
      } else {
        // 对于其他类型，尝试替换 resourceName
        const lastIndex = currentResourcePath.lastIndexOf(currentResourceName)
        if (lastIndex !== -1) {
          possibleResourcePath = currentResourcePath.substring(0, lastIndex) +
                                possibleResourceName +
                                currentResourcePath.substring(lastIndex + currentResourceName.length)
        } else {
          const escapedResourceName = escapeRegExp(currentResourceName)
          possibleResourcePath = currentResourcePath.replace(
            new RegExp(escapedResourceName, 'g'),
            possibleResourceName
          )
        }
      }
    } else if (!currentResourcePath && currentResourceName && currentModuleName) {
      possibleResourcePath = currentModuleName + '/' + possibleResourceName
    } else if (!currentResourcePath && currentResourceName) {
      possibleResourcePath = possibleResourceName
    }

    // 构建可能的 key 并尝试匹配
    const possibleKey = buildKeyFromResourcePath(possibleResourcePath, possibleResourceName, itemType)
    if (possibleKey && editedItems[possibleKey]) {
      return possibleKey
    }

    // 如果模块名也可能发生变化，尝试不同的模块名
    if (moduleMap && typeof moduleMap === 'object' && Object.keys(moduleMap).length > 0 && currentModuleName) {
      for (const baseModuleName in moduleMap) {
        if (moduleMap[baseModuleName] === currentModuleName || baseModuleName === currentModuleName) {
          const possibleModuleName = baseModuleName === currentModuleName ? moduleMap[baseModuleName] : baseModuleName
          if (possibleModuleName && possibleModuleName !== currentModuleName) {
            let possibleResourcePathWithModule = possibleResourcePath
            if (slashIndex > 0) {
              possibleResourcePathWithModule = possibleModuleName + possibleResourcePath.substring(slashIndex)
            } else if (possibleResourcePath) {
              const possibleSlashIndex = possibleResourcePath.indexOf('/')
              if (possibleSlashIndex > 0) {
                possibleResourcePathWithModule = possibleModuleName + possibleResourcePath.substring(possibleSlashIndex)
              } else {
                possibleResourcePathWithModule = possibleModuleName + '/' + (possibleResourceName || currentResourceName || '')
              }
            } else {
              possibleResourcePathWithModule = possibleModuleName + '/' + (possibleResourceName || currentResourceName || '')
            }

            const possibleKeyWithModule = buildKeyFromResourcePath(possibleResourcePathWithModule, possibleResourceName, itemType)
            if (possibleKeyWithModule && editedItems[possibleKeyWithModule]) {
              return possibleKeyWithModule
            }
          }
        }
      }
    }
  }

  // 缓存 null，避免重复查找
  if (findKeyInTECache.size < MAX_CACHE_SIZE) {
    findKeyInTECache.set(cacheKey, null)
  }

  return null
}

/**
 * 获取或创建 TE${themeID} 中的 key（用于写入）
 *
 * @param {string} themeID - 主题 ID
 * @param {object} item - 当前元素对象
 * @param {object} codeIdMap - itemCode 到各版本 resourceName 的映射表
 * @param {object} moduleMap - 模块名映射表（可选）
 * @param {object} editedItems - TE${themeID} 对象
 * @returns {string} - TE${themeID} 中的 key（已有或新建）
 */
export const getOrCreateKeyInTE = (
  themeID,
  item,
  codeIdMap,
  moduleMap = {},
  editedItems
) => {
  // 优先尝试查找已存在的 key
  const existingKey = findKeyInTE(themeID, item, codeIdMap, moduleMap, editedItems)
  if (existingKey) {
    return existingKey
  }

  // 如果未找到，则按当前版本的规则生成新 key
  const currentResourceName = item.resourceName || item.propertyName
  const currentResourcePath = item.resourcePath
  const itemType = parseInt(item.itemType || 0)
  return buildKeyFromResourcePath(currentResourcePath, currentResourceName, itemType)
}

