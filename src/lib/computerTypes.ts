export interface ComputerStatus {
  supported: boolean;
  enabled: boolean;
  stopped: boolean;
  pendingActions: number;
  generation: number;
}

export interface ScreenCapture {
  dataUrl: string;
  width: number;
  height: number;
  originX: number;
  originY: number;
  capturedAt: number;
  format: string;
}

export interface UiElementSummary {
  depth: number;
  name: string;
  controlType: string;
  className: string;
  automationId: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  enabled: boolean;
  offscreen: boolean;
  password: boolean;
  valueHidden: boolean;
}

export interface UiTreeSnapshot {
  capturedAt: number;
  itemCount: number;
  truncated: boolean;
  items: UiElementSummary[];
}

export interface PreparedComputerAction {
  id: string;
  summary: string;
  preview: string | null;
  expiresAt: number;
}

export interface ComputerActionResult {
  message: string;
  dispatched: boolean;
  verification: string;
  cursorX: number;
  cursorY: number;
}

export type ComputerAction =
  | { kind: "click"; x: number; y: number; button: string }
  | { kind: "typeText"; text: string }
  | { kind: "pressKey"; key: string }
  | { kind: "scroll"; x: number; y: number; delta: number };

export type ComputerActionKind = ComputerAction["kind"];
