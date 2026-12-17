import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  {
    // Reglas nuevas de eslint-plugin-react-hooks v7 (pensadas para el React Compiler, que la app no usa).
    // Quedan como aviso: el código venía limpio con las reglas de v5; reescribirlo es trabajo aparte.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/purity": "warn",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "public/**", ".claude/**", "tests/e2e/**", "scripts/**"]),
]);
