"use client";

import { ChatComposer } from "./composer/ChatComposer";
import type { ComposerSendPayload } from "./composer/types";

export function ChatBox({
  value = "",
  onChange = () => {},
  onSend,
  sending = false,
}: {
  value?: string;
  onChange?: (value: string) => void;
  onSend?: (payload: ComposerSendPayload) => void | Promise<void>;
  sending?: boolean;
}) {
  return (
    <ChatComposer
      variant="Pill"
      value={value}
      onChange={onChange}
      onSend={onSend}
      sending={sending}
    />
  );
}