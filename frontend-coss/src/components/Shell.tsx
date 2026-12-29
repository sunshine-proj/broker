import { useInstruments, useMe } from "@shared/api/queries";
import {
  Activity,
  ChartLine,
  Globe,
  Landmark,
  LayoutDashboard,
  List,
  LogOut,
  Scale,
  Wallet,
} from "lucide-react";
import { Suspense } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { InstrumentPicker } from "./InstrumentPicker";
import { Loaded } from "./Page";

const SECTIONS = [
  {
    label: "Dashboards",
    pages: [
      { to: "/", label: "Overview", icon: LayoutDashboard },
      { to: "/markets", label: "Markets", icon: ChartLine },
      { to: "/rates", label: "Rates", icon: Landmark },
      { to: "/economy", label: "Economy", icon: Globe },
    ],
  },
  {
    label: "Analysis",
    pages: [
      { to: "/compare", label: "Compare", icon: Scale },
      { to: "/lists", label: "Lists", icon: List },
      { to: "/portfolio", label: "Portfolio", icon: Wallet },
    ],
  },
  { label: "Platform", pages: [{ to: "/system", label: "System", icon: Activity }] },
];

function Navigation() {
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarContent>
      <nav aria-label="Main">
        {SECTIONS.map((section) => (
          <SidebarGroup key={section.label}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.pages.map(({ to, label, icon: Icon }) => {
                  const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
                  return (
                    <SidebarMenuItem key={to}>
                      <SidebarMenuButton
                        isActive={active}
                        render={<Link aria-current={active ? "page" : undefined} to={to} />}
                        tooltip={label}
                        // On a phone the menu lies over the page it leads to.
                        onClick={() => setOpenMobile(false)}
                      >
                        <Icon aria-hidden />
                        <span>{label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </nav>
    </SidebarContent>
  );
}

function SignedIn() {
  const me = useMe();
  return (
    // A plain form: the backend ends the session and answers with the login page.
    <form
      action="/auth/logout"
      className="flex items-center justify-between gap-2 text-sm group-data-[collapsible=icon]:justify-center"
      method="post"
    >
      <input name="next" type="hidden" value={import.meta.env.BASE_URL} />
      <span className="truncate ps-2 group-data-[collapsible=icon]:hidden">
        {me.data?.username}
      </span>
      <Button aria-label="Sign out" size="icon" type="submit" variant="ghost">
        <LogOut aria-hidden />
      </Button>
    </form>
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

/** The sidebar's own cookie, so it stays as it was left. */
const wasOpen = () => !document.cookie.includes("sidebar_state=false");

export function Shell() {
  const { pathname } = useLocation();
  return (
    <SidebarProvider defaultOpen={wasOpen()} style={{ "--sidebar-width": "14rem" } as object}>
      <a
        className="sr-only z-50 rounded-lg bg-primary px-3 py-1.5 text-sm text-primary-foreground focus:not-sr-only focus:fixed focus:start-2 focus:top-2"
        href="#content"
      >
        Skip to content
      </a>
      <Sidebar collapsible="icon">
        <SidebarHeader className="h-13 justify-center border-b px-4 group-data-[collapsible=icon]:px-2">
          <span className="truncate font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
            Market Data
          </span>
        </SidebarHeader>
        <Navigation />
        <SidebarFooter className="border-t">
          <SignedIn />
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0">
        <div className="sticky top-0 z-20 flex h-13 items-center gap-3 border-b bg-background px-4 lg:px-6">
          <SidebarTrigger className="shrink-0" />
          <InstrumentSearch />
        </div>
        <div className="mx-auto w-full max-w-[100rem] px-4 py-6 lg:px-6" id="content">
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
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
