import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { PrivateRouter } from "@/router/PrivateRouter";
import { routes } from "@/router/routes";
import { Suspense } from "react";

const queryClient = new QueryClient();

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            {Object.entries(routes).map(([path, { component: Component, isProtected }]) => {
              if (path === "*") {
                // Catch-all route for 404
                return (
                  <Route
                    key={path}
                    path={path}
                    element={
                      <Suspense fallback={<div>Loading...</div>}>
                        <Component />
                      </Suspense>
                    }
                  />
                );
              }

              if (isProtected) {
                // Protected routes wrapped with PrivateRouter
                return (
                  <Route
                    key={path}
                    path={path}
                    element={
                      <PrivateRouter>
                        <Suspense fallback={<div>Loading...</div>}>
                          <Component />
                        </Suspense>
                      </PrivateRouter>
                    }
                  />
                );
              }

              // Public routes
              return (
                <Route
                  key={path}
                  path={path}
                  element={
                    <Suspense fallback={<div>Loading...</div>}>
                      <Component />
                    </Suspense>
                  }
                />
              );
            })}
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
