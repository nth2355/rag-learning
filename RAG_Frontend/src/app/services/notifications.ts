import { toast, type TypeOptions } from "react-toastify";

function show(type: TypeOptions, message: string) {
  if (!message.trim()) return;
  return toast(message, {
    type,
    toastId: `${type}:${message}`,
    autoClose: type === "error" ? 8000 : 4000,
    role: type === "error" ? "alert" : "status",
  });
}

export const notify = {
  success: (message: string) => show("success", message),
  error: (message: string) => show("error", message),
  info: (message: string) => show("info", message),
  warning: (message: string) => show("warning", message),
};
