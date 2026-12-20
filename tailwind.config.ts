import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        examBg: "#F8FAFC",
        examInk: "#0F172A",
        examAccent: "#1D4ED8",
      },
    },
  },
  plugins: [],
};

export default config;
