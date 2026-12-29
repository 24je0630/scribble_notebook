
const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
const { randomUUID } = require("crypto");
require("dotenv").config();

const app = express();

const allowedOrigins = [
    "http://localhost:5173",
    "http://localhost:5174",
    "https://convene-obscure-hazily.ngrok-free.dev"
];

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"]
    }
});

// Meeting rooms and their discussions.
const rooms = new Map();

function getBoardState(room) {
    const activeBoard = room.boards.find(
        board => board.id === room.activeBoardId
    );

    return {
        boards: room.boards,
        activeBoardId: room.activeBoardId,
        messages: activeBoard ? activeBoard.messages : []
    };
}

io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    // JOIN MEETING
    socket.on("join-meeting", ({ meetingId, username } = {}) => {
        if (!meetingId?.trim() || !username?.trim()) {
            socket.emit("join-error", "Invalid meeting details");
            return;
        }

        const id = meetingId.trim();
        const name = username.trim();

        let room = rooms.get(id);

        if (!room) {
            const firstBoard = {
                id: randomUUID(),
                title: "Discussion 1",
                messages: []
            };

            room = {
                participants: new Map(),
                boards: [firstBoard],
                activeBoardId: firstBoard.id
            };

            rooms.set(id, room);
        }

        if (room.participants.size >= 2) {
            socket.emit("join-error", "Meeting is full");
            return;
        }

        const peers = Array.from(
            room.participants.entries()
        ).map(([peerId, peerName]) => ({
            id: peerId,
            username: peerName
        }));

        room.participants.set(socket.id, name);
        socket.join(id);

        socket.emit("joined-meeting", {
            participants: Array.from(room.participants.values()),
            ...getBoardState(room),
            peers
        });

        socket.to(id).emit("user-joined", {
            participants: Array.from(room.participants.values()),
            peer: {
                id: socket.id,
                username: name
            }
        });

        console.log(name, "joined", id);
    });

    // CREATE A NEW DISCUSSION.
    socket.on("create-board", ({ meetingId } = {}) => {
        const room = rooms.get(meetingId);

        if (!room || !room.participants.has(socket.id)) {
            return;
        }

        const board = {
            id: randomUUID(),
            title: `Discussion ${room.boards.length + 1}`,
            messages: []
        };

        room.boards.push(board);
        room.activeBoardId = board.id;

        // Every participant switches to the new discussion.
        io.to(meetingId).emit("board-state", getBoardState(room));

        console.log(
            room.participants.get(socket.id),
            "created",
            board.title
        );
    });

    // SWITCH THE SHARED ACTIVE DISCUSSION.
    socket.on("switch-board", ({ meetingId, boardId } = {}) => {
        const room = rooms.get(meetingId);

        if (!room || !room.participants.has(socket.id)) {
            return;
        }

        const board = room.boards.find(
            item => item.id === boardId
        );

        if (!board) return;

        room.activeBoardId = boardId;

        // Everyone switches to the selected discussion.
        io.to(meetingId).emit("board-state", getBoardState(room));

        console.log(
            room.participants.get(socket.id),
            "switched to",
            board.title
        );
    });

    // SEND MESSAGE TO THE ACTIVE DISCUSSION.
    socket.on("send-message", ({ meetingId, message } = {}) => {
        const room = rooms.get(meetingId);

        if (
            !room ||
            !room.participants.has(socket.id) ||
            typeof message !== "string" ||
            !message.trim()
        ) {
            return;
        }

        const board = room.boards.find(
            item => item.id === room.activeBoardId
        );

        if (!board) return;

        const newMessage = {
            id: `${Date.now()}-${socket.id}`,
            boardId: board.id,
            username: room.participants.get(socket.id),
            message: message.trim(),
            time: new Date().toLocaleTimeString()
        };

        board.messages.push(newMessage);

        io.to(meetingId).emit("chat-message", newMessage);
    });

    // WEBRTC SIGNALING.
    const relaySignal = (eventName) => {
        socket.on(eventName, ({ targetId, data } = {}) => {
            if (!targetId || !data) return;

            for (const room of rooms.values()) {
                if (
                    room.participants.has(socket.id) &&
                    room.participants.has(targetId)
                ) {
                    io.to(targetId).emit(eventName, {
                        from: socket.id,
                        data
                    });

                    return;
                }
            }
        });
    };

    relaySignal("webrtc-offer");
    relaySignal("webrtc-answer");
    relaySignal("webrtc-ice-candidate");

    // REMOVE PARTICIPANT.
    const removeParticipant = () => {
        for (const [meetingId, room] of rooms) {
            if (!room.participants.has(socket.id)) continue;

            const username = room.participants.get(socket.id);

            room.participants.delete(socket.id);
            socket.leave(meetingId);

            const participants = Array.from(
                room.participants.values()
            );

            io.to(meetingId).emit("user-left", {
                username,
                participants
            });

            if (room.participants.size === 0) {
                rooms.delete(meetingId);
            }

            console.log(username, "left", meetingId);
            return;
        }
    };

    socket.on("leave-meeting", removeParticipant);

    socket.on("disconnect", () => {
        removeParticipant();
        console.log("User disconnected:", socket.id);
    });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
