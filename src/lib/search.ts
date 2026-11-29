import { DEVICE_LABELS, OS_LABELS, type DeviceType, type Session } from "../types";

export type Category = "all" | "linux" | "core" | "distribution" | "access" | "industrial" | "router";
export type StatusFilter = "all" | "online" | "offline";

export const CATEGORIES: { id: Category; label: string; types: DeviceType[] }[] = [
  { id: "all", label: "All", types: [] },
  { id: "linux", label: "Linux Server", types: ["linux_server"] },
  { id: "core", label: "Core", types: ["core"] },
  { id: "distribution", label: "Distribution", types: ["distribution"] },
  { id: "access", label: "Access", types: ["access"] },
  { id: "industrial", label: "Industrial", types: ["industrial"] },
  { id: "router", label: "Router / Firewall", types: ["router_firewall", "mikrotik"] },
];

/** Text shown for a session: `DisplayName` or `IP (description / unit / floor / role)`. */
export function sessionLabel(s: Session): string {
  const name = s.name?.trim();
  if (name && name !== s.host) {
    return name;
  }
  const meta = [s.description, s.unit, s.floor, s.role].map((x) => x?.trim()).filter(Boolean);
  return meta.length ? `${name || s.host} (${meta.join(" / ")})` : (name || s.host);
}

/** Whitespace-separated terms must all match (AND) somewhere in the session's searchable fields. */
export function matchesQuery(s: Session, query: string, folderPath: string[]): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const hay = [
    s.host,
    s.name,
    s.description,
    s.unit,
    s.floor,
    s.role,
    s.username,
    ...s.tags,
    ...folderPath,
    DEVICE_LABELS[s.deviceType],
    OS_LABELS[s.osProfile],
    s.protocol,
  ]
    .join("\u0001")
    .toLowerCase();
  return terms.every((t) => hay.includes(t));
}

export function matchesCategory(s: Session, c: Category): boolean {
  if (c === "all") return true;
  return CATEGORIES.find((x) => x.id === c)!.types.includes(s.deviceType);
}

export function matchesStatus(s: Session, f: StatusFilter, online: Record<string, boolean | undefined>): boolean {
  if (f === "all") return true;
  const v = online[s.id];
  return f === "online" ? v === true : v === false;
}
