"use client";
import { createContext, useContext, type ReactNode } from "react";
import type { Deployment } from "./contracts";

const Ctx = createContext<Deployment | null>(null);

export function DeploymentProvider({ value, children }: { value: Deployment | null; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Deployed addresses for the active network, or null before launch. */
export const useDeployment = () => useContext(Ctx);

/** Deployed addresses; only call below a page that already checked the deployment exists. */
export function useAddresses(): Deployment {
  const d = useContext(Ctx);
  if (!d) throw new Error("Contracts are not deployed on this network yet.");
  return d;
}
