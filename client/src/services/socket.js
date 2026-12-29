
import { io } from "socket.io-client";

const socket = io({
    autoConnect: false,
    path: "/socket.io",
    transports: ["websocket", "polling"],
});

export default socket;
