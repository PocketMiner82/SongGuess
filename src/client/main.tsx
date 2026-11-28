import { CookiesProvider } from "react-cookie";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { AdminPage as AdminApp } from "./AdminPage";
import { ToastDisplay } from "./components/ToastDisplay";
import { MainPage } from "./MainPage";
import { RoomPage } from "./RoomPage";
import { TransferPlaylistPage as TransferApp } from "./TransferPlaylistPage";
import "./global.css";


createRoot(document.getElementById("root")!).render(
  <CookiesProvider
    defaultSetOptions={{
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    }}
  >
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<MainPage />} />
        <Route path="/room" element={<RoomPage />} />
        <Route path="/admin" element={<AdminApp />} />
        <Route path="/transferPlaylist" element={<TransferApp />} />
      </Routes>
    </BrowserRouter>

    <ToastDisplay />
  </CookiesProvider>,
);
