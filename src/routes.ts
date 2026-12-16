const landingRoot = import.meta.env.VITE_LANDING_ROOT === "true";
export const consolePath = landingRoot ? "/console" : "/";
export const homePath = landingRoot ? "/" : "/about.html";
export const plannerOnly = import.meta.env.VITE_PLANNER_ONLY === "true";
