
import { useState } from "react";

function Whiteboard({ username, messages, onSendMessage }) {
    const [text, setText] = useState("");
    const [showEmojis, setShowEmojis] = useState(false);

    const emojis = [
        "😀", "😂", "🤣", "😊", "😍",
        "🥰", "😘", "😉", "😎", "🥳",
        "😭", "😢", "😡", "🤔", "😴",
        "👍", "👎", "👏", "🙏", "❤️",
        "🔥", "🎉", "💯", "✨", "🤝"
    ];

    const handleSubmit = (e) => {
        e.preventDefault();

        if (!text.trim()) return;

        onSendMessage(text.trim());
        setText("");
        setShowEmojis(false);
    };

    const addEmoji = (emoji) => {
        setText(prev => prev + emoji);
    };

    return (
        <div style={{
            height: "100%",
            display: "flex",
            flexDirection: "column",
            background: "white",
            borderRadius: "8px",
            overflow: "hidden"
        }}>

            {/* Messages */}
            <div style={{
                flex: 1,
                overflowY: "auto",
                padding: "16px",
                fontSize: "16px"
            }}>
                {messages.map((msg, index) => (
                    <div key={msg.id || index} style={{
                        marginBottom: "12px",
                        lineHeight: "1.6",
                        overflowWrap: "anywhere"
                    }}>
                        <strong>{msg.username}: </strong>
                        <span>{msg.message}</span>
                    </div>
                ))}
            </div>

            {/* Emoji Picker */}
            {showEmojis && (
                <div style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "8px",
                    padding: "12px",
                    borderTop: "1px solid #ddd",
                    background: "#f9fafb"
                }}>
                    {emojis.map((emoji, index) => (
                        <button
                            key={index}
                            type="button"
                            onClick={() => addEmoji(emoji)}
                            style={{
                                fontSize: "24px",
                                border: "none",
                                background: "transparent",
                                cursor: "pointer",
                                padding: "4px"
                            }}
                        >
                            {emoji}
                        </button>
                    ))}
                </div>
            )}

            {/* Message Input */}
            <form onSubmit={handleSubmit} style={{
                display: "flex",
                alignItems: "center",
                borderTop: "1px solid #ddd",
                padding: "10px",
                gap: "8px"
            }}>

                <button
                    type="button"
                    onClick={() => setShowEmojis(prev => !prev)}
                    style={{
                        fontSize: "24px",
                        border: "none",
                        background: "transparent",
                        cursor: "pointer"
                    }}
                    title="Choose emoji"
                >
                    😊
                </button>

                <input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Write something on the board..."
                    style={{
                        flex: 1,
                        minWidth: 0,
                        padding: "12px",
                        fontSize: "16px",
                        border: "1px solid #ccc",
                        borderRadius: "6px"
                    }}
                />

                <button type="submit">
                    Send
                </button>
            </form>
        </div>
    );
}

export default Whiteboard;
