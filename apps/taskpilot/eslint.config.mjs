import nextPlugin from "eslint-config-next";
import pluginSecurity from "eslint-plugin-security";

const eslintConfig = [
  ...nextPlugin,
  // The plugin's own flat config. Version 1 went through FlatCompat and
  // crashed on ESLint 9 (context.getScope was removed).
  pluginSecurity.configs.recommended,
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
    ],
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "max-lines": ["warn", { max: 600, skipBlankLines: true, skipComments: true }],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "lucide-react",
              importNames: ["Loader2"],
              message:
                "Use LoadingSpinner from @/components/ui/loading-spinner instead of Loader2.",
            },
          ],
        },
      ],
    },
  },
  {
    // UI components must not call useMutation directly — use useAppMutation or lib/hooks.
    files: ["src/components/**/*.{ts,tsx}", "src/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "lucide-react",
              importNames: ["Loader2"],
              message:
                "Use LoadingSpinner from @/components/ui/loading-spinner instead of Loader2.",
            },
            {
              name: "@tanstack/react-query",
              importNames: ["useMutation"],
              message:
                "Use useAppMutation from @/lib/hooks or a domain hook in lib/hooks — do not call useMutation in UI.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/components/ui/loading-spinner.tsx", "src/lib/hooks/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": "off",
    },
  },
];

export default eslintConfig;
