// Config: everything comes from the environment. No secrets are hardcoded.
// Copy .env.example to .env and fill in your own key.
// dotenv loads .env when the file exists and silently does nothing when it
// doesn't — so the same start command works locally (with .env) and on a
// host like Render (env vars from the dashboard, no .env file). Existing
// environment variables always win over .env values.
import dotenv from "dotenv";
dotenv.config();

export const config = {
  port: Number(process.env.PORT || 3000),
  mockMode: process.env.MOCK_MODE === "true",
  coingecko: {
    // Demo key (free, from the CoinGecko x Superteam form) or Pro key.
    apiKey: process.env.COINGECKO_API_KEY || "",
    // "demo" -> api.coingecko.com/api/v3 + x-cg-demo-api-key
    // "pro"  -> pro-api.coingecko.com/api/v3 + x-cg-pro-api-key
    keyType: (process.env.COINGECKO_API_KEY_TYPE || "demo").toLowerCase(),
    baseUrl:
      process.env.COINGECKO_API_BASE ||
      ((process.env.COINGECKO_API_KEY_TYPE || "demo").toLowerCase() === "pro"
        ? "https://pro-api.coingecko.com/api/v3"
        : "https://api.coingecko.com/api/v3"),
  },
  solana: {
    rpcUrl: process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
  },
};

// Fail fast with a helpful message instead of silently serving fake data.
export function assertRunnable() {
  if (config.mockMode) {
    console.log("[long-tail-agent] MOCK MODE — serving clearly-labelled fixture data, no live API calls.");
    return;
  }
  if (!config.coingecko.apiKey) {
    throw new Error(
      "COINGECKO_API_KEY is not set. Either set it in .env (live mode) or run with MOCK_MODE=true for the labelled demo (npm run mock)."
    );
  }
}
