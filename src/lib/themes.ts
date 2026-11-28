export type ThemeId =
  | "navy"
  | "obsidian"
  | "dracula"
  | "cyberpunk"
  | "amber"
  | "glass-nebula"
  | "glass-aurora"
  | "light-slate"
  | "light-paper"
  | "nordic"
  | "glass-frost"
  | "glass-opal";

export interface TerminalThemeConfig {
  background: string;
  foreground: string;
  cursor: string;
  cursorAccent: string;
  selectionBackground: string;
  black: string;
  red: string;
  green: string;
  yellow: string;
  blue: string;
  magenta: string;
  cyan: string;
  white: string;
  brightBlack: string;
  brightRed: string;
  brightGreen: string;
  brightYellow: string;
  brightBlue: string;
  brightMagenta: string;
  brightCyan: string;
  brightWhite: string;
}

export interface ThemeDef {
  id: ThemeId;
  name: string;
  nameFa: string;
  mode: "dark" | "light";
  glass?: boolean;
  preview: {
    bg: string;
    surface: string;
    card: string;
    border: string;
    accent: string;
    text: string;
  };
  rgb: {
    navy950: string;
    navy900: string;
    navy850: string;
    navy800: string;
    navy700: string;
    navy600: string;
    navy500: string;
    slate100: string;
    slate200: string;
    slate300: string;
    slate400: string;
    slate500: string;
    slate600: string;
    cyan100: string;
    cyan200: string;
    cyan300: string;
    cyan400: string;
    cyan500: string;
    accent: string;
    accentSoft: string;
    accentDim: string;
    btnPrimaryText: string;
  };
  terminal: TerminalThemeConfig;
}

export const THEMES: ThemeDef[] = [
  // 1. Navy (Default Dark)
  {
    id: "navy",
    name: "Pulse Navy",
    nameFa: "سورمه‌ای پالسترم (پیش‌فرض)",
    mode: "dark",
    preview: {
      bg: "#070d19",
      surface: "#0b1220",
      card: "#121d33",
      border: "#1a2945",
      accent: "#22d3ee",
      text: "#cbd5e1",
    },
    rgb: {
      navy950: "7 13 25",
      navy900: "11 18 32",
      navy850: "14 23 40",
      navy800: "18 29 51",
      navy700: "26 41 69",
      navy600: "36 54 89",
      navy500: "51 76 122",
      slate100: "241 245 249",
      slate200: "226 232 240",
      slate300: "203 213 225",
      slate400: "148 163 184",
      slate500: "100 116 139",
      slate600: "71 85 105",
      cyan100: "207 250 254",
      cyan200: "165 243 252",
      cyan300: "103 232 249",
      cyan400: "34 211 238",
      cyan500: "6 182 212",
      accent: "34 211 238",
      accentSoft: "103 232 249",
      accentDim: "14 116 144",
      btnPrimaryText: "7 13 25",
    },
    terminal: {
      background: "#070d19",
      foreground: "#d6deeb",
      cursor: "#22d3ee",
      cursorAccent: "#0b1220",
      selectionBackground: "rgba(34,211,238,0.28)",
      black: "#1e293b",
      red: "#f87171",
      green: "#4ade80",
      yellow: "#facc15",
      blue: "#60a5fa",
      magenta: "#e879f9",
      cyan: "#22d3ee",
      white: "#cbd5e1",
      brightBlack: "#64748b",
      brightRed: "#fca5a5",
      brightGreen: "#86efac",
      brightYellow: "#fde047",
      brightBlue: "#93c5fd",
      brightMagenta: "#f0abfc",
      brightCyan: "#67e8f9",
      brightWhite: "#f8fafc",
    },
  },

  // 2. Obsidian (Pitch Black / OLED)
  {
    id: "obsidian",
    name: "Obsidian OLED",
    nameFa: "آبسیدین و مشکی OLED",
    mode: "dark",
    preview: {
      bg: "#050507",
      surface: "#0c0d12",
      card: "#14161f",
      border: "#202330",
      accent: "#38bdf8",
      text: "#e2e8f0",
    },
    rgb: {
      navy950: "5 5 7",
      navy900: "12 13 18",
      navy850: "16 18 25",
      navy800: "20 22 31",
      navy700: "32 35 48",
      navy600: "48 53 72",
      navy500: "68 75 102",
      slate100: "248 250 252",
      slate200: "241 245 249",
      slate300: "226 232 240",
      slate400: "148 163 184",
      slate500: "100 116 139",
      slate600: "71 85 105",
      cyan100: "224 242 254",
      cyan200: "186 230 253",
      cyan300: "125 211 252",
      cyan400: "56 189 248",
      cyan500: "14 165 233",
      accent: "56 189 248",
      accentSoft: "125 211 252",
      accentDim: "3 105 161",
      btnPrimaryText: "5 5 7",
    },
    terminal: {
      background: "#050507",
      foreground: "#e2e8f0",
      cursor: "#38bdf8",
      cursorAccent: "#050507",
      selectionBackground: "rgba(56,189,248,0.28)",
      black: "#18181b",
      red: "#f87171",
      green: "#34d399",
      yellow: "#fbbf24",
      blue: "#38bdf8",
      magenta: "#c084fc",
      cyan: "#22d3ee",
      white: "#f4f4f5",
      brightBlack: "#52525b",
      brightRed: "#fca5a5",
      brightGreen: "#6ee7b7",
      brightYellow: "#fde68a",
      brightBlue: "#7dd3fc",
      brightMagenta: "#e9d5ff",
      brightCyan: "#67e8f9",
      brightWhite: "#ffffff",
    },
  },

  // 3. Nebula Glass (Dark Glassmorphic Gradient)
  {
    id: "glass-nebula",
    name: "Nebula Glass",
    nameFa: "شیشه‌ای سحابی کیهانی (Dark Glass)",
    mode: "dark",
    glass: true,
    preview: {
      bg: "#080614",
      surface: "#110b24",
      card: "#1b1236",
      border: "#3b266b",
      accent: "#a855f7",
      text: "#f5f3ff",
    },
    rgb: {
      navy950: "8 6 20",
      navy900: "17 11 36",
      navy850: "24 16 50",
      navy800: "32 21 66",
      navy700: "59 38 107",
      navy600: "86 55 156",
      navy500: "116 75 204",
      slate100: "250 245 255",
      slate200: "243 232 255",
      slate300: "233 213 255",
      slate400: "192 132 252",
      slate500: "168 85 247",
      slate600: "126 34 206",
      cyan100: "243 232 255",
      cyan200: "216 180 254",
      cyan300: "192 132 252",
      cyan400: "168 85 247",
      cyan500: "147 51 234",
      accent: "168 85 247",
      accentSoft: "192 132 252",
      accentDim: "126 34 206",
      btnPrimaryText: "255 255 255",
    },
    terminal: {
      background: "#080614",
      foreground: "#f5f3ff",
      cursor: "#c084fc",
      cursorAccent: "#080614",
      selectionBackground: "rgba(168,85,247,0.35)",
      black: "#130d29",
      red: "#fb7185",
      green: "#34d399",
      yellow: "#fbbf24",
      blue: "#818cf8",
      magenta: "#c084fc",
      cyan: "#38bdf8",
      white: "#f5f3ff",
      brightBlack: "#4a327d",
      brightRed: "#fda4af",
      brightGreen: "#6ee7b7",
      brightYellow: "#fde68a",
      brightBlue: "#a5b4fc",
      brightMagenta: "#e9d5ff",
      brightCyan: "#7dd3fc",
      brightWhite: "#ffffff",
    },
  },

  // 4. Aurora Borealis Glass (Dark Glassmorphic Gradient)
  {
    id: "glass-aurora",
    name: "Aurora Glass",
    nameFa: "شیشه‌ای شفق قطبی (Dark Glass)",
    mode: "dark",
    glass: true,
    preview: {
      bg: "#030d12",
      surface: "#071921",
      card: "#0d2633",
      border: "#18455c",
      accent: "#22d3ee",
      text: "#ecfeff",
    },
    rgb: {
      navy950: "3 13 18",
      navy900: "7 25 33",
      navy850: "10 32 43",
      navy800: "13 38 51",
      navy700: "24 69 92",
      navy600: "35 98 128",
      navy500: "48 131 168",
      slate100: "236 254 255",
      slate200: "207 250 254",
      slate300: "165 243 252",
      slate400: "103 232 249",
      slate500: "34 211 238",
      slate600: "14 116 144",
      cyan100: "207 250 254",
      cyan200: "165 243 252",
      cyan300: "103 232 249",
      cyan400: "34 211 238",
      cyan500: "6 182 212",
      accent: "34 211 238",
      accentSoft: "103 232 249",
      accentDim: "14 116 144",
      btnPrimaryText: "3 13 18",
    },
    terminal: {
      background: "#030d12",
      foreground: "#ecfeff",
      cursor: "#22d3ee",
      cursorAccent: "#030d12",
      selectionBackground: "rgba(34,211,238,0.32)",
      black: "#051b24",
      red: "#f87171",
      green: "#10b981",
      yellow: "#eab308",
      blue: "#06b6d4",
      magenta: "#a855f7",
      cyan: "#22d3ee",
      white: "#ecfeff",
      brightBlack: "#165975",
      brightRed: "#fca5a5",
      brightGreen: "#6ee7b7",
      brightYellow: "#fde047",
      brightBlue: "#67e8f9",
      brightMagenta: "#d8b4fe",
      brightCyan: "#a5f3fc",
      brightWhite: "#ffffff",
    },
  },

  // 5. Cyberpunk Emerald (Dark Matrix)
  {
    id: "cyberpunk",
    name: "Cyber Emerald",
    nameFa: "سبز ماتریکس و سایبرپانک",
    mode: "dark",
    preview: {
      bg: "#04110d",
      surface: "#081a14",
      card: "#0f261e",
      border: "#183b30",
      accent: "#10b981",
      text: "#d1fae5",
    },
    rgb: {
      navy950: "4 17 13",
      navy900: "8 26 20",
      navy850: "11 32 25",
      navy800: "15 38 30",
      navy700: "24 59 48",
      navy600: "36 82 68",
      navy500: "48 107 89",
      slate100: "240 253 244",
      slate200: "220 252 231",
      slate300: "187 247 208",
      slate400: "110 231 183",
      slate500: "52 211 153",
      slate600: "16 185 129",
      cyan100: "209 250 229",
      cyan200: "167 243 208",
      cyan300: "110 231 183",
      cyan400: "52 211 153",
      cyan500: "16 185 129",
      accent: "16 185 129",
      accentSoft: "52 211 153",
      accentDim: "4 120 87",
      btnPrimaryText: "4 17 13",
    },
    terminal: {
      background: "#04110d",
      foreground: "#d1fae5",
      cursor: "#10b981",
      cursorAccent: "#04110d",
      selectionBackground: "rgba(16,185,129,0.3)",
      black: "#06231a",
      red: "#f87171",
      green: "#10b981",
      yellow: "#eab308",
      blue: "#06b6d4",
      magenta: "#a855f7",
      cyan: "#34d399",
      white: "#ecfdf5",
      brightBlack: "#155e46",
      brightRed: "#fca5a5",
      brightGreen: "#6ee7b7",
      brightYellow: "#fde047",
      brightBlue: "#67e8f9",
      brightMagenta: "#d8b4fe",
      brightCyan: "#a7f3d0",
      brightWhite: "#ffffff",
    },
  },

  // 6. Dracula / Cyber Violet
  {
    id: "dracula",
    name: "Dracula Violet",
    nameFa: "بنفش دراکولا و سایبر",
    mode: "dark",
    preview: {
      bg: "#100c1c",
      surface: "#181229",
      card: "#22193b",
      border: "#322554",
      accent: "#c084fc",
      text: "#f3e8ff",
    },
    rgb: {
      navy950: "16 12 28",
      navy900: "24 18 41",
      navy850: "29 22 50",
      navy800: "34 25 59",
      navy700: "50 37 84",
      navy600: "71 53 118",
      navy500: "94 71 156",
      slate100: "250 245 255",
      slate200: "243 232 255",
      slate300: "233 213 255",
      slate400: "192 132 252",
      slate500: "147 51 234",
      slate600: "107 33 168",
      cyan100: "243 232 255",
      cyan200: "216 180 254",
      cyan300: "192 132 252",
      cyan400: "168 85 247",
      cyan500: "147 51 234",
      accent: "192 132 252",
      accentSoft: "216 180 254",
      accentDim: "126 34 206",
      btnPrimaryText: "16 12 28",
    },
    terminal: {
      background: "#100c1c",
      foreground: "#f3e8ff",
      cursor: "#c084fc",
      cursorAccent: "#100c1c",
      selectionBackground: "rgba(192,132,252,0.3)",
      black: "#1f1636",
      red: "#f87171",
      green: "#4ade80",
      yellow: "#facc15",
      blue: "#818cf8",
      magenta: "#c084fc",
      cyan: "#38bdf8",
      white: "#f5f3ff",
      brightBlack: "#4c3875",
      brightRed: "#fca5a5",
      brightGreen: "#86efac",
      brightYellow: "#fde047",
      brightBlue: "#a5b4fc",
      brightMagenta: "#e9d5ff",
      brightCyan: "#7dd3fc",
      brightWhite: "#ffffff",
    },
  },

  // 7. Amber Retro / Solarized Bronze
  {
    id: "amber",
    name: "Solarized Amber",
    nameFa: "برنز گرم و امبر نوستالژیک",
    mode: "dark",
    preview: {
      bg: "#14110c",
      surface: "#1c1711",
      card: "#272118",
      border: "#3b3225",
      accent: "#f59e0b",
      text: "#fef3c7",
    },
    rgb: {
      navy950: "20 17 12",
      navy900: "28 23 17",
      navy850: "34 28 21",
      navy800: "39 33 24",
      navy700: "59 50 37",
      navy600: "84 71 54",
      navy500: "112 95 72",
      slate100: "254 252 232",
      slate200: "254 249 195",
      slate300: "254 240 138",
      slate400: "245 158 11",
      slate500: "217 119 6",
      slate600: "180 83 9",
      cyan100: "254 243 199",
      cyan200: "253 230 138",
      cyan300: "252 211 77",
      cyan400: "245 158 11",
      cyan500: "217 119 6",
      accent: "245 158 11",
      accentSoft: "251 191 36",
      accentDim: "180 83 9",
      btnPrimaryText: "20 17 12",
    },
    terminal: {
      background: "#14110c",
      foreground: "#fef3c7",
      cursor: "#f59e0b",
      cursorAccent: "#14110c",
      selectionBackground: "rgba(245,158,11,0.3)",
      black: "#241e16",
      red: "#ef4444",
      green: "#84cc16",
      yellow: "#f59e0b",
      blue: "#38bdf8",
      magenta: "#fb7185",
      cyan: "#2dd4bf",
      white: "#fffbeb",
      brightBlack: "#574735",
      brightRed: "#f87171",
      brightGreen: "#a3e635",
      brightYellow: "#fde047",
      brightBlue: "#7dd3fc",
      brightMagenta: "#fda4af",
      brightCyan: "#5eead4",
      brightWhite: "#ffffff",
    },
  },

  // 8. Clean Slate (Light)
  {
    id: "light-slate",
    name: "Clean Slate",
    nameFa: "روشن نقره‌ای مدرن",
    mode: "light",
    preview: {
      bg: "#f1f5f9",
      surface: "#ffffff",
      card: "#e2e8f0",
      border: "#cbd5e1",
      accent: "#0284c7",
      text: "#0f172a",
    },
    rgb: {
      navy950: "241 245 249",
      navy900: "255 255 255",
      navy850: "248 250 252",
      navy800: "226 232 240",
      navy700: "203 213 225",
      navy600: "148 163 184",
      navy500: "100 116 139",
      slate100: "15 23 42",
      slate200: "30 41 59",
      slate300: "51 65 85",
      slate400: "71 85 105",
      slate500: "100 116 139",
      slate600: "148 163 184",
      cyan100: "2 132 199",
      cyan200: "3 105 161",
      cyan300: "2 132 199",
      cyan400: "14 116 144",
      cyan500: "2 132 199",
      accent: "2 132 199",
      accentSoft: "14 165 233",
      accentDim: "3 105 161",
      btnPrimaryText: "255 255 255",
    },
    terminal: {
      background: "#ffffff",
      foreground: "#0f172a",
      cursor: "#0284c7",
      cursorAccent: "#ffffff",
      selectionBackground: "rgba(2,132,199,0.22)",
      black: "#0f172a",
      red: "#b91c1c",
      green: "#15803d",
      yellow: "#a16207",
      blue: "#1d4ed8",
      magenta: "#7e22ce",
      cyan: "#0e7490",
      white: "#f8fafc",
      brightBlack: "#475569",
      brightRed: "#dc2626",
      brightGreen: "#16a34a",
      brightYellow: "#b45309",
      brightBlue: "#2563eb",
      brightMagenta: "#9333ea",
      brightCyan: "#0891b2",
      brightWhite: "#020617",
    },
  },

  // 9. Crystal Frost Glass (Light Glassmorphic Gradient)
  {
    id: "glass-frost",
    name: "Crystal Frost",
    nameFa: "شیشه‌ای کریستال یخی (Light Glass)",
    mode: "light",
    glass: true,
    preview: {
      bg: "#edf3f8",
      surface: "#ffffff",
      card: "#e3edf7",
      border: "#bfd3e6",
      accent: "#0284c7",
      text: "#0c1d2e",
    },
    rgb: {
      navy950: "237 243 248",
      navy900: "255 255 255",
      navy850: "244 248 252",
      navy800: "227 237 247",
      navy700: "191 211 230",
      navy600: "141 173 203",
      navy500: "94 135 173",
      slate100: "12 29 46",
      slate200: "22 47 73",
      slate300: "37 68 99",
      slate400: "63 99 133",
      slate500: "94 135 173",
      slate600: "141 173 203",
      cyan100: "2 132 199",
      cyan200: "3 105 161",
      cyan300: "2 132 199",
      cyan400: "14 116 144",
      cyan500: "2 132 199",
      accent: "2 132 199",
      accentSoft: "14 165 233",
      accentDim: "3 105 161",
      btnPrimaryText: "255 255 255",
    },
    terminal: {
      background: "#f7faff",
      foreground: "#0c1d2e",
      cursor: "#0284c7",
      cursorAccent: "#ffffff",
      selectionBackground: "rgba(2,132,199,0.22)",
      black: "#0c1d2e",
      red: "#b91c1c",
      green: "#15803d",
      yellow: "#a16207",
      blue: "#1d4ed8",
      magenta: "#7e22ce",
      cyan: "#0e7490",
      white: "#f8fafc",
      brightBlack: "#475569",
      brightRed: "#dc2626",
      brightGreen: "#16a34a",
      brightYellow: "#b45309",
      brightBlue: "#2563eb",
      brightMagenta: "#9333ea",
      brightCyan: "#0891b2",
      brightWhite: "#020617",
    },
  },

  // 10. Warm Paper / Sepia (Light)
  {
    id: "light-paper",
    name: "Warm Paper",
    nameFa: "روشن کاغذی و سپیا",
    mode: "light",
    preview: {
      bg: "#f5f0e8",
      surface: "#fffdfa",
      card: "#ebe3d6",
      border: "#d6c8b6",
      accent: "#b45309",
      text: "#261b11",
    },
    rgb: {
      navy950: "245 240 232",
      navy900: "255 253 250",
      navy850: "248 244 237",
      navy800: "235 227 214",
      navy700: "214 200 182",
      navy600: "179 158 134",
      navy500: "140 120 95",
      slate100: "38 27 17",
      slate200: "59 43 28",
      slate300: "82 62 42",
      slate400: "115 88 62",
      slate500: "145 116 87",
      slate600: "179 152 124",
      cyan100: "146 64 14",
      cyan200: "146 64 14",
      cyan300: "180 83 9",
      cyan400: "217 119 6",
      cyan500: "180 83 9",
      accent: "180 83 9",
      accentSoft: "217 119 6",
      accentDim: "146 64 14",
      btnPrimaryText: "255 255 255",
    },
    terminal: {
      background: "#fdfbf7",
      foreground: "#261b11",
      cursor: "#b45309",
      cursorAccent: "#fdfbf7",
      selectionBackground: "rgba(180,83,9,0.22)",
      black: "#261b11",
      red: "#b91c1c",
      green: "#15803d",
      yellow: "#a16207",
      blue: "#1d4ed8",
      magenta: "#7e22ce",
      cyan: "#0f766e",
      white: "#faf8f5",
      brightBlack: "#6b543e",
      brightRed: "#ea580c",
      brightGreen: "#16a34a",
      brightYellow: "#d97706",
      brightBlue: "#2563eb",
      brightMagenta: "#a21caf",
      brightCyan: "#0d9488",
      brightWhite: "#0f0b07",
    },
  },

  // 11. Opal Sunset Glass (Light Warm Glassmorphic)
  {
    id: "glass-opal",
    name: "Opal Glass",
    nameFa: "شیشه‌ای عقیق و کهربا (Light Glass)",
    mode: "light",
    glass: true,
    preview: {
      bg: "#faf5f0",
      surface: "#ffffff",
      card: "#f4eae1",
      border: "#dfcdbd",
      accent: "#d97706",
      text: "#362214",
    },
    rgb: {
      navy950: "250 245 240",
      navy900: "255 255 255",
      navy850: "252 248 245",
      navy800: "244 234 225",
      navy700: "223 205 189",
      navy600: "189 164 142",
      navy500: "153 126 102",
      slate100: "54 34 20",
      slate200: "77 50 31",
      slate300: "105 72 48",
      slate400: "140 102 73",
      slate500: "173 134 104",
      slate600: "204 172 147",
      cyan100: "180 83 9",
      cyan200: "180 83 9",
      cyan300: "217 119 6",
      cyan400: "245 158 11",
      cyan500: "217 119 6",
      accent: "217 119 6",
      accentSoft: "245 158 11",
      accentDim: "180 83 9",
      btnPrimaryText: "255 255 255",
    },
    terminal: {
      background: "#fffbf7",
      foreground: "#362214",
      cursor: "#d97706",
      cursorAccent: "#fffbf7",
      selectionBackground: "rgba(217,119,6,0.22)",
      black: "#362214",
      red: "#b91c1c",
      green: "#15803d",
      yellow: "#b45309",
      blue: "#1d4ed8",
      magenta: "#7e22ce",
      cyan: "#0f766e",
      white: "#faf8f5",
      brightBlack: "#70543f",
      brightRed: "#ea580c",
      brightGreen: "#16a34a",
      brightYellow: "#d97706",
      brightBlue: "#2563eb",
      brightMagenta: "#a21caf",
      brightCyan: "#0d9488",
      brightWhite: "#170f08",
    },
  },

  // 12. Nordic Snow (Light Ice)
  {
    id: "nordic",
    name: "Nordic Frost",
    nameFa: "روشن اسکاندیناوی و یخی",
    mode: "light",
    preview: {
      bg: "#eef2f6",
      surface: "#ffffff",
      card: "#e1e9f1",
      border: "#c5d2e0",
      accent: "#0891b2",
      text: "#0b1d30",
    },
    rgb: {
      navy950: "238 242 246",
      navy900: "255 255 255",
      navy850: "244 247 250",
      navy800: "225 233 241",
      navy700: "197 210 224",
      navy600: "147 167 189",
      navy500: "105 128 153",
      slate100: "11 29 48",
      slate200: "23 48 74",
      slate300: "39 69 100",
      slate400: "66 100 135",
      slate500: "97 131 166",
      slate600: "135 163 191",
      cyan100: "14 116 144",
      cyan200: "14 116 144",
      cyan300: "8 145 178",
      cyan400: "14 116 144",
      cyan500: "8 145 178",
      accent: "8 145 178",
      accentSoft: "6 182 212",
      accentDim: "14 116 144",
      btnPrimaryText: "255 255 255",
    },
    terminal: {
      background: "#f7f9fb",
      foreground: "#0b1d30",
      cursor: "#0891b2",
      cursorAccent: "#f7f9fb",
      selectionBackground: "rgba(8,145,178,0.22)",
      black: "#0b1d30",
      red: "#b91c1c",
      green: "#059669",
      yellow: "#a16207",
      blue: "#0284c7",
      magenta: "#7c3aed",
      cyan: "#0891b2",
      white: "#f3f6f9",
      brightBlack: "#527394",
      brightRed: "#ef4444",
      brightGreen: "#10b981",
      brightYellow: "#d97706",
      brightBlue: "#38bdf8",
      brightMagenta: "#8b5cf6",
      brightCyan: "#06b6d4",
      brightWhite: "#030c14",
    },
  },
];

export function getTheme(id?: string): ThemeDef {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function applyTheme(id?: string): void {
  const t = getTheme(id);
  const root = document.documentElement;

  root.setAttribute("data-theme", t.id);
  root.setAttribute("data-theme-mode", t.mode);
  root.setAttribute("data-theme-glass", t.glass ? "true" : "false");
  root.style.colorScheme = t.mode;

  root.style.setProperty("--pt-navy-950", t.rgb.navy950);
  root.style.setProperty("--pt-navy-900", t.rgb.navy900);
  root.style.setProperty("--pt-navy-850", t.rgb.navy850);
  root.style.setProperty("--pt-navy-800", t.rgb.navy800);
  root.style.setProperty("--pt-navy-700", t.rgb.navy700);
  root.style.setProperty("--pt-navy-600", t.rgb.navy600);
  root.style.setProperty("--pt-navy-500", t.rgb.navy500);

  root.style.setProperty("--pt-slate-100", t.rgb.slate100);
  root.style.setProperty("--pt-slate-200", t.rgb.slate200);
  root.style.setProperty("--pt-slate-300", t.rgb.slate300);
  root.style.setProperty("--pt-slate-400", t.rgb.slate400);
  root.style.setProperty("--pt-slate-500", t.rgb.slate500);
  root.style.setProperty("--pt-slate-600", t.rgb.slate600);

  root.style.setProperty("--pt-cyan-100", t.rgb.cyan100);
  root.style.setProperty("--pt-cyan-200", t.rgb.cyan200);
  root.style.setProperty("--pt-cyan-300", t.rgb.cyan300);
  root.style.setProperty("--pt-cyan-400", t.rgb.cyan400);
  root.style.setProperty("--pt-cyan-500", t.rgb.cyan500);

  root.style.setProperty("--pt-accent", t.rgb.accent);
  root.style.setProperty("--pt-accent-soft", t.rgb.accentSoft);
  root.style.setProperty("--pt-accent-dim", t.rgb.accentDim);
  root.style.setProperty("--pt-btn-primary-text", t.rgb.btnPrimaryText);
}

export function getTerminalTheme(id?: string): TerminalThemeConfig {
  return getTheme(id).terminal;
}
