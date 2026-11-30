import { Check, Copy, FolderOpen, KeyRound, LayoutTemplate, Palette, Settings, ShieldCheck, Type } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "../../lib/ipc";
import { useT } from "../../lib/i18n";
import { UI_LAYOUTS, getLayoutDef } from "../../lib/layouts";
import { THEMES, getThemesForLayout } from "../../lib/themes";
import { ENGLISH_FONTS, PERSIAN_FONTS, TERMINAL_FONTS } from "../../lib/fonts";
import { generateTotpSecret, verifyTotp } from "../../lib/totp";
import { APP_VERSION } from "../../lib/version";
import { useApp } from "../../store/useApp";
import { Field, Modal, Toggle } from "../Modal";
import { LayoutWireframe } from "../ThemeLayoutPicker";

export function SettingsDialog() {
  const settings = useApp((s) => s.settings);
  const t = useT();
  const st = useApp.getState;
  const [showAllThemes, setShowAllThemes] = useState(false);

  // Master password change state
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // 2FA TOTP Setup State
  const [totpSetupMode, setTotpSetupMode] = useState(false);
  const [totpDraftSecret, setTotpDraftSecret] = useState("");
  const [totpVerifyCode, setTotpVerifyCode] = useState("");
  const [totpErr, setTotpErr] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);

  const startTotpSetup = () => {
    const secret = generateTotpSecret(20);
    setTotpDraftSecret(secret);
    setTotpVerifyCode("");
    setTotpErr("");
    setTotpSetupMode(true);
  };

  const confirmTotp = async () => {
    setTotpErr("");
    if (!totpVerifyCode.trim() || totpVerifyCode.trim().length !== 6) {
      return setTotpErr("Please enter the 6-digit verification code.");
    }
    setTotpBusy(true);
    try {
      const ok = await verifyTotp(totpVerifyCode, totpDraftSecret);
      if (!ok) {
        setTotpErr(t("twoFactorWrong"));
        return;
      }
      await st().updateSettings({
        twoFactorEnabled: true,
        twoFactorSecret: totpDraftSecret,
      });
      setTotpSetupMode(false);
      st().toast("success", t("twoFactorSuccess"));
    } finally {
      setTotpBusy(false);
    }
  };

  const disableTotp = async () => {
    if (!(await api.confirm("Are you sure you want to disable Two-Factor Authentication?"))) return;
    await st().updateSettings({
      twoFactorEnabled: false,
      twoFactorSecret: "",
    });
    st().toast("success", "2FA disabled.");
  };

  const copySecret = async () => {
    await navigator.clipboard.writeText(totpDraftSecret);
    st().toast("success", t("copied"));
  };

  const changePw = async () => {
    setMsg(null);
    if (newPw.length < 8) return setMsg({ ok: false, text: "New password must be at least 8 characters." });
    if (newPw !== newPw2) return setMsg({ ok: false, text: "New passwords do not match." });
    setBusy(true);
    try {
      await api.vaultChangePassword(oldPw, newPw);
      setOldPw("");
      setNewPw("");
      setNewPw2("");
      setMsg({ ok: true, text: "Master password changed (data key re-wrapped)." });
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t("settings")} icon={<Settings size={16} className="text-cyan-300" />} onClose={() => st().closeDialog("settings")} width="max-w-2xl">
      <div className="space-y-6">
        {/* Security Section */}
        <section>
          <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-slate-400">{t("settingsSecurity")}</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("autoLockLabel")}>
              <input className="input" type="number" min={0} value={settings.autoLockMinutes} onChange={(e) => st().updateSettings({ autoLockMinutes: Math.max(0, Number(e.target.value)) })} />
            </Field>
            <Field label={t("clipboardClearLabel")}>
              <input className="input" type="number" min={5} value={settings.clipboardClearSecs} onChange={(e) => st().updateSettings({ clipboardClearSecs: Math.max(5, Number(e.target.value)) })} />
            </Field>
          </div>
          <Toggle
            checked={settings.keychainEnabled}
            onChange={(v) => st().updateSettings({ keychainEnabled: v })}
            label={t("keychainToggle")}
            hint={t("keychainHelp")}
          />
          <Field label={t("dangerGuardLabel")} hint={t("guardHelp")}>
            <select className="input" value={settings.dangerGuard} onChange={(e) => st().updateSettings({ dangerGuard: e.target.value as typeof settings.dangerGuard })}>
              <option value="multiexec">{t("guardMulti")}</option>
              <option value="always">{t("guardAlways")}</option>
              <option value="off">{t("guardOff")}</option>
            </select>
          </Field>
        </section>

        {/* Two-Factor Authentication (2FA) */}
        <section className="rounded-xl border border-cyan-500/30 bg-gradient-to-br from-cyan-950/20 via-navy-900 to-navy-950 p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg bg-cyan-500/10 p-2 text-cyan-300 ring-1 ring-cyan-400/20">
                <ShieldCheck size={18} />
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-100">{t("twoFactorTitle")}</h4>
                <p className="text-[11px] text-slate-400">{t("twoFactorDesc")}</p>
              </div>
            </div>

            {settings.twoFactorEnabled ? (
              <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                <Check size={12} /> Active
              </span>
            ) : (
              <span className="rounded-full border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-400">
                Disabled
              </span>
            )}
          </div>

          {settings.twoFactorEnabled ? (
            <div className="flex items-center justify-between pt-1">
              <p className="text-xs text-emerald-300/90">{t("twoFactorEnabled")}</p>
              <button className="btn-danger text-xs py-1 px-3" onClick={disableTotp}>
                {t("disable2fa")}
              </button>
            </div>
          ) : totpSetupMode ? (
            <div className="mt-3 space-y-3 rounded-lg border border-navy-700 bg-navy-950/60 p-3.5">
              <p className="text-xs text-slate-300">{t("scanQrCode")}</p>

              {/* Secret Key Display */}
              <div>
                <span className="label">{t("secretKey")}</span>
                <div className="flex items-center gap-2">
                  <div className="flex-1 rounded-md border border-navy-700 bg-navy-900 px-3 py-1.5 font-mono text-xs tracking-wider text-cyan-200 select-all">
                    {totpDraftSecret.replace(/(.{4})/g, "$1 ").trim()}
                  </div>
                  <button className="btn py-1.5 text-xs" onClick={copySecret}>
                    <Copy size={12} /> {t("copy")}
                  </button>
                </div>
              </div>

              {/* TOTP URI for manual authenticator apps */}
              <div className="rounded bg-navy-900/80 p-2 text-[10px] font-mono text-slate-400 truncate">
                otpauth://totp/NexTerm:admin?secret={totpDraftSecret}&issuer=NexTerm
              </div>

              {/* Verification Code Input */}
              <div>
                <span className="label">{t("enter6DigitCode")}</span>
                <div className="flex gap-2">
                  <input
                    className="input font-mono text-center text-sm tracking-widest max-w-[160px]"
                    maxLength={6}
                    placeholder="123456"
                    value={totpVerifyCode}
                    onChange={(e) => setTotpVerifyCode(e.target.value)}
                  />
                  <button className="btn-primary text-xs" disabled={totpBusy || totpVerifyCode.length !== 6} onClick={confirmTotp}>
                    {t("verifyAndEnable")}
                  </button>
                  <button className="btn text-xs" onClick={() => setTotpSetupMode(false)}>
                    {t("cancel")}
                  </button>
                </div>
              </div>

              {totpErr && <div className="text-xs text-red-300">{totpErr}</div>}
            </div>
          ) : (
            <button className="btn-primary text-xs py-1.5 px-3 mt-1" onClick={startTotpSetup}>
              <KeyRound size={13} />
              {t("enable2fa")}
            </button>
          )}
        </section>

        {/* Backups Interval */}
        <section>
          <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-slate-400">{t("backups")}</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Automatic backup every (hours, 0 = off)" hint="Runs while the vault is unlocked.">
              <input className="input" type="number" min={0} max={720} value={settings.backupIntervalHours} onChange={(e) => st().updateSettings({ backupIntervalHours: Math.max(0, Number(e.target.value)) })} />
            </Field>
            <Field label="Versions kept per device">
              <input className="input" type="number" min={1} max={1000} value={settings.backupKeep} onChange={(e) => st().updateSettings({ backupKeep: Math.max(1, Number(e.target.value)) })} />
            </Field>
          </div>
        </section>

        {/* UI Layout Templates (6 Architectural Designs) */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-slate-400">
              <LayoutTemplate size={14} className="text-cyan-300" />
              {t("uiLayoutTitle")}
            </h3>
            <span className="text-[11px] text-slate-500">{t("uiLayoutDesc")}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {UI_LAYOUTS.map((lay) => {
              const activeLayoutId = settings.uiLayout ?? "nexterm";
              const isActive = activeLayoutId === lay.id;
              const fa = settings.language === "fa";
              return (
                <button
                  key={lay.id}
                  type="button"
                  onClick={() => void st().updateSettings({ uiLayout: lay.id })}
                  className={`flex flex-col rounded-lg border p-2.5 transition ${fa ? "text-right" : "text-left"} ${
                    isActive
                      ? "border-accent bg-accent/10 ring-1 ring-accent/40 shadow-glow"
                      : "border-navy-700 bg-navy-850 hover:border-navy-500"
                  }`}
                >
                  <LayoutWireframe id={lay.id} active={isActive} />
                  <div className="mt-2 flex items-center justify-between gap-1 w-full">
                    <span className="text-xs font-bold text-slate-100">
                      {fa ? lay.nameFa : lay.name}
                    </span>
                    {isActive && <Check size={13} className="shrink-0 text-accent" />}
                  </div>
                  <p className="mt-1 text-[10.5px] leading-snug text-slate-400 line-clamp-2">
                    {fa ? lay.descFa : lay.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Theme & Appearance (10+ Themes per Layout) */}
        {(() => {
          const activeLayoutId = settings.uiLayout ?? "nexterm";
          const curLayout = getLayoutDef(activeLayoutId);
          const fa = settings.language === "fa";
          const list = showAllThemes ? THEMES : getThemesForLayout(activeLayoutId);
          const darkThemes = list.filter((th) => th.mode === "dark");
          const lightThemes = list.filter((th) => th.mode === "light");
          return (
            <section>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-slate-400">
                  <Palette size={14} className="text-cyan-300" />
                  {t("themeLabel")} · <span className="text-accent">{fa ? curLayout.badgeFa : curLayout.badge}</span> ({list.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAllThemes(!showAllThemes)}
                  className="btn text-[11px] py-1"
                >
                  {showAllThemes ? t("showLayoutThemesOnly") : `${t("showAllThemes")} (${THEMES.length})`}
                </button>
              </div>

              <div className="space-y-3">
                {darkThemes.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-medium text-slate-400">
                      {t("darkThemes")} ({darkThemes.length})
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {darkThemes.map((th) => {
                        const active = (settings.theme || "navy") === th.id;
                        return (
                          <button
                            key={th.id}
                            type="button"
                            onClick={() => st().updateSettings({ theme: th.id })}
                            className={`group relative flex flex-col rounded-lg border p-2 text-left transition ${
                              active
                                ? "border-cyan-400/80 bg-cyan-500/10 ring-1 ring-cyan-400/40"
                                : "border-navy-700 bg-navy-850 hover:border-navy-600"
                            }`}
                          >
                            <div className="flex items-center justify-between w-full gap-1">
                              <span className="truncate text-xs font-semibold text-slate-200">
                                {fa ? th.nameFa : th.name}
                              </span>
                              {active && <Check size={13} className="shrink-0 text-cyan-300" />}
                            </div>
                            <div className="mt-2 flex items-center gap-1.5">
                              <span className="h-4 w-4 rounded-full border border-white/20 shadow-sm" style={{ backgroundColor: th.preview.bg }} title="Background" />
                              <span className="h-4 w-4 rounded-full border border-white/20 shadow-sm" style={{ backgroundColor: th.preview.surface }} title="Surface" />
                              <span className="h-4 w-4 rounded-full border border-white/20 shadow-sm" style={{ backgroundColor: th.preview.accent }} title="Accent" />
                              <span className="h-4 w-4 rounded-full border border-white/20 shadow-sm" style={{ backgroundColor: th.preview.text }} title="Text" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {lightThemes.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-medium text-slate-400">
                      {t("lightThemes")} ({lightThemes.length})
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {lightThemes.map((th) => {
                        const active = (settings.theme || "navy") === th.id;
                        return (
                          <button
                            key={th.id}
                            type="button"
                            onClick={() => st().updateSettings({ theme: th.id })}
                            className={`group relative flex flex-col rounded-lg border p-2 text-left transition ${
                              active
                                ? "border-cyan-400/80 bg-cyan-500/10 ring-1 ring-cyan-400/40"
                                : "border-navy-700 bg-navy-850 hover:border-navy-600"
                            }`}
                          >
                            <div className="flex items-center justify-between w-full gap-1">
                              <span className="truncate text-xs font-semibold text-slate-200">
                                {fa ? th.nameFa : th.name}
                              </span>
                              {active && <Check size={13} className="shrink-0 text-cyan-300" />}
                            </div>
                            <div className="mt-2 flex items-center gap-1.5">
                              <span className="h-4 w-4 rounded-full border border-black/20 shadow-sm" style={{ backgroundColor: th.preview.bg }} title="Background" />
                              <span className="h-4 w-4 rounded-full border border-black/20 shadow-sm" style={{ backgroundColor: th.preview.surface }} title="Surface" />
                              <span className="h-4 w-4 rounded-full border border-black/20 shadow-sm" style={{ backgroundColor: th.preview.accent }} title="Accent" />
                              <span className="h-4 w-4 rounded-full border border-black/20 shadow-sm" style={{ backgroundColor: th.preview.text }} title="Text" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </section>
          );
        })()}

        {/* Typography & Fonts Section */}
        <section className="rounded-lg border border-navy-700 bg-navy-950/40 p-3.5 space-y-4">
          <div className="flex items-center gap-2 text-cyan-300">
            <Type size={16} />
            <h3 className="text-[13px] font-bold text-slate-100">{t("typographyTitle")}</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Persian Font & Size */}
            <div className="space-y-2.5 rounded-lg border border-navy-800 bg-navy-900/60 p-3" dir="rtl">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-slate-200">{t("persianFontLabel")}</span>
                <span className="font-mono text-[11px] text-cyan-400 font-bold">{settings.fontSizeFa ?? 13}px</span>
              </div>

              <select
                className="input cursor-pointer"
                value={settings.fontFa ?? "Vazirmatn"}
                onChange={(e) => st().updateSettings({ fontFa: e.target.value })}
              >
                {PERSIAN_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400">{t("persianFontSize")}</label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={11}
                    max={20}
                    step={1}
                    value={settings.fontSizeFa ?? 13}
                    onChange={(e) => st().updateSettings({ fontSizeFa: Number(e.target.value) })}
                    className="flex-1 accent-cyan-400 h-1.5 bg-navy-700 rounded-lg cursor-pointer"
                  />
                  <input
                    type="number"
                    min={11}
                    max={20}
                    value={settings.fontSizeFa ?? 13}
                    onChange={(e) => st().updateSettings({ fontSizeFa: Math.min(20, Math.max(11, Number(e.target.value))) })}
                    className="input w-16 text-center py-1 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Live Preview Persian */}
              <div
                className="rounded-md border border-navy-700/80 bg-navy-950/80 p-2.5 text-slate-200 transition-all select-none"
                style={{
                  fontFamily: PERSIAN_FONTS.find((f) => f.id === (settings.fontFa ?? "Vazirmatn"))?.fontFamily,
                  fontSize: `${settings.fontSizeFa ?? 13}px`,
                }}
              >
                {t("persianPreviewText")}
              </div>
            </div>

            {/* English Font & Size */}
            <div className="space-y-2.5 rounded-lg border border-navy-800 bg-navy-900/60 p-3" dir="ltr">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-slate-200">{t("englishFontLabel")}</span>
                <span className="font-mono text-[11px] text-cyan-400 font-bold">{settings.fontSizeEn ?? 13}px</span>
              </div>

              <select
                className="input cursor-pointer"
                value={settings.fontEn ?? "Inter"}
                onChange={(e) => st().updateSettings({ fontEn: e.target.value })}
              >
                {ENGLISH_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400">{t("englishFontSize")}</label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={11}
                    max={20}
                    step={1}
                    value={settings.fontSizeEn ?? 13}
                    onChange={(e) => st().updateSettings({ fontSizeEn: Number(e.target.value) })}
                    className="flex-1 accent-cyan-400 h-1.5 bg-navy-700 rounded-lg cursor-pointer"
                  />
                  <input
                    type="number"
                    min={11}
                    max={20}
                    value={settings.fontSizeEn ?? 13}
                    onChange={(e) => st().updateSettings({ fontSizeEn: Math.min(20, Math.max(11, Number(e.target.value))) })}
                    className="input w-16 text-center py-1 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Live Preview English */}
              <div
                className="rounded-md border border-navy-700/80 bg-navy-950/80 p-2.5 text-slate-200 transition-all select-none"
                style={{
                  fontFamily: ENGLISH_FONTS.find((f) => f.id === (settings.fontEn ?? "Inter"))?.fontFamily,
                  fontSize: `${settings.fontSizeEn ?? 13}px`,
                }}
              >
                {t("englishPreviewText")}
              </div>
            </div>
          </div>

          {/* Terminal Font Family & Size */}
          <div className="rounded-lg border border-navy-800 bg-navy-900/60 p-3 space-y-2.5" dir="ltr">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-slate-200">{t("terminalFontLabel")}</span>
              <span className="font-mono text-[11px] text-emerald-400 font-bold">{settings.fontSize ?? 14}px</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                className="input cursor-pointer font-mono text-xs"
                value={settings.terminalFont ?? "JetBrains Mono"}
                onChange={(e) => st().updateSettings({ terminalFont: e.target.value })}
              >
                {TERMINAL_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={10}
                  max={28}
                  step={1}
                  value={settings.fontSize ?? 14}
                  onChange={(e) => st().updateSettings({ fontSize: Number(e.target.value) })}
                  className="flex-1 accent-emerald-400 h-1.5 bg-navy-700 rounded-lg cursor-pointer"
                />
                <input
                  type="number"
                  min={10}
                  max={28}
                  value={settings.fontSize ?? 14}
                  onChange={(e) => st().updateSettings({ fontSize: Math.min(28, Math.max(10, Number(e.target.value))) })}
                  className="input w-16 text-center py-1 text-xs font-mono"
                />
              </div>
            </div>

            <div
              className="rounded-md border border-navy-700/80 bg-navy-950/90 p-2.5 text-emerald-300 font-mono select-none"
              style={{
                fontFamily: TERMINAL_FONTS.find((f) => f.id === (settings.terminalFont ?? "JetBrains Mono"))?.fontFamily,
                fontSize: `${settings.fontSize ?? 14}px`,
              }}
            >
              # ssh cisco-core-01 &middot; 10.0.0.1:22 [AES-256-GCM] up 14d 6h
            </div>
          </div>
        </section>

        {/* Terminal & Behavior */}
        <section>
          <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-slate-400">{t("appearanceTitle")}</h3>
          <div className="grid grid-cols-1 gap-3">
            <Field label="Reachability check interval (seconds, 0 = off)">
              <input className="input" type="number" min={0} value={settings.probeIntervalSecs} onChange={(e) => st().updateSettings({ probeIntervalSecs: Math.max(0, Number(e.target.value)) })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between gap-1">
              <Toggle checked={settings.highlightEnabled} onChange={(v) => st().updateSettings({ highlightEnabled: v })} label="Live syntax highlighting" />
              <button
                type="button"
                className="btn py-1 px-2 text-xs flex items-center gap-1 text-slate-300 hover:text-cyan-300 shrink-0"
                onClick={() => st().openDialog("syntaxColors", true)}
                title="شخصی‌سازی رنگ‌های متون"
              >
                <Palette size={12} />
                <span>رنگ‌های Syntax</span>
              </button>
            </div>
            <Toggle checked={settings.watermarkEnabled} onChange={(v) => st().updateSettings({ watermarkEnabled: v })} label={t("watermarkToggle")} hint={t("watermarkHelp")} />
            <Toggle checked={settings.autoCloseOnExit} onChange={(v) => st().updateSettings({ autoCloseOnExit: v })} label={t("autoCloseToggle")} hint={t("autoCloseHelp")} />
          </div>
          <Field label="Transcript folder" hint="Default: <app data>/logs. Transcripts are ANSI-stripped and passwords are redacted.">
            <div className="flex gap-2">
              <input className="input font-mono text-[12px]" value={settings.transcriptDir ?? ""} placeholder="(default)" onChange={(e) => st().updateSettings({ transcriptDir: e.target.value || null })} />
              <button className="btn" onClick={async () => {
                const d = await api.pickDirectory("Transcript folder");
                if (d) await st().updateSettings({ transcriptDir: d });
              }}>
                <FolderOpen size={13} />
              </button>
            </div>
          </Field>
        </section>

        {/* Change Master Password */}
        <section className="rounded-lg border border-navy-700 p-3">
          <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-slate-400">{t("changeMasterTitle")}</h3>
          <p className="mb-2 text-[12px] text-slate-400">{t("changeMasterHelp")}</p>
          <div className="grid grid-cols-3 gap-2">
            <input className="input" type="password" placeholder={t("currentMasterPh")} value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
            <input className="input" type="password" placeholder={t("newMasterPh")} value={newPw} onChange={(e) => setNewPw(e.target.value)} />
            <input className="input" type="password" placeholder={t("newMasterRepeatPh")} value={newPw2} onChange={(e) => setNewPw2(e.target.value)} />
          </div>
          <div className="mt-2 flex items-center gap-2">
            {msg && <span className={`flex-1 text-[12px] ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</span>}
            <span className="flex-1" />
            <button className="btn" disabled={busy || !oldPw || !newPw} onClick={changePw}>
              {busy ? t("deriving") : t("changeMasterBtn")}
            </button>
          </div>
        </section>

        {/* About & Version */}
        <div className="flex items-center justify-between rounded-lg border border-navy-700/80 bg-navy-950/60 p-3 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-200">NexTerm</span>
            <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300 border border-cyan-500/25">
              v{APP_VERSION}
            </span>
            <span className="text-[11px] text-slate-400 font-fa">· طراح: علی بزرگی (MIT License)</span>
          </div>
          <button
            type="button"
            className="btn py-1 px-2.5 text-xs text-cyan-300 hover:text-cyan-200 border-cyan-500/30 bg-cyan-500/10"
            onClick={() => {
              st().closeDialog("settings");
              st().openDialog("about", true);
            }}
          >
            {t("about")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
