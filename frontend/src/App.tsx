import { lazy } from "react";
import { RouterProvider } from "react-aria-components";
import { Link, Navigate, Route, Routes, useHref, useNavigate } from "react-router";
import { Empty, Page } from "./components/Page";
import { Shell } from "./components/Shell";

const Overview = lazy(() => import("./pages/Overview"));
const Markets = lazy(() => import("./pages/Markets"));
const InstrumentPage = lazy(() => import("./pages/InstrumentPage"));
const Rates = lazy(() => import("./pages/Rates"));
const Economy = lazy(() => import("./pages/Economy"));
const Compare = lazy(() => import("./pages/Compare"));
const Lists = lazy(() => import("./pages/Lists"));
const PortfolioPage = lazy(() => import("./pages/PortfolioPage"));
const System = lazy(() => import("./pages/System"));

function NotFound() {
  return (
    <Page title="Page not found">
      <Empty title="There is no page at this address">
        <Link className="underline underline-offset-2" to="/">
          Go to the overview
        </Link>
      </Empty>
    </Page>
  );
}

export function App() {
  const navigate = useNavigate();
  return (
    // Lets HeroUI's links and table rows navigate without reloading the page.
    <RouterProvider navigate={navigate} useHref={useHref}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Overview />} />
          <Route element={<Navigate replace to="/markets/stock" />} path="markets" />
          <Route element={<Markets />} path="markets/:type" />
          <Route element={<InstrumentPage />} path="instruments/:id" />
          <Route element={<Rates />} path="rates" />
          <Route element={<Economy />} path="economy" />
          <Route element={<Compare />} path="compare" />
          <Route element={<Lists />} path="lists" />
          <Route element={<PortfolioPage />} path="portfolio" />
          <Route element={<System />} path="system" />
          <Route element={<NotFound />} path="*" />
        </Route>
      </Routes>
    </RouterProvider>
  );
}
