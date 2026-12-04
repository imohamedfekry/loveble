"use client";

import { AlertCircle, Loader2, RotateCcw, X } from "lucide-react";
import { FileIcon } from "@react-symbols/icons/utils";

import { cn } from "@loveble/utils";

import type { ComposerAttachment, ComposerVariant } from "./types";

function isImageFile(file: File): boolean {
  return file.type.startsWith("image/");
}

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

        return (
          <div
            key={attachment.id}
            title={attachment.error}
            className={cn(
              "group flex items-center gap-1.5",
              "bg-foreground/[0.05] border border-border px-1.5 py-1",
              "text-[11.5px] text-foreground",
              failed && "border-destructive/40 bg-destructive/[0.06] text-destructive",
              pill ? "rounded-full" : "rounded-lg",
              isImage && !uploading && !failed && "h-16 w-24"
            )}
          >
            {isImage && attachment.previewUrl && !uploading && !failed ? (
              <div className="relative h-full w-full shrink-0 overflow-hidden rounded-md">
                {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
                <img
                  src={attachment.previewUrl}
                  alt={attachment.file.name}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 flex items-center justify-center gap-1">
                  {uploading && (
                    <Loader2 className="size-4 animate-spin text-white/80" />
                  )}
                  {failed && <AlertCircle className="size-4 text-white/80" />}
                </div>
              </div>
            ) : (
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
            )}

            {!isImage || uploading || failed ? (
              <span className="max-w-36 truncate">
                {attachment.file.name}
              </span>
            ) : null}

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
