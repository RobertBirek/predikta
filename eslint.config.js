import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "node_modules",
      "deploy/volumes",
      "deploy/volumes.*",
      ".runtime",
      "coverage",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],

      // Złagodzone reguły dla istniejącego kodu legacy.
      // TODO(#admincore-audit): Przywrócić no-unused-vars, no-explicit-any, prefer-const, no-empty do warn/error.
      // Planowane w Fazie 2 refaktoryzacji (po podziale dużych komponentów >400 linii).
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-empty-object-type": "off",
      "@typescript-eslint/no-require-imports": "off",
      "no-empty": "off",
      "prefer-const": "off",
    },
  },
  {
    files: [
      "src/components/ui/**/*.tsx",
      "src/contexts/**/*.tsx",
      "src/components/admin/SortableTableHead.tsx",
    ],
    rules: {
      // Planned in a separate UI/contexts module architecture cleanup.
      "react-refresh/only-export-components": "off",
    },
  },
);
