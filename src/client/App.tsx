import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router";


const MainPage = lazy(() => import("./MainPage"));
const RoomPage = lazy(() => import("./RoomPage"));
const AdminApp = lazy(() => import("./AdminPage"));
const TransferApp = lazy(() => import("./TransferPlaylistPage"));

export function App() {
  return (
    <Suspense fallback={<div className="p-4">Loading...</div>}>
      <Routes>
        <Route path="/" element={<MainPage />} />
        <Route path="/room" element={<RoomPage />} />
        <Route path="/admin" element={<AdminApp />} />
        <Route path="/transferPlaylist" element={<TransferApp />} />
      </Routes>
    </Suspense>
  );
}
