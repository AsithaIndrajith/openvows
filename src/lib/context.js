import { createContext, useContext } from "react";

export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export const PlannerCtx = createContext(null);
export const usePlanner = () => useContext(PlannerCtx);
