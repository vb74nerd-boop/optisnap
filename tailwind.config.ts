import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        studio: {
          bg: "#0c1116",
          surface: "#121923",
          surface2: "#1a2230",
          border: "#253244",
          text: "#e8eef5",
          muted: "#93a1b3",
          accent: "#f0a832",
          ok: "#34d399",
          warn: "#fbbf24",
          fail: "#f87171"
        }
      }
    }
  },
  plugins: []
};

export default config;
