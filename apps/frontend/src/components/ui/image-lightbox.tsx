"use client";

import { useRef } from "react";
import { X } from "lucide-react";

import { cn } from "@loveble/utils";
import { Dialog, DialogContent, DialogTitle } from "@loveble/ui/dialog";

/**
 * Full-screen preview for an attachment. It only needs the URL the thumbnail
 * already uses, so opening a photo costs no extra request: the local object URL
 * in the composer or the signed URL in a sent message both work as-is.
 */
export function ImageLightbox({
  open,
  src,
  name,
  onOpenChange,
}: {
  open: boolean;
  src: string;
  name: string;
  onOpenChange: (open: boolean) => void;
}) {
  // The parent drops `src` the moment the preview closes; keeping the last URL
  // lets the photo stay visible while the dialog fades out.
  const lastSrc = useRef(src);
  if (src) lastSrc.current = src;
  const imageSrc = src || lastSrc.current;

  const lastTitle = useRef(name);
  if (name) lastTitle.current = name;
  const title = name || lastTitle.current || "Attachment preview";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/85 backdrop-blur-sm"
        className="fixed inset-0 z-50 w-full h-full max-w-none max-h-none bg-transparent p-4 ring-0"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>

        <div className="flex h-full w-full items-center justify-center">
          {imageSrc ? (
            // eslint-disable-next-line @next/next/no-img-element -- local or short-lived signed URL
            <img
              src={imageSrc}
              alt={title}
              className="max-h-[90vh] max-w-[95vw] w-auto h-auto rounded-xl object-contain shadow-2xl"
              draggable="false"
            />
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Close preview"
          className={cn(
            "fixed top-4 right-4 z-50 flex size-8 items-center justify-center rounded-full",
            "bg-black/55 text-white ring-1 ring-white/20 backdrop-blur-sm",
            "transition-[background-color,scale] duration-(--duration-quick) ease-(--ease-smooth-out) motion-reduce:transition-none",
            "hover:bg-black/70 active:scale-95",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70",
          )}
        >
          <X className="size-4" />
        </button>
      </DialogContent>
    </Dialog>
  );
}
