import { ApiError, apiFetch } from "../api-fetch";

/**
 * Chat attachments: the browser asks the server to describe an upload, POSTs
 * the file straight to the bucket, then asks the server to confirm it. The
 * server owns the key and the declared content type at every step.
 */

export type ChatAttachmentKind = "image" | "text" | "document";

/** A stored attachment, as carried on a message. */
export type ChatAttachmentRef = { key: string; name: string };

export type ChatUploadTicket = {
  key: string;
  /** Bucket endpoint the form is posted to. */
  url: string;
  /** Signed policy fields; the file must be appended last. */
  fields: Record<string, string>;
  kind: ChatAttachmentKind;
  contentType: string;
  maxBytes: number;
  expiresIn: number;
};

export type ConfirmedChatUpload = {
  key: string;
  kind: ChatAttachmentKind;
  contentType: string;
  size: number;
};

const JSON_HEADERS = { "Content-Type": "application/json" };

export function presignChatUpload(
  body: { name: string; size: number },
  signal?: AbortSignal,
) {
  return apiFetch<ChatUploadTicket>("/storage/chat/presign", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
    signal,
  });
}

export function confirmChatUpload(key: string, signal?: AbortSignal) {
  return apiFetch<ConfirmedChatUpload>("/storage/chat/confirm", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ key }),
    signal,
  });
}

/**
 * Removes an upload that was picked but never sent. Best-effort by design: the
 * caller fires it and forgets, and a key that is already gone is not an error.
 */
export function deleteChatUpload(key: string) {
  return apiFetch<undefined>("/storage/chat", {
    method: "DELETE",
    headers: JSON_HEADERS,
    body: JSON.stringify({ key }),
  });
}

export async function chatAttachmentUrls(
  keys: string[],
): Promise<Record<string, string>> {
  if (keys.length === 0) return {};

  const response = await apiFetch<{ urls: Record<string, string> }>(
    "/storage/chat/urls",
    {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ keys }),
    },
  );

  return response.data?.urls ?? {};
}

/**
 * Direct-to-bucket POST with progress. Not `fetch`: only XHR exposes upload
 * progress, and this is the one request where the user needs to see it.
 */
export function uploadFileToS3(
  ticket: ChatUploadTicket,
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError("Upload cancelled", 0));
      return;
    }

    const form = new FormData();

    for (const [field, value] of Object.entries(ticket.fields)) {
      form.append(field, value);
    }
    // S3 ignores any field appended after the file part.
    form.append("file", file);

    const request = new XMLHttpRequest();
    request.open("POST", ticket.url, true);
    request.timeout = 5 * 60 * 1000;

    const onAbort = () => request.abort();
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    signal?.addEventListener("abort", onAbort, { once: true });

    request.upload.onprogress = (event) => {
      if (!event.lengthComputable || !onProgress) return;
      onProgress(Math.round((event.loaded / event.total) * 100));
    };

    request.onload = () => {
      cleanup();

      if (request.status >= 200 && request.status < 300) {
        resolve();
        return;
      }

      reject(
        new ApiError(
          request.status === 403
            ? "The upload link expired. Please try again."
            : "The file could not be uploaded. Please try again.",
          request.status,
        ),
      );
    };

    request.onerror = () => {
      cleanup();
      reject(
        new ApiError(
          "The file could not be uploaded. Check your connection and try again.",
          0,
        ),
      );
    };

    request.ontimeout = () => {
      cleanup();
      reject(new ApiError("The upload timed out. Please try again.", 0));
    };

    request.onabort = () => {
      cleanup();
      reject(new ApiError("Upload cancelled", 0));
    };

    request.send(form);
  });
}
