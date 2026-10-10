"use client";

import { FileText, X } from "lucide-react";
import CompactHowItWorks from "@/components/assistant/CompactHowItWorks";

interface ThreadInspectorProps {
  title: string;
  updatedAt: string | null;
  exchangeCount: number;
  files: string[];
  onClose: () => void;
  className?: string;
}

/** Full-screen context rail: the open thread, its files, and how Ask works. */
export default function ThreadInspector({
  title,
  updatedAt,
  exchangeCount,
  files,
  onClose,
  className,
}: ThreadInspectorProps) {
  return (
    <aside
      className={
        className ??
        "flex w-80 shrink-0 flex-col border-l border-white/10 bg-[#0c1322]"
      }
    >
      <div className="flex h-12 items-center justify-between border-b border-white/10 px-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Thread inspector
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide inspector"
          className="rounded-md p-1 text-slate-400 hover:bg-white/5 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="chat-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-xs text-slate-300">
        <section className="space-y-2 rounded-xl border border-white/10 bg-[#121928] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            This chat
          </p>
          <p className="font-semibold text-slate-100">{title}</p>
          <p className="flex justify-between gap-3 text-slate-400">
            <span>Messages</span>
            <span className="font-mono text-slate-200">{exchangeCount}</span>
          </p>
          {updatedAt ? (
            <p className="flex justify-between gap-3 text-slate-400">
              <span>Updated</span>
              <span className="font-mono text-slate-200">{updatedAt}</span>
            </p>
          ) : null}
        </section>

        <section>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Files in this chat ({files.length})
          </p>
          {files.length === 0 ? (
            <p className="text-slate-500">No files attached yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {files.map((name) => (
                <li
                  key={name}
                  className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#121928] px-2.5 py-2"
                >
                  <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                  <span className="truncate font-mono text-xs text-slate-300">{name}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <CompactHowItWorks />
      </div>
    </aside>
  );
}
