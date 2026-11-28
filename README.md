# SubPilot · AI 订阅与客户续费工作台

[![Build & Release iOS](https://github.com/lixinmo/subpilot/actions/workflows/release.yml/badge.svg)](https://github.com/lixinmo/subpilot/actions/workflows/release.yml)

面向 iOS 打造、同时兼容多平台的轻量 AI 账号订阅与客户续费管理 App（基于 Expo + React Native + TypeScript）。

## 安装方式（iOS）

前往本仓库的 **Releases** 页面或本地 `release/` 目录获取最新安装包：
- **`SubPilot.tipa`**：适用于已安装 **TrollStore（巨魔）** 的设备，下载后直接分享至 TrollStore 安装。
- **`SubPilot.ipa`**：适用于 **Sideloadly / AltStore / ESign / AppSync** 等签名或直装工具。

## 核心特性

1. **8 大 Gemini 订阅途径 + ChatGPT 高清图标与多平台区分**
   - 支持 **Gemini**（`Pro` / `Ultra 5x` / `Ultra 20x`）与 **ChatGPT**（`Plus` / `Pro 10x` / `Pro 20x`）分类筛选与混合总览。
   - **完整覆盖 8 个 Gemini 官方订阅途径**（内置高清官方图标）：`Gemini Notebook`、`Gmail`、`Google Calendar`、`Google Drive`、`Google Gemini`、`Google`、`Google One`、`Google Photos`。
   - **严格区分充值平台账号**：支持同一个邮箱分别在 `App Store (Apple ID)` 与 `Google Play` 下独立管理、互不混淆；每个平台账号可同时挂载 `ChatGPT` 与多个不同途径的 `Gemini` 订阅。
2. **多币种记录 + 公开实时汇率一键刷新**
   - 内置 **人民币 (`¥ CNY`)**、**美元 (`$ USD`)**、**土耳其里拉 (`₺ TRY`)**、**玻利维亚诺 (`Bs. BOB`)**、**港币 (`HK$ HKD`)**。
   - 支持从公开免密钥汇率源**一键自动刷新最新实时汇率**，同时保留手动输入自定义汇率能力；在工作台内点击任意金额数字即可全局秒切「原始外币 / 折合人民币 (`≈¥`)」。
3. **清爽下拉菜单与交互式日历时间选择**
   - 订阅途径、产品类别、结算币种、充值平台、对应平台账号（可选已有或新增）、车型容量、Flow 交付方式等均采用浮动下拉菜单收纳，界面紧凑可扩展。
   - 账号与客户续费日期采用点击展开的交互式月历与前后快速切换控件，无需手打日期字符串。
4. **四大核心模块：工作台 · 空位提醒 · 客户档案库 · 收支总账本**
   - **订阅工作台**：支持按 **AI账号 / 按服务 / 按平台号** 多维切换查看，顶部概览支持切换「当期在车 / 账本累计」，并配备紧急续费时间轴提醒。
   - **待售空位提醒**：自动统计未售 Flow / colab 名额与反重力家庭组空余车位，支持标记本周期已售完（提前下车不再误报空位）。
   - **客户档案库**：支持客户五要素（微信昵称、微信号、手机号、多条备注、多个谷歌号）强绑定同客归并、资料冲突核对，以及正常/提前下车退费归档。
   - **收支总账本**：支持按全部时间、月份、具体日期查看收支流水与履约状态，内置未记账存量数据一键向导式补录。
5. **免登录本地存储 + 可选云端备份**
   - 默认离线持久化存储在设备本地（`AsyncStorage`），同时预留自建云服务器双向同步接口。

## 本地开发与构建

```bash
# 安装依赖
npm install

# 类型检查
npx tsc --noEmit

# 启动开发预览服务 / 网页端预览
npm run start
npm run web

# 打包 iOS 原生安装包 IPA / TIPA（需 macOS + Xcode）
./scripts/build-ipa.sh
```

## GitHub Actions 自动构建与发布

仓库已配置 [`.github/workflows/release.yml`](.github/workflows/release.yml)：
- **推送版本标签自动发布**：推送 `v*` 标签（如 `git tag -a v1.1.0 -m "..." && git push origin v1.1.0`）时，GitHub Actions 会在云端 macOS 环境自动执行 TypeScript 校验、打包 `SubPilot.ipa` 与 `SubPilot.tipa`，并自动创建/更新对应的 **GitHub Release**。
- **手动触发构建发布**：也可在 GitHub 仓库的 **Actions → Build & Release iOS → Run workflow** 中一键手动触发构建与发布。
