import { Check, Copy, FolderOpen, KeyRound, QrCode, Settings, ShieldCheck } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "../../lib/ipc";
import { useT } from "../../lib/i18n";
import { generateTotpSecret, verifyTotp } from "../../lib/totp";
import { APP_VERSION } from "../../lib/version";
import { useApp } from "../../store/useApp";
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              dir="ltr"
              className="input text-left"
              type="password"
              placeholder={t("currentMasterPh")}
              value={oldPw}
              onChange={(e) => setOldPw(e.target.value)}
            />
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
