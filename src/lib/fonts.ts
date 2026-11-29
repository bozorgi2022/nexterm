/**
 * Typography management: font family and font size customization
 * for Persian (فارسی), English, and Terminal.
 */

import { termRegistry } from "./termRegistry";
import type { Settings } from "../types";

export interface FontOption {
  id: string;
  name: string;
  fontFamily: string;
}

export const PERSIAN_FONTS: FontOption[] = [
  { id: "Vazirmatn", name: "وزیرمتن (Vazirmatn - پیش‌فرض)", fontFamily: 'Vazirmatn, "Segoe UI", Tahoma, sans-serif' },
  { id: "Shabnam", name: "شبنم (Shabnam)", fontFamily: 'Shabnam, Vazirmatn, Tahoma, sans-serif' },
  { id: "Sahel", name: "ساحل (Sahel)", fontFamily: 'Sahel, Vazirmatn, Tahoma, sans-serif' },
  { id: "Samim", name: "صمیم (Samim)", fontFamily: 'Samim, Vazirmatn, Tahoma, sans-serif' },
  { id: "IRANYekan", name: "ایران‌یکان (IRANYekan)", fontFamily: '"IRANYekan", "IRANYekanX", Vazirmatn, Tahoma, sans-serif' },
  { id: "Yekan", name: "یکان (Yekan)", fontFamily: '"Yekan", "Yekan Bakh", Vazirmatn, Tahoma, sans-serif' },
  { id: "Tahoma", name: "تاهوما (Tahoma)", fontFamily: 'Tahoma, Arial, sans-serif' },
  { id: "system-ui", name: "پیش‌فرض سیستم (System Default)", fontFamily: 'system-ui, -apple-system, sans-serif' },
];

export const ENGLISH_FONTS: FontOption[] = [
  { id: "Inter", name: "Inter (Default)", fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif' },
  { id: "JetBrains Mono", name: "JetBrains Mono", fontFamily: '"JetBrains Mono", monospace' },
  { id: "Roboto", name: "Roboto", fontFamily: 'Roboto, "Helvetica Neue", sans-serif' },
  { id: "Segoe UI", name: "Segoe UI", fontFamily: '"Segoe UI", Tahoma, sans-serif' },
  { id: "Fira Code", name: "Fira Code", fontFamily: '"Fira Code", monospace' },
  { id: "Cascadia Code", name: "Cascadia Code", fontFamily: '"Cascadia Code", monospace' },
  { id: "Ubuntu", name: "Ubuntu", fontFamily: 'Ubuntu, Cantarell, sans-serif' },
  { id: "system-ui", name: "System UI", fontFamily: 'system-ui, -apple-system, sans-serif' },
];

export const TERMINAL_FONTS: FontOption[] = [
  { id: "JetBrains Mono", name: "JetBrains Mono (پیش‌فرض)", fontFamily: '"JetBrains Mono", monospace' },
  { id: "Fira Code", name: "Fira Code (لیگاچور و نمادها)", fontFamily: '"Fira Code", monospace' },
  { id: "Cascadia Code", name: "Cascadia Code (مایکروسافت)", fontFamily: '"Cascadia Code", monospace' },
  { id: "Source Code Pro", name: "Source Code Pro (ادوبی)", fontFamily: '"Source Code Pro", monospace' },
  { id: "Space Mono", name: "Space Mono (هندسی متمایز)", fontFamily: '"Space Mono", monospace' },
  { id: "Inconsolata", name: "Inconsolata (کلاسیک خوانا)", fontFamily: 'Inconsolata, monospace' },
  { id: "Ubuntu Mono", name: "Ubuntu Mono (اوبونتو)", fontFamily: '"Ubuntu Mono", monospace' },
  { id: "monospace", name: "پیش‌فرض سیستم (System Monospace)", fontFamily: 'monospace' },
];

/**
 * Apply font family and font size variables to the root DOM document
 */
export function applyTypography(settings: Partial<Settings>) {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  const fontFa = settings.fontFa || "Vazirmatn";
  const sizeFa = settings.fontSizeFa || 13;
  const fontEn = settings.fontEn || "Inter";
  const sizeEn = settings.fontSizeEn || 13;
  const lang = settings.language || "fa";

  const faMatch = PERSIAN_FONTS.find((f) => f.id === fontFa) || PERSIAN_FONTS[0];
  const enMatch = ENGLISH_FONTS.find((f) => f.id === fontEn) || ENGLISH_FONTS[0];
  const termFont = settings.terminalFont || "JetBrains Mono";
  const termMatch = TERMINAL_FONTS.find((f) => f.id === termFont) || TERMINAL_FONTS[0];

  root.style.setProperty("--pt-font-fa", faMatch.fontFamily);
  root.style.setProperty("--pt-font-size-fa", `${sizeFa}px`);
  root.style.setProperty("--pt-font-en", enMatch.fontFamily);
  root.style.setProperty("--pt-font-size-en", `${sizeEn}px`);
  root.style.setProperty("--pt-terminal-font", termMatch.fontFamily);

  // Active UI font based on current language
  if (lang === "fa") {
    root.style.setProperty("--pt-active-font", faMatch.fontFamily);
    root.style.setProperty("--pt-active-font-size", `${sizeFa}px`);
    document.body.style.fontFamily = faMatch.fontFamily;
    document.body.style.fontSize = `${sizeFa}px`;
  } else {
    root.style.setProperty("--pt-active-font", enMatch.fontFamily);
    root.style.setProperty("--pt-active-font-size", `${sizeEn}px`);
    document.body.style.fontFamily = enMatch.fontFamily;
    document.body.style.fontSize = `${sizeEn}px`;
  }

  // Update all live terminals with the chosen terminal font & size
  const syncTerminals = () => {
    try {
      termRegistry.updateTypographyAll(termMatch.fontFamily, settings.fontSize || 14);
      termRegistry.fitAll();
    } catch {
      /* ignore */
    }
  };

  syncTerminals();
  if (typeof document !== "undefined" && document.fonts) {
    document.fonts.ready.then(syncTerminals).catch(() => {});
  }
  setTimeout(syncTerminals, 60);
}
