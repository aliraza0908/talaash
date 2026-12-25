"use client";

import { useEffect, useState } from "react";

/** Fixed banner while the device is offline; disappears on reconnect. */
export default function OfflineBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-[100] bg-[#7c2d12] px-4 py-2.5 text-center text-sm font-semibold text-white shadow"
    >
      You are offline. Your typed work is saved on this device — reconnect and try again.
    </div>
  );
}
