import { createBrowserRouter } from "react-router-dom";
import { Suspense } from "react";
import React from "react";
import { PageLoader } from "@/components/ui/loader";
import { routes } from "./routes";
import { PrivateRouter } from "./PrivateRouter";
import { MainLayout } from "@/layout/main";

// Wrapper component to handle suspense
const SuspenseWrapper = ({ children }: { children: React.ReactNode }) => (
  <Suspense fallback={<PageLoader />}>{children}</Suspense>
);

export const router = createBrowserRouter([
  // Public routes (no layout)
  ...Object.entries(routes)
    .filter(([, { isProtected }]) => !isProtected)
    .map(([path, { component }]) => ({
      path,
      element: <SuspenseWrapper>{React.createElement(component)}</SuspenseWrapper>,
    })),
  // Protected routes (with MainLayout)
  {
    element: (
      <PrivateRouter>
        <MainLayout />
      </PrivateRouter>
    ),
    children: Object.entries(routes)
      .filter(([, { isProtected }]) => isProtected)
      .map(([path, { component }]) => ({
        path,
        element: <SuspenseWrapper>{React.createElement(component)}</SuspenseWrapper>,
      })),
  },
]);
