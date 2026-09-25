import { useEffect } from "react";
import { S, C } from "../theme.js";

/** Bottom sheet. Tap the backdrop or the × to close. */
export default function Sheet({ title, onClose, children, footer }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div style={S.overlay} onClick={onClose}>
      <div style={S.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={typeof title === "string" ? title : undefined}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
          <div style={{ fontWeight: 800, fontSize: 18, letterSpacing: "-0.01em", minWidth: 0 }}>{title}</div>
          <button style={S.iconBtn} onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div style={{ overflowY: "auto", flex: 1, minHeight: 0, paddingBottom: 4 }}>{children}</div>
        {footer && <div style={{ paddingTop: 10, borderTop: `1px solid ${C.border}`, marginTop: 8 }}>{footer}</div>}
      </div>
    </div>
  );
}
