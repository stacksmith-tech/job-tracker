import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
    fileParallelism: false,
    env: {
      DATABASE_URL:
        "postgresql://job:job@localhost:5432/job_tracker_test?schema=public",
      UPLOAD_DRIVER: "local",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});
