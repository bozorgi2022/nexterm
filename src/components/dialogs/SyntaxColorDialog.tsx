import { Check, Palette, RotateCcw, Sparkles } from "lucide-react";
import { useMemo } from "react";
import { colorToHtml, DEFAULT_SYNTAX_COLORS } from "../../lib/highlight";
import { useApp } from "../../store/useApp";
import type { SyntaxColors } from "../../types";
import { Modal } from "../Modal";

interface SyntaxCategoryDef {
  key: keyof SyntaxColors;
  nameEn: string;
  nameFa: string;
  examples: string;
}

const CATEGORIES: SyntaxCategoryDef[] = [
  {
    key: "errors",
    nameEn: "Errors & Failures",
    nameFa: "خطاها و قطعی‌ها",
    examples: "error, failed, fatal, denied, %LINK-3-UPDOWN",
  },
  {
    key: "down",
    nameEn: "Link Down / Inactive",
    nameFa: "وضعیت‌های غیرفعال / Down",
    examples: "down, inactive, offline, dead",
  },
  {
    key: "notconnect",
    nameEn: "Not Connected (Unplugged)",
    nameFa: "عدم اتصال (notconnect)",
    examples: "notconnect, not connected, no-carrier",
  },
  {
    key: "disabled",
    nameEn: "Disabled & Shutdown",
    nameFa: "غیرفعال (disabled / shutdown)",
    examples: "disabled, disables, administratively down, shutdown",
  },
  {
    key: "warnings",
    nameEn: "Warnings & Degraded",
    nameFa: "هشدارها و اخطارها",
    examples: "warning, warn, deprecated, degraded",
  },
  {
    key: "up",
    nameEn: "Link Up & Healthy",
    nameFa: "لینک‌های متصل و فعال",
    examples: "up, connected, established, active, online, ok",
  },
  {
    key: "interfaces",
    nameEn: "Network Interfaces",
    nameFa: "اینترفیس‌های شبکه",
    examples: "GigabitEthernet0/1, Gi1/0/2, eth0, vlan10",
  },
  {
    key: "ipAddresses",
    nameEn: "IPv4 Addresses",
    nameFa: "آدرس‌های آی‌پی (IPv4)",
    examples: "192.168.1.1, 10.0.0.1/24, 172.16.5.1",
  },
  {
    key: "macAddresses",
    nameEn: "MAC Addresses",
    nameFa: "مک‌آدرس‌ها",
    examples: "00:1a:2b:3c:4d:5e, 0011.2233.4455",
  },
  {
    key: "keywords",
    nameEn: "Config Keywords",
    nameFa: "کلمات کلیدی کانفیگ",
    examples: "interface, router, vlan, hostname, /ip",
  },
];

const QUICK_SWATCHES = [
  "#ef4444", // Red
  "#f87171", // Soft Red
  "#f97316", // Orange
  "#fbbf24", // Amber
  "#34d399", // Emerald
  "#22d3ee", // Cyan
  "#60a5fa", // Blue
  "#818cf8", // Indigo
  "#c084fc", // Purple
  "#f472b6", // Pink
  "#94a3b8", // Slate
  "#e2e8f0", // Light Slate
];

const PREVIEW_SAMPLE = `Switch# show ip interface brief
Interface              IP-Address      OK? Method Status                Protocol
GigabitEthernet0/1     192.0.2.1       YES manual up                    up      
GigabitEthernet0/2     198.51.100.25   YES manual administratively down down    
GigabitEthernet0/3     unassigned      YES unset  up                    down    

Switch# show interface status
Port      Name               Status       Vlan       Duplex  Speed Type
Gi1/0/1   Uplink-Core        connected    trunk      a-full  a-1000 10/100/1000BaseTX
Gi1/0/2   Server-Access      notconnect   10           auto    auto 10/100/1000BaseTX
Gi1/0/3   Workstation-B      disabled     20           auto    auto 10/100/1000BaseTX
Gi1/0/4   Sec-Violation      err-disabled 30           auto    auto 10/100/1000BaseTX

%SYS-5-CONFIG_I: Configured from console by admin on vty0
%LINK-3-UPDOWN: Interface GigabitEthernet0/1, changed state to up
warning: duplex mismatch discovered on Gi0/3 (not full duplex)
MAC table: 00:1a:2b:3c:4d:5e on vlan 10`;

export function SyntaxColorDialog() {
  const lang = useApp((s) => s.settings.language ?? "fa");
  const isFa = lang === "fa";
  const st = useApp.getState;
  const currentColors = useApp((s) => s.settings.syntaxColors) || DEFAULT_SYNTAX_COLORS;

  const updateColor = (key: keyof SyntaxColors, val: string) => {
    const updated: SyntaxColors = {
      ...currentColors,
      [key]: val,
    };
    void st().updateSettings({ syntaxColors: updated });
  };

  const resetDefaults = () => {
    void st().updateSettings({ syntaxColors: DEFAULT_SYNTAX_COLORS });
  };

  const previewHtml = useMemo(() => {
    return colorToHtml(PREVIEW_SAMPLE, currentColors);
  }, [currentColors]);

  return (
    <Modal
      title={isFa ? "شخصی‌سازی رنگ‌های هایلایت (Syntax Colors)" : "Customize Syntax Colors"}
      icon={<Palette className="text-cyan-400" size={18} />}
      width="max-w-3xl"
      onClose={() => st().closeDialog("syntaxColors")}
      footer={
        <div className="flex w-full items-center justify-between">
          <button
            type="button"
            className="btn py-1.5 px-3 text-xs flex items-center gap-1.5 text-slate-300 hover:text-white"
            onClick={resetDefaults}
            title={isFa ? "بازنشانی تمام رنگ‌ها به حالت استاندارد" : "Reset all colors to default"}
          >
            <RotateCcw size={13} />
            <span>{isFa ? "بازنشانی به پیش‌فرض" : "Reset Defaults"}</span>
          </button>
          <button
            type="button"
            className="btn-primary py-1.5 px-5 text-xs font-semibold"
            onClick={() => st().closeDialog("syntaxColors")}
          >
            {isFa ? "بستن و ذخیره" : "Done"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Intro */}
        <p className="text-xs text-slate-400 leading-relaxed">
          {isFa
            ? "می‌توانید برای هر گروه از متون خروجی ترمینال (آی‌پی‌ها، اینترفیس‌ها، خطاها و وضعیت‌ها) رنگ دلخواه خود را تعیین کنید. تغییرات بلافاصله ذخیره و اعمال می‌شوند."
            : "Choose custom colors for output text categories. Changes are saved and applied live."}
        </p>

        {/* Categories Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {CATEGORIES.map((cat) => {
            const color = currentColors[cat.key] || DEFAULT_SYNTAX_COLORS[cat.key];
            return (
              <div
                key={cat.key}
                className="flex flex-col justify-between rounded-lg border border-navy-700/80 bg-navy-950/60 p-2.5 transition hover:border-navy-600"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-200">
                        {isFa ? cat.nameFa : cat.nameEn}
                      </span>
                      <span
                        className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold shadow-sm"
                        style={{ color: color, backgroundColor: `${color}18`, border: `1px solid ${color}35` }}
                      >
                        Sample
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500 font-mono">
                      {cat.examples}
                    </div>
                  </div>

                  {/* Native Color Picker & Hex Display */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="relative flex items-center cursor-pointer group">
                      <input
                        type="color"
                        value={color}
                        onChange={(e) => updateColor(cat.key, e.target.value)}
                        className="sr-only"
                      />
                      <span
                        className="h-7 w-7 rounded-md border border-white/20 shadow-inner group-hover:scale-105 transition-transform"
                        style={{ backgroundColor: color }}
                        title={isFa ? "انتخاب رنگ" : "Pick color"}
                      />
                    </label>
                    <span className="font-mono text-[11px] text-slate-400 uppercase w-14 text-center">
                      {color}
                    </span>
                  </div>
                </div>

                {/* Quick Swatches */}
                <div className="mt-2.5 flex items-center gap-1 overflow-x-auto pt-1 border-t border-navy-800">
                  {QUICK_SWATCHES.map((swatch) => {
                    const active = color.toLowerCase() === swatch.toLowerCase();
                    return (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => updateColor(cat.key, swatch)}
                        className={`h-4.5 w-4.5 rounded-full transition-transform hover:scale-110 flex items-center justify-center shrink-0 ${
                          active ? "ring-2 ring-white scale-110" : "opacity-80 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: swatch }}
                        title={swatch}
                      >
                        {active && <Check size={9} className="text-navy-950 font-bold" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Terminal Preview */}
        <div className="mt-3 rounded-lg border border-navy-700 bg-navy-950 p-3 shadow-inner">
          <div className="mb-2 flex items-center justify-between border-b border-navy-800 pb-1.5 text-[11px] font-semibold text-slate-400">
            <span className="flex items-center gap-1.5 text-cyan-400">
              <Sparkles size={13} />
              <span>{isFa ? "پیش‌نمایش زنده در ترمینال" : "Live Terminal Preview"}</span>
            </span>
            <span className="text-slate-500 text-[10px]">Cisco IOS & Linux CLI</span>
          </div>
          <pre
            dir="ltr"
            className="overflow-x-auto font-mono text-[11.5px] leading-relaxed text-slate-300 whitespace-pre"
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        </div>
      </div>
    </Modal>
  );
}
