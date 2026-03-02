import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "../../packages/ui/src/**/*.{ts,tsx}"
  ],
  theme: {
    extend: {
      colors: {
        slate: {
          950: "#05070d"
        },
        cyan: {
          450: "#22d4d4"
        }
      },
      backgroundImage: {
        arena: "radial-gradient(circle at 20% 10%, rgba(34,211,238,.12), transparent 40%), radial-gradient(circle at 80% 0%, rgba(16,185,129,.12), transparent 30%), linear-gradient(150deg, #05070d 0%, #0b1220 100%)"
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(34,211,238,.35), 0 0 30px rgba(34,211,238,.2)"
      }
    }
  },
  plugins: []
} satisfies Config;
