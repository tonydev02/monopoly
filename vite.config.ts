import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Only this project's tests; .claude/skills carries sample projects with their own.
    include: ['src/**/*.test.ts'],
  },
});
