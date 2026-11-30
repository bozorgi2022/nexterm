import { Fingerprint, KeyRound, Languages, Lock, Minus, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { api, errorCode, errorMessage } from "../../lib/ipc";
import { useT } from "../../lib/i18n";
import { APP_VERSION } from "../../lib/version";
import { verifyTotp } from "../../lib/totp";
import { useApp } from "../../store/useApp";

/** Full-screen gate shown until the encrypted vault is created or unlocked. */
export function VaultGate() {
  const vault = useApp((s) => s.vault);
  const settings = useApp((s) => s.settings);
  const [step, setStep] = useState<"password" | "totp">("password");
  const [pendingUnlock, setPendingUnlock] = useState<"password" | "keychain">("password");
  const [totpCode, setTotpCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const creating = !vault?.exists;
  const t = useT();
  const fa = settings.language !== "en";

  const submitPassword = async () => {
    setErr("");
    if (creating) {
      if (pw.length < 8) return setErr(t("errShort"));
      if (pw !== pw2) return setErr(t("errMismatch"));
    }
    setBusy(true);
    try {
      if (creating) {
        await api.vaultCreate(pw);
        setPw("");
        setPw2("");
        await useApp.getState().refreshVault();
      } else {
        if (settings.twoFactorEnabled && settings.twoFactorSecret) {
          // If 2FA enabled, move to TOTP step
          setPendingUnlock("password");
          setStep("totp");
          setBusy(false);
          return;
        }
        await api.vaultUnlock(pw);
        setPw("");
        setPw2("");
        await useApp.getState().refreshVault();
      }
    } catch (e) {
      setErr(errorCode(e) === "invalid_password" ? t("errWrong") : errorMessage(e));
    } finally {
      if (!settings.twoFactorEnabled || creating) {
        setBusy(false);
      }
    }
  };

  const submitKeychain = async () => {
    setErr("");
    setBusy(true);
    try {
      if (settings.twoFactorEnabled && settings.twoFactorSecret) {
        setPendingUnlock("keychain");
        setStep("totp");
        setBusy(false);
        return;
      }
      await api.vaultUnlockKeychain();
      await useApp.getState().refreshVault();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      if (!settings.twoFactorEnabled) {
        setBusy(false);
      }
    }
  };

  const submitTotp = async () => {
    setErr("");
    if (totpCode.trim().length !== 6) {
      return setErr(t("twoFactorWrong"));
    }
    setBusy(true);
    try {
      const ok = await verifyTotp(totpCode, settings.twoFactorSecret || "");
      if (!ok) {
        setErr(t("twoFactorWrong"));
        return;
      }
      if (pendingUnlock === "keychain") {
        await api.vaultUnlockKeychain();
      } else {
        await api.vaultUnlock(pw);
      }
      setPw("");
      setPw2("");
      setTotpCode("");
      await useApp.getState().refreshVault();
    } catch (e) {
      setErr(errorCode(e) === "invalid_password" ? t("errWrong") : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-navy-950/95 backdrop-blur select-none">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(34,211,238,0.12),transparent_55%)]" />

      {/* Top Titlebar with drag region, logo, language switcher, and window controls */}
      <div className="absolute top-0 left-0 right-0 h-11 flex items-center justify-between px-4 z-50 bg-navy-950/60 border-b border-navy-800/40" data-tauri-drag-region>
        <div className="flex items-center gap-2 pointer-events-none" dir="ltr">
          <span className="h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
          <span className="font-mono text-xs font-bold text-slate-300">NexTerm</span>
          <span className="rounded bg-navy-800 px-1.5 py-0.5 text-[10px] font-mono text-cyan-300">v{APP_VERSION}</span>
        </div>

        <div className="flex items-center gap-1.5" dir="ltr">
          {/* Language toggle on login screen */}
          <button
            type="button"
            onClick={() => void useApp.getState().updateSettings({ language: fa ? "en" : "fa" })}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs text-slate-300 hover:bg-navy-800 hover:text-cyan-300 transition"
            title={fa ? "Switch to English" : "تغییر زبان به فارسی"}
          >
            <Languages size={13} className="text-cyan-400" />
            <span className="font-medium text-[11px]">{fa ? "English" : "فارسی"}</span>
          </button>

          <div className="mx-1 h-3.5 w-px bg-navy-700/80" />

          {/* Window controls */}
          <button
            type="button"
            onClick={() => void api.minimizeWindow()}
            className="flex h-7 w-8 items-center justify-center rounded text-slate-400 hover:bg-navy-800 hover:text-slate-100 transition"
            title="Minimize / کوچک کردن"
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            onClick={() => void api.closeCurrentWindow()}
            className="flex h-7 w-8 items-center justify-center rounded text-slate-400 hover:bg-red-600 hover:text-white transition"
            title="Close / بستن برنامه"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="relative w-full max-w-md rounded-2xl border border-navy-600 bg-navy-900 p-7 shadow-2xl" dir={fa ? "rtl" : "ltr"}>
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-xl bg-cyan-500/10 p-3 text-cyan-300 ring-1 ring-cyan-400/30 shrink-0">
            {creating ? <ShieldCheck size={22} /> : step === "totp" ? <KeyRound size={22} /> : <Lock size={22} />}
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-100">
              {creating ? t("vaultCreate") : step === "totp" ? t("twoFactorTitle") : t("vaultUnlock")}
            </h1>
            <p className="text-[12px] text-slate-400">{t("vaultSub")}</p>
          </div>
        </div>

        {step === "password" ? (
          <>
            <p className={`mb-4 text-[13px] leading-6 text-slate-300 ${fa ? "fa text-right" : "text-left"}`}>
              {creating ? t("vaultCreateDesc") : t("vaultUnlockDesc")}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitPassword();
              }}
              className="space-y-3"
            >
              <input
                className="input py-2 text-left font-mono tracking-wider"
                dir="ltr"
                type="password"
                autoFocus
                placeholder={fa ? "" : "Master password"}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                autoComplete="current-password"
              />
              {creating && (
                <input
                  className="input py-2 text-left font-mono tracking-wider"
                  dir="ltr"
                  type="password"
                  placeholder={fa ? "" : "Repeat master password"}
                  value={pw2}
                  onChange={(e) => setPw2(e.target.value)}
                  autoComplete="new-password"
                />
              )}
              {err && (
                <div
                  className={`rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300 ${fa ? "fa text-right" : "text-left"}`}
                  dir={fa ? "rtl" : "ltr"}
                >
                  {err}
                </div>
              )}
              <button className="btn-primary w-full justify-center py-2 text-[13px]" disabled={busy || !pw}>
                {busy ? t("deriving") : creating ? t("createBtn") : t("unlockBtn")}
              </button>
              {!creating && settings.keychainEnabled && (
                <button type="button" className="btn w-full justify-center py-2" onClick={submitKeychain} disabled={busy}>
                  <Fingerprint size={14} /> {t("keychainBtn")}
                </button>
              )}
            </form>
          </>
        ) : (
          /* TOTP 2FA Verification Step */
          <>
            <p className={`mb-4 text-[13px] leading-6 text-slate-300 ${fa ? "fa text-right" : "text-left"}`}>
              {t("enter6DigitCode")}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitTotp();
              }}
              className="space-y-3"
            >
              <input
                className="input py-2 font-mono text-center text-lg tracking-widest"
                dir="ltr"
                type="text"
                maxLength={6}
                autoFocus
                placeholder="000000"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                autoComplete="one-time-code"
              />
              {err && (
                <div
                  className={`rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300 ${fa ? "fa text-right" : "text-left"}`}
                  dir={fa ? "rtl" : "ltr"}
                >
                  {err}
                </div>
              )}
              <button className="btn-primary w-full justify-center py-2 text-[13px]" disabled={busy || totpCode.length !== 6}>
                {busy ? t("loading") : t("confirm")}
              </button>
              <button
                type="button"
                className="btn w-full justify-center py-2 text-[12px]"
                onClick={() => {
                  setStep("password");
                  setErr("");
                }}
              >
                {t("cancel")}
              </button>
            </form>
          </>
        )}

        {api.isMock && <p className="mt-4 text-center text-[11px] text-amber-300/80">{t("mockNote")}</p>}
      </div>
    </div>
  );
}
