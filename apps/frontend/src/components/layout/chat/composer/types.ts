import type { ChatAttachmentRef } from "@/lib/api/apis/storage";
import type { FileType } from "@/lib/api/apis/files/types";

export type ComposerVariant = "Rounded" | "Pill";

/** Plan mode is read-only; build mode may edit the project. */
export type ComposerMode = "plan" | "build";

export type ComposerMenuType = "at" | "files" | null;

export type ComposerSource = {
  key: string;
  name: string;
  desc: string;
  glyph?: string;
  brand?: string;
  attach?: boolean;
  connect?: boolean;
};

export type ComposerCommand = {
  key: string;
  name: string;
  desc: string;
  group?: string;
};

export type ComposerModel = {
  key: string;
  name: string;
  tag: string;
};

export type ComposerRow = {
  key: string;
  name: string;
  desc: string;
  fileType?: FileType;
};

/**
 * A picked file plus its upload lifecycle. The file is sent to the bucket as
 * soon as it is picked, so by the time the user presses send the only thing
 * left is the key.
 */
export type ComposerAttachmentStatus = "uploading" | "uploaded" | "error";

export type ComposerAttachment = {
  id: string;
  file: File;
  /** Local object URL for image previews; never leaves the browser. */
  previewUrl?: string;
  status: ComposerAttachmentStatus;
  /** 0–100, from XHR upload progress. */
  progress: number;
  key?: string;
  error?: string;
};

export type ComposerSendPayload = {
  text: string;
  attachments: ChatAttachmentRef[];
};
