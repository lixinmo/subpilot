# SubPilot · AI 订阅与客户续费工作台

面向 iOS 打造、同时兼容多平台的轻量 AI 账号订阅与客户续费管理 App（基于 Expo + React Native + TypeScript）。

## 安装方式（iOS）

前往本仓库的 **Releases** 页面下载最新安装包：
- **`SubPilot.tipa`**：适用于已安装 **TrollStore（巨魔）** 的设备，下载后直接分享至 TrollStore 安装。
- **`SubPilot.ipa`**：适用于 **Sideloadly / AltStore / ESign / AppSync** 等签名或直装工具。

## 核心特性

1. **多产品与渠道完整映射**
   - 支持 **Gemini** 与 **ChatGPT** 分类筛选与混合总览。
   - **一平台账号供多 AI 账号 & 多途径矩阵**：支持同一个 `Apple ID` 或 `Google Play` 账号同时维护 `ChatGPT` 以及多个不同途径（`Google`、`Gemini`、`Google One`、`notebook`）的 `Gemini` 账号。在「按平台账号」视角下直观展示已占用途径与空闲途径，点选空闲途径即可一键预填新增。
2. **多币种记录 & 点击金额秒切人民币**
   - 内置 **人民币 (`¥ CNY`)**、**美元 (`$ USD`)**、**土耳其里拉 (`₺ TRY`)**、**玻利维亚诺 (`Bs. BOB`)**、**港币 (`HK$ HKD`)**。
   - 在工作台内**点击任意金额数字**，即可全局在「原始外币」与「统一折合人民币 (`≈¥`)」之间实时切换；点击顶部看板右下角「原币 / 折合¥」可自定义各币种结算汇率。
3. **细分服务槽位与客户续费管理**
   - **Gemini**：支持 `反重力家庭组`（`1人车~5人车` 容量切换与席位点阵）、`Flow`（`登号` / `拉家庭组` 切换）、`colab`、`Gemini App/网页端`。
   - **ChatGPT**：支持 `租号` 服务。
   - 每个服务下可录入多位客户或客户群，独立管理到期日与价格，支持列表内一键 `+1月` 快速顺延。
4. **四维分类查看 & 顶部联动动效**
   - 支持按 **AI账号 / 按产品 / 按服务 / 按平台账号** 四维切换查看**账号续费时间**与**客户续费时间**，卡片收缩展开与顶部总览面板实时弹簧联动聚焦。
5. **免登录本地存储 + 可选云端备份**
   - 默认离线持久化存储在设备本地（`AsyncStorage`）；右上角「本地模式」胶囊预留了可选账号登录与自建云服务器双向同步接口（详见 `src/services/cloudBackupClient.ts`）。

## 本地开发与构建

```bash
# 安装依赖
npm install

# 启动开发预览服务
npm run start

# 网页端预览
npm run web

# 生成 iOS 原生工程并打包 IPA / TIPA（需 macOS + Xcode）
npx expo prebuild --platform ios
./scripts/build-ipa.sh
```
