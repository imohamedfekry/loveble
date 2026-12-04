"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertCircle, Loader2, RotateCcw, X } from "lucide-react";
import { FileIcon } from "@react-symbols/icons/utils";

import { cn } from "@loveble/utils";

import { isImageFile } from "./composer-files";
import type { ComposerAttachment, ComposerVariant } from "./types";

/** Chip sitting on top of a preview; white so it reads on any image. */
const imageButtonClass = cn(
  "flex size-4 items-center justify-center rounded-full",
  "bg-white/90 text-neutral-900 shadow-sm",
  "transition-[background-color,scale] duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none",
  "hover:bg-white active:scale-[0.94]",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
);

/** Inline control inside a file pill; inherits the pill's text colour. */
const pillButtonClass = cn(
  "-m-0.5 flex size-4 shrink-0 items-center justify-center rounded",
  "transition-[background-color,color,scale] duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none",
  "active:scale-[0.94]",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
);

/**
 * The bar that reports an upload. Its width follows `progress`, and the
 * transition smooths the coarse steps the browser reports so it glides instead
 * of jumping between events. `tone` picks a treatment that survives both the
 * photo overlay and the pill background.
 */
function UploadBar({
  progress,
  tone,
}: {
  progress: number;
  tone: "media" | "inline";
}) {
  return (
    <div
      role="progressbar"
      aria-label="Upload progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress}
      className={cn(
        "absolute overflow-hidden rounded-full",
        tone === "media"
          ? "inset-x-1.5 bottom-1.5 h-1 bg-white/30"
          : "inset-x-1.5 bottom-[3px] h-[3px] bg-foreground/10",
      )}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-200 ease-(--ease-smooth-out) motion-reduce:transition-none",
          tone === "media" ? "bg-white" : "bg-primary",
        )}
        style={{ width: `${progress}%` }}
      />
    </div>
  );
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
  const reduce = useReducedMotion();

  if (attachments.length === 0) return null;

  const pill = variant === "Pill";

  return (
    <div className={cn("flex flex-wrap gap-1.5", pill ? "px-1" : "px-0.5")}>
      <AnimatePresence initial={false}>
        {attachments.map((attachment) => {
          const uploading = attachment.status === "uploading";
          const failed = attachment.status === "error";
          const isImage = isImageFile(attachment.file);

          const motionProps = {
            initial: reduce ? false : { opacity: 0, scale: 0.92 },
            animate: { opacity: 1, scale: 1 },
            exit: reduce ? undefined : { opacity: 0, scale: 0.92 },
            transition: {
              duration: reduce ? 0 : 0.15,
              ease: [0.22, 1, 0.36, 1] as const,
            },
          };

          // Upload → uploaded is the moment the user is waiting for, so the
          // overlay cross-fades instead of vanishing between two frames.
          const overlayMotion = {
            initial: reduce ? false : { opacity: 0 },
            animate: { opacity: 1 },
            exit: reduce ? undefined : { opacity: 0 },
            transition: { duration: reduce ? 0 : 0.15 },
          };

          // The object URL exists the moment the file is picked, so the preview
          // is rendered immediately and the upload progress sits on top of it
          // instead of replacing it with a spinner + filename.
          if (isImage && attachment.previewUrl) {
            return (
              <motion.div
                key={attachment.id}
                {...motionProps}
                title={failed ? attachment.error : attachment.file.name}
                aria-busy={uploading || undefined}
                className={cn(
                  "group relative h-16 w-24 shrink-0 overflow-hidden border",
                  "bg-foreground/[0.05] ring-1 ring-inset ring-foreground/10",
                  pill ? "rounded-xl" : "rounded-lg",
                  failed ? "border-destructive/50" : "border-border",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
                <img
                  src={attachment.previewUrl}
                  alt={attachment.file.name}
                  className="h-full w-full object-cover"
                />

                <AnimatePresence initial={false}>
                  {uploading && (
                    <motion.div
                      key="uploading"
                      {...overlayMotion}
                      className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 backdrop-blur-[1px]"
                    >
                      <Loader2 className="size-4 animate-spin text-white motion-reduce:hidden" />
                      <span className="text-[10px] font-medium tabular-nums text-white">
                        {attachment.progress}%
                      </span>
                      <UploadBar progress={attachment.progress} tone="media" />
                    </motion.div>
                  )}

                  {failed && (
                    <motion.div
                      key="failed"
                      {...overlayMotion}
                      className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/60 px-1 text-center"
                    >
                      <span className="text-[9px] font-medium leading-none text-white/85">
                        Upload failed
                      </span>
                      <button
                        type="button"
                        aria-label={`Retry ${attachment.file.name}`}
                        onClick={() => onRetry(attachment.id)}
                        className={cn(
                          "rounded-full bg-white px-1.5 py-[2px] text-[9px] font-semibold leading-none text-neutral-900",
                          "transition-[background-color,scale] duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none",
                          "hover:bg-white/85 active:scale-[0.96]",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70",
                        )}
                      >
                        Retry
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                <button
                  type="button"
                  aria-label={`Remove ${attachment.file.name}`}
                  onClick={() => onRemove(attachment.id)}
                  className={cn(imageButtonClass, "absolute right-1 top-1")}
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </motion.div>
            );
          }

          return (
            <motion.div
              key={attachment.id}
              {...motionProps}
              title={attachment.error}
              aria-busy={uploading || undefined}
              className={cn(
                "group relative flex items-center gap-1.5 overflow-hidden",
                "bg-foreground/[0.05] border border-border px-1.5 py-1",
                "text-[11.5px] text-foreground",
                failed &&
                  "border-destructive/40 bg-destructive/[0.06] text-destructive",
                pill ? "rounded-full" : "rounded-lg",
                uploading && "pb-1.5",
              )}
            >
              <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                {uploading ? (
                  <Loader2 className="size-3 animate-spin text-muted-foreground motion-reduce:hidden" />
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

              <span className="max-w-36 truncate">{attachment.file.name}</span>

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
                    pillButtonClass,
                    "text-destructive/80 hover:bg-destructive/10 hover:text-destructive",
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
                  pillButtonClass,
                  "text-muted-foreground hover:bg-foreground/10 hover:text-foreground",
                )}
              >
                <X className="h-2.5 w-2.5" />
              </button>

              {uploading && <UploadBar progress={attachment.progress} tone="inline" />}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
