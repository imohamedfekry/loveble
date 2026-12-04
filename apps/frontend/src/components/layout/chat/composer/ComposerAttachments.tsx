"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Maximize2, X } from "lucide-react";
import { FileIcon } from "@react-symbols/icons/utils";

import { cn } from "@loveble/utils";

import { ImageLightbox } from "@/components/ui/image-lightbox";
import { isImageFile } from "./composer-files";
import type { ComposerAttachment, ComposerVariant } from "./types";

/** Chip sitting on top of a tile; white so it reads on any image. */
const tileButtonClass = cn(
  "flex size-4 items-center justify-center rounded-full",
  "bg-white/90 text-neutral-900 shadow-sm",
  "transition-[background-color,scale] duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none",
  "hover:bg-white active:scale-[0.94]",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70",
);

/**
 * Progress drawn as a ring around the tile, the way a story ring fills: the
 * brand colour sweeps clockwise from the top while the rest stays as a track.
 * Two mask layers keep the paint to the 2px border area only.
 */
function UploadRing({
  progress,
  tone,
}: {
  progress: number;
  tone: "media" | "inline";
}) {
  const track =
    tone === "media"
      ? "rgba(255, 255, 255, 0.32)"
      : "color-mix(in oklab, var(--foreground) 14%, transparent)";

  return (
    <div
      role="progressbar"
      aria-label="Upload progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress}
      className="pointer-events-none absolute inset-0 rounded-[inherit]"
      style={{
        padding: 2,
        background: `conic-gradient(var(--primary) ${progress}%, ${track} 0)`,
        WebkitMaskImage: "linear-gradient(#000 0 0), linear-gradient(#000 0 0)",
        WebkitMaskClip: "content-box, border-box",
        WebkitMaskComposite: "xor",
        maskImage: "linear-gradient(#000 0 0), linear-gradient(#000 0 0)",
        maskClip: "content-box, border-box",
        maskComposite: "exclude",
      }}
    />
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
  const [previewId, setPreviewId] = useState<string | null>(null);

  if (attachments.length === 0) return null;

  const pill = variant === "Pill";
  // Only a photo that finished uploading can be opened, and only while it is
  // still in the list — removing it closes the preview by itself.
  const previewed = attachments.find(
    (item) => item.id === previewId && item.previewUrl,
  );

  const overlayMotion = {
    initial: reduce ? false : { opacity: 0 },
    animate: { opacity: 1 },
    exit: reduce ? undefined : { opacity: 0 },
    transition: { duration: reduce ? 0 : 0.15 },
  };

  return (
    <>
      <div className={cn("flex flex-wrap gap-1.5", pill ? "px-1" : "px-0.5")}>
        <AnimatePresence initial={false}>
          {attachments.map((attachment) => {
            const uploading = attachment.status === "uploading";
            const failed = attachment.status === "error";
            const uploaded = attachment.status === "uploaded";
            const isImage = isImageFile(attachment.file);
            const showImage = isImage && Boolean(attachment.previewUrl);

            const motionProps = {
              initial: reduce ? false : { opacity: 0, scale: 0.92 },
              animate: { opacity: 1, scale: 1 },
              exit: reduce ? undefined : { opacity: 0, scale: 0.92 },
              transition: {
                duration: reduce ? 0 : 0.15,
                ease: [0.22, 1, 0.36, 1] as const,
              },
            };

            return (
              <motion.div
                key={attachment.id}
                {...motionProps}
                title={failed ? attachment.error : attachment.file.name}
                aria-busy={uploading || undefined}
                className={cn(
                  "group relative h-16 w-24 shrink-0 overflow-hidden border",
                  "bg-foreground/[0.05] text-foreground",
                  pill ? "rounded-xl" : "rounded-lg",
                  failed ? "border-destructive/50" : "border-border",
                )}
              >
                {showImage ? (
                  // The object URL exists the moment the file is picked, so the
                  // preview is there before a single byte is uploaded.
                  // eslint-disable-next-line @next/next/no-img-element -- local object URL
                  <img
                    src={attachment.previewUrl}
                    alt={attachment.file.name}
                    draggable="false"
                    className={cn(
                      "absolute inset-0 h-full w-full object-cover",
                      uploaded &&
                        "transition-transform duration-(--duration-fast) ease-(--ease-smooth-out) motion-reduce:transition-none group-hover:scale-[1.04]",
                    )}
                  />
                ) : (
                  <div
                    className={cn(
                      "flex h-full w-full flex-col items-center justify-center gap-1 px-1.5",
                      // The failure overlay carries its own text; keeping the
                      // filename underneath would show through it.
                      failed && "opacity-0",
                    )}
                  >
                    <FileIcon
                      fileName={attachment.file.name}
                      autoAssign
                      className="size-5 shrink-0"
                    />
                    <span className="w-full truncate text-center text-[10px] leading-tight">
                      {attachment.file.name}
                    </span>
                  </div>
                )}

                {uploading && (
                  <>
                    <UploadRing
                      progress={attachment.progress}
                      tone={showImage ? "media" : "inline"}
                    />
                    <span
                      className={cn(
                        "pointer-events-none absolute left-1.5 top-1 text-[10px] font-semibold tabular-nums",
                        showImage
                          ? "text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]"
                          : "text-primary",
                      )}
                    >
                      {attachment.progress}%
                    </span>
                  </>
                )}

                <AnimatePresence initial={false}>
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

                {uploaded && showImage && (
                  <button
                    type="button"
                    aria-label={`Preview ${attachment.file.name}`}
                    onClick={() => setPreviewId(attachment.id)}
                    className="absolute inset-0 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
                  >
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-[background-color,opacity] duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none group-hover:bg-black/25 group-hover:opacity-100">
                      <Maximize2 className="size-4 text-white" />
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  aria-label={`Remove ${attachment.file.name}`}
                  onClick={() => onRemove(attachment.id)}
                  className={cn(tileButtonClass, "absolute right-1 top-1 z-10")}
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      <ImageLightbox
        open={Boolean(previewed)}
        src={previewed?.previewUrl ?? ""}
        name={previewed?.file.name ?? ""}
        onOpenChange={(open) => {
          if (!open) setPreviewId(null);
        }}
      />
    </>
  );
}
