"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { Streamdown } from "streamdown";
import { code } from "@streamdown/code";
import { ArrowDownIcon, DivideIcon, SparklesIcon } from "lucide-react";
import { LoadingState, StreamText } from "@/components/beautiful-ui";
import {
  LoaderGrid,
  PATTERNS,
} from "@/components/beautiful-ui/primitives/LoadingState";
import { ToolCalls } from "@/components/beautiful-ui/primitives/tool-calls";
import { ChatComposer } from "@/components/layout/chat/composer/ChatComposer";
import type { ComposerSendPayload } from "@/components/layout/chat/composer/types";
import { API_BASE_URL } from "@/lib/api/api-fetch";
import { socket } from "@/lib/socket/socket";
import {
  sendAssistantMessageToConversation,
  sendFirstMessage,
  sendMessageToConversation,
  stopConversationGeneration,
} from "@/lib/hooks/conversations/useConversations";
import {
  useMessagesStore,
  isStreamMessage,
  type ChatMessage,
  type Message,
  type StreamMessage,
} from "@/store/messages.store";
import { useChatContextStore } from "@/store/chat-context.store";
import { useFilesStore } from "@/store/file.store";
import { fileIdByPath, formatMentions } from "@/lib/chat-context";
import { pendingAskQuestions } from "@/lib/ask";
import { readPlanInput, type ConversationPlan } from "@/lib/plan";
import { useConversationPlan } from "@/lib/hooks/conversations/useConversationPlan";
import { useEditor } from "@/lib/hooks/use-editor";
import type { ConversationItem } from "@/store/conversations.store";
import { UserMessage } from "./messages/user-message";
import { AskPanel } from "./ask-panel";
import { PlanPanel } from "./plan-panel";
import type { ToolPart } from "@/components/beautiful-ui/primitives/tool-calls";
const chatTransport = new DefaultChatTransport({
  api: `${API_BASE_URL}/ai/chat`,
  credentials: "include",
});

const STREAM_RELAY_INTERVAL_MS = 80;
// How long the stream may stay busy with NO new parts and NO running tool
// before we treat it as a hung model call. Long enough to cover a slow model
// turn, short enough that a dead stream doesn't spin for minutes.
const STALL_TIMEOUT_MS = 120_000;
// A running tool call (e.g. a long sandbox build or the team workflow) is not a
// stall — the server is still working. Only give up if a single tool runs for
// this long without ever resolving, so a hung tool can't spin forever.
const TOOL_STALL_TIMEOUT_MS = 15 * 60_000;

function textFromParts(parts: UIMessage["parts"]): string {
  let result = "";
  for (const part of parts) {
    if (part.type === "text") result += part.text;
  }
  return result;
}

function reasoningFromParts(parts: UIMessage["parts"]): string {
  let result = "";
  for (const part of parts) {
    if (part.type === "reasoning") result += (part as { text: string }).text;
  }
  return result;
}

function reasoningIsStreaming(
  parts: UIMessage["parts"],
  fallback: boolean,
): boolean {
  let seen = false;
  let allDone = true;
  for (const part of parts) {
    if (part.type !== "reasoning") continue;
    seen = true;
    const state = (part as { state?: string }).state;
    if (state === "streaming") return true;
    if (state !== "done") allDone = false;
  }
  if (!seen) return false;
  return allDone ? false : fallback;
}

function toolPartsFromParts(parts: UIMessage["parts"]): ToolPart[] {
  const result: ToolPart[] = [];
  for (const part of parts) {
    if (part.type === "dynamic-tool" || part.type.startsWith("tool-")) {
      const p = part as { [key: string]: unknown; type: string };
      result.push({
        type: p.type,
        toolCallId: typeof p.toolCallId === "string" ? p.toolCallId : undefined,
        toolName: typeof p.toolName === "string" ? p.toolName : undefined,
        state: typeof p.state === "string" ? p.state : undefined,
        input: p.input,
        output: p.output,
        errorText: typeof p.errorText === "string" ? p.errorText : undefined,
      });
    }
  }
  return result;
}

/**
 * The newest `update-plan` input across the message lists, used while the turn
 * is still streaming: the saved plan only lands on the server once the tool has
 * run, and the panel should move as the agent progresses, not after it finishes.
 */
function latestPlanFromMessages(
  lists: { parts?: unknown }[][],
): ConversationPlan | null {
  let plan: ConversationPlan | null = null;

  for (const list of lists) {
    for (const message of list) {
      if (!Array.isArray(message.parts)) continue;
      for (const part of message.parts) {
        const candidate = part as {
          type?: unknown;
          toolName?: unknown;
          input?: unknown;
        };
        const isPlanPart =
          candidate.type === "tool-update-plan" ||
          (candidate.type === "dynamic-tool" &&
            candidate.toolName === "update-plan");
        if (!isPlanPart) continue;
        const parsed = readPlanInput(candidate.input);
        if (parsed) plan = parsed;
      }
    }
  }

  return plan;
}

/** The heart-pixel loader used wherever the agent is thinking. */
function Thinking({ label = "Thinking" }: { label?: string }) {
  return <LoadingState variant="Heart" label={label} />;
}

function AssistantShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex justify-start">
      <div className="min-w-0 text-[13.5px] leading-relaxed text-ink ">
        {children}
      </div>
    </div>
  );
}

function MarkdownText({
  text,
  loading,
}: {
  text: string;
  loading: boolean;
}) {
  if (!text) return null;
  return (
    <Streamdown
      mode={loading ? "streaming" : "static"}
      isAnimating={loading}
      caret={loading ? "block" : undefined}
      dir="auto"
      parseIncompleteMarkdown={loading}
      plugins={{ code }}
      shikiTheme={["github-light", "github-dark"]}
      codeBlockMaxHeight={360}
      className="wrap-anywhere [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_pre]:my-2 [&_code]:font-mono"
    >
      {text}
    </Streamdown>
  );
}

function ReasoningBlock({ text, loading }: { text: string; loading: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="-mx-1.5 flex items-center gap-1.5 rounded-control px-1.5 py-1 text-[12.5px] text-ink-2 transition-colors duration-100 hover:bg-hover-2"
      >
        <SparklesIcon className="size-3.5" />
        <span className="font-medium">Reasoning</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="transition-transform duration-200"
          style={{ transform: open ? "rotate(0deg)" : "rotate(-90deg)" }}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="mt-1.5 rounded-2xl border border-line bg-surface/60 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-ink-2">
          {loading ? (
            <StreamText
              text={text}
              caret={false}
              charsPerTick={Math.max(2, Math.round(text.length / 100))}
              tickMs={6}
              className="[overflow-wrap:anywhere]"
            />
          ) : (
            <span className="[overflow-wrap:anywhere]">{text}</span>
          )}
        </div>
      )}
    </div>
  );
}

function AssistantReplyView({
  parts,
  loading,
  projectId,
}: {
  parts: UIMessage["parts"];
  loading: boolean;
  projectId: string;
}) {
  const tools = toolPartsFromParts(parts);
  const reasoning = reasoningFromParts(parts);
  const reasoningStreaming = reasoningIsStreaming(parts, loading);
  const content = textFromParts(parts);
  const showThinking = loading && !content && tools.length === 0;

  return (
    <AssistantShell>
      {tools.length > 0 && (
        <ToolCalls parts={tools} projectId={projectId} className="mb-2.5" />
      )}
      {reasoning && <ReasoningBlock text={reasoning} loading={reasoningStreaming} />}
      {showThinking ? (
        <span className="inline-flex items-center py-1">
          <Thinking />
        </span>
      ) : ( 
        <MarkdownText text={content} loading={loading} />
      )}
    </AssistantShell>
  );
}

function SystemMessageView({ message }: { message: Message }) {
  return (
    <div className="flex justify-center py-1.5">
      <span className="text-[11.5px] text-ink-2/80">
        {message.content || "…"}
      </span>
    </div>
  );
}

function StoredMessageView({
  message,
  projectId,
  onOpenPath,
}: {
  message: Message;
  projectId: string;
  onOpenPath?: (path: string) => void;
}) {
  if (message.role === "user") {
    return <UserMessage message={message} onOpenPath={onOpenPath} />;
  }
  if (message.role === "system") {
    return <SystemMessageView message={message} />;
  }
  const parts: UIMessage["parts"] = Array.isArray(message.parts)
    ? (message.parts as UIMessage["parts"])
    : message.content
      ? [{ type: "text", text: message.content }]
      : [];
  if (parts.length === 0) {
    return (
      <AssistantShell>
        <span className="text-xs italic text-ink-2">…</span>
      </AssistantShell>
    );
  }
  return <AssistantReplyView parts={parts} loading={false} projectId={projectId} />;
}

function StreamMessageView({
  message,
  projectId,
}: {
  message: StreamMessage;
  projectId: string;
}) {
  return (
    <AssistantReplyView
      parts={message.parts as UIMessage["parts"]}
      loading={message.status === "streaming"}
      projectId={projectId}
    />
  );
}

function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2.5 px-6 text-center">
      <div className="flex size-11 items-center justify-center rounded-2xl border border-line bg-surface shadow-hairline">
        <DivideIcon className="size-5 text-ink-2" />
      </div>
      <p className="text-sm font-medium text-ink">Ask the assistant</p>
      <p className="max-w-52 text-xs leading-relaxed text-ink-2">
        Plan your site, write copy, search the web, and generate what you need.
      </p>
    </div>
  );
}

export function ChatPanel({
  projectId,
  conversationId,
  messages,
  onConversationCreated,
  onActiveConversationChange,
}: {
  projectId: string;
  conversationId: bigint | null;
  messages: ChatMessage[];
  onConversationCreated: (conversation: ConversationItem) => void;
  onActiveConversationChange: (id: bigint) => void;
}) {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<"plan" | "build">("build");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const conversationIdRef = useRef(conversationId);
  const turnRef = useRef<{ convId: bigint } | null>(null);
  const generationRef = useRef(0);
  const sendGenRef = useRef(-1);
  const lastRelayAtRef = useRef(0);
  const lastProgressAtRef = useRef(Date.now());
  const lastProgressKeyRef = useRef("");
  const toolRunningSinceRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Whether the view is following the bottom of the conversation. Scrolling up
  // detaches it so reading earlier output is never yanked back mid-generation.
  // The stored value is scoped to a conversation, so switching conversations
  // starts pinned without a state write inside an effect.
  const [pinState, setPinState] = useState<{
    conversation: bigint | null;
    pinned: boolean;
  }>({ conversation: conversationId, pinned: true });
  const pinned =
    pinState.conversation === conversationId ? pinState.pinned : true;

  const allMentions = useChatContextStore((s) => s.items);
  const mentions = useMemo(
    () => allMentions.filter((item) => item.projectId === projectId),
    [allMentions, projectId],
  );
  const removeMention = useCallback((id: string) => {
    useChatContextStore.getState().remove(id);
  }, []);

  const { openFile } = useEditor(projectId);

  const handleOpenMention = useCallback(
    (mention: (typeof mentions)[number]) => {
      if (mention.kind === "folder") return;
      openFile(mention.fileId, { pinned: true });
    },
    [openFile],
  );

  const handleOpenPath = useCallback(
    (path: string) => {
      const files =
        useFilesStore.getState().files[projectId] ?? [];
      const fileId = fileIdByPath(files, path);
      if (fileId) {
        openFile(fileId, { pinned: true });
      }
    },
    [openFile, projectId],
  );

  conversationIdRef.current = conversationId;

  const setSendingState = useCallback((value: boolean) => {
    sendingRef.current = value;
    setSending(value);
  }, []);

  // Instant, never smooth: the jump must also survive a chunk arriving mid
  // animation, and a smooth scroll fires scroll events that would re-detach it.
  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  const setPinned = useCallback(
    (value: boolean) => {
      setPinState((state) =>
        state.conversation === conversationId && state.pinned === value
          ? state
          : { conversation: conversationId, pinned: value },
      );
    },
    [conversationId],
  );

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.clientHeight - el.scrollTop;
    setPinned(distance <= 56);
  }, [setPinned]);

  const jumpToLatest = useCallback(() => {
    setPinned(true);
    scrollToBottom();
  }, [scrollToBottom, setPinned]);

  const relayStream = useCallback(
    (
      messageId: string,
      role: string,
      parts: UIMessage["parts"],
      status: string,
      force = false,
    ) => {
      const convId = turnRef.current?.convId ?? null;
      if (!convId) return;
      const now = Date.now();
      if (!force && now - lastRelayAtRef.current < STREAM_RELAY_INTERVAL_MS) {
        return;
      }
      lastRelayAtRef.current = now;
      socket.emit("conversation:stream", {
        projectId,
        conversationId: String(convId),
        messageId,
        role,
        parts,
        status,
      });
    },
    [projectId],
  );

  const chat = useChat<UIMessage>({
    transport: chatTransport,
    onFinish: async ({ message, isAbort }) => {
      const current = sendGenRef.current === generationRef.current;
      if (!current) return;
      const convId = turnRef.current?.convId ?? null;
      try {
        const content = textFromParts(message.parts).trim();
        // A finished turn may be text-only, tool-only (the model hit its step
        // cap and ended on a tool call), or empty. Keep anything meaningful —
        // dropping a tool-only turn is how a completed run used to vanish.
        const hasToolParts = message.parts.some(
          (part) =>
            part.type === "reasoning" ||
            part.type === "dynamic-tool" ||
            part.type.startsWith("tool-"),
        );
        if (!isAbort && convId) {
          if (content || hasToolParts) {
            await sendAssistantMessageToConversation(
              convId,
              content,
              message.parts,
            );
          } else {
            relayStream(message.id, message.role, message.parts, "error", true);
          }
        } else if (isAbort && convId) {
          // User (or the watchdog) stopped the generation. Keep whatever was
          // produced so far and mark the stop in a single atomic request.
          await stopConversationGeneration(convId, content, message.parts);
        } else {
          relayStream(message.id, message.role, message.parts, "error", true);
        }
        if (convId) {
          useMessagesStore.getState().pruneStreams(convId);
        }
      } catch (error) {
        console.error("[ChatPanel] failed to persist assistant message:", error);
        relayStream(message.id, message.role, message.parts, "error", true);
      } finally {
        turnRef.current = null;
        setSendingState(false);
      }
    },
    onError: (error) => {
      // An aborted fetch is expected whenever the user clicks "Stop" (or the
      // watchdog aborts a stalled stream). The `onFinish(isAbort)` handler owns
      // persistence for that case — don't double-handle it here.
      if (
        typeof error === "object" &&
        error !== null &&
        "name" in error &&
        (error as { name?: string }).name === "AbortError"
      ) {
        return;
      }
      console.error("[ChatPanel] stream error:", error);
      const messages = chat.messages;
      const last = messages[messages.length - 1];
      if (last?.role === "assistant" && last.id) {
        relayStream(last.id, last.role, last.parts, "error", true);
      }
      const convId = turnRef.current?.convId ?? null;
      if (convId) {
        useMessagesStore.getState().pruneStreams(convId);
      }
      turnRef.current = null;
      setSendingState(false);
    },
  });
  const { messages: liveMessages, status, setMessages, sendMessage, stop } =
    chat;

  const busy = status === "submitted" || status === "streaming";

  // The plan lives on the conversation (written by the agent's tool), shown
  // above the composer. A finished turn refreshes it from the server; while the
  // turn runs, the newest streamed `update-plan` input previews it.
  const [planRefresh, setPlanRefresh] = useState(0);
  const savedPlan = useConversationPlan(conversationId, planRefresh);
  const wasSendingRef = useRef(false);
  const livePlan = useMemo(
    () =>
      latestPlanFromMessages([
        messages as { parts?: unknown }[],
        liveMessages as { parts?: unknown }[],
      ]),
    [messages, liveMessages],
  );
  const plan = livePlan ?? savedPlan;

  // The agent's questions are also conversation state, not a bubble in the
  // thread: they sit above the composer and disappear once the user replies.
  const askQuestions = useMemo(
    () =>
      pendingAskQuestions([
        messages as { role?: string; parts?: unknown }[],
        liveMessages as { role?: string; parts?: unknown }[],
      ]),
    [messages, liveMessages],
  );
  const askKey = useMemo(
    () => askQuestions?.map((entry) => entry.question).join("|") ?? "",
    [askQuestions],
  );

  // A stream can be active on this conversation without any local useChat
  // request — the dashboard "create project from a prompt" flow runs the build
  // server-side in Inngest and relays it over realtime. That build is not
  // stoppable via useChat.stop(), so we surface the stop button and call the
  // backend endpoint, which aborts the in-flight build.
  const hasRemoteStream = messages.some(
    (message) => isStreamMessage(message) && message.status === "streaming",
  );
  const displaySending = sending || hasRemoteStream;

  // The dashboard "create project from a prompt" flow runs the build entirely
  // server-side before it streams anything back. Until the first assistant
  // message arrives the chat would otherwise look frozen on an empty pane, so
  // we surface the thinking loader. Bound it with a grace window so a build
  // that dies without persisting anything never spins forever.
  const lastMessage = messages[messages.length - 1];
  const lastIsUser = lastMessage?.role === "user";
  const noAssistantYet =
    messages.length > 0 &&
    !messages.some((message) => message.role === "assistant");
  const [pendingExpired, setPendingExpired] = useState(false);
  useEffect(() => {
    if (displaySending || !lastIsUser || !noAssistantYet) {
      setPendingExpired(false);
      return;
    }
    const timer = window.setTimeout(() => setPendingExpired(true), 180_000);
    return () => window.clearTimeout(timer);
  }, [displaySending, lastIsUser, noAssistantYet, conversationId]);
  const awaitingAssistant =
    displaySending || (lastIsUser && noAssistantYet && !pendingExpired);

  useEffect(() => {
    conversationIdRef.current = conversationId;
    if (!sendingRef.current) {
      turnRef.current = null;
      sendGenRef.current = -1;
      generationRef.current += 1;
      setMessages([]);
      setSendingState(false);
    }
  }, [conversationId, setMessages, setSendingState]);

  useEffect(() => {
    const currentStreaming = busy;
    const last = liveMessages[liveMessages.length - 1];
    const turn = turnRef.current;
    if (!turn || turn.convId !== conversationIdRef.current) return;
    if (!last || last.role !== "assistant") return;
    if (!currentStreaming) return;

    useMessagesStore.getState().upsertStreamMessage(turn.convId, {
      messageId: last.id,
      conversationId: turn.convId,
      projectId: BigInt(projectId),
      role: last.role,
      parts: last.parts,
      status: "streaming",
    });

    relayStream(last.id, last.role, last.parts, "streaming");
  }, [busy, conversationId, liveMessages, projectId, relayStream]);

  // A turn just finished: the tool has persisted its last plan by now, so pull
  // the server copy and drop the streamed preview (it may be a step behind).
  useEffect(() => {
    if (busy) {
      wasSendingRef.current = true;
      return;
    }
    if (!wasSendingRef.current) return;
    wasSendingRef.current = false;
    setPlanRefresh((value) => value + 1);
  }, [busy]);

  // Track the last time the stream actually produced new parts, so the
  // watchdog below can tell "still thinking" apart from "stalled forever".
  useEffect(() => {
    if (!busy) return;
    const last = liveMessages[liveMessages.length - 1];
    const key = last ? JSON.stringify(last.parts) : "";
    if (key !== lastProgressKeyRef.current) {
      lastProgressKeyRef.current = key;
      lastProgressAtRef.current = Date.now();
    }
  }, [busy, liveMessages]);

  // Watchdog: if the stream stays busy but stops producing new parts for too
  // long (a hung model call the backend failed to time out), abort it instead
  // of freezing on "Working…" forever.
  //
  // A running tool call is NOT a stall — a slow sandbox build or the team
  // workflow can legitimately take minutes with no streamed parts in between.
  // We keep the timer alive while a tool runs (with a long hard cap so a truly
  // hung tool still gives up eventually). We only call `stop()` here and let
  // `onFinish` persist the partial turn — nulling the turn first would drop it.
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => {
      const last = liveMessages[liveMessages.length - 1];
      const toolRunning =
        last?.role === "assistant" &&
        last.parts.some((part) => {
          const candidate = part as { type?: string; state?: string };
          return (
            typeof candidate.type === "string" &&
            candidate.type.startsWith("tool-") &&
            (candidate.state === "input-streaming" ||
              candidate.state === "input-available")
          );
        });

      if (toolRunning) {
        if (toolRunningSinceRef.current === 0) {
          toolRunningSinceRef.current = Date.now();
        }
        lastProgressAtRef.current = Date.now();
        if (Date.now() - toolRunningSinceRef.current < TOOL_STALL_TIMEOUT_MS) {
          return;
        }
      } else {
        toolRunningSinceRef.current = 0;
        if (Date.now() - lastProgressAtRef.current < STALL_TIMEOUT_MS) return;
      }

      window.clearInterval(timer);
      console.error("[ChatPanel] stream stalled — aborting");
      stop();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [busy, liveMessages, stop]);

  // Follow the stream: while the user is at the bottom, every new message and
  // every streamed chunk keeps the view there. Auto-scroll used to fire only on
  // a new message, so a long generation scrolled off-screen as it streamed.
  useEffect(() => {
    if (!pinned) return;
    scrollToBottom();
  }, [
    messages,
    awaitingAssistant,
    liveMessages,
    busy,
    conversationId,
    pinned,
    scrollToBottom,
  ]);

  const handleSend = useCallback(
    async (payload: ComposerSendPayload) => {
      const typed = payload.text.trim();
      const attachments = payload.attachments ?? [];
      const contextItems = useChatContextStore
        .getState()
        .items.filter((item) => item.projectId === projectId);
      if (
        (!typed && contextItems.length === 0 && attachments.length === 0) ||
        sendingRef.current
      ) {
        return;
      }

      setSendingState(true);
      // Sending is an explicit intent to see the newest output.
      setPinned(true);
      sendGenRef.current = generationRef.current;
      lastProgressAtRef.current = Date.now();
      lastProgressKeyRef.current = "";
      toolRunningSinceRef.current = 0;

      try {
        const content = `${typed}${formatMentions(contextItems)}`.trim();
        if (!content && attachments.length === 0) {
          setSendingState(false);
          return;
        }

        let convId = conversationIdRef.current;
        if (!convId) {
          const result = await sendFirstMessage(
            projectId,
            content,
            attachments,
          );
          const conv = result?.conversation;
          if (!conv?.id) throw new Error("Failed to create conversation");
          convId = BigInt(conv.id);
          conversationIdRef.current = convId;
          onConversationCreated({
            id: String(convId),
            title: conv.title ?? null,
          });
          onActiveConversationChange(convId);
        } else {
          await sendMessageToConversation(convId, content, attachments);
        }

        if (contextItems.length > 0) {
          useChatContextStore.getState().clearProject(projectId);
        }

        turnRef.current = { convId };
        sendGenRef.current = generationRef.current;

        setMessages([]);
        void sendMessage(
          { text: content },
          {
            body: {
              conversationId: String(convId),
              message: content,
              projectId,
              mode,
            },
          },
        );
      } catch (error) {
        // Rethrow so the composer keeps the draft and the attachment pills;
        // losing what the user typed because the request failed is worse than
        // showing the error twice.
        console.error("[ChatPanel] failed to persist user message:", error);
        setSendingState(false);
        throw error;
      }
    },
    [
      onActiveConversationChange,
      onConversationCreated,
      projectId,
      mode,
      sendMessage,
      setMessages,
      setPinned,
      setSendingState,
    ],
  );

  const handleStop = useCallback(() => {
    // Local useChat stream → abort the fetch (backend aborts the model on
    // disconnect, onFinish(isAbort) persists the partial).
    if (busy) {
      stop();
      return;
    }
    // Server-side build (dashboard first message): no fetch to abort, so ask
    // the backend to cancel the in-flight build and record the stop. Pass the
    // latest streamed parts (if any) so the model's partial output is kept.
    const convId = conversationIdRef.current;
    if (!convId) return;
    void (async () => {
      const stream = useMessagesStore
        .getState()
        .streamsByConversation.get(convId);
      const lastStreamMessage = stream && stream.size > 0
        ? [...stream.values()].at(-1)
        : undefined;
      const parts = lastStreamMessage?.parts ?? [];
      const content = textFromParts(
        (parts as UIMessage["parts"]).filter(
          (part) => part.type === "text",
        ),
      );
      try {
        await stopConversationGeneration(convId, content, parts);
      } catch (error) {
        console.error("[ChatPanel] failed to stop remote build:", error);
      } finally {
        useMessagesStore.getState().pruneStreams(convId);
        turnRef.current = null;
        setSendingState(false);
      }
    })();
  }, [busy, setSendingState, stop]);

  // Answering an `ask-user` card behaves like sending a message: the chosen
  // option (or typed answer) becomes the next user turn.
  const handleQuickReply = useCallback(
    (text: string) => {
      if (sendingRef.current) return;
      void handleSend({ text, attachments: [] }).catch(() => undefined);
    },
    [handleSend],
  );

  const generating = displaySending || awaitingAssistant;

  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="h-full space-y-3 overflow-y-auto px-4 py-4 [scrollbar-gutter:stable]"
        >
          {messages.length > 0 ? (
            <>
              {messages.map((message) =>
                isStreamMessage(message) ? (
                  <StreamMessageView
                    key={message.messageId}
                    message={message}
                    projectId={projectId}
                  />
                ) : (
                  <StoredMessageView
                    key={String(message.id)}
                    message={message}
                    projectId={projectId}
                    onOpenPath={handleOpenPath}
                  />
                ),
              )}
              {awaitingAssistant && lastIsUser && (
                <AssistantShell>
                  <Thinking />
                </AssistantShell>
              )}
            </>
          ) : displaySending ? (
            <AssistantShell>
              <Thinking label="Building" />
            </AssistantShell>
          ) : (
            <EmptyState />
          )}
        </div>

        {/* Scrolled up during/after a generation: one tap returns to the newest
            output instead of forcing the view back down while the user reads. */}
        {!pinned && (
          <button
            type="button"
            onClick={jumpToLatest}
            aria-label={
              generating
                ? "Jump to the current generation"
                : "Jump to the latest message"
            }
            className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] font-medium text-ink shadow-lg transition-colors duration-150 hover:bg-hover-2"
          >
            {generating ? (
              <>
                <LoaderGrid {...PATTERNS.Heart} />
                <span
                  className="bg-clip-text whitespace-nowrap text-transparent"
                  style={{
                    backgroundImage:
                      "linear-gradient(90deg, var(--ink-3) 35%, var(--ink) 50%, var(--ink-3) 65%)",
                    backgroundSize: "200% 100%",
                    animation: "shimmer-text 1.4s linear infinite",
                  }}
                >
                  Generating
                </span>
              </>
            ) : (
              <span className="whitespace-nowrap">Jump to latest</span>
            )}
            <ArrowDownIcon className="size-3.5 shrink-0 text-ink-3" />
          </button>
        )}
      </div>
      <div className="shrink-0 px-3 pb-3 pt-1">
        <PlanPanel plan={plan} conversationId={conversationId} />
        <AskPanel
          key={askKey}
          questions={askQuestions}
          conversationId={conversationId}
          onReply={handleQuickReply}
          disabled={displaySending}
        />
        <ChatComposer
          variant="Pill"
          value={input}
          onChange={setInput}
          onSend={handleSend}
          onStop={handleStop}
          sending={displaySending}
          projectId={projectId}
          mentions={mentions}
          onRemoveMention={removeMention}
          onOpenMention={handleOpenMention}
          mode={mode}
          onModeChange={setMode}
          modeDisabled={displaySending}
        />
      </div>
    </div>
  );
}