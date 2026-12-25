import { useEffect, useRef } from "react";

/** Backdrop for custom-styled dialogs: announces the dialog and closes it on Escape. */
export default function DialogOverlay({ label, onClose, children, ...rest }) {
  const overlayRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const previousFocus = document.activeElement;
    const overlay = overlayRef.current;
    if (overlay && !overlay.contains(previousFocus)) overlay.focus();

    const onKey = (event) => {
      if (event.key === "Escape" && !event.defaultPrevented) onCloseRef.current?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previousFocus?.focus?.();
    };
  }, []);

  return (
    <div ref={overlayRef} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} {...rest}>
      {children}
    </div>
  );
}
