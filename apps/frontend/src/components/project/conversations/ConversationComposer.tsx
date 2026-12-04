"use client";

import { ChatComposer } from "@/components/layout/chat/composer/ChatComposer";
import type {
    ComposerSendPayload,
    ComposerVariant,
} from "@/components/layout/chat/composer/types";

export function ConversationComposer({
    projectId,
    variant = "Rounded",
    value,
    onChange,
    onSend,
    onStop,
    sending,
    className,
}: {
    projectId: string;
    variant?: ComposerVariant;
    value: string;
    onChange: (value: string) => void;
    onSend?: (payload: ComposerSendPayload) => void | Promise<void>;
    onStop?: () => void;
    sending?: boolean;
    className?: string;
}) {
    return (
        <div className={`shrink-0 ${className ?? ""}`}>
            <ChatComposer
                variant={variant}
                value={value}
                onChange={onChange}
                onSend={onSend}
                onStop={onStop}
                sending={sending}
                projectId={projectId}
            />
        </div>
    );
}
