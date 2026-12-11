/// <reference types="vite/client" />
import "react";

declare module "react" {
  // CSS custom properties in style={{ "--x": … }} (the stylesheets read them).
  interface CSSProperties {
    [custom: `--${string}`]: string | number | undefined;
  }
}
