import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom has no layout and so no ResizeObserver, which the segmented control needs.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(cleanup);
