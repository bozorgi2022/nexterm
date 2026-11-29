import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  Github,
  Info,
  Scale,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { useState } from "react";
import { useT } from "../../lib/i18n";
import { APP_VERSION } from "../../lib/version";
import { useApp } from "../../store/useApp";
import { Modal } from "../Modal";

export function AboutDialog() {
  const t = useT();
  const st = useApp.getState;
  const lang = useApp((s) => s.settings.language ?? "fa");
  const [copied, setCopied] = useState<string | null>(null);

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      st().toast("success", t("copied") || "Copied to clipboard!");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      /* ignore */
    }
  };

  const licenseSummaryText = `NexTerm — Open Source Terminal Emulator & Vault
Developer: Ali Bozorgi (علی بزرگی)
License: MIT License (Free and Open Source Software)

NexTerm is open-source software licensed under the MIT License.
You are free to use, modify, distribute, and integrate this software
for personal, educational, and commercial purposes.`;

  return (
    <Modal
      title={t("aboutTitle")}
      icon={<Info size={16} className="text-cyan-400" />}
      onClose={() => st().closeDialog("about")}
      width="max-w-2xl"
    >
      <div className="space-y-5 text-slate-300" dir={lang === "fa" ? "rtl" : "ltr"}>
        {/* Header Hero */}
        <div className="relative overflow-hidden rounded-xl border border-navy-700/80 bg-gradient-to-br from-navy-900 via-navy-950 to-navy-900 p-5 shadow-lg">
          <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-start">
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-cyan-600 to-blue-500 shadow-md shadow-cyan-500/20">
              <img src="/logo.svg" alt="NexTerm Logo" className="h-10 w-10 drop-shadow" />
            </div>

            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-center sm:justify-start gap-2.5 flex-wrap">
                <h2 className="text-xl font-bold tracking-tight text-white">
                  Nex<span className="text-cyan-400">Term</span>
                </h2>
                <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-cyan-300 border border-cyan-500/30">
                  v{APP_VERSION}
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300 border border-emerald-500/25 flex items-center gap-1">
                  <ShieldCheck size={11} /> Enterprise Ready
                </span>
              </div>
              <p className="text-[12.5px] text-slate-300 leading-relaxed font-fa">
                {lang === "fa"
                  ? "پایانه پیشرفته و گاوصندوق امن اتصالات SSH، تلنت و سریال برای مهندسین شبکه و مدیران سیستم‌های لینوکسی، تجهیزات سیسکو، میکروتیک و سوئیچ‌های صنعتی."
                  : "Next-generation secure terminal emulator and encrypted vault for Linux servers, Cisco network devices, MikroTik routers, and industrial consoles."}
              </p>
            </div>
          </div>
        </div>

        {/* Developer & Creator Spotlight */}
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-4 shadow-sm">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-500/10 border border-cyan-400/40 text-cyan-300 shadow-inner">
              <UserCheck size={22} />
            </div>
            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                    {t("developer")}
                  </div>
                  <div className="text-base font-bold text-slate-100 flex items-center gap-2">
                    <span>علی بزرگی (Ali Bozorgi)</span>
                    <span className="rounded bg-cyan-500/20 px-1.5 py-0.2 font-mono text-[10px] text-cyan-300 border border-cyan-500/30">
                      Creator & Lead Developer
                    </span>
                  </div>
                </div>
              </div>
              <p className="text-[12px] text-slate-300 font-fa leading-normal">
                {lang === "fa"
                  ? "طراحی و توسعه یافته با هدف ارائه یک نرم‌افزار سریع، ایمن و بومی‌سازی‌شده با استانداردهای بالای صنعتی، مجهز به رمزنگاری پیشرفته داده‌ها، مدیریت همزمان پنجره‌ها و ابزارهای مانیتورینگ بلادرنگ."
                  : "Engineered with focus on extreme performance, robust cryptography, native window management, multi-tab execution, and real-time network device telemetry."}
              </p>
            </div>
          </div>
        </div>

        {/* License & Rights Section */}
        <div className="rounded-xl border border-navy-700 bg-navy-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Scale size={16} className="text-amber-400" />
              <h3 className="text-[13px] font-bold text-slate-100">
                {t("license")}: {t("licenseType")}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(licenseSummaryText, "license")}
              className="btn py-1 px-2.5 text-xs flex items-center gap-1.5 hover:text-cyan-300"
            >
              {copied === "license" ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
              <span>{copied === "license" ? t("licenseCopied") : t("copyLicense")}</span>
            </button>
          </div>

          <p className="text-[12px] text-slate-300 font-fa">
            {lang === "fa"
              ? "نرم‌افزار نکسترم (NexTerm) تحت مجوز آزاد و متن‌باز MIT منتشر شده است. استفاده از این نرم‌افزار در کلیه پروژه‌های شخصی، تجاری، دانشگاهی و سازمان‌ها آزاد و رایگان می‌باشد."
              : "NexTerm is released under the permissive MIT Open Source License. You are free to use it commercially, modify the source code, distribute it, or bundle it without restrictions."}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px] font-medium text-slate-300">
            <div className="flex items-center gap-1.5 rounded-lg bg-navy-950/70 p-2 border border-navy-800">
              <Check size={13} className="text-emerald-400 shrink-0" />
              <span>استفاده تجاری آزاد</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg bg-navy-950/70 p-2 border border-navy-800">
              <Check size={13} className="text-emerald-400 shrink-0" />
              <span>حق ویرایش و تغییر کد</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg bg-navy-950/70 p-2 border border-navy-800">
              <Check size={13} className="text-emerald-400 shrink-0" />
              <span>توزیع و اشتراک رایگان</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg bg-navy-950/70 p-2 border border-navy-800">
              <Check size={13} className="text-emerald-400 shrink-0" />
              <span>بدون محدودیت تعداد کاربر</span>
            </div>
          </div>
        </div>

        {/* Technology Highlights */}
        <div className="rounded-xl border border-navy-700 bg-navy-900/60 p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Code2 size={15} className="text-cyan-400" />
            <h3 className="text-[12.5px] font-bold text-slate-200">{t("techStack")}</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11.5px]">
            <div className="flex items-center gap-2 rounded bg-navy-950/60 px-2.5 py-1.5 border border-navy-800">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
              <span className="font-semibold text-slate-200">Tauri v2 + Rust:</span>
              <span className="text-slate-400">امنیت حافظه و مصرف اندک RAM</span>
            </div>
            <div className="flex items-center gap-2 rounded bg-navy-950/60 px-2.5 py-1.5 border border-navy-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span className="font-semibold text-slate-200">Argon2id + AES-256-GCM:</span>
              <span className="text-slate-400">گاوصندوق رمزنگاری شده نظامی</span>
            </div>
            <div className="flex items-center gap-2 rounded bg-navy-950/60 px-2.5 py-1.5 border border-navy-800">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              <span className="font-semibold text-slate-200">xterm.js + ANSI:</span>
              <span className="text-slate-400">هایلایت نحوی و رندر سریع وب‌ویو</span>
            </div>
            <div className="flex items-center gap-2 rounded bg-navy-950/60 px-2.5 py-1.5 border border-navy-800">
              <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
              <span className="font-semibold text-slate-200">Multi-Window:</span>
              <span className="text-slate-400">پنجره‌های مجزا و اتصال مجدد به تب‌ها</span>
            </div>
          </div>
        </div>

        {/* Links & Repository */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1 border-t border-navy-800 text-xs">
          <div className="flex items-center gap-3">
            <a
              href="https://github.com/bozorgi2022/nexterm"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 text-slate-300 hover:text-cyan-400 transition-colors"
            >
              <Github size={14} />
              <span>{t("githubRepo")}</span>
              <ExternalLink size={10} className="text-slate-500" />
            </a>

            <a
              href="https://github.com/bozorgi2022/nexterm/releases"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 text-slate-300 hover:text-cyan-400 transition-colors"
            >
              <Sparkles size={14} className="text-amber-400" />
              <span>{t("releases")}</span>
              <ExternalLink size={10} className="text-slate-500" />
            </a>
          </div>

          <div className="text-[11px] text-slate-500 flex items-center gap-1">
            <span>Copyright © 2026 Ali Bozorgi. All rights reserved.</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
