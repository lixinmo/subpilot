# SubPilot Agent Guidelines

对！本文件（`AGENTS.md`，同时被 `CLAUDE.md` 引用）即为本项目的最高优先级 AI Agent 协作准则，所有 Agent 在执行任务时必须严格遵守。

This is an Expo / React Native (TypeScript) mobile application for AI subscription & customer renewal management. Prioritize mobile-first patterns, compact information density without text truncation, performance, and cross-platform compatibility.

## 构建与发布策略（强制规则：云端 GitHub 构建 & 本地零中间残留）

1. **禁止默认在本地编译原生安装包**：
   - 日常开发与功能迭代**不要**在本地运行 `./scripts/build-ipa.sh`、`xcodebuild`、`npx expo prebuild` 或 `pod install`，避免在本地生成数百 MB 的 `ios/`、`Pods/` 与 Xcode 编译缓存。
   - **所有构建与发布一律交由云端 GitHub Actions 执行**（工作流配置位于 `.github/workflows/release.yml`）。
2. **云端构建触发流程**：
   - 本地完成代码修改后，运行 `npx tsc --noEmit` 通过类型检查。
   - 同步更新 `package.json` 与 `app.json` 中的版本号（及 `ios.buildNumber` / `android.versionCode`）。
   - 提交代码推送至 `main` 分支，并创建推送对应的 `v*` 版本标签以自动触发云端编译与 GitHub Release 发布：
     ```bash
     git push origin main
     git tag -a v<version> -m "<release summary>"
     git push origin v<version>
     ```
   - 若无需打新标签，也可通过 `gh workflow run release.yml` 手动触发云端构建。
3. **本地构建特例的清理要求**：
   - 仅当用户**明确要求在本地编译**时才可调用 `./scripts/build-ipa.sh`。
   - 一旦本地编译完成，**本地最多只保留一份安装包（`release/SubPilot.ipa`）**，必须立即彻底删除其余重复包与全部编译中间产物：
     ```bash
     rm -rf ios .expo release/SubPilot.tipa /tmp/subpilot-build /tmp/subpilot-derived /tmp/subpilot-ipa-stage /tmp/subpilot-clean-src /tmp/pod-env
     ```

## Expo 版本与 API 查阅规范

Expo 每个 SDK 大版本均可能包含破坏性变更，切勿仅凭训练记忆编写原生或 Expo 模块调用代码：

1. 先读取 `package.json` 中 `expo` 的主版本号（当前为 SDK 54）。
2. 查阅对应版本的官方文档：`https://docs.expo.dev/versions/v54.0.0/` 或索引 `https://docs.expo.dev/llms.txt`。
3. 安装任何与 Expo 生态相关的依赖时，必须使用 `npx expo install <package>` 自动匹配兼容版本。

## 常用开发校验命令

```bash
npx tsc --noEmit            # TypeScript 类型检查（每次任务完成前必跑）
npx expo start              # 启动本地开发调试服务
npx expo-doctor             # 诊断依赖与配置兼容性
```

## 项目结构与移动端 UI 规范

- 入口与导航：由根目录 `App.tsx` 挂载全局状态 `src/state/useWorkbenchStore.tsx` 与主工作台 `src/screens/WorkbenchScreen.tsx`（含底部四栏导航：工作台、空位提醒、客户档案、收支账本）。
- 原生目录：`ios/` 与 `android/` 均为构建期动态生成目录（已在 `.gitignore` 忽略），严禁手动创建或提交入库；所有原生配置统一在 `app.json` 与 `scripts/build-ipa.sh` 中维护。
- 移动端防截断原则：针对手机窄屏（375pt），平台（App Store / Google Play）与订阅途径优先采用内置高清 Logo 图标展示，平台账号紧贴平台 Logo 放置；列表项优先采用上下双行全宽布局，避免右侧多按钮挤压左侧标题与备注。
