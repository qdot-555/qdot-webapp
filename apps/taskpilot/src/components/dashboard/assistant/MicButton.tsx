"use client";

/**
 * The ask box's microphone.
 *
 * Press to start speaking, press again to stop. The clip goes to
 * `/api/help/transcribe`, where Gemini writes it down as the English line the
 * person would have typed — in whatever language they spoke — and that line is
 * put in the box. It is not sent: the person reads it and presses Ask, so a
 * mishearing is caught before anything is planned or created.
 *
 * Hidden where the browser cannot record.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { recordingToWav } from "@/lib/help/wav";

/** Long enough for a full invoice said aloud, short enough to stay one request. */
const MAX_SECONDS = 60;

/** The types the server takes, in the order browsers are asked for them. */
const RECORD_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];

const canRecord = () =>
  typeof window !== "undefined" && typeof window.MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
const noSubscribe = () => () => {};

type Stage = "idle" | "recording" | "working";

export function MicButton({
  onText,
  onProblem,
  disabled,
}: {
  /** The written line, to put in the box. */
  onText: (text: string) => void;
  /** A message to show under the box, or null to clear it. */
  onProblem: (message: string | null) => void;
  disabled?: boolean;
}) {
  const supported = useSyncExternalStore(noSubscribe, canRecord, () => false);
  const [stage, setStage] = useState<Stage>("idle");
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  // True from the click until recording starts: the browser's permission prompt
  // can hold that open, and a second click must not open a second microphone.
  const starting = useRef(false);
  // False once the button has gone, so a permission prompt answered after that
  // does not start a recording nothing can stop.
  const mounted = useRef(false);
  // The transcription on its way, stopped if the button goes before it lands.
  const sending = useRef<AbortController | null>(null);

  // Leaving the page mid-recording lets go of the microphone.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      sending.current?.abort();
      if (timer.current) clearInterval(timer.current);
      const active = recorder.current;
      if (active && active.state !== "inactive") {
        active.onstop = null;
        active.stop();
      }
      active?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  if (!supported) return null;

  const send = async (clip: Blob) => {
    setStage("working");
    const controller = new AbortController();
    sending.current = controller;
    try {
      // Gemini reads WAV, not the webm or mp4 the browser records.
      const wav = await recordingToWav(clip).catch(() => null);
      if (!mounted.current) return;
      if (!wav) {
        onProblem("Couldn't read the recording. Try again, or type it.");
        return;
      }
      const response = await fetch("/api/help/transcribe", {
        method: "POST",
        headers: { "content-type": "audio/wav" },
        body: wav,
        signal: controller.signal,
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; text?: string | null; error?: string } | null;
      // The box it was for has closed: there is nowhere to put the words.
      if (!mounted.current) return;
      if (!response.ok || !data?.ok) {
        onProblem(data?.error ?? "Couldn't make out the recording. Try again, or type it.");
      } else if (!data.text) {
        onProblem("Didn't catch that. Try again a little closer to the microphone.");
      } else {
        onText(data.text);
      }
    } catch {
      if (mounted.current) onProblem("Couldn't reach the server. Check the connection and try again.");
    } finally {
      if (sending.current === controller) sending.current = null;
      if (mounted.current) setStage("idle");
    }
  };

  const start = async () => {
    if (starting.current || recorder.current) return;
    starting.current = true;
    try {
      await record();
    } finally {
      starting.current = false;
    }
  };

  const record = async () => {
    onProblem(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      if (mounted.current) {
        onProblem("The microphone is blocked. Allow it from the icon in the address bar, then try again.");
      }
      return;
    }
    if (!mounted.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const mimeType = RECORD_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    let active: MediaRecorder;
    try {
      active = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      // The microphone is open by now, so it is closed again before saying so.
      stream.getTracks().forEach((track) => track.stop());
      onProblem("This browser can't record here. Type it instead.");
      return;
    }
    const chunks: Blob[] = [];
    active.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    active.onstop = () => {
      if (timer.current) clearInterval(timer.current);
      stream.getTracks().forEach((track) => track.stop());
      recorder.current = null;
      void send(new Blob(chunks, { type: active.mimeType || mimeType || "audio/webm" }));
    };
    if (timer.current) clearInterval(timer.current);
    try {
      active.start();
    } catch {
      // Some browsers list a format as supported and then refuse to record
      // it. The microphone is closed again, and the button left ready.
      stream.getTracks().forEach((track) => track.stop());
      onProblem("This browser can't record here. Type it instead.");
      return;
    }
    // Only once it is recording: set earlier, a failed start would leave the
    // button thinking a recording is under way and ignore every later tap.
    recorder.current = active;
    setSeconds(0);
    setStage("recording");
    // Measured by the clock, not by counting ticks: a background tab runs its
    // timers late, and a count would let the recording run past the limit.
    const startedAt = Date.now();
    timer.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      // Never shown past the limit, even when a late tick finds it passed.
      setSeconds(Math.min(elapsed, MAX_SECONDS));
      // Stops itself at the limit, so a forgotten microphone does not run on.
      if (elapsed >= MAX_SECONDS && active.state === "recording") active.stop();
    }, 1000);
  };

  const stop = () => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  };

  const recording = stage === "recording";
  const label = recording ? "Stop and write it down" : stage === "working" ? "Writing down what you said" : "Speak instead of typing";

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={
          recording
            ? "h-9 w-9 rounded-full bg-destructive text-white hover:bg-destructive/90 hover:text-white"
            : "h-9 w-9 rounded-full bg-muted text-foreground/80 hover:bg-muted/70 hover:text-foreground"
        }
        onClick={recording ? stop : start}
        disabled={disabled || stage === "working"}
        aria-label={label}
        aria-pressed={recording}
        title={label}
      >
        {stage === "working" ? (
          <LoadingSpinner size="sm" />
        ) : recording ? (
          <Square className="h-4 w-4 fill-current" aria-hidden />
        ) : (
          <Mic className="h-5 w-5" aria-hidden />
        )}
      </Button>
      {recording && (
        <span role="status" className="text-xs tabular-nums text-muted-foreground">
          Listening… {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </span>
      )}
      {stage === "working" && (
        <span role="status" className="text-xs text-muted-foreground">
          Writing it down…
        </span>
      )}
    </div>
  );
}
