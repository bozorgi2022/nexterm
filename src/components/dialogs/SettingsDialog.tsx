import { ArrowDownToLine, Check, Copy, ExternalLink, FolderOpen, KeyRound, QrCode, RefreshCw, Settings, ShieldCheck } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "../../lib/ipc";
import { useT } from "../../lib/i18n";
import { generateTotpSecret, verifyTotp } from "../../lib/totp";
import { APP_VERSION } from "../../lib/version";
import { useApp } from "../../store/useApp";
import type { UpdateInfo, UpdateProgress } from "../../types";
import { Field, Modal, Toggle } from "../Modal";

export function SettingsDialog() {
  const settings = useApp((s) => s.settings);
  const t = useT();
  const st = useApp.getState;
  const fa = (settings.language ?? "fa") === "fa";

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
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  // Software Update State
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateErr, setUpdateErr] = useState<string | null>(null);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    void api.on<UpdateProgress>("update-progress", (p) => {
      setUpdateProgress(p);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateErr(null);
    try {
      const info = await api.updateCheck();
      setUpdateInfo(info);
      if (!info.available) {
        st().toast(
          "success",
          fa ? `برنامه به‌روز است (نسخه v${info.currentVersion})` : `You are on the latest version (v${info.currentVersion})`
        );
      }
    } catch (e) {
      setUpdateErr(errorMessage(e));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo?.assetUrl || !updateInfo?.assetName) return;
    setInstallingUpdate(true);
    setUpdateErr(null);
    try {
      await api.updateInstall(updateInfo.assetUrl, updateInfo.assetName, updateInfo.checksumsUrl);
    } catch (e) {
      setUpdateErr(errorMessage(e));
      setInstallingUpdate(false);
    }
  };

  const otpauthUri = useMemo(() => {
    if (!totpDraftSecret) return "";
    return `otpauth://totp/NexTerm:admin?secret=${totpDraftSecret}&issuer=NexTerm`;
  }, [totpDraftSecret]);

  useEffect(() => {
    let active = true;
    if (!totpSetupMode || !otpauthUri) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(otpauthUri, {
      width: 176,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [totpSetupMode, otpauthUri]);

  const startTotpSetup = () => {
    const secret = generateTotpSecret(20);
    setTotpDraftSecret(secret);
    setTotpVerifyCode("");
    setTotpErr("");
    setTotpSetupMode(true);
  };

  const confirmTotp = async () => {
    setTotpErr("");
    const code = totpVerifyCode.replace(/\s+/g, "");
    if (code.length !== 6) {
      return setTotpErr(
        fa ? "لطفاً کد تأیید ۶ رقمی را کامل وارد کنید." : "Please enter the 6-digit verification code."
      );
    }
    setTotpBusy(true);
    try {
      const ok = await verifyTotp(code, totpDraftSecret);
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
    const confirmMsg = fa
      ? "آیا از غیرفعال کردن تأیید هویت دو مرحله‌ای (2FA) مطمئن هستید؟"
      : "Are you sure you want to disable Two-Factor Authentication?";
    if (!(await api.confirm(confirmMsg))) return;
    await st().updateSettings({
      twoFactorEnabled: false,
      twoFactorSecret: "",
    });
    st().toast("success", fa ? "تأیید هویت دو مرحله‌ای غیرفعال شد." : "2FA disabled.");
  };

  const copySecret = async () => {
    await navigator.clipboard.writeText(totpDraftSecret);
    st().toast("success", t("copied"));
  };

  const changePw = async () => {
    setMsg(null);
    if (newPw.length < 8) {
      return setMsg({
        ok: false,
        text: fa ? "رمز جدید باید حداقل ۸ کاراکتر باشد." : "New password must be at least 8 characters.",
      });
    }
    if (newPw !== newPw2) {
      return setMsg({
        ok: false,
        text: fa ? "رمز جدید و تکرار آن یکسان نیستند." : "New passwords do not match.",
      });
    }
    setBusy(true);
    try {
      await api.vaultChangePassword(oldPw, newPw);
      setOldPw("");
      setNewPw("");
      setNewPw2("");
      setMsg({
        ok: true,
        text: fa
          ? "رمز اصلی گاوصندوق با موفقیت تغییر کرد (کلید داده مجدداً رمزنگاری شد)."
          : "Master password changed (data key re-wrapped).",
      });
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t("settings")}
      icon={<Settings size={16} className="text-cyan-300 shrink-0" />}
      onClose={() => st().closeDialog("settings")}
      width="max-w-2xl"
      dir={fa ? "rtl" : "ltr"}
    >
      <div className={`space-y-5 ${fa ? "text-right" : "text-left"}`}>
        {/* Security Section */}
        <section className="rounded-xl border border-navy-700/80 bg-navy-950/35 p-4 space-y-3">
          <h3 className="text-[12px] font-bold tracking-wide text-cyan-300">{t("settingsSecurity")}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t("autoLockLabel")}>
              <input
                className="input font-mono text-left"
                dir="ltr"
                type="number"
                min={0}
                value={settings.autoLockMinutes}
                onChange={(e) => st().updateSettings({ autoLockMinutes: Math.max(0, Number(e.target.value)) })}
              />
            </Field>
            <Field label={t("clipboardClearLabel")}>
              <input
                className="input font-mono text-left"
                dir="ltr"
                type="number"
                min={5}
                value={settings.clipboardClearSecs}
                onChange={(e) => st().updateSettings({ clipboardClearSecs: Math.max(5, Number(e.target.value)) })}
              />
            </Field>
          </div>

          <Toggle
            checked={settings.keychainEnabled}
            onChange={(v) => st().updateSettings({ keychainEnabled: v })}
            label={t("keychainToggle")}
            hint={t("keychainHelp")}
          />

          <Field label={t("dangerGuardLabel")} hint={t("guardHelp")}>
            <select
              className="input cursor-pointer"
              value={settings.dangerGuard}
              onChange={(e) => st().updateSettings({ dangerGuard: e.target.value as typeof settings.dangerGuard })}
            >
              <option value="multiexec">{t("guardMulti")}</option>
              <option value="always">{t("guardAlways")}</option>
              <option value="off">{t("guardOff")}</option>
            </select>
          </Field>
        </section>

        {/* Two-Factor Authentication (2FA) with QR Code */}
        <section className="rounded-xl border border-cyan-500/30 bg-gradient-to-br from-cyan-950/20 via-navy-900 to-navy-950 p-4">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="rounded-lg bg-cyan-500/10 p-2 text-cyan-300 ring-1 ring-cyan-400/20 shrink-0">
                <ShieldCheck size={18} />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-slate-100">{t("twoFactorTitle")}</h4>
                <p className="mt-0.5 text-[11px] text-slate-400 leading-relaxed">{t("twoFactorDesc")}</p>
              </div>
            </div>

            {settings.twoFactorEnabled ? (
              <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 shrink-0">
                <Check size={12} /> {fa ? "فعال" : "Active"}
              </span>
            ) : (
              <span className="rounded-full border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-400 shrink-0">
                {fa ? "غیرفعال" : "Disabled"}
              </span>
            )}
          </div>

          {settings.twoFactorEnabled ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-xs text-emerald-300/90">{t("twoFactorEnabled")}</p>
              <button type="button" className="btn-danger text-xs py-1 px-3" onClick={disableTotp}>
                {t("disable2fa")}
              </button>
            </div>
          ) : totpSetupMode ? (
            <div className="mt-3 space-y-4 rounded-lg border border-navy-700 bg-navy-950/70 p-4">
              <p className="text-xs text-slate-300 leading-relaxed">{t("scanQrCode")}</p>

              {/* QR Code + Secret Key side-by-side */}
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
                {/* Scannable QR Code Card */}
                <div className="flex flex-col items-center gap-1.5 shrink-0">
                  <div className="rounded-xl bg-white p-2.5 shadow-lg ring-2 ring-cyan-400/30">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="2FA TOTP QR Code"
                        className="h-40 w-40 block"
                      />
                    ) : (
                      <div className="flex h-40 w-40 items-center justify-center text-slate-500">
                        <QrCode size={48} />
                      </div>
                    )}
                  </div>
                  <span className="text-[10.5px] text-slate-400">
                    {fa ? "اسکن با Authenticator" : "Scan with Authenticator"}
                  </span>
                </div>

                {/* Manual Secret Key & URI */}
                <div className="flex-1 w-full min-w-0 space-y-3">
                  <div>
                    <span className="label">{t("secretKey")}</span>
                    <div className="flex items-center gap-2" dir="ltr">
                      <div className="flex-1 rounded-md border border-navy-700 bg-navy-900 px-3 py-1.5 font-mono text-xs tracking-wider text-cyan-200 select-all break-all text-left">
                        {totpDraftSecret.replace(/(.{4})/g, "$1 ").trim()}
                      </div>
                      <button type="button" className="btn py-1.5 text-xs shrink-0" onClick={copySecret}>
                        <Copy size={12} /> {t("copy")}
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="label">{fa ? "لینک دستی (URI)" : "TOTP URI"}</span>
                    <div
                      dir="ltr"
                      className="rounded-md border border-navy-800 bg-navy-900/80 px-2.5 py-1.5 text-[10.5px] font-mono text-slate-400 truncate text-left select-all"
                      title={otpauthUri}
                    >
                      {otpauthUri}
                    </div>
                  </div>

                  {/* Verification Code Input */}
                  <div>
                    <span className="label">{t("enter6DigitCode")}</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        dir="ltr"
                        inputMode="numeric"
                        className="input font-mono text-center text-sm tracking-widest w-36"
                        maxLength={6}
                        placeholder="123456"
                        value={totpVerifyCode}
                        onChange={(e) => setTotpVerifyCode(e.target.value.replace(/[^\d]/g, ""))}
                      />
                      <button
                        type="button"
                        className="btn-primary text-xs"
                        disabled={totpBusy || totpVerifyCode.length !== 6}
                        onClick={confirmTotp}
                      >
                        {t("verifyAndEnable")}
                      </button>
                      <button type="button" className="btn text-xs" onClick={() => setTotpSetupMode(false)}>
                        {t("cancel")}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {totpErr && (
                <div className={`text-xs text-red-300 ${fa ? "text-right" : "text-left"}`}>
                  {totpErr}
                </div>
              )}
            </div>
          ) : (
            <button type="button" className="btn-primary text-xs py-1.5 px-3 mt-1" onClick={startTotpSetup}>
              <KeyRound size={13} />
              {t("enable2fa")}
            </button>
          )}
        </section>

        {/* Backups Interval */}
        <section className="rounded-xl border border-navy-700/80 bg-navy-950/35 p-4 space-y-3">
          <h3 className="text-[12px] font-bold tracking-wide text-cyan-300">{t("backups")}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field
              label={fa ? "بازه پشتیبان‌گیری خودکار (ساعت، ۰ = خاموش)" : "Automatic backup every (hours, 0 = off)"}
              hint={fa ? "زمانی که گاوصندوق باز است به صورت خودکار اجرا می‌شود." : "Runs while the vault is unlocked."}
            >
              <input
                className="input font-mono text-left"
                dir="ltr"
                type="number"
                min={0}
                max={720}
                value={settings.backupIntervalHours}
                onChange={(e) => st().updateSettings({ backupIntervalHours: Math.max(0, Number(e.target.value)) })}
              />
            </Field>
            <Field label={fa ? "تعداد نسخه‌های نگهداری‌شده برای هر دستگاه" : "Versions kept per device"}>
              <input
                className="input font-mono text-left"
                dir="ltr"
                type="number"
                min={1}
                max={1000}
                value={settings.backupKeep}
                onChange={(e) => st().updateSettings({ backupKeep: Math.max(1, Number(e.target.value)) })}
              />
            </Field>
          </div>
        </section>

        {/* Terminal Behavior & Logs */}
        <section className="rounded-xl border border-navy-700/80 bg-navy-950/35 p-4 space-y-3">
          <h3 className="text-[12px] font-bold tracking-wide text-cyan-300">
            {fa ? "عملکرد ترمینال و لاگ‌ها" : "Terminal Behavior & Logs"}
          </h3>

          <Field
            label={fa ? "بازه بررسی آنلاین بودن دستگاه‌ها (ثانیه، ۰ = خاموش)" : "Reachability check interval (seconds, 0 = off)"}
          >
            <input
              className="input font-mono text-left"
              dir="ltr"
              type="number"
              min={0}
              value={settings.probeIntervalSecs}
              onChange={(e) => st().updateSettings({ probeIntervalSecs: Math.max(0, Number(e.target.value)) })}
            />
          </Field>

          <Toggle
            checked={settings.autoCloseOnExit}
            onChange={(v) => st().updateSettings({ autoCloseOnExit: v })}
            label={t("autoCloseToggle")}
            hint={t("autoCloseHelp")}
          />

          <Field
            label={fa ? "پوشه ذخیره گزارش جلسات (Transcript)" : "Transcript folder"}
            hint={
              fa
                ? "پیش‌فرض: پوشه logs در مسیر داده‌های برنامه. کدهای ANSI پاک و رمزها به صورت خودکار مخفی می‌شوند."
                : "Default: <app data>/logs. Transcripts are ANSI-stripped and passwords are redacted."
            }
          >
            <div className="flex gap-2">
              <input
                dir="ltr"
                className="input font-mono text-[12px] text-left"
                value={settings.transcriptDir ?? ""}
                placeholder={fa ? "(مسیر پیش‌فرض)" : "(default)"}
                onChange={(e) => st().updateSettings({ transcriptDir: e.target.value || null })}
              />
              <button
                type="button"
                className="btn shrink-0"
                onClick={async () => {
                  const d = await api.pickDirectory(fa ? "انتخاب پوشه گزارش جلسات" : "Transcript folder");
                  if (d) await st().updateSettings({ transcriptDir: d });
                }}
              >
                <FolderOpen size={13} />
              </button>
            </div>
          </Field>
        </section>

        {/* Change Master Password */}
        <section className="rounded-xl border border-navy-700/80 bg-navy-950/35 p-4 space-y-3">
          <div>
            <h3 className="text-[12px] font-bold tracking-wide text-cyan-300">{t("changeMasterTitle")}</h3>
            <p className="mt-1 text-[11.5px] text-slate-400 leading-relaxed">{t("changeMasterHelp")}</p>
          </div>
          <div className="space-y-2.5">
            <input
              dir="ltr"
              className="input text-left"
              type="password"
              placeholder={t("currentMasterPh")}
              value={oldPw}
              onChange={(e) => setOldPw(e.target.value)}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                dir="ltr"
                className="input text-left"
                type="password"
                placeholder={t("newMasterPh")}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
              />
              <input
                dir="ltr"
                className="input text-left"
                type="password"
                placeholder={t("newMasterRepeatPh")}
                value={newPw2}
                onChange={(e) => setNewPw2(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              {msg && (
                <span className={`text-[12px] ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>
                  {msg.text}
                </span>
              )}
            </div>
            <button type="button" className="btn-primary text-xs shrink-0" disabled={busy || !oldPw || !newPw} onClick={changePw}>
              {busy ? t("deriving") : t("changeMasterBtn")}
            </button>
          </div>
        </section>

        {/* Software Updates (GitHub Auto & Manual Self-Updater) */}
        <section className="rounded-xl border border-navy-700/80 bg-navy-950/35 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[12px] font-bold tracking-wide text-cyan-300">
                {fa ? "به‌روزرسانی برنامه (GitHub)" : "Software Updates (GitHub)"}
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {fa
                  ? `نسخه فعلی نصب‌شده: v${APP_VERSION}`
                  : `Installed version: v${APP_VERSION}`}
              </p>
            </div>
            <button
              type="button"
              className="btn py-1.5 px-3 text-xs"
              disabled={checkingUpdate || installingUpdate}
              onClick={handleCheckUpdate}
            >
              <RefreshCw size={13} className={checkingUpdate ? "animate-spin" : ""} />
              <span>
                {checkingUpdate
                  ? fa ? "در حال بررسی..." : "Checking..."
                  : fa ? "بررسی به‌روزرسانی" : "Check for Updates"}
              </span>
            </button>
          </div>

          <Toggle
            checked={settings.autoUpdateEnabled !== false}
            onChange={(v) => st().updateSettings({ autoUpdateEnabled: v })}
            label={fa ? "بررسی خودکار به‌روزرسانی هنگام شروع برنامه" : "Automatically check for updates on startup"}
            hint={
              fa
                ? "در صورت انتشار نسخه جدید در گیت‌هاب، اعلان دانلود و نصب خودکار نمایش داده می‌شود."
                : "Notifies you when a newer GitHub release is published and allows one-click replacement."
            }
          />

          {updateErr && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {updateErr}
            </div>
          )}

          {updateInfo && !updateInfo.available && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              <Check size={14} className="shrink-0" />
              <span>
                {updateInfo.currentVersion === updateInfo.latestVersion
                  ? fa
                    ? `شما از آخرین نسخه منتشرشده (v${updateInfo.currentVersion}) استفاده می‌کنید.`
                    : `You are already using the latest release (v${updateInfo.currentVersion}).`
                  : fa
                    ? `نسخه فعلی شما (v${updateInfo.currentVersion}) جدیدتر از آخرین نسخه منتشرشده در گیت‌هاب (v${updateInfo.latestVersion}) است.`
                    : `Your installed version (v${updateInfo.currentVersion}) is newer than the latest GitHub release (v${updateInfo.latestVersion}).`}
              </span>
            </div>
          )}

          {updateInfo && updateInfo.available && (
            <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/25 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-100">
                    {fa ? `نسخه جدید v${updateInfo.latestVersion} موجود است!` : `New version v${updateInfo.latestVersion} is available!`}
                  </div>
                  {updateInfo.assetName && (
                    <div className="mt-0.5 text-[11px] font-mono text-slate-400" dir="ltr">
                      {updateInfo.assetName}
                      {updateInfo.assetSize > 0
                        ? ` (${(updateInfo.assetSize / (1024 * 1024)).toFixed(1)} MB)`
                        : ""}
                    </div>
                  )}
                </div>
                <a
                  href={updateInfo.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn py-1 px-2 text-[11px]"
                >
                  <ExternalLink size={12} />
                  <span>{fa ? "تغییرات نسخه" : "Release Notes"}</span>
                </a>
              </div>

              {installingUpdate && updateProgress && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span className="truncate">{updateProgress.message}</span>
                    <span className="font-mono text-cyan-300 shrink-0" dir="ltr">
                      {updateProgress.percent}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-navy-800">
                    <div
                      className="h-full rounded-full bg-cyan-400 transition-all duration-200"
                      style={{ width: `${Math.max(4, updateProgress.percent)}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {updateInfo.assetUrl && updateInfo.assetName ? (
                  <button
                    type="button"
                    className="btn-primary text-xs py-1.5 px-3"
                    disabled={installingUpdate}
                    onClick={handleInstallUpdate}
                  >
                    {installingUpdate ? (
                      <>
                        <RefreshCw size={13} className="animate-spin" />
                        <span>{fa ? "در حال دانلود و نصب..." : "Downloading & Installing..."}</span>
                      </>
                    ) : (
                      <>
                        <ArrowDownToLine size={13} />
                        <span>{fa ? "دانلود و نصب خودکار (جایگزینی نسخه فعلی)" : "Download & Install (Replace Current)"}</span>
                      </>
                    )}
                  </button>
                ) : (
                  <span className="text-[11px] text-amber-300">
                    {fa
                      ? "فایل نصبی این نسخه هنوز در گیت‌هاب آماده نشده است (ممکن است در حال بیلد باشد)."
                      : "Installer asset is not yet attached to this GitHub release (build may still be running)."}
                  </span>
                )}
              </div>
            </div>
          )}
        </section>

        {/* About & Version */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-navy-700/80 bg-navy-950/60 p-3 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-200">NexTerm</span>
            <span
              dir="ltr"
              className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300 border border-cyan-500/25"
            >
              v{APP_VERSION}
            </span>
            <span className="text-[11px] text-slate-400">
              {fa ? "· طراح: علی بزرگی (MIT License)" : "· Designed by Ali Bozorgi (MIT License)"}
            </span>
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
