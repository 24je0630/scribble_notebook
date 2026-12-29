import { io } from "socket.io-client";

const socket = io(import.meta.env.VITE_SERVER_URL || "/", {
    autoConnect: false,
    path: "/socket.io",
    transports: ["websocket", "polling"],
});

export default socket;