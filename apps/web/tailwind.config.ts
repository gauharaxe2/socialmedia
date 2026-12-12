import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "rgb(var(--bg) / <alpha-value>)",
        card: "rgb(var(--card) / <alpha-value>)",
        ink: "rgb(var(--ink) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        line: "rgb(var(--line) / <alpha-value>)",
        gold: "#d4af37",
        navy: "#0f172a",
      },
      fontFamily: {
        sans: ["var(--font-outfit)", "var(--font-nastaliq)", "sans-serif"],
        display: ["var(--font-fraunces)", "serif"],
      },
      boxShadow: {
        card: "0 18px 50px -28px rgb(15 23 42 / 0.45)",
      },
    },
  },
  plugins: [],
};

export default config;
