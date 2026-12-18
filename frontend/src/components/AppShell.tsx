import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { UserButton } from "@clerk/react";
import { Toaster } from "@/components/ui/sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError, apiGet } from "@/lib/api";
import { endSession } from "@/lib/session";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";
import FabricPurchaseDialog from "@/components/dialogs/FabricPurchaseDialog";
import CutLotDialog from "@/components/dialogs/CutLotDialog";
import MoveStockDialog from "@/components/dialogs/MoveLotDialog";
import { BookOpen, Store, Contact, ReceiptText, ArrowLeftRight, FileSpreadsheet, History, IndianRupee, Truck, Users, Layers, LayoutDashboard, Lock, Menu, Plus, Scissors, X } from "lucide-react";

const SHOP_NAV = [
  { to: "/bills", label: "Shop Bills", icon: ReceiptText, testid: "nav-link-bills" },
  { to: "/customers", label: "Customers", icon: Contact, testid: "nav-link-customers" },
  { to: "/ledgers", label: "Debtors & Creditors", icon: BookOpen, testid: "nav-link-ledgers" },
  { to: "/department/shop", label: "Shop Stock", icon: Store, testid: "nav-link-shop-stock" },
];

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard, testid: "nav-link-dashboard" },
  { to: "/lots", label: "Production Lots", icon: Scissors, testid: "nav-link-lots" },
  { to: "/fabrics", label: "Fabric Inventory", icon: Layers, testid: "nav-link-fabrics" },
  { to: "/vendors", label: "Vendors", icon: Truck, testid: "nav-link-vendors" },
  { to: "/team", label: "Team & Codes", icon: Users, testid: "nav-link-team" },
  { to: "/payments", label: "Payments", icon: IndianRupee, testid: "nav-link-payments" },
  { to: "/history", label: "Movement History", icon: History, testid: "nav-link-history" },
  { to: "/reports", label: "Reports & Export", icon: FileSpreadsheet, testid: "nav-link-reports" },
];

const DEPT_NAV = [
  { to: "/department/cutting", label: "Cutting", dot: "bg-indigo-400" },
  { to: "/department/fabrication", label: "Fabrication", dot: "bg-sky-400" },
  { to: "/department/cast", label: "Cast", dot: "bg-purple-400" },
  { to: "/department/pressing", label: "Pressing", dot: "bg-amber-400" },
];

function PrivateScreen() {
  return (
    <div className="min-h-screen grid place-items-center p-6" data-testid="private-app-screen">
      <div className="max-w-md text-center space-y-4">
        <div className="mx-auto size-12 rounded-full bg-rose-50 text-rose-800 grid place-items-center">
          <Lock className="size-5" />
        </div>
        <h1 className="text-2xl font-bold">This workspace is private</h1>
        <p className="text-muted-foreground">
          Only the owner's account can open Shadow Tracker. Sign out and use the owner's email.
        </p>
        <Button data-testid="private-sign-out-button" onClick={() => endSession("/sign-in")}>
          Sign out
        </Button>
      </div>
    </div>
  );
}

const SHOP_PATHS = ["/bills", "/customers", "/ledgers", "/department/shop"];
const isShopPath = (p: string) => SHOP_PATHS.some((x) => p === x || p.startsWith(x + "/"));

export default function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const tab: "shop" | "production" = isShopPath(pathname) ? "shop" : "production";
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => apiGet<Me>("/me"),
    retry: (count, err) => !(err instanceof ApiError && err.status === 403) && count < 2,
  });
  if (me.error instanceof ApiError && me.error.status === 403) return <PrivateScreen />;

  const sidebar = (prefix: string) => (
    <nav className="flex flex-col gap-0.5 p-3 overflow-y-auto">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-800/70 p-1 mb-3" role="tablist">
        {(["shop", "production"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              if (tab !== t) navigate(t === "shop" ? "/bills" : "/");
            }}
            className={cn(
              "rounded-md py-1.5 text-xs font-semibold uppercase tracking-[0.12em] transition-colors duration-150",
              tab === t ? "bg-white text-slate-900" : "text-slate-400 hover:text-white",
            )}
            data-testid={`${prefix}nav-tab-${t}`}
          >
            {t === "shop" ? "Shop" : "Production"}
          </button>
        ))}
      </div>
      {(tab === "shop" ? SHOP_NAV : NAV).map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.to === "/"}
          data-testid={prefix + n.testid}
          onClick={() => setMobileOpen(false)}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors duration-150",
              isActive ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white",
            )
          }
        >
          <n.icon className="size-4" />
          {n.label}
        </NavLink>
      ))}
      {tab === "production" && <div className="px-3 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Departments</div>}
      {(tab === "production" ? DEPT_NAV : []).map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          data-testid={`${prefix}nav-dept-${n.label.toLowerCase()}`}
          onClick={() => setMobileOpen(false)}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors duration-150",
              isActive ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white",
            )
          }
        >
          <span className={cn("size-2 rounded-full ml-1 mr-1", n.dot)} />
          {n.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-60 flex-col bg-[#0F172A] text-slate-100 z-30">
        <div className="h-16 flex items-center gap-3 px-5 border-b border-slate-800">
          <div className="size-8 rounded-md bg-blue-600 grid place-items-center">
            <Scissors className="size-4" />
          </div>
          <span className="font-heading font-extrabold tracking-[0.18em] text-xs" data-testid="brand-mark">
            SHADOW TRACKER
          </span>
        </div>
        {sidebar("")}
        <div className="mt-auto p-4 text-[11px] font-mono text-slate-500">
          Fabric → Cutting → Fabrication → Cast → Pressing → Shop
        </div>
      </aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-slate-950/50" onClick={() => setMobileOpen(false)}>
          <aside className="w-64 h-full bg-[#0F172A] text-slate-100" onClick={(e) => e.stopPropagation()}>
            <div className="h-16 flex items-center justify-between px-5 border-b border-slate-800">
              <span className="font-heading font-extrabold tracking-[0.18em] text-xs">SHADOW TRACKER</span>
              <button data-testid="mobile-nav-close" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            {sidebar("mobile-")}
          </aside>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 h-16 bg-white/80 backdrop-blur-md border-b flex items-center gap-2 px-4 sm:px-6">
          <button
            className="lg:hidden p-2 -ml-2"
            data-testid="mobile-nav-open"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>
          <div className="flex-1" />
          {tab === "shop" ? (
            <NavLink to="/bills/new" className={buttonVariants({ size: "sm" })} data-testid="nav-new-bill-btn">
              <ReceiptText className="size-4" />
              <span className="hidden sm:inline">New Bill</span>
            </NavLink>
          ) : (<>
          <FabricPurchaseDialog
            trigger={
              <Button variant="outline" size="sm" data-testid="nav-new-fabric-btn">
                <Plus className="size-4" />
                <span className="hidden sm:inline">New Batch</span>
              </Button>
            }
          />
          <CutLotDialog
            trigger={
              <Button variant="outline" size="sm" data-testid="nav-cut-lot-btn">
                <Scissors className="size-4" />
                <span className="hidden sm:inline">Send for Cutting</span>
              </Button>
            }
          />
          <MoveStockDialog
            trigger={
              <Button size="sm" data-testid="nav-move-lot-btn">
                <ArrowLeftRight className="size-4" />
                <span className="hidden sm:inline">Move Pieces</span>
              </Button>
            }
          />
          </>)}
          <div className="ml-2" data-testid="user-profile-menu">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs text-muted-foreground" title="Changes from other devices appear within a few seconds" data-testid="live-sync-indicator">
              <span className="relative flex size-2"><span className="absolute inline-flex size-full rounded-full bg-emerald-400 opacity-75 animate-ping" /><span className="relative inline-flex size-2 rounded-full bg-emerald-500" /></span>
              Live
            </span>
            <UserButton />
          </div>
        </header>
        <main className="px-4 sm:px-6 lg:px-10 py-8 max-w-[1400px]">
          <Outlet />
        </main>
      </div>
      <Toaster richColors />
    </div>
  );
}
