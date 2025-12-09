const DEFAULT_REFRESH_URL = "https://tabcode.cc/api/v1/auth/refresh";
const DEFAULT_DASHBOARD_URL = "https://tabcode.cc/api/v1/dashboard/overview";

// ANSI Color Codes
const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};

// In-memory cache: refreshToken -> accessToken
const tokenCache = new Map<string, string>();

function maskToken(token: string) {
    if (!token || token.length < 10) return "******";
    return `${token.substring(0, 6)}...${token.substring(token.length - 6)}`;
}

async function getAccessToken(refreshToken: string, refreshUrl: string): Promise<string | null> {
  // 1. Try cache
  if (tokenCache.has(refreshToken)) {
    console.log(`${colors.gray}[Cache] Hit for refresh token ${maskToken(refreshToken)}${colors.reset}`);
    return tokenCache.get(refreshToken)!;
  }
  // 2. Fetch new
  console.log(`${colors.gray}[Cache] Miss for refresh token ${maskToken(refreshToken)}${colors.reset}`);
  return await refreshAccessToken(refreshToken, refreshUrl);
}

async function refreshAccessToken(refreshToken: string, refreshUrl: string): Promise<string | null> {
  console.log(`${colors.yellow}[Auth] Refreshing access token for ${maskToken(refreshToken)}...${colors.reset}`);
  console.log(`${colors.dim}[Auth] Using Refresh URL: ${refreshUrl}${colors.reset}`);
  try {
    const response = await fetch(refreshUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });

    if (!response.ok) {
        const errText = await response.text();
        console.error(`${colors.red}[Auth] Failed to refresh token. Status: ${response.status}. Body: ${errText}${colors.reset}`);
        return null;
    }

    const data = await response.json() as { accessToken?: string };
    const newAccessToken = data.accessToken;
    
    if (newAccessToken) {
      tokenCache.set(refreshToken, newAccessToken);
      console.log(`${colors.green}[Auth] Token refreshed successfully. Valid for ~1 hour. Token: ${maskToken(newAccessToken)}${colors.reset}`);
      return newAccessToken;
    } else {
        console.error(`${colors.red}[Auth] Refresh response structure invalid. Missing accessToken. Data:${colors.reset}`, data);
    }
  } catch (error) {
    console.error(`${colors.red}[Auth] Error refreshing token:${colors.reset}`, error);
  }
  return null;
}

const port = parseInt(process.env.PORT || "3000");

Bun.serve({
  port: port,
  async fetch(req) {
    const url = new URL(req.url);

    // Only handle POST / requests
    if (req.method === "POST" && url.pathname === "/") {
      try {
        console.log(`${colors.dim}----------------------------------------------------------------${colors.reset}`);
        console.log(`${colors.blue}[Request] Received POST / at ${new Date().toISOString()}${colors.reset}`);

        const body = await req.json() as { 
            refreshToken?: string; 
            refreshUrl?: string; 
            dashboardUrl?: string 
        };
        const { refreshToken, refreshUrl, dashboardUrl } = body;

        // Use provided URLs or fallback to defaults
        const targetRefreshUrl = refreshUrl || DEFAULT_REFRESH_URL;
        const targetDashboardUrl = dashboardUrl || DEFAULT_DASHBOARD_URL;

        console.log(`${colors.blue}[Request] Params: refreshToken=${maskToken(refreshToken || "")}${colors.reset}`);
        if(refreshUrl) console.log(`${colors.blue}[Request] Params: refreshUrl=${refreshUrl}${colors.reset}`);
        if(dashboardUrl) console.log(`${colors.blue}[Request] Params: dashboardUrl=${dashboardUrl}${colors.reset}`);

        if (!refreshToken) {
          console.warn(`${colors.yellow}[Main] Missing refreshToken in request body.${colors.reset}`);
          return new Response("Missing refreshToken", { status: 400 });
        }

        // 1. Get Token (Cache or New)
        let accessToken = await getAccessToken(refreshToken, targetRefreshUrl);
        if (!accessToken) {
            console.warn(`${colors.red}[Main] Could not obtain access token.${colors.reset}`);
            return new Response("Invalid Refresh Token or Network Error", { status: 401 });
        }

        // 2. Try Fetching Dashboard
        console.log(`${colors.cyan}[Dashboard] Fetching data from ${targetDashboardUrl}...${colors.reset}`);
        console.log(`${colors.cyan}[Dashboard] Using Access Token: ${maskToken(accessToken)}${colors.reset}`);
        
        let dashboardRes = await fetch(targetDashboardUrl, {
          method: "GET",
          headers: { "Authorization": `Bearer ${accessToken}` },
        });
        console.log(`${colors.cyan}[Dashboard] Response Status: ${dashboardRes.status}${colors.reset}`);

        // 3. Handle 401 Expiration -> Retry ONCE
        if (dashboardRes.status === 401) {
            console.warn(`${colors.yellow}[Dashboard] Access token expired (401). Retrying with fresh token...${colors.reset}`);
            
            // Force refresh
            accessToken = await refreshAccessToken(refreshToken, targetRefreshUrl);
            
             if (!accessToken) {
                console.error(`${colors.red}[Dashboard] Retry failed: Could not refresh token.${colors.reset}`);
                return new Response("Failed to refresh token during retry", { status: 401 });
            }

            // Retry fetch
            console.log(`${colors.cyan}[Dashboard] Retrying fetch with new token: ${maskToken(accessToken)}${colors.reset}`);
            dashboardRes = await fetch(targetDashboardUrl, {
                method: "GET",
                headers: { "Authorization": `Bearer ${accessToken}` },
            });
            console.log(`${colors.cyan}[Dashboard] Retry Response Status: ${dashboardRes.status}${colors.reset}`);
        }

        // 4. Return result
        const data = await dashboardRes.json();
        console.log(`${colors.green}[Dashboard] Data received:${colors.reset}`);
        console.log(`${colors.green}${JSON.stringify(data, null, 2)}${colors.reset}`); // Pretty print complete data
        console.log(`${colors.blue}[Response] Returning data to client.${colors.reset}`);
        
        return Response.json(data, { status: dashboardRes.status });

      } catch (error) {
        console.error(`${colors.red}[Error] Internal Server Error:${colors.reset}`, error);
        return new Response(`Server Error: ${error}`, { status: 500 });
      }
    }

    return new Response("Not Found. POST to / with { refreshToken }", { status: 404 });
  },
});

console.log(`${colors.bright}${colors.green}Proxy Service running on http://localhost:${port}${colors.reset}`);
