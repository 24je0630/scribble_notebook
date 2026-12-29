
import { useRef, useState } from "react";

function Whiteboard({
    username,
    strokes = [],
    texts = [],
    onAddObject,
    onDeleteObject,
    onClearCanvas
}) {
    const [tool, setTool] = useState("draw");
    const [color, setColor] = useState("#2563eb");
    const [brushSize, setBrushSize] = useState(4);
    const [fontSize, setFontSize] = useState(24);

    const [drawing, setDrawing] = useState(null);
    const [draft, setDraft] = useState(null);
    const [draftText, setDraftText] = useState("");

    const inputRef = useRef(null);
    const svgRef = useRef(null);
    const drawingRef = useRef(null);

    const getPosition = (event) => {
        const rect = svgRef.current.getBoundingClientRect();

        return {
            x: Math.max(0, Math.min(
                1000,
                ((event.clientX - rect.left) / rect.width) * 1000
            )),
            y: Math.max(0, Math.min(
                700,
                ((event.clientY - rect.top) / rect.height) * 700
            ))
        };
    };

    const handlePointerDown = (event) => {
        if (event.button !== undefined && event.button !== 0) return;

        event.preventDefault();

        const position = getPosition(event);

        if (tool === "text") {
            setDraft(position);
            setDraftText("");

            requestAnimationFrame(() => {
                inputRef.current?.focus();
            });

            return;
        }

        if (tool === "erase") {
            const threshold = 28;
            let nearest = null;
            let nearestDistance = threshold;

            strokes.forEach(stroke => {
                stroke.points.forEach(point => {
                    const distance = Math.hypot(
                        point.x - position.x,
                        point.y - position.y
                    );

                    if (distance < nearestDistance) {
                        nearestDistance = distance;
                        nearest = stroke.id;
                    }
                });
            });

            texts.forEach(item => {
                const distance = Math.hypot(
                    item.x - position.x,
                    item.y - position.y
                );

                if (distance < nearestDistance) {
                    nearestDistance = distance;
                    nearest = item.id;
                }
            });

            if (nearest) {
                onDeleteObject(nearest);
            }

            return;
        }

        if (tool === "draw") {
            svgRef.current.setPointerCapture(event.pointerId);

            const newDrawing = {
                points: [position],
                color,
                width: brushSize
            };

            drawingRef.current = newDrawing;
            setDrawing(newDrawing);
        }
    };

    const handlePointerMove = (event) => {
        if (!drawingRef.current) return;

        const position = getPosition(event);

        const updatedDrawing = {
            ...drawingRef.current,
            points: [
                ...drawingRef.current.points,
                position
            ]
        };

        drawingRef.current = updatedDrawing;
        setDrawing(updatedDrawing);
    };

    const finishDrawing = () => {
        const completedDrawing = drawingRef.current;

        if (!completedDrawing) return;

        if (completedDrawing.points.length >= 2) {
            onAddObject({
                id: crypto.randomUUID(),
                type: "stroke",
                points: completedDrawing.points,
                color: completedDrawing.color,
                width: completedDrawing.width
            });
        }

        drawingRef.current = null;
        setDrawing(null);
    };

    const saveText = () => {
        const value = draftText.trim();

        if (draft && value) {
            onAddObject({
                id: crypto.randomUUID(),
                type: "text",
                x: draft.x,
                y: draft.y,
                text: value,
                color,
                fontSize
            });
        }

        setDraft(null);
        setDraftText("");
    };

    const getPath = (points) => {
        if (!points?.length) return "";

        return points.map((point, index) =>
            `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`
        ).join(" ");
    };

    const tools = [
        { id: "draw", label: "✏️ Draw" },
        { id: "text", label: "T Text" },
        { id: "erase", label: "🧽 Eraser" }
    ];

    return (
        <div style={{
            height: "100%",
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            background: "#fff",
            borderRadius: "8px",
            overflow: "hidden",
            border: "1px solid #ddd"
        }}>

            {/* TOOLBAR */}
            <div style={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "9px",
                padding: "10px",
                flexShrink: 0,
                background: "#f9fafb",
                borderBottom: "1px solid #ddd"
            }}>
                {tools.map(item => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => setTool(item.id)}
                        style={{
                            padding: "8px 12px",
                            borderRadius: "6px",
                            border: tool === item.id
                                ? "2px solid #2563eb"
                                : "1px solid #ccc",
                            background: tool === item.id
                                ? "#dbeafe"
                                : "#fff",
                            cursor: "pointer"
                        }}
                    >
                        {item.label}
                    </button>
                ))}

                <span style={{ color: "#aaa" }}>|</span>

                <label style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "13px"
                }}>
                    Color
                    <input
                        type="color"
                        value={color}
                        onChange={e => setColor(e.target.value)}
                        style={{
                            width: "34px",
                            height: "30px",
                            cursor: "pointer"
                        }}
                    />
                </label>

                {tool === "draw" && (
                    <label style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "13px"
                    }}>
                        Brush
                        <input
                            type="range"
                            min="2"
                            max="18"
                            value={brushSize}
                            onChange={e => setBrushSize(Number(e.target.value))}
                        />
                    </label>
                )}

                {tool === "text" && (
                    <label style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "13px"
                    }}>
                        Text size
                        <input
                            type="range"
                            min="16"
                            max="48"
                            value={fontSize}
                            onChange={e => setFontSize(Number(e.target.value))}
                        />
                    </label>
                )}

                <button
                    type="button"
                    onClick={() => {
                        if (window.confirm(
                            "Clear the entire discussion canvas for everyone?"
                        )) {
                            onClearCanvas();
                        }
                    }}
                    style={{
                        marginLeft: "auto",
                        padding: "8px 12px",
                        border: "1px solid #ef4444",
                        color: "#dc2626",
                        background: "#fff",
                        borderRadius: "6px",
                        cursor: "pointer"
                    }}
                >
                    Clear board
                </button>
            </div>

            {/* FULL INTERACTIVE CANVAS */}
            <div style={{
                flex: 1,
                minHeight: 0,
                width: "100%",
                position: "relative",
                overflow: "hidden",
                background: "#fff"
            }}>
                <svg
                    ref={svgRef}
                    viewBox="0 0 1000 700"
                    preserveAspectRatio="none"
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={finishDrawing}
                    onPointerCancel={finishDrawing}
                    onLostPointerCapture={finishDrawing}
                    style={{
                        position: "absolute",
                        inset: 0,
                        display: "block",
                        width: "100%",
                        height: "100%",
                        touchAction: "none",
                        cursor: tool === "text"
                            ? "text"
                            : tool === "erase"
                                ? "not-allowed"
                                : "crosshair"
                    }}
                >
                    {/* SAVED DRAWINGS */}
                    {strokes.map(stroke => (
                        <path
                            key={stroke.id}
                            d={getPath(stroke.points)}
                            fill="none"
                            stroke={stroke.color}
                            strokeWidth={stroke.width}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            vectorEffect="non-scaling-stroke"
                        />
                    ))}

                    {/* CURRENT DRAWING */}
                    {drawing && (
                        <path
                            d={getPath(drawing.points)}
                            fill="none"
                            stroke={drawing.color}
                            strokeWidth={drawing.width}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            vectorEffect="non-scaling-stroke"
                        />
                    )}

                    {/* SAVED TEXT */}
                    {texts.map(item => (
                        <text
                            key={item.id}
                            x={item.x}
                            y={item.y}
                            fill={item.color}
                            fontSize={item.fontSize}
                            fontFamily="Arial, sans-serif"
                            style={{ userSelect: "none" }}
                        >
                            {item.text}
                        </text>
                    ))}
                </svg>

                {/* TEXT INPUT */}
                {draft && (
                    <input
                        ref={inputRef}
                        value={draftText}
                        onChange={e => setDraftText(e.target.value)}
                        onKeyDown={e => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                saveText();
                            }

                            if (e.key === "Escape") {
                                setDraft(null);
                                setDraftText("");
                            }
                        }}
                        onBlur={saveText}
                        placeholder="Type here..."
                        style={{
                            position: "absolute",
                            left: `${draft.x / 10}%`,
                            top: `${draft.y / 7}%`,
                            minWidth: "150px",
                            maxWidth: "70%",
                            padding: "4px",
                            border: `1px dashed ${color}`,
                            outline: "none",
                            color,
                            fontSize: `${fontSize}px`,
                            background: "rgba(255,255,255,0.95)",
                            zIndex: 2
                        }}
                    />
                )}
            </div>

            {/* FOOTER */}
            <div style={{
                padding: "6px 12px",
                flexShrink: 0,
                borderTop: "1px solid #eee",
                fontSize: "12px",
                color: "#666"
            }}>
                {tool === "draw" && "Draw using your mouse, finger or stylus."}
                {tool === "text" && "Click anywhere on the board to type. Press Enter to save."}
                {tool === "erase" && "Click near a drawing or text to erase it."}
            </div>
        </div>
    );
}

export default Whiteboard;
