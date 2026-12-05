import { CookiesProvider } from "react-cookie";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { ToastDisplay } from "./components/ToastDisplay";
import "./global.css";


createRoot(document.getElementById("root")!).render(
  <CookiesProvider defaultSetOptions={{ path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" }}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
    <ToastDisplay />
  </CookiesProvider>,
);
