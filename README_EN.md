# Token Refresh & Usage Proxy Service (for cc-switch)

[🇺🇸 English](./README_EN.md) | [🇨🇳 中文](./README.md)

A generic local middleware service designed specifically for tools like **cc-switch** that cannot handle complex Token refresh logic.

## About cc-switch

[cc-switch](https://github.com/farion1231/cc-switch) is a cross-platform desktop All-in-One assistant tool for Claude Code, Codex & Gemini CLI.

> A cross-platform desktop All-in-One assistant tool for Claude Code, Codex & Gemini CLI.

This project (Proxy Service) serves as a supplementary component to cc-switch, solving the pain points when dealing with short-lived Token APIs.

## Core Capabilities

- **Versatility**: Supports custom `refreshUrl` and `dashboardUrl` via parameters, not limited to specific providers.
- **Black-boxed**: To cc-switch, this is just a standard HTTP endpoint. No matter how complex the upstream auth logic is (e.g., 30-minute expiry, dual-request flow), this service encapsulates it into a single simple request.
- **Smart Caching**: Automatically manages `access_token` lifecycle and retries, significantly reducing configuration complexity.

## How It Works

1.  **cc-switch** sends the `refresh_token` as the API Key to this service.
2.  **This Service** checks the in-memory cache for a valid `access_token`.
    - If found, it uses it directly.
    - If missing or expired, it automatically calls the configured `refreshUrl` to get a new Token.
3.  **This Service** requests `dashboardUrl` using the valid `access_token`.
4.  **This Service** returns the final JSON result to cc-switch.

## Quick Deployment

### Option 1: Docker Compose (Recommended)

This is the simplest method suitable for most users.

#### 1. Prerequisites

Ensure you have [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running.

#### 2. Get Code

If you have git:

```bash
git clone https://github.com/kittors/apikey-usage-tool.git
cd apikey-usage-tool
```

Or download the ZIP and extract it.

#### 3. (Optional) Configuration

Modify the `.env` file in the root directory to change the default port (default is 3000):

```bash
# Server Port
PORT=3000
```

_Note: docker-compose.yml reads this automatically._

#### 4. Start Service

Run in the root directory:

```bash
docker compose up -d --build
```

- `-d`: Run in background.
- `--build`: Rebuild images before starting.

#### 5. Verify

Check logs:

```bash
docker compose logs -f
```

You should see: `Proxy Service running on http://localhost:3000`.

#### 6. Common Commands

- **Stop**: `docker compose down`
- **Restart**: `docker compose restart`
- **Update**:
  ```bash
  git pull
  docker compose up -d --build
  ```

### Option 2: Run with Bun

```bash
bun install
bun run index.ts
```

## API Specification

**Endpoint**: `POST /`

**Body**:

```json
{
  "refreshToken": "<Required, your long-lived credential>",
  "refreshUrl": "<Optional, API URL for refreshing token>",
  "dashboardUrl": "<Optional, API URL for fetching data>"
}
```

_If `refreshUrl/dashboardUrl` are omitted, internal default TabCode URLs are used (as an example)._

## cc-switch Integration Guide

In cc-switch Provider Settings:

1.  **Fill API Key**: Enter your provider's `refresh_token` into the **API Key** field.
    - _Tip: We use refresh_token because access_token expires too quickly for static config._
2.  **Config Script**: Copy the generic script below into the **Usage Script** box.

### Generic Usage Script Template

```javascript
({
  request: {
    url: "http://localhost:3000/", // Local Proxy Service
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      // 1. Use UsageScript API Key as refreshToken
      refreshToken: "{{apiKey}}",

      // 2. Upstream API URLs (Optional if using defaults)
      refreshUrl: "https://tabcode.cc/api/v1/auth/refresh",
      dashboardUrl: "https://tabcode.cc/api/v1/dashboard/overview",
    }),
  },
  extractor: function (response) {
    // Basic Validation
    if (!response || !response.today) {
      return {
        isValid: false,
        invalidMessage: "Invalid response format (missing today field)",
      };
    }

    // Today's Data
    var calls = response.today.calls || 0;
    var used = response.today.costUsd || 0;
    var remaining =
      response.todayRemainQuotaUsd ?? response.todayRemainingPlanUsd ?? 0;
    var total = used + remaining;

    // Monthly Data
    var monthCost =
      (response.month && response.month.costUsd) != null
        ? response.month.costUsd
        : 0;

    var planName = (response.plan && response.plan.name) || "TabCode Plan";

    return {
      isValid: true,

      // Title
      planName: planName + " | Calls Today: " + calls,

      // Metrics
      used: used,
      remaining: remaining,
      total: total,

      // Inline Unit
      unit: "USD · " + calls + " Calls",

      // Tooltip Info
      extra:
        "Calls Today: " +
        calls +
        "; " +
        "Cost Today: " +
        used.toFixed(6) +
        " USD; " +
        "Remaining: " +
        remaining.toFixed(6) +
        " USD; " +
        "Month Cost: " +
        monthCost.toFixed(6) +
        " USD",
    };
  },
});
```

---

### Advanced: Why not use native cc-switch features?

cc-switch is designed as a lightweight proxy, and its usage script is currently limited to a **single HTTP request**. For services strictly following OAuth2 style (Refresh Token -> Access Token), native scripts cannot complete the "Refresh + Query" loop in one go.

This service acts as a **"Sidecar"** running locally, handling the dirty work (Token management) so cc-switch can remain elegant and simple.
