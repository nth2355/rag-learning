import { Suspense } from "react";
import { RouterProvider } from "react-router";
import { router } from "./routes";
import { AppContextProvider } from "./context/AppContext";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import "../styles/notifications.css";

export default function App() {
  return (
    <AppContextProvider>
      <ToastContainer position="top-right" autoClose={4000} limit={3}
        closeOnClick={false} pauseOnHover pauseOnFocusLoss theme="light"
        ariaLabel="Thông báo" />
      <Suspense fallback={<p role="status">Loading...</p>}>
        <RouterProvider router={router} />
      </Suspense>
    </AppContextProvider>
  );
}
