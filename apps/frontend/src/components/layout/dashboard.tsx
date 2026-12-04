"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChatBox } from "./chat/ChatBox";
import { createProject } from "@/lib/api/apis/projects";
import { useProjectsStore } from "@/store/project.store";
import NoiseBackground from "./NoiseBackground";
import { PulseBackground } from "./PulseBackground";
import type { ComposerSendPayload } from "./chat/composer/types";

const CREATE_ERROR = "Could not create the project. Please try again.";

function toErrorMessage(err: unknown): string {
  if (err instanceof TypeError) {
    return "Cannot reach the API. Open https://loveble.app with the dev browser script and make sure the backend is running.";
  }
  if (err instanceof Error && err.name === "TimeoutError") {
    return "The API did not respond. Check that the local stack is running, then try again.";
  }
  return err instanceof Error ? err.message : CREATE_ERROR;
}

export const Dashboard = () => {
  const [value, setValue] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function handleSend(payload: ComposerSendPayload) {
    if (isSubmitting) return;
    setError(null);

    const text = payload.text.trim();
    const attachments = payload.attachments ?? [];
    if (!text && attachments.length === 0) return;

    setIsSubmitting(true);
    try {
      // The dashboard composer has no project yet, so the files become the
      // first turn of the project we are about to create. A text-only prompt
      // is still the common case; either half may be missing.
      const res = await createProject({
        ...(text ? { prompt: text } : {}),
        ...(attachments.length ? { attachments } : {}),
      });

      if (!res.success || !res.project?.id) {
        const message = res.message || CREATE_ERROR;
        setError(message);
        // Rethrow so the composer keeps the draft and the attachment pills.
        throw new Error(message);
      }

      useProjectsStore.getState().addProject(res.project);
      setValue("");
      router.push(`/project/${res.project.id}`);
    } catch (err) {
      setError(toErrorMessage(err));
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-full w-full flex-1 items-center justify-center overflow-hidden rounded-2xl border bg-background">
      <PulseBackground />

      <div className="relative z-10 w-full max-w-3xl">
        <div className="relative mb-6 flex flex-col items-center px-4 text-center md:mb-7">
          <h1 className="flex items-center gap-1 text-2xl font-medium leading-tight md:gap-0 md:text-3xl">
            <span className="min-h-6 pt-0.5 sm:min-h-7 md:min-h-8 md:pt-0">
              What are you building?
            </span>
          </h1>
        </div>

        <ChatBox
          value={value}
          onChange={(next) => {
            setValue(next);
            setError(null);
          }}
          onSend={handleSend}
          sending={isSubmitting}
        />

        {error ? (
          <p
            role="alert"
            className="mt-3 px-4 text-center text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
      </div>

      <NoiseBackground />
    </main>
  );
};