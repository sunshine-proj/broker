import { useInstruments, useMe } from "@shared/api/queries";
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
import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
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

function Navigation() {
  return (
    <nav aria-label="Main">
      <ul className="menu w-full gap-0.5 p-0">
        {SECTIONS.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink
              className={({ isActive }) =>
                `gap-3 ${isActive ? "menu-active font-medium" : "text-muted hover:text-base-content"}`
              }
              end={to === "/"}
              to={to}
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
      <button aria-label="Sign out" className="btn btn-ghost btn-sm btn-square" type="submit">
        <LogOut aria-hidden className="size-4" />
      </button>
    </form>
  );
}

export function Shell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  // Following a link closes the menu on a phone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on navigation
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="drawer lg:drawer-open">
      <input
        aria-hidden
        checked={menuOpen}
        className="drawer-toggle"
        id="menu"
        tabIndex={-1}
        type="checkbox"
        onChange={(event) => setMenuOpen(event.target.checked)}
      />
      <div className="drawer-content min-w-0">
        <a
          className="btn btn-primary btn-sm sr-only z-50 focus:not-sr-only focus:fixed focus:start-2 focus:top-2"
          href="#content"
        >
          Skip to content
        </a>
        <div className="navbar sticky top-0 z-20 min-h-0 gap-3 border-b border-separator bg-base-100 px-4 py-2.5 lg:px-6">
          <button
            aria-expanded={menuOpen}
            aria-label="Open the menu"
            className="btn btn-ghost btn-sm btn-square lg:hidden"
            type="button"
            onClick={() => setMenuOpen(true)}
          >
            <Menu aria-hidden className="size-5" />
          </button>
          <InstrumentSearch />
        </div>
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
      <div className="drawer-side z-30">
        <label aria-label="Close the menu" className="drawer-overlay" htmlFor="menu" />
        <aside
          className="flex min-h-full w-56 flex-col gap-6 border-e border-separator bg-base-100 px-3 py-4"
          onKeyDown={(event) => event.key === "Escape" && setMenuOpen(false)}
        >
          <span className="px-3 text-base font-semibold tracking-tight">Market Data</span>
          <Navigation />
          <div className="mt-auto">
            <SignedIn />
          </div>
        </aside>
      </div>
    </div>
  );
}
