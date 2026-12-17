/// <reference types="vite/client" />

import type { ZoyaDesktopApi } from "@zoya/contracts/ipc";

declare global {
  interface HighlightRegistry {
    set(name: string, highlight: Highlight): this;
    delete(name: string): boolean;
  }

  interface Window {
    zoya: ZoyaDesktopApi;
  }
}
