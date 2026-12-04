"use client";

import { AlertCircle, Loader2, RotateCcw, X } from "lucide-react";
import { FileIcon } from "@react-symbols/icons/utils";

import { cn } from "@loveble/utils";

import { isImageFile } from "./composer-files";
import type { ComposerAttachment, ComposerVariant } from "./types";

/** Small chip used for the retry/remove controls sitting on top of a preview. */
const overlayButtonClass = cn(
  "flex size-4 items-center justify-center rounded-full",
  "bg-background/85 text-foreground shadow-sm backdrop-blur-sm",
  "transition-[background-color,color,scale] duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none",
  "hover:bg-background active:scale-[0.96]",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
);

export function ComposerAttachments({
  attachments,
  variant,
  onRemove,
  onRetry,
}: {
  attachments: ComposerAttachment[];
  variant: ComposerVariant;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
}) {
  if (attachments.length === 0) return null;

  const pill = variant === "Pill";

  return (
    <div
      className={cn(
        "flex flex-wrap gap-1.5",
        pill ? "px-1" : "px-0.5"
      )}
    >
      {attachments.map((attachment) => {
        const uploading = attachment.status === "uploading";
        const failed = attachment.status === "error";
        const isImage = isImageFile(attachment.file);

        // The object URL exists the moment the file is picked, so the preview
        // is rendered immediately and the upload progress sits on top of it
        // instead of replacing it with a spinner + filename.
        if (isImage && attachment.previewUrl) {
          return (
            <div
              key={attachment.id}
              title={failed ? attachment.error : attachment.file.name}
              className={cn(
                "group relative h-16 w-24 shrink-0 overflow-hidden border",
                "bg-foreground/[0.05]",
                pill ? "rounded-xl" : "rounded-lg",
                failed ? "border-destructive/50" : "border-border",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
              <img
                src={attachment.previewUrl}
                alt={attachment.file.name}
                className={cn(
                  "h-full w-full object-cover",
                  (uploading || failed) && "opacity-70"
                )}
              />

              {uploading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 bg-background/40 backdrop-blur-[1px]">
                  <Loader2 className="size-4 animate-spin text-foreground" />
                  <span className="text-[10px] font-medium tabular-nums text-foreground">
                    {attachment.progress}%
                  </span>
                </div>
              )}

              {failed && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 bg-destructive/45 text-white">
                  <AlertCircle className="size-4" />
                  <span className="text-[9px] font-medium">Failed</span>
                </div>
              )}

              <div className="absolute right-1 top-1 flex items-center gap-1">
                {failed && (
                  <button
                    type="button"
                    aria-label={`Retry ${attachment.file.name}`}
                    onClick={() => onRetry(attachment.id)}
                    className={overlayButtonClass}
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Remove ${attachment.file.name}`}
                  onClick={() => onRemove(attachment.id)}
                  className={overlayButtonClass}
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            </div>
          );
        }

        return (
          <div
            key={attachment.id}
            title={attachment.error}
            className={cn(
              "group flex items-center gap-1.5",
              "bg-foreground/[0.05] border border-border px-1.5 py-1",
              "text-[11.5px] text-foreground",
              failed && "border-destructive/40 bg-destructive/[0.06] text-destructive",
              pill ? "rounded-full" : "rounded-lg"
            )}
          >
            <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
              {uploading ? (
                <Loader2 className="size-3 animate-spin text-muted-foreground" />
              ) : failed ? (
                <AlertCircle className="size-3.5 shrink-0" />
              ) : (
                <FileIcon
                  fileName={attachment.file.name}
                  autoAssign
                  className="size-3.5 shrink-0"
                />
              )}
            </span>

            <span className="max-w-36 truncate">
              {attachment.file.name}
            </span>

            {uploading && (
              <span className="tabular-nums text-[10.5px] text-muted-foreground">
                {attachment.progress}%
              </span>
            )}

            {failed && (
              <button
                type="button"
                aria-label={`Retry ${attachment.file.name}`}
                onClick={() => onRetry(attachment.id)}
                className={cn(
                  "-m-0.5 flex size-4 items-center justify-center",
                  "text-destructive/80 transition-[background-color,color,scale] duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none",
                  "hover:bg-destructive/10 hover:text-destructive",
                  "active:scale-[0.96]",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
                  pill ? "rounded-full" : "rounded"
                )}
              >
                <RotateCcw className="h-2.5 w-2.5" />
              </button>
            )}

            <button
              type="button"
              aria-label={`Remove ${attachment.file.name}`}
              onClick={() => onRemove(attachment.id)}
              className={cn(
                "-m-0.5 flex size-4 items-center justify-center",
                "text-muted-foreground transition-[background-color,color,scale] duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none",
                "hover:bg-foreground/10 hover:text-foreground",
                "active:scale-[0.96]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
                pill ? "rounded-full" : "rounded"
              )}
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
