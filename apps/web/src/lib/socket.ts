import { io, Socket } from "socket.io-client";

let socketInstance: Socket | null = null;

export function getSocket(token?: string): Socket {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

  if (!socketInstance) {
    socketInstance = io(apiUrl, {
      autoConnect: false,
      auth: { token },
      transports: ["websocket", "polling"],
    });
    socketInstance.on("error_message", (e: { code?: string }) => {
      if (e?.code === "ONBOARDING_REQUIRED" && typeof window !== "undefined") window.location.href = "/onboarding";
    });
  } else if (token) {
    socketInstance.auth = { token };
  }

  return socketInstance;
}
