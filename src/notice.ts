/** A message for the user about something they just did. */
export interface Notice {
  /** `success` goes away by itself; `info` and `error` stay until dismissed. */
  tone: "success" | "info" | "error";
  text: string;
}

export type Notify = (text: string, tone: Notice["tone"]) => void;

/** How long a `success` notice stays up. */
export const SUCCESS_NOTICE_MS = 8000;
