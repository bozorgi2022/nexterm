import { Fingerprint, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errorMessage } from "../../lib/ipc";
import { useT } from "../../lib/i18n";
import { useApp } from "../../store/useApp";
import type { KnownHost } from "../../types";
import { Modal } from "../Modal";

export function KnownHostsDialog() {
  const t = useT();
  const st = useApp.getState;
  const [hosts, setHosts] = useState<KnownHost[]>([]);
  const [q, setQ] = useState("");
  const load = () =>
    api
      .knownHostsList()
      .then(setHosts)
      .catch((e) => st().toast("error", errorMessage(e)));
  useEffect(() => {
    void load();
  }, []);

  const remove = async (h: KnownHost) => {
    if (!(await api.confirm(`Forget the trusted key of ${h.host}:${h.port}? You will be asked to verify it again on the next connection.`))) return;
    await api.knownHostsRemove(h.host, h.port);
    await load();
  };
  const shown = hosts.filter((h) => !q || `${h.host} ${h.fingerprint} ${h.algorithm}`.toLowerCase().includes(q.toLowerCase()));
  const date = (s: number) => (s ? new Date(s * 1000).toLocaleString() : "—");

  return (
    <Modal title={t("knownHostsTitle")} icon={<Fingerprint size={16} className="text-cyan-300" />} onClose={() => st().closeDialog("knownHosts")} width="max-w-4xl">
      <p className="mb-3 text-[12px] text-slate-400">
        {t("knownHostsDesc")}
      </p>
      <input className="input mb-3" placeholder={t("filter")} value={q} onChange={(e) => setQ(e.target.value)} />
      <table className="w-full text-[12px]">
        <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="py-1">Host</th>
            <th>{t("algorithm")}</th>
            <th>{t("fingerprint")}</th>
            <th>Trusted</th>
            <th>{t("lastSeen")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {shown.map((h) => (
            <tr key={`${h.host}:${h.port}`} className="border-t border-navy-800">
              <td className="py-1.5 font-mono text-slate-200">
                {h.host}:{h.port}
              </td>
              <td className="text-slate-400">{h.algorithm}</td>
              <td className="max-w-[280px] truncate font-mono text-cyan-200/80" title={h.fingerprint}>
                {h.fingerprint}
              </td>
              <td className="text-slate-500">{date(h.addedAt)}</td>
              <td className="text-slate-500">{date(h.lastSeen)}</td>
              <td className="text-right">
                <button className="icon-btn hover:text-red-300" title="Forget" onClick={() => remove(h)}>
                  <Trash2 size={13} />
                </button>
              </td>
            </tr>
          ))}
          {!shown.length && (
            <tr>
              <td colSpan={6} className="py-8 text-center text-slate-500">
                No trusted keys yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </Modal>
  );
}
