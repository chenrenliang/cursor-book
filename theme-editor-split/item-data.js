/**
 * 主题编辑器 - 元素数据处理模块
 * 包含元素格式化、生成、默认值管理、版本支持查询等
 */
import { get, set } from 'idb-keyval'
import { getItems, getAllElements } from '@/api/sync'
import { androidToChrome } from './common'
import { editableTypeMap, uneditableTypeMap, groupTitleMap, oldOsVersionMap, baseOsVersion } from './constants'
import { perfMark, perfMeasure } from './utils'
import { getCodeIdMap, getRawModuleMap } from './cross-version-mapping'
import { remoteItemCache, takeThemeDesktopAllElementsPrefetchIfAny } from './cache-manager'

// ===================== 缓存变量 =====================
let itemCodeOsVersionsCache = null
let itemCodeOsVersionsDataVersion = null
let uniqueResources = null

// ===================== 辅助函数 =====================

/**
 * 设置资源ID数据
 */
export const genItemCodeData = (osVersion, items) => {
  const itemCodeMap = {}
  for (const g in items) {
    if (Array.isArray(items[g]) && items[g].length) {
      for (let i = 0; i < items[g].length; i++) {
        if (Array.isArray(items[g][i].elements) && items[g][i].elements.length) {
          for (let j = 0; j < items[g][i].elements.length; j++) {
            const item = items[g][i].elements[j]
            itemCodeMap[item.itemCode] = item
          }
        }
      }
    }
  }
  set(`item_code_${osVersion}`, itemCodeMap)
}

/**
 * 设置运营元素数据
 */
export const genItemResourceNameData = (osVersion, items) => {
  const itemResourceNameMap = {}
  for (const g in items) {
    if (Array.isArray(items[g]) && items[g].length) {
      for (let i = 0; i < items[g].length; i++) {
        if (Array.isArray(items[g][i].elements) && items[g][i].elements.length) {
          for (let j = 0; j < items[g][i].elements.length; j++) {
            const item = items[g][i].elements[j]
            const resourceName = item.resourceName || item.propertyName
            itemResourceNameMap[resourceName] = item
          }
        }
      }
    }
  }
  set(`item_resourcename_${osVersion}`, itemResourceNameMap)
}

/**
 * 在 itemCodeIdMap 中通过 resourceName 查找 itemCode
 */
export const findItemCodeByResourceName = (itemCodeIdMap, resourceName) => {
  if (!resourceName || !itemCodeIdMap) return null
  for (const itemCode in itemCodeIdMap) {
    const versions = itemCodeIdMap[itemCode]
    for (const osVersion in versions) {
      if (versions[osVersion] === resourceName) return itemCode
    }
  }
  return null
}

/**
 * 基于 itemCodeIdMap 推断正确的 itemCode
 */
export const getCorrectItemCode = (itemCodeIdMap, candidateCode, resourceName) => {
  if (!itemCodeIdMap) return candidateCode
  if (candidateCode && itemCodeIdMap[candidateCode]) return candidateCode
  if (resourceName) {
    const foundItemCode = findItemCodeByResourceName(itemCodeIdMap, resourceName)
    if (foundItemCode) return foundItemCode
  }
  return candidateCode
}

/**
 * 为 item_code_id 数据计算一个简易版本标识
 */
export const calculateDataVersion = (itemCodeId) => {
  if (!itemCodeId || typeof itemCodeId !== 'object') return '0'
  const keys = Object.keys(itemCodeId)
  if (keys.length === 0) return '0'
  const sortedKeys = keys.sort()
  let hash = 0
  const hashLength = Math.min(10, sortedKeys.length)
  for (let i = 0; i < hashLength; i++) {
    const key = sortedKeys[i]
    for (let j = 0; j < Math.min(key.length, 20); j++) {
      hash = ((hash << 5) - hash) + key.charCodeAt(j)
      hash = hash & hash
    }
  }
  return `${keys.length}_${hash}`
}

/**
 * 获取 item_code 与 osVersions 的映射
 */
export const getItemOsVersions = async() => {
  const itemCodeId = await get('item_code_id')
  const currentDataVersion = calculateDataVersion(itemCodeId)
  if (itemCodeOsVersionsCache && itemCodeOsVersionsDataVersion === currentDataVersion) {
    return itemCodeOsVersionsCache
  }
  const obj = {}
  if (itemCodeId && typeof itemCodeId === 'object') {
    for (const i in itemCodeId) {
      obj[i] = Object.keys(itemCodeId[i] || {})
    }
  }
  itemCodeOsVersionsCache = obj
  itemCodeOsVersionsDataVersion = currentDataVersion
  return obj
}

/**
 * 清空 itemCodeOsVersions 缓存
 */
export const clearItemOsVersionsCache = () => {
  itemCodeOsVersionsCache = null
  itemCodeOsVersionsDataVersion = null
}

export const getUniqueResources = async() => {
  if (!uniqueResources) {
    uniqueResources = await get('unique_resource_map')
  }
  return { code: 0, message: 'SUCCESS', data: { uniqueResources } }
}

// ===================== 默认值管理 =====================

/**
 * 生成元素默认值并写入 IndexedDB
 */
export const genItemDefaultValue = async (osVersion) => {
  let ruleVersion = ''
  if (osVersion === 6) { ruleVersion = '6.0' }
  else { ruleVersion = `${osVersion / 1000}.0` }

  const res = await getItems({ rule_version: ruleVersion, designer_id: '' })
  const data = res.data
  if (res.code !== 0 || !data || !Array.isArray(data.result) || !data.result.length) return

  const items = data.result
  const defaultValueMap = {}
  const targetItemTypes = [1, 2, 3, 4, 6, 7, 17]

  for (let i = 0; i < items.length; i++) {
    if (Array.isArray(items[i].items) && items[i].items.length) {
      for (let m = 0; m < items[i].items.length; m++) {
        const item = items[i].items[m]
        const itemType = parseInt(String(item.item_type ?? ''), 10)
        if (targetItemTypes.includes(itemType)) {
          const requirement = item.requirement || {}
          const resourceName = requirement.resourceName
          const rawDefault = requirement.default
          if (resourceName && rawDefault !== undefined && rawDefault !== null && rawDefault !== '') {
            let stringValue = String(rawDefault)
            if ([2, 4].includes(itemType)) {
              stringValue = androidToChrome(stringValue)
            }
            defaultValueMap[resourceName] = stringValue
          }
        }
      }
    }
  }
  if (Object.keys(defaultValueMap).length > 0) {
    await set(`items_default_${osVersion}`, defaultValueMap)
  }
}

/**
 * 按 OS 版本获取元素默认值
 */
export const getItemDefaultValueByOsVersion = async (osVersion) => {
  try {
    const defaultValueMap = await get(`items_default_${osVersion}`)
    if (defaultValueMap && Object.keys(defaultValueMap).length > 0) {
      return { code: 0, message: 'SUCCESS', data: { defaultValues: defaultValueMap } }
    } else {
      return { code: 0, message: 'SUCCESS', data: { defaultValues: {} } }
    }
  } catch (error) {
    return { code: 9999, message: `Failed to get default values for OS version ${osVersion}`, data: null }
  }
}

// ===================== 核心：格式化元素数据 =====================

/**
 * 格式化元素数据
 * @param group - 分组对象
 * @param elements - 元素数组
 * @param realOsVersion - 实际主题版本
 * @param preloadedData - 预加载数据（性能优化）
 */
export const formatItemsData = async(
  group,
  elements,
  realOsVersion = null,
  preloadedData = null
) => {
  const items = JSON.parse(JSON.stringify(elements))
  let elementType = ''
  let groupTitle = ''
  let displayType = 'block'

  let itemCodeOsVersions, codeIdMap, rawModuleMap, targetDefaultValues
  if (preloadedData) {
    ({ itemCodeOsVersions, codeIdMap, rawModuleMap, targetDefaultValues } = preloadedData)
  } else {
    itemCodeOsVersions = await getItemOsVersions()
    codeIdMap = (await getCodeIdMap()) || {}
    rawModuleMap = (await getRawModuleMap()) || {}
    targetDefaultValues = {}
    if (realOsVersion) {
      const defaultValuesRes = await getItemDefaultValueByOsVersion(realOsVersion)
      if (defaultValuesRes.code === 0 && defaultValuesRes.data) {
        targetDefaultValues = defaultValuesRes.data.defaultValues || {}
      }
    }
  }

  const arr = []
  const previews = {}
  let imageNum = 0

  for (let j = 0; j < items.length; j++) {
    const item = items[j]
    if (!item.id || item.status === 4 || item.status === '4' || item.status === 0 || item.status === '0') continue

    const obj = {
      id: item.id || '0', label: item.name || '',
      type: { ...editableTypeMap, ...uneditableTypeMap }[item.item_type] || item.item_type,
      itemType: item.item_type, isEdited: false,
      required: parseInt(item.necessary || 0) === 1,
      description: item.description || '',
      moduleName: item.module_code || (item.resource_path ? item.resource_path.substring(0, item.resource_path.indexOf('/')) : '') || '',
      resourcePath: item.resource_path || '',
      placedDirname: item.resource_path ? item.resource_path.substring(0, item.resource_path.lastIndexOf('/')) : '',
      value: '', categoryID: item.category_id,
      isEditable: Object.prototype.hasOwnProperty.call(editableTypeMap, item.item_type),
      belongedStatus: item.switch_status_code || ''
    }

    const requirement = item.requirement || {}
    if (obj.type === 'image') {
      const extensions = requirement.extensions || {}
      const style = requirement.style || {}
      obj.resourceName = obj.resourcePath.substring(obj.resourcePath.lastIndexOf('/') + 1)
      obj.defaultUrl = requirement.default || ''
      obj.resourceFormat = extensions.value || ''
      obj.geometry = style.value || ''
      const candidateCode = (item.item_code || obj.resourceName).replace(/\s/g, '')
      obj.itemCode = getCorrectItemCode(codeIdMap, candidateCode, obj.resourceName)
      obj.supportColoration = parseInt(item.icon_render || 0) !== 0
      if (obj.resourcePath.indexOf('picture/') > -1) {
        const g = (requirement.group || {}).value || ''
        if (g) {
          const temp_arr = (g.split('x') || []).sort((a, b) => parseInt(b) - parseInt(a))
          const key = temp_arr.join('x')
          if (key === '3168x1440' || key === '2160x1080' || key === '1920x1080') {
            if (!previews[key]) previews[key] = []
            previews[key].push(obj)
          }
        }
      }
      if (obj.resourcePath.indexOf('wallpaper/') < 0 && obj.resourcePath.indexOf('picture/') < 0) {
        imageNum++
      }
    } else if (obj.type === 'color') {
      if (!obj.propertyName) obj.propertyName = requirement.resourceName || ''
      if (requirement.default) obj.defaultValue = androidToChrome(requirement.default)
      const candidateCode = (item.item_code || obj.propertyName).replace(/\s/g, '')
      obj.itemCode = getCorrectItemCode(codeIdMap, candidateCode, obj.propertyName)
    } else if (obj.type === 'options') {
      if (!obj.propertyName) obj.propertyName = requirement.resourceName || ''
      obj.defaultValue = requirement.default || ''
      obj.options = requirement.options || []
      const candidateCode = (item.item_code || obj.propertyName).replace(/\s/g, '')
      obj.itemCode = getCorrectItemCode(codeIdMap, candidateCode, obj.propertyName)
      if (requirement.default === '' && parseInt(item.item_type) === 3 && Array.isArray(requirement.options) && requirement.options.length) {
        obj.defaultValue = (requirement.options[0]['index'] || 0) + ''
      }
    } else if (obj.type === 'packed') {
      const extensions = requirement.extensions || {}
      obj.resourceName = obj.resourcePath.substring(obj.resourcePath.lastIndexOf('/') + 1)
      obj.defaultUrl = ''
      obj.resourceFormat = extensions.value || '.zip'
      obj.frame = requirement.frame || ''
      const rawItemCode = (item.item_code || obj.resourceName).replace(/\s/g, '')
      let processedItemCode = ''
      if (rawItemCode.includes('/')) {
        processedItemCode = rawItemCode.split('/').map((filename) => filename.replace(/_(\d+)(\.\w+)?$/, '_$2')).join('/')
      } else {
        processedItemCode = rawItemCode.replace(/_(\d+)(\.\w+)?$/, '_$2')
      }
      obj.itemCode = getCorrectItemCode(codeIdMap, processedItemCode, obj.resourceName)
    } else if (obj.type === 'video') {
      const extensions = requirement.extensions || {}
      const duration = requirement.time || { value: 10, unit: 'second' }
      const sizeLimit = requirement.file_size || { value: 1, unit: 'mb' }
      const style = requirement.style || {}
      obj.resourceName = obj.resourcePath.substring(obj.resourcePath.lastIndexOf('/') + 1)
      obj.defaultUrl = ''
      obj.resourceFormat = extensions.value || '.mp4'
      obj.duration = `${duration.value} ${duration.unit}`
      obj.sizeLimit = `${sizeLimit.value} ${sizeLimit.unit}`
      obj.resolution = style.value || ''
      const candidateCode = (item.item_code || obj.resourceName).replace(/\s/g, '')
      obj.itemCode = getCorrectItemCode(codeIdMap, candidateCode, obj.resourceName)
    } else if (obj.type === 'tips') {
      obj.htmlString = ''
    }

    if (obj.resourceName === 'lockstyle.zip') {
      obj.type = 'lockscreen-packed'
    }

    // ========== 跨版本数据转换 ==========
    if (realOsVersion && obj.itemCode && codeIdMap[obj.itemCode]) {
      const resourceNameMap = codeIdMap[obj.itemCode]
      const realOsVersionStr = String(realOsVersion)
      if (resourceNameMap[realOsVersionStr]) {
        const targetResourceName = resourceNameMap[realOsVersionStr]
        const originalResourceName = obj.resourceName || obj.propertyName
        if (obj.resourceName) obj.resourceName = targetResourceName
        if (obj.propertyName) obj.propertyName = targetResourceName

        const originalModuleName = obj.moduleName
        let updatedModuleName = originalModuleName
        if (originalModuleName && rawModuleMap && baseOsVersion !== realOsVersion) {
          const baseOsVersionStr = String(baseOsVersion)
          for (const m in rawModuleMap) {
            if (rawModuleMap[m][baseOsVersionStr] === originalModuleName && rawModuleMap[m][realOsVersionStr]) {
              updatedModuleName = rawModuleMap[m][realOsVersionStr]
              break
            }
          }
        }
        obj.moduleName = updatedModuleName

        if (obj.resourcePath) {
          if (updatedModuleName !== originalModuleName) {
            const si = obj.resourcePath.indexOf('/')
            if (si > 0) obj.resourcePath = updatedModuleName + obj.resourcePath.substring(si)
          }
          if (originalResourceName && targetResourceName !== originalResourceName) {
            const reg = new RegExp(originalResourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')
            obj.resourcePath = obj.resourcePath.replace(reg, targetResourceName)
          }
        }
        if (obj.resourcePath) {
          const li = obj.resourcePath.lastIndexOf('/')
          obj.placedDirname = li >= 0 ? obj.resourcePath.substring(0, li) : ''
        }

        const finalResourceName = obj.resourceName || obj.propertyName
        const it = parseInt(obj.itemType || 0)
        const isImgVid = [1, 7, 17].includes(it)
        if (finalResourceName && targetDefaultValues[finalResourceName] !== undefined) {
          if (isImgVid) obj.defaultUrl = targetDefaultValues[finalResourceName]
          else obj.defaultValue = targetDefaultValues[finalResourceName]
        }
      }
    }

    // osVersions 字段
    if (itemCodeOsVersions) {
      obj.osVersions = itemCodeOsVersions[obj.itemCode] || []
    } else {
      obj.osVersions = []
    }
    if (obj.osVersions.length === 0 && obj.itemCode && codeIdMap && codeIdMap[obj.itemCode]) {
      obj.osVersions = Object.keys(codeIdMap[obj.itemCode] || {})
    }

    // 版本过滤
    let validVersions = []
    try {
      const versionListStr = window.localStorage.getItem('versionList')
      if (versionListStr) {
        const vld = JSON.parse(versionListStr)
        const vl = Array.isArray(vld) ? vld : (vld.versionList || [])
        validVersions = vl.map((x) => String(parseInt(x.os_version || x.osVersion || 0))).filter((v) => v !== '0')
      }
    } catch (error) {
      console.warn('Failed to get valid versions from localStorage:', error)
    }

    if (realOsVersion !== null && realOsVersion !== undefined) {
      const realOsVersionStr = String(realOsVersion)
      if (obj.osVersions.length > 0 && validVersions.length > 0) {
        const hasInvalidVersion = obj.osVersions.some((v) => validVersions.includes(v))
        if (!hasInvalidVersion) continue
      }
      if (obj.osVersions.length === 0) continue
      else if (!obj.osVersions.includes(realOsVersionStr)) continue
    } else {
      if (obj.osVersions.length > 0 && validVersions.length > 0) {
        const hasInvalidVersion = obj.osVersions.some((v) => validVersions.includes(v))
        if (!hasInvalidVersion) continue
      }
    }

    // 计数
    if (editableTypeMap[item.item_type]) {
      group.totalElementNum++
      if (obj.required) group.totalRequiredElementNum++
      else group.totalOptionalElementNum++
    }

    if (obj.osVersions.length === 1) {
      if (parseInt(obj.osVersions[0]) > 6) {
        obj.label = obj.label + `(OS${parseInt(obj.osVersions[0]) / 1000})`
      }
    }
    groupTitle = groupTitleMap[item.item_type]
    elementType = obj.type
    displayType = group['displayType'] || (elementType === 'tips' ? 'collapse' : displayType)
    if (obj.type !== 'options' || (obj.type === 'options' && Array.isArray(obj.options) && obj.options.length)) {
      arr.push(obj)
    }
  }

  if (!group['title']) group['title'] = groupTitle
  if (!group['elementType']) group['elementType'] = elementType
  group['displayType'] = displayType
  group['elements'] = arr
  group['imageNum'] = imageNum
  if (Object.keys(previews).length) {
    if (!window.localStorage.getItem('preview')) {
      window.localStorage.setItem('preview', JSON.stringify(previews))
    } else {
      const cur = JSON.parse(window.localStorage.getItem('preview'))
      if (Object.keys(previews).length !== Object.keys(cur).length) {
        window.localStorage.setItem('preview', JSON.stringify(previews))
      }
    }
  }
}

// ===================== 核心：生成元素数据 =====================

/**
 * 根据下发数据生成各版本主题的资源数据
 */
export const genItemData = async(osVersion, realOsVersion = null) => {
  perfMark('genItemData:start')
  const cacheKey = `${osVersion}_${realOsVersion || 'base'}`

  if (remoteItemCache[cacheKey]) {
    perfMark('genItemData:end')
    perfMeasure('genItemData:cacheHit', 'genItemData:start', 'genItemData:end')
    return { code: 0, message: 'SUCCESS', data: { items: remoteItemCache[cacheKey] } }
  }

  let items = []
  if (oldOsVersionMap[osVersion]) {
    const res = await getItems({ rule_version: oldOsVersionMap[osVersion], designer_id: '' })
    if (res.code === 0 && res.data && Array.isArray(res.data.result)) {
      items = res.data.result
    } else {
      return { code: 9999, message: `${osVersion}下没有元素数据`, data: null }
    }
  } else {
    const prefetch = takeThemeDesktopAllElementsPrefetchIfAny()
    const res = prefetch != null ? await prefetch : await getAllElements({})
    if (res.code === 0 && res.data && Array.isArray(res.data.result) && res.data.result.length > 0) {
      items = res.data.result
    } else {
      const result = window.localStorage.getItem(`items_${osVersion}`)
      if (result) return { code: 0, message: 'SUCCESS', data: { items: JSON.parse(result) } }
      else return { code: 9999, message: `${osVersion}下没有元素数据`, data: null }
    }
  }

  if (!items.length) return { code: 9999, message: `${osVersion}下没有元素数据`, data: null }

  // 预加载公共数据
  const [itemCodeOsVersions, codeIdMap, rawModMap, defaultValuesRes] = await Promise.all([
    getItemOsVersions(), getCodeIdMap(), getRawModuleMap(),
    realOsVersion ? getItemDefaultValueByOsVersion(realOsVersion) : Promise.resolve({ code: 0, data: { defaultValues: {} } })
  ])
  const targetDefaultValues = defaultValuesRes.code === 0 && defaultValuesRes.data ? defaultValuesRes.data.defaultValues || {} : {}
  const preloadedData = { itemCodeOsVersions, codeIdMap, rawModuleMap: rawModMap, targetDefaultValues }

  const result = {}
  const formatPromises = []

  for (let i = 0; i < items.length; i++) {
    if (oldOsVersionMap[osVersion] && Array.isArray(items[i].items) && items[i].items.length) {
      // 旧接口数据
      const elments = {}
      const categoryID = items[i].category_id
      result[categoryID] = []
      for (let m = 0; m < items[i].items.length; m++) {
        if (items[i].items[m].id && items[i].items[m]['item_type']) {
          const groupType = editableTypeMap[items[i].items[m]['item_type']] || uneditableTypeMap[items[i].items[m]['item_type']]
          if (!elments[groupType]) elments[groupType] = []
          elments[groupType].push(items[i].items[m])
        }
      }
      let sort = 1
      for (const g in elments) {
        const itemType = elments[g][0].item_type
        const group = {
          title: groupTitleMap[itemType] || '', sort, hasSwitchStatus: 0, elementStatusList: [],
          isVirtualGroup: 1, elementType: editableTypeMap[itemType] || uneditableTypeMap[itemType] || '',
          displayType: g === 'tips' ? 'collapse' : 'block', elements: [],
          totalRequiredElementNum: 0, totalOptionalElementNum: 0, totalElementNum: 0,
          editedRequiredElementNum: 0, editedOptionalElementNum: 0, editedItemsNum: 0
        }
        result[categoryID].push(group)
        formatPromises.push(formatItemsData(group, elments[g], realOsVersion, preloadedData))
        sort++
      }
    } else if (Array.isArray(items[i].groups) && items[i].groups.length) {
      // 新接口数据
      result[items[i].mark] = items[i].groups.map((x) => ({
        title: x.name || '', sort: x.sort || 1,
        hasSwitchStatus: x['has_switch_status'] || 0,
        elementStatusList: x['switch_status_list'] || [],
        isVirtualGroup: x['is_virtual_group'] || 1, elementType: '',
        displayType: parseInt(x['has_switch_status']) && Array.isArray(x['switch_status_list']) && x['switch_status_list'].length > 1 ? 'tabs' : 'block',
        elements: x['element_list'] || [],
        totalRequiredElementNum: 0, totalOptionalElementNum: 0, totalElementNum: 0,
        editedRequiredElementNum: 0, editedOptionalElementNum: 0, editedItemsNum: 0
      }))
      for (let j = 0; j < result[items[i].mark].length; j++) {
        const group = result[items[i].mark][j]
        formatPromises.push(formatItemsData(group, group['elements'], realOsVersion, preloadedData))
      }
    }
  }

  await Promise.all(formatPromises)

  window.localStorage.setItem(`items_${osVersion}`, JSON.stringify(result))
  genItemCodeData(osVersion, result)
  genItemResourceNameData(osVersion, result)
  remoteItemCache[cacheKey] = result

  perfMark('genItemData:end')
  perfMeasure('genItemData', 'genItemData:start', 'genItemData:end')

  return { code: 0, message: 'SUCCESS', data: { items: result } }
}

