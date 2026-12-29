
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
    "https://convene-obscure-hazily.ngrok-free.dev",
    process.env.CLIENT_URL
].filter(Boolean);

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());
app.get("/", (req, res) => {
    res.status(200).json({
        message: "SyncBoard server is running"
    });
});
const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        methods: ["GET", "POST"]
    }
});

const rooms = new Map();

function getBoardState(room) {
    return {
        boards: room.boards,
        activeBoardId: room.activeBoardId
    };
}

function isParticipant(room, socketId) {
    return room && room.participants.has(socketId);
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
                strokes: [],
                texts: [],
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

        const peers = Array.from(room.participants.entries())
            .map(([peerId, peerName]) => ({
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

    // CREATE DISCUSSION
    socket.on("create-board", ({ meetingId } = {}) => {
        const room = rooms.get(meetingId);

        if (!isParticipant(room, socket.id)) return;

        const board = {
            id: randomUUID(),
            title: `Discussion ${room.boards.length + 1}`,
            strokes: [],
            texts: [],
            messages: []
        };

        room.boards.push(board);
        room.activeBoardId = board.id;

        io.to(meetingId).emit("board-state", getBoardState(room));

        console.log(
            room.participants.get(socket.id),
            "created",
            board.title
        );
    });

    // SWITCH SHARED DISCUSSION
    socket.on("switch-board", ({ meetingId, boardId } = {}) => {
        const room = rooms.get(meetingId);

        if (!isParticipant(room, socket.id)) return;

        const board = room.boards.find(item => item.id === boardId);

        if (!board) return;

        room.activeBoardId = boardId;

        io.to(meetingId).emit("board-state", getBoardState(room));

        console.log(
            room.participants.get(socket.id),
            "switched to",
            board.title
        );
    });

    // ADD A DRAWING OR TEXT OBJECT
    socket.on("add-canvas-object", ({ meetingId, boardId, object } = {}) => {
        const room = rooms.get(meetingId);

        if (!isParticipant(room, socket.id) || !object?.id) return;

        const board = room.boards.find(item => item.id === boardId);

        if (!board || boardId !== room.activeBoardId) return;

        if (object.type === "stroke") {
            if (
                !Array.isArray(object.points) ||
                object.points.length < 2
            ) return;

            board.strokes.push({
                id: object.id,
                type: "stroke",
                points: object.points,
                color: object.color,
                width: object.width,
                username: room.participants.get(socket.id)
            });
        } else if (object.type === "text") {
            if (
                typeof object.text !== "string" ||
                !object.text.trim()
            ) return;

            board.texts.push({
                id: object.id,
                type: "text",
                x: object.x,
                y: object.y,
                text: object.text.trim(),
                color: object.color,
                fontSize: object.fontSize,
                username: room.participants.get(socket.id)
            });
        } else {
            return;
        }

        const savedObject = object.type === "stroke"
            ? board.strokes[board.strokes.length - 1]
            : board.texts[board.texts.length - 1];

        io.to(meetingId).emit("canvas-object-added", {
            boardId,
            object: savedObject
        });
    });

    // ERASE A DRAWING OR TEXT OBJECT
    socket.on("delete-canvas-object", ({ meetingId, boardId, objectId } = {}) => {
        const room = rooms.get(meetingId);

        if (!isParticipant(room, socket.id)) return;
        if (boardId !== room.activeBoardId) return;

        const board = room.boards.find(item => item.id === boardId);

        if (!board) return;

        board.strokes = board.strokes.filter(
            item => item.id !== objectId
        );

        board.texts = board.texts.filter(
            item => item.id !== objectId
        );

        io.to(meetingId).emit("canvas-object-deleted", {
            boardId,
            objectId
        });
    });

    // CLEAR ACTIVE DISCUSSION
    socket.on("clear-canvas", ({ meetingId, boardId } = {}) => {
        const room = rooms.get(meetingId);

        if (!isParticipant(room, socket.id)) return;
        if (boardId !== room.activeBoardId) return;

        const board = room.boards.find(item => item.id === boardId);

        if (!board) return;

        board.strokes = [];
        board.texts = [];

        io.to(meetingId).emit("canvas-cleared", { boardId });

        console.log(
            room.participants.get(socket.id),
            "cleared",
            board.title
        );
    });

    // LEGACY MESSAGE EVENT
    socket.on("send-message", ({ meetingId, message } = {}) => {
        const room = rooms.get(meetingId);

        if (
            !isParticipant(room, socket.id) ||
            typeof message !== "string" ||
            !message.trim()
        ) return;

        const board = room.boards.find(
            item => item.id === room.activeBoardId
        );

        if (!board) return;

        const newMessage = {
            id: randomUUID(),
            username: room.participants.get(socket.id),
            message: message.trim(),
            time: new Date().toLocaleTimeString()
        };

        board.messages.push(newMessage);

        io.to(meetingId).emit("chat-message", newMessage);
    });

    // WEBRTC SIGNALING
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

    // REMOVE PARTICIPANT
    const removeParticipant = () => {
        for (const [meetingId, room] of rooms) {
            if (!room.participants.has(socket.id)) continue;

            const username = room.participants.get(socket.id);

            room.participants.delete(socket.id);
            socket.leave(meetingId);

            io.to(meetingId).emit("user-left", {
                username,
                participants: Array.from(room.participants.values())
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
