"use client";

import { useEffect, useState } from "react";
import { Streamdown } from "streamdown";
import { code } from "@streamdown/code";
import { FileIcon, FolderIcon } from "@react-symbols/icons/utils";

import { cn } from "@loveble/utils";

import { chatAttachmentUrls } from "@/lib/api/apis/storage";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { MENTION_PATTERN } from "@/lib/chat-context";
import { Message } from "@/store/messages.store";

interface UserMessageProps {
  message: Message;
  onOpenPath?: (path: string) => void;
}

type MessageFilePart = {
  type: "file";
  key: string;
  name: string;
  mediaType?: string;
  kind?: "image" | "text" | "document";
};

function parseMentions(content: string) {
  const mentions = Array.from(content.matchAll(MENTION_PATTERN)).map(
    (match) => match[1],
  );
  const text = content
    .replace(MENTION_PATTERN, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { mentions, text };
}

function mentionMeta(token: string) {
  const isFolder = token.endsWith("/");
  const clean = isFolder ? token.slice(0, -1) : token;
  const [path] = clean.split(":");
  const name = path.split("/").pop() || path;
  return { isFolder, name, path };
}

/** File parts are written by the server; anything else is ignored here. */
function fileParts(parts?: unknown[]): MessageFilePart[] {
  if (!Array.isArray(parts)) return [];

  return parts.filter((part): part is MessageFilePart => {
    if (!part || typeof part !== "object") return false;
    const candidate = part as Partial<MessageFilePart>;
    return (
      candidate.type === "file" &&
      typeof candidate.key === "string" &&
      typeof candidate.name === "string"
    );
  });
}

function MessageAttachments({
  files,
  className,
}: {
  files: MessageFilePart[];
  className?: string;
}) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ src: string; name: string } | null>(
    null,
  );
  const imageKeys = files
    .filter((file) => file.kind === "image")
    .map((file) => file.key);
  const imageKeySignature = imageKeys.join("|");

  // The bucket is private, so images need short-lived signed URLs. They are
  // fetched once per message; text and document files render as plain pills.
  useEffect(() => {
    if (imageKeys.length === 0) return;

    let cancelled = false;
    void chatAttachmentUrls(imageKeys)
      .then((next) => {
        if (!cancelled) setUrls(next);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keys are the id
  }, [imageKeySignature]);

  return (
    <>
      <div className={cn("flex flex-wrap gap-1.5", className)}>
        {files.map((file) => {
          const previewUrl = file.kind === "image" ? urls[file.key] : undefined;

          if (previewUrl) {
            return (
              <button
                key={file.key}
                type="button"
                onClick={() => setPreview({ src: previewUrl, name: file.name })}
                title={file.name}
                className="block cursor-zoom-in overflow-hidden rounded-lg border border-primary-foreground/20 transition-opacity duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground/70"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL */}
                <img
                  src={previewUrl}
                  alt={file.name}
                  draggable="false"
                  className="h-24 w-auto max-w-[180px] object-cover"
                />
              </button>
            );
          }

          return (
            <span
              key={file.key}
              title={file.name}
              className="inline-flex max-w-52 items-center gap-1.5 rounded-md bg-primary-foreground/15 px-1.5 py-0.5 text-[11.5px]"
            >
              <FileIcon
                fileName={file.name}
                autoAssign
                className="size-3.5 shrink-0"
              />
              <span className="truncate">{file.name}</span>
            </span>
          );
        })}
      </div>

      <ImageLightbox
        open={Boolean(preview)}
        src={preview?.src ?? ""}
        name={preview?.name ?? ""}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
      />
    </>
  );
}

export function UserMessage({ message, onOpenPath }: UserMessageProps) {
  const raw = message.content?.trim() ?? "";
  const files = fileParts(message.parts);
  if (!raw && files.length === 0) return null;

  const { mentions, text } = parseMentions(raw);

  return (
    <div className="flex justify-end">
      <div className="min-w-0 rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-[13.5px] leading-relaxed text-primary-foreground shadow-hairline">
        {text && (
          <Streamdown
            mode="static"
            dir="auto"
            plugins={{ code }}
            shikiTheme={["github-light", "github-dark"]}
            codeBlockMaxHeight={320}
            className="[overflow-wrap:anywhere] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_[data-streamdown=link]]:text-primary-foreground! [&_[data-streamdown=link]]:underline [&_[data-streamdown=link]]:underline-offset-2 [&_pre]:my-1.5 [&_code]:font-mono"
          >
            {text}
          </Streamdown>
        )}

        {files.length > 0 && (
          <MessageAttachments files={files} className={cn(text && "mt-2")} />
        )}

        {mentions.length > 0 && (
          <div
            className={cn(
              "flex flex-wrap gap-1.5",
              (text || files.length > 0) && "mt-2",
            )}
          >
            {mentions.map((mention, index) => {
              const { isFolder, name, path } = mentionMeta(mention);
              const openable = Boolean(onOpenPath) && !isFolder;

              return (
                <button
                  key={`${mention}-${index}`}
                  type="button"
                  disabled={!openable}
                  onClick={() => openable && onOpenPath?.(path)}
                  title={openable ? `Open ${mention}` : mention}
                  className={cn(
                    "inline-flex max-w-full items-center gap-1 rounded-md bg-primary-foreground/15 px-1.5 py-0.5 text-[11.5px]",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
                    openable
                      ? "cursor-pointer transition-colors duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none hover:bg-primary-foreground/25"
                      : "cursor-default"
                  )}
                >
                  <span className="flex size-3.5 shrink-0 items-center justify-center">
                    {isFolder ? (
                      <FolderIcon
                        folderName={name}
                        className="size-3.5 shrink-0"
                      />
                    ) : (
                      <FileIcon
                        fileName={name}
                        autoAssign
                        className="size-3.5 shrink-0"
                      />
                    )}
                  </span>
                  <span className="truncate">{mention}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
