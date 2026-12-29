import { Button, Drawer } from "@heroui/react";
import {
  Activity,
  ChartLine,
  Globe,
  Landmark,
  LayoutDashboard,
  List,
  LogOut,
  Menu,
  Scale,
  Wallet,
} from "lucide-react";
import { Suspense, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useInstruments, useMe } from "../api/queries";
import { InstrumentPicker } from "./InstrumentPicker";
import { Loaded } from "./Page";

const SECTIONS = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/markets", label: "Markets", icon: ChartLine },
  { to: "/rates", label: "Rates", icon: Landmark },
  { to: "/economy", label: "Economy", icon: Globe },
  { to: "/compare", label: "Compare", icon: Scale },
  { to: "/lists", label: "Lists", icon: List },
  { to: "/portfolio", label: "Portfolio", icon: Wallet },
  { to: "/system", label: "System", icon: Activity },
];

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main">
      <ul className="flex flex-col gap-0.5">
        {SECTIONS.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-md px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                  isActive
                    ? "bg-surface-tertiary font-medium text-foreground"
                    : "text-muted hover:bg-surface-secondary hover:text-foreground"
                }`
              }
              end={to === "/"}
              to={to}
              onClick={onNavigate}
            >
              <Icon aria-hidden className="size-4" />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function InstrumentSearch() {
  const instruments = useInstruments();
  const navigate = useNavigate();
  return (
    <InstrumentPicker
      className="w-full max-w-sm"
      instruments={instruments.data ?? []}
      label="Find an instrument"
      onPick={(id) => navigate(`/instruments/${id}`)}
    />
  );
}

function SignedIn() {
  const me = useMe();
  return (
    // A plain form: the backend ends the session and answers with the login page.
    <form
      action="/auth/logout"
      className="flex items-center justify-between gap-2 border-t border-separator pt-3 ps-3 text-sm"
      method="post"
    >
      <input name="next" type="hidden" value={import.meta.env.BASE_URL} />
      <span className="truncate text-muted">{me.data?.username}</span>
      <Button isIconOnly aria-label="Sign out" size="sm" type="submit" variant="ghost">
        <LogOut className="size-4" />
      </Button>
    </form>
  );
}

const Brand = () => (
  <span className="px-3 text-base font-semibold tracking-tight">Market Data</span>
);

export function Shell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[13rem_minmax(0,1fr)]">
      <a
        className="sr-only z-50 rounded-md bg-accent px-3 py-2 text-accent-foreground focus:not-sr-only focus:fixed focus:start-2 focus:top-2"
        href="#content"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-screen flex-col gap-6 border-e border-separator px-3 py-4 lg:flex">
        <Brand />
        <Navigation />
        <div className="mt-auto">
          <SignedIn />
        </div>
      </aside>
      <div className="min-w-0">
        <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-separator bg-background px-4 py-2.5 lg:px-6">
          <Button
            isIconOnly
            aria-label="Open the menu"
            className="lg:hidden"
            size="sm"
            variant="ghost"
            onPress={() => setMenuOpen(true)}
          >
            <Menu className="size-5" />
          </Button>
          <InstrumentSearch />
        </div>
        <Drawer.Backdrop isOpen={menuOpen} onOpenChange={setMenuOpen}>
          <Drawer.Content placement="left">
            <Drawer.Dialog aria-label="Menu" className="flex w-64 flex-col gap-6">
              <Brand />
              <Navigation onNavigate={() => setMenuOpen(false)} />
              <div className="mt-auto">
                <SignedIn />
              </div>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
        <main className="mx-auto max-w-[90rem] px-4 py-6 lg:px-6" id="content">
          <Suspense
            key={pathname}
            fallback={
              <Loaded height={400} query={{ isPending: true, error: null }}>
                {null}
              </Loaded>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
