import { svelte } from "@sveltejs/vite-plugin-svelte"
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: "core",
          environment: "node",
          include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
          exclude: [
            "src/apps/sidepanel/**",
            "src/apps/options/**",
            "src/apps/spotlight/**",
            "src/apps/switcher/**",
            "src/apps/onboarding/**",
            "src/apps/page-sound/**",
            "src/apps/media/**",
          ],
        },
      },
      {
        plugins: [svelte()],
        // Svelte's server build can't mount components, so resolve its browser exports
        resolve: { conditions: ["browser"] },
        test: {
          name: "ui",
          environment: "jsdom",
          include: [
            "src/apps/sidepanel/**/*.test.ts",
            "src/apps/options/**/*.test.ts",
            "src/apps/spotlight/**/*.test.ts",
            "src/apps/switcher/**/*.test.ts",
            "src/apps/onboarding/**/*.test.ts",
            "src/apps/page-sound/**/*.test.ts",
            "src/apps/media/**/*.test.ts",
          ],
        },
      },
    ],
  },
})
