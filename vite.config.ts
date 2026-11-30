import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

import { apiBaseUrl, serverOptions } from "./config/env.ts";

// Env values come from the real environment first, then from .env files
// (loadEnv with prefix "" reads both; the real environment wins).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const server = serverOptions(env);
  return {
    plugins: [react()],
    // Dev only: pre-bundle the UI libraries together at startup. The charts
    // are imported only by the lazily loaded dashboard, so Vite would
    // otherwise find them mid-session and re-bundle, and a tab still holding
    // the earlier bundle then has two copies of @mantine/core: the chart
    // can't see the app's MantineProvider and the page goes blank.
    optimizeDeps: {
      include: ["@mantine/core", "@mantine/hooks", "@mantine/charts", "recharts", "@tabler/icons-react"],
    },
    server,
    preview: server,
    // The API address is fixed at build/start time and baked into the bundle
    // as a constant, read by src/config.ts.
    define: { __API_BASE_URL__: JSON.stringify(apiBaseUrl(env)) },
  };
});
