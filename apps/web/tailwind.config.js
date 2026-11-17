/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        felt: {
          dark: "#0b381e",
          DEFAULT: "#0f4d2a",
          light: "#17693b",
        },
        gold: {
          DEFAULT: "#eab308",
          glow: "#fde047",
        },
      },
    },
  },
  plugins: [],
};
