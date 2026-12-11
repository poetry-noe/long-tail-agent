// Vercel serverless entry: re-export the Express app (see vercel.json).
// Env vars (COINGECKO_API_KEY, COINGECKO_API_KEY_TYPE=pro) come from the
// Vercel dashboard — never from a file in the repo.
import { app, assertRunnable } from "../src/index.js";

// Fail fast at cold start if no key is configured, same as `npm start`.
assertRunnable();

export default app;
