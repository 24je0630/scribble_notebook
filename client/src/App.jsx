
import { useEffect, useRef, useState } from "react";
import socket from "./services/socket";
import Whiteboard from "./components/whiteboard";
import "./App.css";

const ICE_SERVERS = {
    iceServers: [
        { urls: "stun:stun.l.google.com:19302" }
    ]
};

function App() {
    const [meetingId, setMeetingId] = useState("");
    const [username, setUsername] = useState("");
    const [joined, setJoined] = useState(false);
    const [participants, setParticipants] = useState([]);
    const [error, setError] = useState("");

    const [micOn, setMicOn] = useState(false);
    const [connectingAudio, setConnectingAudio] = useState(false);

    const [boards, setBoards] = useState([]);
    const [activeBoardId, setActiveBoardId] = useState(null);

    const localStreamRef = useRef(null);
    const peerConnectionRef = useRef(null);
    const remoteAudioRef = useRef(null);
    const pendingCandidatesRef = useRef([]);
    const joinedMeetingRef = useRef(false);
    const peerIdRef = useRef(null);

    const activeBoard = boards.find(
        board => board.id === activeBoardId
    );

    // CLOSE WEBRTC CONNECTION
    const closePeerConnection = () => {
        if (peerConnectionRef.current) {
            peerConnectionRef.current.ontrack = null;
            peerConnectionRef.current.onicecandidate = null;
            peerConnectionRef.current.close();
            peerConnectionRef.current = null;
        }

        peerIdRef.current = null;
        pendingCandidatesRef.current = [];

        if (remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = null;
        }
    };

    // CREATE PEER CONNECTION
    const createPeerConnection = (peerId) => {
        if (
            peerConnectionRef.current &&
            peerIdRef.current === peerId
        ) {
            return peerConnectionRef.current;
        }

        closePeerConnection();

        const pc = new RTCPeerConnection(ICE_SERVERS);

        peerConnectionRef.current = pc;
        peerIdRef.current = peerId;

        const localStream = localStreamRef.current;

        if (localStream) {
            localStream.getAudioTracks().forEach(track => {
                pc.addTrack(track, localStream);
            });
        }

        pc.ontrack = (event) => {
            if (remoteAudioRef.current && event.streams[0]) {
                remoteAudioRef.current.srcObject = event.streams[0];

                remoteAudioRef.current.play().catch(err => {
                    console.log("Audio playback needs interaction:", err);
                });
            }
        };

        pc.onicecandidate = (event) => {
            if (event.candidate) {
                socket.emit("webrtc-ice-candidate", {
                    targetId: peerId,
                    data: event.candidate
                });
            }
        };

        pc.onconnectionstatechange = () => {
            console.log("WebRTC connection:", pc.connectionState);

            if (pc.connectionState === "connected") {
                setConnectingAudio(false);
                setError("");
            }

            if (
                pc.connectionState === "failed" ||
                pc.connectionState === "disconnected"
            ) {
                setConnectingAudio(true);
            }
        };

        return pc;
    };

    // START AUDIO CONNECTION
    const startAudioConnection = async (peerId) => {
        try {
            setConnectingAudio(true);

            const pc = createPeerConnection(peerId);

            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);

            socket.emit("webrtc-offer", {
                targetId: peerId,
                data: offer
            });
        } catch (err) {
            console.error("Offer error:", err);
            setError("Could not start audio connection.");
            setConnectingAudio(false);
        }
    };

    // RECEIVE WEBRTC OFFER
    const handleOffer = async ({ from, data }) => {
        try {
            const pc = createPeerConnection(from);

            await pc.setRemoteDescription(
                new RTCSessionDescription(data)
            );

            for (const candidate of pendingCandidatesRef.current) {
                await pc.addIceCandidate(
                    new RTCIceCandidate(candidate)
                );
            }

            pendingCandidatesRef.current = [];

            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);

            socket.emit("webrtc-answer", {
                targetId: from,
                data: answer
            });

            setConnectingAudio(true);
        } catch (err) {
            console.error("Offer handling error:", err);
            setError("Could not receive audio connection.");
        }
    };

    // RECEIVE WEBRTC ANSWER
    const handleAnswer = async ({ from, data }) => {
        try {
            const pc = peerConnectionRef.current;

            if (!pc || peerIdRef.current !== from) return;

            await pc.setRemoteDescription(
                new RTCSessionDescription(data)
            );

            for (const candidate of pendingCandidatesRef.current) {
                await pc.addIceCandidate(
                    new RTCIceCandidate(candidate)
                );
            }

            pendingCandidatesRef.current = [];
        } catch (err) {
            console.error("Answer handling error:", err);
        }
    };

    // RECEIVE ICE CANDIDATE
    const handleIceCandidate = async ({ from, data }) => {
        try {
            const pc = peerConnectionRef.current;

            if (
                !pc ||
                peerIdRef.current !== from ||
                !pc.remoteDescription
            ) {
                pendingCandidatesRef.current.push(data);
                return;
            }

            await pc.addIceCandidate(
                new RTCIceCandidate(data)
            );
        } catch (err) {
            console.error("ICE candidate error:", err);
        }
    };

    // ENABLE MICROPHONE
    const enableMicrophone = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: false
            });

            stream.getAudioTracks().forEach(track => {
                track.enabled = true;
            });

            localStreamRef.current = stream;
            setMicOn(true);

            return stream;
        } catch (err) {
            console.error("Microphone error:", err);
            setMicOn(false);
            setError("Microphone permission denied or unavailable.");
            return null;
        }
    };

    // UPDATE A BOARD OBJECT IN LOCAL STATE
    const updateBoardObject = (boardId, callback) => {
        setBoards(previous =>
            previous.map(board =>
                board.id === boardId
                    ? callback(board)
                    : board
            )
        );
    };

    // SOCKET LISTENERS
    useEffect(() => {
        socket.connect();

        const onConnect = () => {
            console.log("Connected to SyncBoard backend");
        };

        const onJoinedMeeting = async (data) => {
            joinedMeetingRef.current = true;

            setJoined(true);
            setParticipants(data.participants || []);
            setBoards(data.boards || []);
            setActiveBoardId(data.activeBoardId || null);
            setError("");

            const stream = await enableMicrophone();

            if (!joinedMeetingRef.current) {
                stream?.getTracks().forEach(track => track.stop());
                return;
            }

            if (stream && data.peers?.length > 0) {
                await startAudioConnection(data.peers[0].id);
            }
        };

        const onUserJoined = (data) => {
            setParticipants(data.participants || []);
        };

        const onUserLeft = (data) => {
            setParticipants(data.participants || []);

            if (peerIdRef.current) {
                closePeerConnection();
                setConnectingAudio(false);
            }
        };

        const onJoinError = (message) => {
            setError(message);
        };

        const onBoardState = (data) => {
            setBoards(data.boards || []);
            setActiveBoardId(data.activeBoardId || null);
        };

        const onCanvasObjectAdded = ({ boardId, object }) => {
            updateBoardObject(boardId, board => {
                if (object.type === "stroke") {
                    if (board.strokes.some(item => item.id === object.id)) {
                        return board;
                    }

                    return {
                        ...board,
                        strokes: [...board.strokes, object]
                    };
                }

                if (object.type === "text") {
                    if (board.texts.some(item => item.id === object.id)) {
                        return board;
                    }

                    return {
                        ...board,
                        texts: [...board.texts, object]
                    };
                }

                return board;
            });
        };

        const onCanvasObjectDeleted = ({ boardId, objectId }) => {
            updateBoardObject(boardId, board => ({
                ...board,
                strokes: board.strokes.filter(
                    item => item.id !== objectId
                ),
                texts: board.texts.filter(
                    item => item.id !== objectId
                )
            }));
        };

        const onCanvasCleared = ({ boardId }) => {
            updateBoardObject(boardId, board => ({
                ...board,
                strokes: [],
                texts: []
            }));
        };

        socket.on("connect", onConnect);
        socket.on("joined-meeting", onJoinedMeeting);
        socket.on("user-joined", onUserJoined);
        socket.on("user-left", onUserLeft);
        socket.on("join-error", onJoinError);

        socket.on("board-state", onBoardState);
        socket.on("canvas-object-added", onCanvasObjectAdded);
        socket.on("canvas-object-deleted", onCanvasObjectDeleted);
        socket.on("canvas-cleared", onCanvasCleared);

        socket.on("webrtc-offer", handleOffer);
        socket.on("webrtc-answer", handleAnswer);
        socket.on("webrtc-ice-candidate", handleIceCandidate);

        return () => {
            joinedMeetingRef.current = false;

            socket.off("connect", onConnect);
            socket.off("joined-meeting", onJoinedMeeting);
            socket.off("user-joined", onUserJoined);
            socket.off("user-left", onUserLeft);
            socket.off("join-error", onJoinError);

            socket.off("board-state", onBoardState);
            socket.off("canvas-object-added", onCanvasObjectAdded);
            socket.off("canvas-object-deleted", onCanvasObjectDeleted);
            socket.off("canvas-cleared", onCanvasCleared);

            socket.off("webrtc-offer", handleOffer);
            socket.off("webrtc-answer", handleAnswer);
            socket.off("webrtc-ice-candidate", handleIceCandidate);

            closePeerConnection();

            localStreamRef.current?.getTracks().forEach(track => {
                track.stop();
            });

            localStreamRef.current = null;
            socket.disconnect();
        };
    }, []);

    // JOIN MEETING
    const joinMeeting = () => {
        if (!meetingId.trim() || !username.trim()) {
            setError("Enter Meeting ID and Username");
            return;
        }

        if (!socket.connected) {
            setError("Backend is not connected");
            return;
        }

        setError("");

        socket.emit("join-meeting", {
            meetingId: meetingId.trim(),
            username: username.trim()
        });
    };

    // CREATE DISCUSSION
    const createBoard = () => {
        socket.emit("create-board", {
            meetingId: meetingId.trim()
        });
    };

    // SWITCH DISCUSSION
    const switchBoard = (boardId) => {
        if (!boardId || boardId === activeBoardId) return;

        socket.emit("switch-board", {
            meetingId: meetingId.trim(),
            boardId
        });
    };

    // SEND DRAWING OR TEXT OBJECT TO SERVER
    const addCanvasObject = (object) => {
        if (!activeBoardId) return;

        socket.emit("add-canvas-object", {
            meetingId: meetingId.trim(),
            boardId: activeBoardId,
            object
        });
    };

    // DELETE DRAWING OR TEXT OBJECT
    const deleteCanvasObject = (objectId) => {
        if (!activeBoardId) return;

        socket.emit("delete-canvas-object", {
            meetingId: meetingId.trim(),
            boardId: activeBoardId,
            objectId
        });
    };

    // CLEAR SHARED CANVAS
    const clearCanvas = () => {
        if (!activeBoardId) return;

        socket.emit("clear-canvas", {
            meetingId: meetingId.trim(),
            boardId: activeBoardId
        });
    };

    // TOGGLE MICROPHONE
    const toggleMic = () => {
        const stream = localStreamRef.current;

        if (!stream) {
            setError("Microphone is not available.");
            return;
        }

        const nextState = !micOn;

        stream.getAudioTracks().forEach(track => {
            track.enabled = nextState;
        });

        setMicOn(nextState);
    };

    // LEAVE MEETING
    const leaveMeeting = () => {
        if (!window.confirm("Leave this meeting?")) return;

        joinedMeetingRef.current = false;

        socket.emit("leave-meeting");

        closePeerConnection();

        localStreamRef.current?.getTracks().forEach(track => {
            track.stop();
        });

        localStreamRef.current = null;

        setJoined(false);
        setParticipants([]);
        setBoards([]);
        setActiveBoardId(null);
        setMicOn(false);
        setConnectingAudio(false);
        setError("");
    };

    // JOIN SCREEN
    if (!joined) {
        return (
            <div style={{
                minHeight: "100vh",
                textAlign: "center"
            }}>
                <header style={{ padding: "20px" }}>
                    <h1 style={{ fontSize: "40px", margin: 20 }}>
                        SyncBoard
                    </h1>

                    <p>Real-Time Collaborative Whiteboard</p>
                </header>

                <div style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "20px",
                    marginTop: "30px"
                }}>
                    <h2>Join Meeting</h2>

                    <input
                        placeholder="Meeting ID"
                        value={meetingId}
                        onChange={e => setMeetingId(e.target.value)}
                        style={{
                            padding: "16px",
                            width: "300px",
                            fontSize: "18px"
                        }}
                    />

                    <input
                        placeholder="Username"
                        value={username}
                        onChange={e => setUsername(e.target.value)}
                        style={{
                            padding: "16px",
                            width: "300px",
                            fontSize: "18px"
                        }}
                    />

                    <button
                        onClick={joinMeeting}
                        style={{ padding: "15px 35px" }}
                    >
                        Join Meeting
                    </button>

                    {error && (
                        <p style={{ color: "red" }}>{error}</p>
                    )}
                </div>
            </div>
        );
    }

    // MEETING SCREEN
    return (
        <div style={{
            height: "100dvh",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            background: "#f3f4f6"
        }}>
            {/* HEADER */}
            <header style={{
                minHeight: "55px",
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0 18px",
                background: "#fff",
                gap: "12px",
                flexWrap: "wrap"
            }}>
                <strong style={{ fontSize: "23px" }}>
                    SyncBoard
                </strong>

                <div style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    flexWrap: "wrap"
                }}>
                    <span>Meeting: {meetingId}</span>
                    <span>|</span>
                    <span>
                        Participants: {participants.join(", ") || "None"}
                    </span>
                </div>
            </header>

            {/* DISCUSSION CONTROLS */}
            <div style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "10px 12px",
                background: "#fff",
                borderTop: "1px solid #eee",
                borderBottom: "1px solid #ddd",
                flexWrap: "wrap"
            }}>
                <strong>Discussions:</strong>

                <select
                    value={activeBoardId || ""}
                    onChange={e => switchBoard(e.target.value)}
                    style={{
                        padding: "8px 12px",
                        borderRadius: "6px",
                        border: "1px solid #ccc",
                        fontSize: "14px",
                        maxWidth: "180px"
                    }}
                >
                    {boards.map(board => (
                        <option key={board.id} value={board.id}>
                            {board.title}
                        </option>
                    ))}
                </select>

                <button
                    onClick={createBoard}
                    style={{
                        padding: "8px 14px",
                        borderRadius: "6px",
                        border: "none",
                        background: "#2563eb",
                        color: "#fff",
                        cursor: "pointer"
                    }}
                >
                    + New Discussion
                </button>

                <span style={{
                    fontSize: "13px",
                    color: "#666"
                }}>
                    Everyone is viewing: {activeBoard?.title || "Loading..."}
                </span>
            </div>

            {/* WHITEBOARD */}
            <main style={{
                flex: 1,
                minHeight: 0,
                padding: "8px"
            }}>
                {activeBoard && (
                    <Whiteboard
                        key={activeBoard.id}
                        username={username}
                        strokes={activeBoard.strokes || []}
                        texts={activeBoard.texts || []}
                        onAddObject={addCanvasObject}
                        onDeleteObject={deleteCanvasObject}
                        onClearCanvas={clearCanvas}
                    />
                )}
            </main>

            {/* MEETING CONTROLS */}
            <footer style={{
                minHeight: "60px",
                flexShrink: 0,
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: "15px",
                background: "#fff",
                borderTop: "1px solid #ddd",
                flexWrap: "wrap"
            }}>
                <button onClick={toggleMic}>
                    {micOn ? "🎙 Mic On" : "🔇 Mic Off"}
                </button>

                <span style={{
                    fontSize: "13px",
                    color: "#555"
                }}>
                    {connectingAudio
                        ? "Connecting audio..."
                        : participants.length === 2
                            ? "Audio connection ready"
                            : "Waiting for another participant"}
                </span>

                <button
                    onClick={leaveMeeting}
                    style={{ color: "red" }}
                >
                    Leave Meeting
                </button>
            </footer>

            <audio
                ref={remoteAudioRef}
                autoPlay
                playsInline
            />
        </div>
    );
}

export default App;
