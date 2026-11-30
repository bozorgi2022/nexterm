import type { UiLayoutId } from "../types";

export interface UiLayoutDef {
  id: UiLayoutId;
  name: string;
  nameFa: string;
  badge: string;
  badgeFa: string;
  desc: string;
  descFa: string;
  defaultThemeId: string;
  /** CSS architectural preset hints for preview badges */
  highlights: string[];
  highlightsFa: string[];
}

export const UI_LAYOUTS: UiLayoutDef[] = [
  {
    id: "nexterm",
    name: "NexTerm Classic",
    nameFa: "کلاسیک نکسترم (پیش‌فرض)",
    badge: "Default",
    badgeFa: "پیش‌فرض",
    desc: "Balanced top toolbar, pill-shaped session tabs, left tree sidebar and quick-command macro bar.",
    descFa: "چینش استاندارد با نوار ابزار بالا، تب‌های کپسولی، سایدبار درختی سمت چپ و نوار دستورات سریع.",
    defaultThemeId: "navy",
    highlights: ["Top Toolbar", "Pill Tabs", "Left Tree", "18 Themes"],
    highlightsFa: ["نوار ابزار بالا", "تب کپسولی", "درختواره چپ", "۱۸ تم رنگی"],
  },
  {
    id: "mobaxterm",
    name: "MobaXterm Workstation",
    nameFa: "محیط کاربری MobaXterm",
    badge: "MobaXterm",
    badgeFa: "MobaXterm",
    desc: "Classic desktop menu bar + multi-icon workstation ribbon, left Sessions/SFTP/Macros multi-tab panel and desktop tabs.",
    descFa: "منوی کلاسیک + ریبون آیکون‌دار بالا، پنل چندحالته SFTP و نشست‌ها در سمت چپ و تب‌های دسکتاپی مستطیلی.",
    defaultThemeId: "moba-classic-light",
    highlights: ["Menu + Icon Ribbon", "Sidebar SFTP Tab", "Desktop Tabs", "10 Themes"],
    highlightsFa: ["منو و ریبون آیکونی", "تب SFTP در سایدبار", "تب دسکتاپی", "۱۰ تم رنگی"],
  },
  {
    id: "termius",
    name: "Termius Cloud",
    nameFa: "طراحی مدرن Termius",
    badge: "Termius",
    badgeFa: "Termius",
    desc: "Minimal left vertical icon rail, unified title & tab bar, collapsible hosts drawer and visual host card grid.",
    descFa: "نوار آیکون عمودی سمت چپ، تب‌های یکپارچه با تایتل‌بار، منوی کشویی هاست‌ها و نمایش کارتی تجهیزات.",
    defaultThemeId: "termius-dark",
    highlights: ["Vertical Icon Rail", "Unified Top Tabs", "Visual Host Cards", "10 Themes"],
    highlightsFa: ["نوار ابزار عمودی چپ", "تب یکپارچه بالا", "کارت‌های هاست", "۱۰ تم رنگی"],
  },
  {
    id: "securecrt",
    name: "SecureCRT Enterprise",
    nameFa: "مهندسی شبکه SecureCRT",
    badge: "SecureCRT UX",
    badgeFa: "الگوی SecureCRT",
    desc: "Right-docked session manager tree, boxed engineering tabs and signature bottom physical macro Button Bar.",
    descFa: "درختواره نشست‌ها در سمت راست، تب‌های مهندسی، منوی فشرده و نوار دکمه‌های ماکرو در پایین ترمینال.",
    defaultThemeId: "crt-steel-dark",
    highlights: ["Right-Side Tree", "Bottom Button Bar", "Engineering Chrome", "10 Themes"],
    highlightsFa: ["سایدبار سمت راست", "ماکروها در پایین", "منوی مهندسی", "۱۰ تم رنگی"],
  },
  {
    id: "bento-arc",
    name: "Arc Bento Studio",
    nameFa: "استودیو شیشه‌ای Arc Bento",
    badge: "Creative #1",
    badgeFa: "طراحی خلاقانه ۱",
    desc: "Floating rounded islands, vertical open-tab stack inside sidebar (zero horizontal tab bar) and Bento dashboard.",
    descFa: "پنل‌های شیشه‌ای شناور، تب‌های عمودی داخل سایدبار (سبک Arc)، نوار جستجوی مرکزی و داشبورد بنتو.",
    defaultThemeId: "bento-berry-nebula",
    highlights: ["Vertical Tab Stack", "Floating Islands", "Spotlight Header", "10 Themes"],
    highlightsFa: ["تب‌های عمودی چپ", "جزیره‌های شناور", "نوار جستجوی مرکزی", "۱۰ تم رنگی"],
  },
  {
    id: "noc-deck",
    name: "NOC CyberDeck",
    nameFa: "مرکز عملیات NOC CyberDeck",
    badge: "Creative #2",
    badgeFa: "طراحی خلاقانه ۲",
    desc: "Live HUD telemetry ticker header, collapsible slide-out drawer, tactical channel tabs and floating bottom glass dock.",
    descFa: "هدر آمار زنده، داک شیشه‌ای شناور در پایین، تب‌های کانالی تاکتیکی و کشوی قابل جمع‌شدن برای فضای تمام‌صفحه.",
    defaultThemeId: "noc-cyan-hud",
    highlights: ["Live HUD Ticker", "Bottom Glass Dock", "Channel Tabs", "10 Themes"],
    highlightsFa: ["هدر آمار زنده HUD", "داک شناور پایین", "تب‌های کانالی", "۱۰ تم رنگی"],
  },
];

export function getLayoutDef(id?: string): UiLayoutDef {
  return UI_LAYOUTS.find((l) => l.id === id) ?? UI_LAYOUTS[0];
}
