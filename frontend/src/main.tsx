import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import "@fontsource/newsreader/500.css";
import "@fontsource/newsreader/600.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@fontsource/reenie-beanie";
import "./styles/tokens.css";
import { UiProvider } from "./context/UiContext";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <UiProvider>
      <App />
      <Toaster position="bottom-right" />
    </UiProvider>
  </StrictMode>
);
