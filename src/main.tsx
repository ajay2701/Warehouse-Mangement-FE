import "@mantine/core/styles.css";

import { MantineProvider } from "@mantine/core";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";

import { auth } from "./api/index.ts";
import { createQueryClient } from "./api/queries.ts";
import { App } from "./App.tsx";
import { AuthProvider } from "./auth/AuthContext.tsx";
import { theme } from "./theme.ts";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

// Check the stored token once, before the first render (not in an effect,
// which StrictMode would run twice).
void auth.start();

const queryClient = createQueryClient();
// When the session ends, forget every cached answer: the next person to log
// in here must not see the previous user's data, even for a moment.
auth.subscribe(() => {
  if (auth.getState().status === "anonymous") queryClient.clear();
});

createRoot(root).render(
  <StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="light">
      <QueryClientProvider client={queryClient}>
        <AuthProvider auth={auth}>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
