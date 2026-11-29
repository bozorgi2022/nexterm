function withOpacity(variableName) {
  return ({ opacityValue }) => {
    if (opacityValue !== undefined) {
      return `rgb(var(${variableName}) / ${opacityValue})`;
    }
    return `rgb(var(${variableName}))`;
  };
}

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: withOpacity("--pt-navy-950"),
          900: withOpacity("--pt-navy-900"),
          850: withOpacity("--pt-navy-850"),
          800: withOpacity("--pt-navy-800"),
          700: withOpacity("--pt-navy-700"),
          600: withOpacity("--pt-navy-600"),
          500: withOpacity("--pt-navy-500"),
        },
        slate: {
          100: withOpacity("--pt-slate-100"),
          200: withOpacity("--pt-slate-200"),
          300: withOpacity("--pt-slate-300"),
          400: withOpacity("--pt-slate-400"),
          500: withOpacity("--pt-slate-500"),
          600: withOpacity("--pt-slate-600"),
        },
        cyan: {
          100: withOpacity("--pt-cyan-100"),
          200: withOpacity("--pt-cyan-200"),
          300: withOpacity("--pt-cyan-300"),
          400: withOpacity("--pt-cyan-400"),
          500: withOpacity("--pt-cyan-500"),
        },
        accent: {
          DEFAULT: withOpacity("--pt-accent"),
          soft: withOpacity("--pt-accent-soft"),
          dim: withOpacity("--pt-accent-dim"),
        },
      },
      fontFamily: {
        sans: ["var(--pt-active-font)", "Inter", "Vazirmatn", "sans-serif"],
        fa: ["var(--pt-font-fa)", "Vazirmatn", "Tahoma", "sans-serif"],
        mono: ["var(--pt-terminal-font)", "JetBrains Mono", "Cascadia Mono", "Consolas", "monospace"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(var(--pt-accent) / 0.35), 0 0 18px rgba(var(--pt-accent) / 0.15)",
      },
    },
  },
  plugins: [],
};
