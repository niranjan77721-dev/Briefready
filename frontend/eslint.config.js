import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "node_modules"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // §13: Lint against dangerouslySetInnerHTML so AI output stays plain text only.
      "no-restricted-properties": [
        "error",
        {
          property: "innerHTML",
          message: "Never assign innerHTML; render plain text only.",
        },
        {
          property: "outerHTML",
          message: "Never assign outerHTML; render plain text only.",
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message:
            "dangerouslySetInnerHTML is forbidden; render AI output as plain text only.",
        },
      ],
    },
  },
);
