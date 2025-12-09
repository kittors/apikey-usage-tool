# Token Refresh & Usage Proxy Service (cc-switch 适配版)

[🇺🇸 English](./README_EN.md) | [🇨🇳 中文](./README.md)

这是一个通用的本地中间件服务，专门为 **cc-switch** 等无法处理复杂 Token 刷新逻辑的工具设计。

## 关于 cc-switch

[cc-switch](https://github.com/farion1231/cc-switch) 是一个跨平台的桌面端 AI 辅助工具，集成了 Claude Code、Codex 和 Gemini CLI 等多种工具，旨在提供一站式的开发体验。

> A cross-platform desktop All-in-One assistant tool for Claude Code, Codex & Gemini CLI.

本项目（Proxy Service）作为 cc-switch 的补充组件，解决其在处理短效 Token 接口时的痛点。

## 核心能力

- **通用性**: 支持通过参数自定义 `refreshUrl` (刷新接口) 和 `dashboardUrl` (用量接口)，不限于特定服务商。
- **黑盒化**: 对 cc-switch 而言，这只是一个普通的 HTTP 接口。哪怕上游鉴权逻辑再复杂（如 30 分钟过期、需要双重调用），本服务都会封装成一次简单的请求。
- **智能缓存**: 自动维护 `access_token` 的生命周期，自动重试，极大降低配置难度。

## 工作原理

1.  **cc-switch** 将 `refresh_token` 作为 API Key 发送给本服务。
2.  **本服务** 检查内存缓存中是否有对应的有效 `access_token`。
    - 如果有，直接使用。
    - 如果没有或已过期，自动调用配置的 `refreshUrl` 换取新 Token。
3.  **本服务** 使用有效的 `access_token` 请求 `dashboardUrl` 获取数据。
4.  **本服务** 将最终结果 JSON 返回给 cc-switch。

## 快速部署

### 方式一：Docker Compose (推荐)

这种方式最简单，适合大部分用户。

#### 1. 前置准备

确保你的电脑上已经安装了 [Docker Desktop](https://www.docker.com/products/docker-desktop/) 并已启动。

#### 2. 获取代码

如果你有 git 环境：

```bash
git clone https://github.com/kittors/apikey-usage-tool.git
cd apikey-usage-tool
```

或者直接下载 ZIP 包并解压进入目录。

#### 3. (可选) 修改配置

项目根目录下有一个 `.env` 文件，你可以修改默认端口（默认为 3000）：

```bash
# 修改服务监听端口
PORT=3000
```

_注意：如果你改了端口，docker-compose.yml 会自动读取这个配置，无需手动修改 yml 文件。_

#### 4. 启动服务

在项目根目录下运行终端命令：

```bash
docker compose up -d --build
```

- `-d` 表示后台运行。
- `--build` 表示每次启动前重新构建镜像（确保代码更新生效）。

#### 5. 验证是否成功

查看日志：

```bash
docker compose logs -f
```

如果看到 `Proxy Service running on http://localhost:3000` 字样，说明启动成功。

#### 6. 常用命令

- **停止服务**: `docker compose down`
- **重启服务**: `docker compose restart`
- **更新代码后重新发布**:
  ```bash
  git pull
  docker compose up -d --build
  ```

### 方式二：使用 Bun 直接运行

```bash
bun install
bun run index.ts
```

## 接口说明

**Endpoint**: `POST /`

**Body**:

```json
{
  "refreshToken": "<必填，你的长期凭证>",
  "refreshUrl": "<选填，刷新 Token 的 API 地址>",
  "dashboardUrl": "<选填，查询数据的 API 地址>"
}
```

_如果未填 `refreshUrl/dashboardUrl`，将默认使用内置的 TabCode 接口地址（仅作为默认示例）。_

## cc-switch 集成指南

在 cc-switch 的供应商配置中，你需要做两件事：

1.  **填写 Key**: 将供应商的 `refresh_token` 填入 **API Key** 字段。
    - _提示：之所以填 refresh_token，是因为 access_token 寿命太短，不适合配置在静态配置里。_
2.  **配置脚本**: 复制下方的通用脚本到 **Usage Script** 配置框。

### 通用 Usage Script 模板

以下脚本演示了如何配置一个通用的 TabCode 类服务（或其他类似鉴权机制的服务）：

```javascript
({
  request: {
    url: "http://localhost:3000/", // 本地刷新 + 用量服务
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      // 1. 使用 UsageScript 的 API Key 作为 refreshToken
      refreshToken: "{{apiKey}}",

      // 2. 上游接口地址（你的服务如果需要可使用；不需要可忽略）
      refreshUrl: "https://tabcode.cc/api/v1/auth/refresh",
      dashboardUrl: "https://tabcode.cc/api/v1/dashboard/overview",
    }),
  },
  extractor: function (response) {
    // 基本校验
    if (!response || !response.today) {
      return {
        isValid: false,
        invalidMessage: "服务返回格式不正确（缺少 today 字段）",
      };
    }

    // 今日数据
    var calls = response.today.calls || 0;
    var used = response.today.costUsd || 0; // 今日费用（$）
    var remaining =
      response.todayRemainQuotaUsd ?? response.todayRemainingPlanUsd ?? 0; // 今日剩余（$）
    var total = used + remaining; // 今日总额度（$）

    // 本月累计费用
    var monthCost =
      (response.month && response.month.costUsd) != null
        ? response.month.costUsd
        : 0;

    var planName = (response.plan && response.plan.name) || "TabCode 套餐";

    return {
      // 是否有效
      isValid: true,

      // 标题：套餐名 + 今日调用次数
      // 非 inline 模式的用量卡片标题会显示这个
      planName: planName + " ｜ 今日调用 " + calls + " 次",

      // 数值：这三个会在 UI 中以「总额度 / 已用 / 剩余」展示（保留两位小数）
      used: used, // 今日费用（$）
      remaining: remaining, // 今日剩余（$）
      total: total, // 今日总额度（$）

      // 单位：inline 模式里会直接显示在数字后面
      unit: "USD · 今日 " + calls + " 次",

      // 额外信息：鼠标悬停会在 tooltip 里看到完整文字
      extra:
        "今日调用：" +
        calls +
        " 次；" +
        "今日费用：" +
        used.toFixed(6) +
        " USD；" +
        "今日剩余：" +
        remaining.toFixed(6) +
        " USD；" +
        "本月累计：" +
        monthCost.toFixed(6) +
        " USD",
    };
  },
});
```

---

### 高级：为什么不用 cc-switch 原生功能？

cc-switch 的设计哲学是轻量级代理，它的用量查询脚本目前限制为**单次 HTTP 请求**。面对像 TabCode 这样严格遵循 OAuth2 风格（Refresh Token -> Access Token）的服务，原生脚本无法在一次执行中完成 "刷新+查询" 的闭环。

本服务相当于作为一个 **"Sidecar" (边车模式)** 运行在你的本地，专门负责脏活累活（Token 维护），让 cc-switch 继续保持优雅和简单。
