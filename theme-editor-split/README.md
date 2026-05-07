# 主题编辑器中间层 - 拆分说明

## 原文件
`a.js` — 3,279 行 / 122 KB，主题编辑器的中间层（Service Layer）

## 拆分后文件结构

```
theme-editor-split/
├── index.ts                  # 统一入口（re-export 所有接口）
├── constants.ts              # 常量 & 类型映射
├── utils.ts                  # Electron 桥接 + 性能工具
├── cross-version-mapping.ts  # 跨版本 key 查找 & 映射
├── item-data.ts              # 元素数据格式化 & 生成
├── menu-data.ts              # 菜单生成 & 数据聚合
├── initialization.ts         # 用户/业务数据初始化
├── color-set.ts              # 套色 & 颜色管理
├── theme-crud.ts             # 主题增删改查
└── theme-operations.ts       # 主题操作（编辑包、裁切、预览等）
```

## 依赖关系

```
constants.ts ─────────────────────────────┐
utils.ts ──────────────────────────────── │
                                          ▼
cross-version-mapping.ts ◄── item-data.ts ◄── menu-data.ts ◄── initialization.ts
                              │                │
                              ▼                ▼
                         color-set.ts    theme-crud.ts    theme-operations.ts
```

## 使用方式

拆分后 **对外接口完全不变**。只需将原来 `import ... from './a'` 改为 `import ... from './theme-editor-split'` 即可。

## 注意事项

1. **import 路径**：各文件中对 `./common`、`./cache-manager`、`@/api/sync` 等的引用路径需根据项目实际目录结构调整
2. **缓存单例**：模块级变量（如 `remoteItemCache`、`findKeyInTECache` 等）在拆分后仍然保持单例
3. **循环依赖**：`initialization.ts` → `menu-data.ts` → `item-data.ts` 为单向依赖链，无循环
