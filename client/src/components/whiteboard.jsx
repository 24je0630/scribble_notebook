
import { useRef, useState } from "react";

function Whiteboard({ username, messages, onSendMessage }) {
    const editorRef = useRef(null);
    const [text, setText] = useState("");
    const [showEmojis, setShowEmojis] = useState(false);

    const emojis = [
        "😀", "😂", "🤣", "😊", "😍",
        "🥰", "😘", "😉", "😎", "🥳",
        "😭", "😢", "😡", "🤔", "😴",
        "👍", "👎", "👏", "🙏", "❤️",
        "🔥", "🎉", "💯", "✨", "🤝"
    ];

    const handleSubmit = () => {
        const message = text.trim();

        if (!message) return;

        onSendMessage(message);
        setText("");
        setShowEmojis(false);

        if (editorRef.current) {
            editorRef.current.innerHTML = "";
            editorRef.current.focus();
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSubmit();
        }
    };

    const handleInput = (e) => {
        setText(e.currentTarget.innerText);
    };

    const addEmoji = (emoji) => {
        const editor = editorRef.current;
        if (!editor) return;

        editor.focus();

        const selection = window.getSelection();

        if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);

            if (editor.contains(range.commonAncestorContainer)) {
                range.deleteContents();

                const node = document.createTextNode(emoji);
                range.insertNode(node);

                range.setStartAfter(node);
                range.collapse(true);

                selection.removeAllRanges();
                selection.addRange(range);
            } else {
                editor.appendChild(document.createTextNode(emoji));
            }
        } else {
            editor.appendChild(document.createTextNode(emoji));
        }

        setText(editor.innerText);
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

            {/* Messages and Direct Writing Area */}
            <div style={{
                flex: 1,
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                overflowY: "auto",
                padding: "10px 14px",
                fontSize: "15px"
            }}>

                {/* Previous Messages */}
                {messages.map((msg, index) => (
                    <div
                        key={msg.id || index}
                        style={{
                            marginBottom: "3px",
                            lineHeight: "1.4",
                            overflowWrap: "anywhere",
                            whiteSpace: "pre-wrap"
                        }}
                    >
                        <strong>{msg.username}: </strong>
                        <span>{msg.message}</span>
                    </div>
                ))}

                {/* Directly Editable Board */}
                <div
                    ref={editorRef}
                    contentEditable
                    suppressContentEditableWarning
                    role="textbox"
                    aria-label="Write directly on the whiteboard"
                    aria-multiline="true"
                    tabIndex={0}
                    onInput={handleInput}
                    onKeyDown={handleKeyDown}
                    style={{
                        flex: 1,
                        minHeight: "150px",
                        width: "100%",
                        outline: "none",
                        border: "none",
                        padding: "3px 0",
                        lineHeight: "1.4",
                        fontSize: "15px",
                        overflowWrap: "anywhere",
                        whiteSpace: "pre-wrap",
                        cursor: "text"
                    }}
                />
            </div>

            {/* Emoji Picker */}
            {showEmojis && (
                <div style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "6px",
                    padding: "8px",
                    borderTop: "1px solid #ddd",
                    background: "#f9fafb"
                }}>
                    {emojis.map((emoji, index) => (
                        <button
                            key={index}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => addEmoji(emoji)}
                            style={{
                                fontSize: "22px",
                                border: "none",
                                background: "transparent",
                                cursor: "pointer",
                                padding: "3px"
                            }}
                        >
                            {emoji}
                        </button>
                    ))}
                </div>
            )}

            {/* Compact Emoji Toolbar */}
            <div style={{
                display: "flex",
                justifyContent: "flex-end",
                padding: "4px 10px",
                borderTop: "1px solid #eee"
            }}>
                <button
                    type="button"
                    onClick={() => setShowEmojis(prev => !prev)}
                    style={{
                        fontSize: "21px",
                        border: "none",
                        background: "transparent",
                        cursor: "pointer"
                    }}
                    title="Choose emoji"
                >
                    😊
                </button>
            </div>

        </div>
    );
}

export default Whiteboard;
