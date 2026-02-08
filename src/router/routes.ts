import { lazy } from "react";
import { Redirect } from "@/pages/Redirect";
// Lazy load pages for code splitting
const NotFound = lazy(() => import("@/pages/NotFound"));
const Index = lazy(() => import("@/pages/Index"));


export const routes: {
  [key: string]: { component: React.FC; isProtected: boolean };
} = {
  "/redirect": {
    component: Redirect,
    isProtected: false,
  },
  "/": {
    component: Index,
    isProtected: true,
  },
  "*": {
    component: NotFound,
    isProtected: false,
  },
};
