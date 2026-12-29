import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          globals: true,
          environment: "node",
          include: ["tests/**/*.test.js"],
        },
      },
      {
        test: {
          name: "integration",
          globals: true,
          environment: "node",
          include: ["tests/**/*.spec.js"],
          setupFiles: ["./tests/setup.js"],
          testTimeout: 15000,
        },
      },
    ],
  },
});
