// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";
import prettier from "eslint-config-prettier";
import globals from "globals";

/** Layer boundaries from CLAUDE.md §5, enforced per folder of apps/web/src. */
const layer = (files, patterns, paths = []) => ({
  files,
  rules: {
    "no-restricted-imports": ["error", { patterns, paths }],
  },
});
const forbid = (...dirs) =>
  dirs.map((d) => ({
    group: [`@/${d}`, `@/${d}/*`, `**/${d}/**`, `../${d}`, `../../${d}`],
    message: `This layer must not import from ${d}/ (CLAUDE.md §5).`,
  }));
const noThree = [
  {
    group: ["three", "three/*", "@react-three/*"],
    message: "features/ and ui/ must not import three.js (CLAUDE.md §5).",
  },
];
const noContent = {
  group: ["**/content/**"],
  message: "Nothing imports content/ directly; use the compiled bundles (CLAUDE.md §5).",
};

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "apps/web/public/generated/**",
      "assets-pipeline/out/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  { ...jsxA11y.flatConfigs.recommended, files: ["apps/web/src/**/*.tsx"] },

  // Layer rules (later entries add to, not replace, the shared content rule).
  layer(
    ["apps/web/src/ui/**"],
    [...forbid("engine", "state", "features", "data"), ...noThree, noContent],
  ),
  layer(["apps/web/src/features/**"], [...forbid("engine"), ...noThree, noContent]),
  layer(["apps/web/src/engine/**"], [...forbid("features", "ui", "app"), noContent]),
  layer(
    ["apps/web/src/state/**"],
    [...forbid("engine", "features", "ui", "data", "app"), ...noThree, noContent],
  ),
  layer(
    ["apps/web/src/lib/**"],
    [...forbid("engine", "features", "ui", "data", "state", "app"), ...noThree, noContent],
  ),

  prettier,
);
