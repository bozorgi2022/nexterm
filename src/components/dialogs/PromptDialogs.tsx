import { KeyRound, ShieldAlert, ShieldQuestion } from "lucide-react";
import { useState } from "react";
import { useT } from "../../lib/i18n";
import { useApp } from "../../store/useApp";
import type { AuthPrompt, HostKeyPrompt } from "../../types";
import { Modal } from "../Modal";

/** Shows the first pending backend prompt (host key confirmation or auth question). */
export function PromptHost() {
  const prompt = useApp((s) => s.prompts[0]);
  if (!prompt) return null;
  return prompt.kind === "hostkey" ? <HostKeyDialog key={prompt.id} p={prompt} /> : <AuthDialog key={prompt.id} p={prompt} />;
}

function HostKeyDialog({ p }: { p: HostKeyPrompt }) {
  const resolve = useApp((s) => s.resolvePrompt);
  const otherUnknownCount = useApp((s) => s.prompts.filter((pr) => pr.id !== p.id && pr.kind === "hostkey" && pr.check.status === "unknown").length);
  const t = useT();
  const changed = p.check.status === "changed";
  const [confirmText, setConfirmText] = useState("");
  const [applyToAll, setApplyToAll] = useState(false);

  return (
    <Modal
      danger={changed}
      title={changed ? t("hostKeyWarnTitle") : t("hostKeyUnknownTitle")}
      icon={changed ? <ShieldAlert size={18} className="text-red-400" /> : <ShieldQuestion size={18} className="text-amber-300" />}
      onClose={() => resolve(p.id, false)}
      width="max-w-2xl"
      footer={
        <>
          <button className="btn" autoFocus onClick={() => resolve(p.id, false)}>
            {changed ? t("disconnectRecommended") : t("cancel")}
          </button>
          {changed ? (
            <button className="btn-danger" disabled={confirmText !== "replace"} onClick={() => resolve(p.id, true)}>
              {t("replaceKeyConnect")}
            </button>
          ) : (
            <>
              <button className="btn" onClick={() => resolve(p.id, true, ["once"], applyToAll)} title="Connect now without saving the key">
                {t("trustOnce")}
              </button>
              <button className="btn-primary" onClick={() => resolve(p.id, true, [], applyToAll)}>
                {t("trustSave")}
              </button>
            </>
          )}
        </>
      }
    >
      <div className="space-y-3 text-[13px]">
        {changed ? (
          <p className="text-red-200">
            The host key for <b className="font-mono">{p.host}:{p.port}</b> does not match the one stored in your vault. Someone could be intercepting
            the connection (man-in-the-middle), or the device was re-installed / its key regenerated. Only continue if you know why it changed.
          </p>
        ) : (
          <p className="text-slate-300">
            This is the first connection to <b className="font-mono">{p.host}:{p.port}</b>. Compare the fingerprint with the device
            (e.g. <code className="text-cyan-200">show crypto key mypubkey</code> or <code className="text-cyan-200">ssh-keygen -lf</code>) before trusting it.
          </p>
        )}
        <div className="flex gap-3 rounded-md border border-navy-600 bg-navy-950 p-3 font-mono text-[12px]">
          <div className="min-w-0 flex-1">
            <div className="text-slate-500">{changed ? "New key" : "Key"} · {p.algorithm}</div>
            <div className="break-all text-cyan-200">{p.fingerprint}</div>
            {p.check.status === "changed" && (
              <>
                <div className="mt-2 text-slate-500">Previously trusted · {p.check.oldAlgorithm}</div>
                <div className="break-all text-slate-400 line-through decoration-red-400/60">{p.check.oldFingerprint}</div>
              </>
            )}
          </div>
          {p.randomart && (
            <pre className="shrink-0 select-text text-[11px] leading-[1.15] text-slate-300" title="Visual fingerprint — same as ssh-keygen -lv">
              {p.randomart}
            </pre>
          )}
        </div>
        {!changed && (
          <label className="flex cursor-pointer items-center gap-2 rounded border border-navy-700 bg-navy-950/70 p-2.5 text-[12px] text-slate-300 select-none hover:border-navy-600 transition-colors">
            <input
              type="checkbox"
              checked={applyToAll}
              onChange={(e) => setApplyToAll(e.target.checked)}
              className="rounded border-navy-600 bg-navy-900 text-cyan-400 focus:ring-0"
            />
            <span>
              {t("applyToAllHostKeys")}
              {otherUnknownCount > 0 ? ` (${otherUnknownCount})` : ""}
            </span>
          </label>
        )}
        {changed && (
          <label className="block text-[12px] text-slate-400">
            Type <b className="text-red-300">replace</b> to confirm you want to overwrite the stored key:
            <input className="input mt-1" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
          </label>
        )}
      </div>
    </Modal>
  );
}

function AuthDialog({ p }: { p: AuthPrompt }) {
  const resolve = useApp((s) => s.resolvePrompt);
  const t = useT();
  const [values, setValues] = useState<string[]>(p.prompts.map(() => ""));
  const submit = () => {
    void resolve(p.id, true, values);
    setValues(values.map(() => ""));
  };
  return (
    <Modal
      title={`${t("authTitle")} — ${p.title}`}
      icon={<KeyRound size={16} className="text-cyan-300" />}
      onClose={() => resolve(p.id, false)}
      width="max-w-md"
      footer={
        <>
          <button className="btn" onClick={() => resolve(p.id, false)}>
            {t("cancel")}
          </button>
          <button className="btn-primary" onClick={submit}>
            {t("continueBtn")}
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-3"
      >
        {p.instructions && <p className="whitespace-pre-wrap text-[12px] text-slate-400">{p.instructions}</p>}
        {p.prompts.map((q, i) => (
          <label key={i} className="block">
            <span className="label normal-case">{q.prompt}</span>
            <input
              className="input"
              autoFocus={i === 0}
              type={q.echo ? "text" : "password"}
              value={values[i]}
              autoComplete="off"
              onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
            />
          </label>
        ))}
        <button type="submit" className="hidden" />
        <p className="text-[11px] text-slate-500">{t("authNotSavedNote")}</p>
      </form>
    </Modal>
  );
}
