"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import { DEFAULT_EFFORT, MODELS, SOURCES } from "./composer-data";
import { isImageFile } from "./composer-files";
import { fileMention } from "@/lib/chat-context";
import {
  confirmChatUpload,
  deleteChatUpload,
  presignChatUpload,
  uploadFileToS3,
} from "@/lib/api/apis/storage";
import { ApiError } from "@/lib/api/api-fetch";
import { useChatContextStore } from "@/store/chat-context.store";
import { useFilesStore } from "@/store/file.store";
import type { ProjectFileType } from "@/lib/api/apis/files/types";
import type {
  ComposerAttachment,
  ComposerMenuType,
  ComposerModel,
  ComposerRow,
  ComposerSendPayload,
} from "./types";

const EMPTY_FILES: ProjectFileType[] = [];

/** Mirrors the backend limit; the server rejects anything larger anyway. */
const MAX_ATTACHMENTS = 5;

type SpeechRecognitionType = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionType;

function getSpeechRecognition(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  return (
    (window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor })
      .SpeechRecognition ??
    (window as unknown as {
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    }).webkitSpeechRecognition ??
    null
  );
}

function joinTranscript(...parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

function createAttachment(file: File): ComposerAttachment {
  return {
    id: `${file.name}-${file.size}-${file.lastModified}`,
    file,
    // Set synchronously: the preview is visible before the upload starts.
    previewUrl: isImageFile(file) ? URL.createObjectURL(file) : undefined,
    status: "uploading",
    progress: 0,
  };
}

function uploadErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Upload failed. Please try again.";
}

function parseToken(draft: string) {
  const match = /(^|\s)@([\w./-]*)$/.exec(draft);

  if (!match) return null;

  return {
    query: match[2].toLowerCase(),
    start: match.index + match[1].length,
  };
}

function resolveDirectory(
  query: string,
  byParent: Map<string | null, ProjectFileType[]>,
): {
  parentId: string | null;
  parentPath: string;
  filter: string | null;
} {
  const segments = query
    .split("/")
    .filter((segment) => segment.length > 0);
  let parentId: string | null = null;
  const trail: string[] = [];
  let filter: string | null = null;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    const children: ProjectFileType[] = byParent.get(parentId) ?? [];
    const folder: ProjectFileType | undefined = children.find(
      (child) => child.type === "folder" && child.name === segment,
    );
    if (!folder) {
      filter = segments.slice(i).join("/");
      break;
    }
    trail.push(folder.name);
    parentId = folder.id;
  }

  return { parentId, parentPath: trail.join("/"), filter };
}

export function useChatComposer({
  value,
  onChange,
  onSend,
  mentionCount = 0,
  projectId,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend?: (payload: ComposerSendPayload) => void | Promise<void>;
  mentionCount?: number;
  projectId?: string;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const [model, setModel] = useState(MODELS[1]);
  const [effort, setEffort] = useState(DEFAULT_EFFORT);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [listening, setListening] = useState(false);

  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  const uploadsRef = useRef(new Map<string, Promise<void>>());
  // One controller per attachment so removing it can stop the XHR immediately.
  const abortsRef = useRef(new Map<string, AbortController>());
  // The presigned key, recorded synchronously the moment it exists. Removing a
  // file mid-upload still needs the key to clean up the stored object.
  const uploadKeysRef = useRef(new Map<string, string>());
  // Guards against a second submit while the first one is still waiting on an
  // in-flight upload; without it a fast double-click can create two projects.
  const sendingRef = useRef(false);
  const fileErrorTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (fileErrorTimerRef.current !== null) {
        window.clearTimeout(fileErrorTimerRef.current);
      }
    },
    [],
  );

  // Object URLs only exist for the local preview; release any still attached
  // when the composer goes away (switching conversations, closing the page).
  // Uploads still in flight are aborted so they cannot finish and store a file
  // nobody will send. Already-uploaded files are left alone on purpose: the
  // composer can unmount right after a successful send, and those keys are now
  // referenced by the message.
  useEffect(
    () => () => {
      attachmentsRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      abortsRef.current.forEach((controller) => controller.abort());
      abortsRef.current.clear();
    },
    [],
  );

  const recognitionRef = useRef<SpeechRecognitionType | null>(null);
  const isListeningRef = useRef(false);
  const baseRef = useRef("");
  const sessionRef = useRef("");
  const restartTimerRef = useRef<number | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const token = dismissed ? null : parseToken(value);

  const projectFiles = useFilesStore((state) =>
    projectId ? state.files[projectId] : undefined
  ) ?? EMPTY_FILES;

  const filesByParent = useMemo(() => {
    const byId = new Map(projectFiles.map((file) => [file.id, file]));
    const byParent = new Map<string | null, ProjectFileType[]>();
    for (const file of projectFiles) {
      const children = byParent.get(file.parentId) ?? [];
      children.push(file);
      byParent.set(file.parentId, children);
    }
    const pathOf = (file: ProjectFileType): string => {
      const segments: string[] = [];
      let current: ProjectFileType | undefined = file;
      while (current) {
        segments.unshift(current.name);
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
      return segments.join("/");
    };
    return { byParent, pathOf };
  }, [projectFiles]);

  const menu: ComposerMenuType = token
    ? projectId
      ? "files"
      : "at"
    : null;

  const query = token?.query ?? "";

  const fileRows: ComposerRow[] = useMemo(() => {
    if (menu !== "files") return [];

    const { byParent, pathOf } = filesByParent;

    // Treat the text after `@` as a directory path: resolve as deep as it
    // matches folder names, then list the children of that folder. Any
    // remaining segment becomes a name filter on the current folder.
    const { parentId, filter } = resolveDirectory(query, byParent);

    const candidates = [...(byParent.get(parentId) ?? [])];
    const lowered = filter?.toLowerCase();
    const visible = lowered
      ? candidates.filter((child) =>
          child.name.toLowerCase().includes(lowered)
        )
      : candidates;

    visible.sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === "folder" ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });

    return visible.map((file) => ({
      key: file.id,
      name: file.name,
      desc: pathOf(file),
      fileType: file.type,
    }));
  }, [menu, filesByParent, query]);

  const rows: ComposerRow[] = useMemo(() => {
    if (menu === "files") {
      return fileRows;
    }

    if (menu === "at") {
      return SOURCES
        .filter((source) => source.name.toLowerCase().includes(query))
        .map((source) => ({
          key: source.key,
          name: source.name,
          desc: source.desc,
        }));
    }

    return [];
  }, [menu, query, fileRows]);

  const canSend =
    value.trim().length > 0 ||
    attachments.length > 0 ||
    mentionCount > 0;

  const menuQueryKey = `${menu ?? ""}|${query ?? ""}|${rows.length}`;
  const [prevMenuQueryKey, setPrevMenuQueryKey] = useState(menuQueryKey);

  if (prevMenuQueryKey !== menuQueryKey) {
    setPrevMenuQueryKey(menuQueryKey);
    setActive(0);
  }

  const focusInput = useCallback(() => {
    inputRef.current?.focus();
  }, []);

  const flashFileError = useCallback((message: string) => {
    setFileError(message);

    if (fileErrorTimerRef.current !== null) {
      window.clearTimeout(fileErrorTimerRef.current);
    }
    fileErrorTimerRef.current = window.setTimeout(() => {
      fileErrorTimerRef.current = null;
      setFileError(null);
    }, 4000);
  }, []);

  const updateAttachment = useCallback(
    (id: string, patch: Partial<ComposerAttachment>) => {
      setAttachments((current) =>
        current.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
      );
    },
    [],
  );

  /**
   * Presign → direct upload → confirm. Runs as soon as the file is picked, so
   * pressing send never waits on the network and a failure is visible while
   * the user is still typing.
   */
  const startUpload = useCallback(
    (attachment: ComposerAttachment) => {
      const { id, file } = attachment;
      const controller = new AbortController();
      abortsRef.current.set(id, controller);

      const task = (async () => {
        try {
          const ticket = await presignChatUpload(
            { name: file.name, size: file.size },
            controller.signal,
          );
          // Record the key before the bytes go up: if the user removes the
          // file now, this is what we delete from the bucket.
          uploadKeysRef.current.set(id, ticket.data.key);
          updateAttachment(id, { key: ticket.data.key });

          await uploadFileToS3(
            ticket.data,
            file,
            (progress) => updateAttachment(id, { progress }),
            controller.signal,
          );
          const confirmed = await confirmChatUpload(
            ticket.data.key,
            controller.signal,
          );

          updateAttachment(id, {
            status: "uploaded",
            progress: 100,
            key: confirmed.data.key,
          });
        } catch (error) {
          // A cancel is not a failure: the attachment is already gone from the
          // list, so there is nothing to mark.
          if (controller.signal.aborted) return;

          updateAttachment(id, {
            status: "error",
            error: uploadErrorMessage(error),
          });
        } finally {
          abortsRef.current.delete(id);
          uploadsRef.current.delete(id);
        }
      })();

      uploadsRef.current.set(id, task);
      return task;
    },
    [updateAttachment],
  );

  const addFiles = useCallback(
    (files: FileList | File[]) => {
      // Attachments work in every composer: inside a project the message is
      // written to the conversation, on the dashboard it starts a new project
      // with the files as the first turn.
      const incoming = Array.from(files);
      if (!incoming.length) return;

      const room = MAX_ATTACHMENTS - attachmentsRef.current.length;
      if (room <= 0) {
        flashFileError(
          `You can attach up to ${MAX_ATTACHMENTS} files per message.`,
        );
        return;
      }
      if (incoming.length > room) {
        flashFileError(
          `Only ${MAX_ATTACHMENTS} files can be attached per message.`,
        );
      }

      const existing = new Set(
        attachmentsRef.current.map((item) => item.id),
      );
      const next = incoming
        .slice(0, room)
        .map(createAttachment)
        .filter((item) => !existing.has(item.id));

      if (!next.length) return;

      setAttachments((current) => [...current, ...next]);
      next.forEach((attachment) => void startUpload(attachment));
    },
    [flashFileError, startUpload],
  );

  const removeAttachment = useCallback((id: string) => {
    // The message is already being written with these keys; deleting the
    // objects now would break the attachment it references.
    if (sendingRef.current) return;

    const target = attachmentsRef.current.find((item) => item.id === id);
    if (!target) return;

    // Stop an in-flight upload first; otherwise it can still finish and store
    // the file after the user removed it.
    abortsRef.current.get(id)?.abort();
    abortsRef.current.delete(id);

    if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);

    // Best-effort cleanup of the stored object. The key is recorded as soon as
    // presign resolves, so this also covers removal mid-upload. Failures are
    // ignored: the file is already gone from the composer, and a missing
    // object is not an error.
    const key = uploadKeysRef.current.get(id) ?? target.key;
    uploadKeysRef.current.delete(id);
    if (key) void deleteChatUpload(key).catch(() => {});

    setAttachments((current) => current.filter((item) => item.id !== id));
  }, []);

  const retryAttachment = useCallback(
    (id: string) => {
      if (sendingRef.current) return;

      const target = attachmentsRef.current.find((item) => item.id === id);
      if (!target || uploadsRef.current.has(id)) return;

      // A failed attempt may still have stored an object (the upload finished
      // but confirm did not). Drop it before starting a fresh key.
      const previousKey = uploadKeysRef.current.get(id) ?? target.key;
      uploadKeysRef.current.delete(id);
      if (previousKey) void deleteChatUpload(previousKey).catch(() => {});

      const next: ComposerAttachment = {
        ...target,
        status: "uploading",
        progress: 0,
        key: undefined,
        error: undefined,
      };

      updateAttachment(id, next);
      void startUpload(next);
    },
    [startUpload, updateAttachment],
  );

  const rebaseSession = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!isListeningRef.current || !recognition) return;
    try {
      recognition.abort();
    } catch {
      /* not started yet */
    }
  }, []);

  const applyExternalChange = useCallback(
    (next: string) => {
      onChange(next);
      if (isListeningRef.current) {
        baseRef.current = next;
        sessionRef.current = "";
        rebaseSession();
      }
    },
    [onChange, rebaseSession],
  );

  const send = useCallback(async () => {
    if (!canSend || sendingRef.current) return;
    sendingRef.current = true;

    try {
      // Attachments are uploaded on pick; wait out the tail instead of blocking
      // the button, so a small file never makes the composer feel stuck.
      const pending = [...uploadsRef.current.values()];
      if (pending.length > 0) {
        await Promise.allSettled(pending);
      }

      const current = attachmentsRef.current;
      if (current.some((item) => item.status === "error")) {
        flashFileError("Remove or retry the failed attachments before sending.");
        return;
      }
      if (current.some((item) => item.status !== "uploaded")) return;

      try {
        await onSend?.({
          text: value.trim(),
          attachments: current.map((item) => ({
            key: item.key!,
            name: item.file.name,
          })),
        });
      } catch {
        // The send failed (network or API): keep the text and the pills so
        // nothing the user typed is lost.
        return;
      }

      // The send succeeded, so these keys now belong to the message. Drop only
      // the attachments that were sent — anything added while the request was
      // in flight stays for the next message — and never delete from the bucket.
      const sentIds = new Set(current.map((item) => item.id));
      setAttachments((list) => {
        const remaining: ComposerAttachment[] = [];
        for (const item of list) {
          if (sentIds.has(item.id)) {
            if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
            continue;
          }
          remaining.push(item);
        }
        return remaining;
      });
      for (const id of sentIds) {
        uploadKeysRef.current.delete(id);
        abortsRef.current.delete(id);
      }

      applyExternalChange("");
    } finally {
      sendingRef.current = false;
    }
  }, [
    applyExternalChange,
    canSend,
    flashFileError,
    onSend,
    value,
  ]);

  const pick = useCallback(
    (row: ComposerRow) => {
      if (menu === "files") {
        const file = projectFiles.find((item) => item.id === row.key);

        if (file) {
          useChatContextStore.getState().add(fileMention(file));
        }

        applyExternalChange(
          value.slice(0, token?.start ?? value.length)
        );

        setDismissed(false);
        requestAnimationFrame(focusInput);

        return;
      }

      const source = SOURCES.find((item) => item.key === row.key);

      if (source?.attach) {
        applyExternalChange(
          value.slice(0, token?.start ?? value.length)
        );

        setDismissed(false);

        return;
      }

      applyExternalChange(
        `${token ? value.slice(0, token.start) : value}@${row.name} `
      );

      setDismissed(false);
      requestAnimationFrame(focusInput);
    },
    [applyExternalChange, focusInput, menu, projectFiles, token, value],
  );

  const descend = useCallback(
    (row: ComposerRow) => {
      if (menu !== "files" || !token) return;

      const { parentPath } = resolveDirectory(query, filesByParent.byParent);
      const nextQuery = `${parentPath ? `${parentPath}/` : ""}${row.name}/`;

      applyExternalChange(
        `${value.slice(0, token.start)}@${nextQuery}`,
      );

      setDismissed(false);
      requestAnimationFrame(focusInput);
    },
    [
      applyExternalChange,
      filesByParent,
      focusInput,
      menu,
      query,
      token,
      value,
    ],
  );

  const selectModel = useCallback(
    (next: ComposerModel) => {
      setModel(next);
      requestAnimationFrame(focusInput);
    },
    [focusInput]
  );

  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const audioLevelRef = useRef(0);

  const stopAudioAnalysis = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    analyserRef.current = null;
    audioLevelRef.current = 0;
  }, []);

  const startAudioAnalysis = useCallback(async () => {
    if (streamRef.current || !isListeningRef.current) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      if (!isListeningRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;

      const audioContext = new AudioContext();
      audioContextRef.current = audioContext;
      void audioContext.resume();

      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(dataArray);
        const avg =
          dataArray.reduce((total, value) => total + value, 0) /
          dataArray.length;
        audioLevelRef.current = Math.min(1, avg / 128);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (error) {
      console.warn("[composer] Microphone access denied:", error);
    }
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const resetDictationRefs = useCallback(() => {
    baseRef.current = "";
    sessionRef.current = "";
    clearRestartTimer();
  }, [clearRestartTimer]);

  const stopDictation = useCallback(() => {
    isListeningRef.current = false;
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onstart = null;
      recognition.onend = null;
      recognition.onerror = null;
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
    }
    stopAudioAnalysis();
    resetDictationRefs();
    setListening(false);
  }, [resetDictationRefs, stopAudioAnalysis]);

  const startDictation = useCallback(() => {
    if (isListeningRef.current) {
      stopDictation();
      return;
    }

    const SpeechRecognition = getSpeechRecognition();
    if (!SpeechRecognition) {
      console.warn("[composer] Speech recognition not supported");
      return;
    }

    baseRef.current = valueRef.current;
    sessionRef.current = "";
    clearRestartTimer();

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "ar-EG";

    recognition.onstart = () => {
      if (!isListeningRef.current || recognitionRef.current !== recognition) {
        return;
      }
      startAudioAnalysis();
    };

    recognition.onresult = (event) => {
      const finals: string[] = [];
      const interims: string[] = [];

      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finals.push(result[0].transcript);
        } else {
          interims.push(result[0].transcript);
        }
      }

      sessionRef.current = joinTranscript(...finals);

      const display = joinTranscript(
        baseRef.current,
        sessionRef.current,
        ...interims
      );
      if (display) {
        onChange(display);
      }
    };

    recognition.onend = () => {
      if (!isListeningRef.current || recognitionRef.current !== recognition) {
        return;
      }

      baseRef.current = joinTranscript(baseRef.current, sessionRef.current);
      sessionRef.current = "";

      onChange(baseRef.current);

      clearRestartTimer();
      restartTimerRef.current = window.setTimeout(() => {
        restartTimerRef.current = null;
        if (!isListeningRef.current || recognitionRef.current !== recognition) {
          return;
        }
        try {
          recognition.start();
        } catch {
          /* already started */
        }
      }, 150);
    };

    recognition.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") {
        return;
      }

      console.error("[composer] Speech recognition error:", event.error);
      isListeningRef.current = false;
      recognitionRef.current = null;
      stopAudioAnalysis();
      resetDictationRefs();
      setListening(false);
    };

    recognitionRef.current = recognition;
    isListeningRef.current = true;
    setListening(true);
    recognition.start();
  }, [
    clearRestartTimer,
    onChange,
    resetDictationRefs,
    startAudioAnalysis,
    stopAudioAnalysis,
    stopDictation,
  ]);

  useEffect(() => {
    return () => {
      isListeningRef.current = false;
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (recognition) {
        recognition.onresult = null;
        recognition.onstart = null;
        recognition.onend = null;
        recognition.onerror = null;
        try {
          recognition.abort();
        } catch {
          /* already stopped */
        }
      }
      stopAudioAnalysis();
      resetDictationRefs();
    };
  }, [resetDictationRefs, stopAudioAnalysis]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (menu && rows.length > 0) {
        if (
          event.key === "ArrowDown" ||
          event.key === "ArrowUp"
        ) {
          event.preventDefault();

          setActive(
            (current) =>
              (current +
                (event.key === "ArrowDown"
                  ? 1
                  : rows.length - 1)) %
              rows.length
          );

          return;
        }

        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();

          if (rows[active]) {
            pick(rows[active]);
          }

          return;
        }

        if (event.key === "Tab") {
          event.preventDefault();

          const row = rows[active];

          if (row) {
            if (menu === "files" && row.fileType === "folder") {
              descend(row);
            } else {
              pick(row);
            }
          }

          return;
        }
      }

      if (event.key === "Escape" && menu) {
        event.preventDefault();
        setDismissed(true);
      }
    },
    [active, descend, menu, pick, rows]
  );

  const handleChange = useCallback(
    (nextValue: string) => {
      applyExternalChange(nextValue);
      setDismissed(false);
    },
    [applyExternalChange]
  );

  return {
    inputRef,

    model,
    selectModel,
    effort,
    setEffort,

    attachments,
    addFiles,
    removeAttachment,
    retryAttachment,
    fileError,

    connected,
    setConnected,

    active,
    setActive,

    menu,
    rows,

    canSend,

    handleChange,
    handleKeyDown,

    pick,
    send,

    listening,
    startDictation,
    audioLevelRef,

    focusInput,
  };
}
