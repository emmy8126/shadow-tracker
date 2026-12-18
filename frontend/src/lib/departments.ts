import { ApiError } from "@/lib/api";
import type { Department } from "@/lib/types";

export const DEPARTMENTS: Department[] = ["cutting", "fabrication", "cast", "pressing", "shop"];

export const DEPT_LABEL: Record<string, string> = {
  factory: "Factory",
  cutting: "Cutting",
  fabrication: "Fabrication",
  cast: "Cast",
  pressing: "Pressing",
  shop: "Shop",
  sold: "Sold",
};

export const DEPT_STYLE: Record<string, string> = {
  factory: "bg-slate-100 text-slate-700",
  cutting: "bg-indigo-100 text-indigo-800",
  fabrication: "bg-sky-100 text-sky-800",
  cast: "bg-purple-100 text-purple-800",
  pressing: "bg-amber-100 text-amber-900",
  shop: "bg-green-100 text-green-800",
  sold: "bg-emerald-700 text-white",
};

export const DEPT_BAR: Record<string, string> = {
  cutting: "bg-indigo-500",
  fabrication: "bg-sky-500",
  cast: "bg-purple-500",
  pressing: "bg-amber-500",
  shop: "bg-green-600",
};

export function nextDept(d: Department): Department | null {
  const i = DEPARTMENTS.indexOf(d);
  return i >= 0 && i < DEPARTMENTS.length - 1 ? DEPARTMENTS[i + 1] : null;
}

export function fmt(n: number): string {
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

export function money(n: number): string {
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const d = (e.body as { detail?: unknown } | null)?.detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d) && d[0] && typeof d[0] === "object" && "msg" in d[0]) return String(d[0].msg);
  }
  return "Something went wrong. Please try again.";
}
