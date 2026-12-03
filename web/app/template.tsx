import type { ReactNode } from "react";

/** Re-mounts on every navigation, so each page fades and rises in. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-in">{children}</div>;
}
