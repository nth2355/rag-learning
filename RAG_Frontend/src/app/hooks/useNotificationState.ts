import { useCallback, useState } from "react";
import { notify } from "../services/notifications";

// Retain error state for loading/failure branches while displaying feedback once.
export function useNotificationState<T extends string | null>(initial: T, type: "error" | "success" = "error") {
  const [message, setMessage] = useState<T>(initial);
  const update = useCallback((value: T) => {
    setMessage(value);
    if (value) notify[type](value);
  }, [type]);
  return [message, update] as const;
}
