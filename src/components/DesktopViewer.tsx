import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Crosshair, Maximize2, Minus, Plus, X } from "lucide-react";
import type { ScreenCapture } from "../lib/ipcTypes";

interface DesktopPoint {
  x: number;
  y: number;
}

interface DesktopViewerProps {
  capture: ScreenCapture;
  lastCursor: DesktopPoint | null;
  selectedPoint: DesktopPoint | null;
  onClose: () => void;
  onPickCoordinate: (x: number, y: number) => void;
}

function markerStyle(point: DesktopPoint | null, capture: ScreenCapture): CSSProperties | null {
  if (!point) return null;
  const relativeX = point.x - capture.originX;
  const relativeY = point.y - capture.originY;
  if (relativeX < 0 || relativeY < 0 || relativeX >= capture.width || relativeY >= capture.height) return null;
  return {
    left: String((relativeX / capture.width) * 100) + "%",
    top: String((relativeY / capture.height) * 100) + "%",
  };
}

function pointFromEvent(event: { clientX: number; clientY: number }, capture: ScreenCapture): DesktopPoint | null {
  const bounds = event.currentTarget.getBoundingClientRect();
  const contentLeft = bounds.left + 1;
  const contentTop = bounds.top + 1;
  const contentWidth = bounds.width - 2;
  const contentHeight = bounds.height - 2;
  if (contentWidth <= 0 || contentHeight <= 0) return null;

  const localX = (event.clientX - contentLeft) / contentWidth;
  const localY = (event.clientY - contentTop) / contentHeight;
  if (localX < 0 || localY < 0 || localX > 1 || localY > 1) return null;

  return {
    x: capture.originX + Math.min(capture.width - 1, Math.floor(localX * capture.width)),
    y: capture.originY + Math.min(capture.height - 1, Math.floor(localY * capture.height)),
  };
}

export default function DesktopViewer({
  capture,
  lastCursor,
  selectedPoint,
  onClose,
  onPickCoordinate,
}: DesktopViewerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const pickButtonRef = useRef<HTMLButtonElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [fitToView, setFitToView] = useState(true);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [pickingCoordinate, setPickingCoordinate] = useState(false);
  const [hoverPoint, setHoverPoint] = useState<DesktopPoint | null>(null);
  const [keyboardPoint, setKeyboardPoint] = useState<DesktopPoint>(() => selectedPoint ?? {
    x: capture.originX + Math.floor(capture.width / 2),
    y: capture.originY + Math.floor(capture.height / 2),
  });
  const [fitScale, setFitScale] = useState(1);
  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    closeButtonRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateFitScale = () => {
      const bounds = canvas.getBoundingClientRect();
      const availableWidth = Math.max(0, bounds.width - 30);
      const availableHeight = Math.max(0, bounds.height - 30);
      if (availableWidth <= 0 || availableHeight <= 0) return;
      const nextScale = Math.min(1, availableWidth / capture.width, availableHeight / capture.height);
      setFitScale(nextScale);
    };

    updateFitScale();
    const observer = new ResizeObserver(updateFitScale);
    observer.observe(canvas);
    window.addEventListener("resize", updateFitScale);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateFitScale);
    };
  }, [capture.height, capture.width]);

  useEffect(() => {
    if (pickingCoordinate) stageRef.current?.focus();
  }, [pickingCoordinate]);

  useEffect(() => {
    if (pickingCoordinate) return;
    setKeyboardPoint(selectedPoint ?? {
      x: capture.originX + Math.floor(capture.width / 2),
      y: capture.originY + Math.floor(capture.height / 2),
    });
  }, [capture.height, capture.originX, capture.originY, capture.width, pickingCoordinate, selectedPoint]);

  const stageStyle: CSSProperties = {
    width: fitToView
      ? String(capture.width * fitScale) + "px"
      : String(capture.width * zoomPercent / 100) + "px",
    aspectRatio: String(capture.width) + " / " + String(capture.height),
  };
  const lastCursorStyle = markerStyle(lastCursor, capture);
  const selectedPointStyle = markerStyle(selectedPoint, capture);
  const keyboardPointStyle = pickingCoordinate ? markerStyle(hoverPoint ?? keyboardPoint, capture) : null;

  function updateHoverPoint(event: ReactPointerEvent<HTMLDivElement>) {
    setHoverPoint(pointFromEvent(event, capture));
  }

  function handleImageClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (!pickingCoordinate) return;
    const point = pointFromEvent(event, capture);
    if (!point) return;
    onPickCoordinate(point.x, point.y);
    pickButtonRef.current?.focus();
    setPickingCoordinate(false);
  }

  function handleStageKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!pickingCoordinate) return;
    const step = event.shiftKey ? 10 : 1;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      setKeyboardPoint((current) => ({
        x: Math.max(capture.originX, Math.min(capture.originX + capture.width - 1, current.x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0))),
        y: Math.max(capture.originY, Math.min(capture.originY + capture.height - 1, current.y + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0))),
      }));
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onPickCoordinate(keyboardPoint.x, keyboardPoint.y);
      pickButtonRef.current?.focus();
      setPickingCoordinate(false);
    }
  }

  function changeZoom(direction: -1 | 1) {
    setFitToView(false);
    setZoomPercent((current) => {
      const startingValue = fitToView ? 100 : current;
      return Math.max(50, Math.min(200, startingValue + direction * 25));
    });
  }

  return (
    <dialog
      ref={dialogRef}
      className="computer-viewer-dialog"
      aria-labelledby="computer-viewer-title"
      aria-describedby="computer-viewer-description"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="computer-viewer-shell">
        <header className="computer-viewer-header">
          <div className="computer-viewer-heading">
            <span className="computer-viewer-icon"><Maximize2 size={17} /></span>
            <div>
              <h2 id="computer-viewer-title">Desktop viewer</h2>
              <p id="computer-viewer-description">
                One-time local snapshot · {capture.width} × {capture.height}px · origin ({capture.originX}, {capture.originY})
              </p>
            </div>
          </div>
          <button ref={closeButtonRef} className="computer-viewer-close" type="button" onClick={onClose} aria-label="Close desktop viewer">
            <X size={18} />
          </button>
        </header>

        <div className="computer-viewer-toolbar" role="toolbar" aria-label="Desktop viewer controls">
          <div className="computer-viewer-zoom-tools">
            <button type="button" className="computer-viewer-tool" onClick={() => setFitToView(true)} aria-pressed={fitToView}>Fit</button>
            <button type="button" className="computer-viewer-tool" onClick={() => { setFitToView(false); setZoomPercent(100); }} aria-pressed={!fitToView && zoomPercent === 100}>100%</button>
            <button type="button" className="computer-viewer-icon-tool" onClick={() => changeZoom(-1)} disabled={!fitToView && zoomPercent <= 50} aria-label="Zoom out"><Minus size={15} /></button>
            <span className="computer-viewer-zoom-value">{fitToView ? "Fit · " + String(Math.round(fitScale * 100)) + "%" : String(zoomPercent) + "%"}</span>
            <button type="button" className="computer-viewer-icon-tool" onClick={() => changeZoom(1)} disabled={!fitToView && zoomPercent >= 200} aria-label="Zoom in"><Plus size={15} /></button>
          </div>
          <button
            ref={pickButtonRef}
            type="button"
            className={"computer-viewer-pick-tool" + (pickingCoordinate ? " active" : "")}
            aria-pressed={pickingCoordinate}
            onClick={() => {
              if (!pickingCoordinate) setKeyboardPoint(selectedPoint ?? {
                x: capture.originX + Math.floor(capture.width / 2),
                y: capture.originY + Math.floor(capture.height / 2),
              });
              setPickingCoordinate((current) => !current);
            }}
          >
            <Crosshair size={15} /> {pickingCoordinate ? "Click a screen point…" : "Pick coordinate"}
          </button>
        </div>

        <div ref={canvasRef} className="computer-viewer-canvas">
          <div className="computer-viewer-image-scroll">
            <div
              ref={stageRef}
              className={"computer-viewer-stage" + (pickingCoordinate ? " is-picking" : "")}
              style={stageStyle}
              tabIndex={pickingCoordinate ? 0 : -1}
              role={pickingCoordinate ? "application" : "img"}
              onKeyDown={handleStageKeyDown}
              onPointerMove={updateHoverPoint}
              onPointerLeave={() => setHoverPoint(null)}
              onClick={handleImageClick}
              aria-label={pickingCoordinate ? "Desktop snapshot coordinate picker. Use arrow keys to move, Shift plus arrow for ten-pixel steps, and Enter or Space to select. You can also click a point." : "Desktop snapshot. Use Pick coordinate to choose an input coordinate."}
            >
              <img src={capture.dataUrl} alt="" draggable={false} />
              {lastCursorStyle && <span className="computer-viewer-marker last-cursor" style={lastCursorStyle} aria-hidden="true"><i /></span>}
              {selectedPointStyle && <span className="computer-viewer-marker selected-point" style={selectedPointStyle} aria-hidden="true"><i /></span>}
              {keyboardPointStyle && <span className="computer-viewer-marker keyboard-point" style={keyboardPointStyle} aria-hidden="true"><i /></span>}
            </div>
          </div>
        </div>

        <footer className="computer-viewer-footer">
          <div className="computer-viewer-coordinate" role="status" aria-live="polite" aria-atomic="true">
            {(hoverPoint ?? (pickingCoordinate ? keyboardPoint : selectedPoint))
              ? "Virtual desktop: X " + (hoverPoint ?? (pickingCoordinate ? keyboardPoint : selectedPoint))!.x + ", Y " + (hoverPoint ?? (pickingCoordinate ? keyboardPoint : selectedPoint))!.y
              : "Move over the snapshot to inspect desktop coordinates."}
            {pickingCoordinate ? " Use arrow keys to move, Shift + arrow for 10 px, then Enter to select." : ""}
          </div>
          <div className="computer-viewer-legend">
            {lastCursorStyle && <span><i className="last-cursor-dot" /> Last dispatched point</span>}
            {selectedPointStyle && <span><i className="selected-point-dot" /> Selected point</span>}
            {keyboardPointStyle && <span><i className="keyboard-point-dot" /> Keyboard picker</span>}
          </div>
          <p className="computer-viewer-privacy">This is not a live feed. Selecting a point only fills X/Y; it does not send input. Actions still require a separate one-time approval.</p>
        </footer>
      </div>
    </dialog>
  );
}
