import Image from "next/image";
import { BarChart3, Kanban, Users } from "lucide-react";

const APP_NAME = process.env.APP_NAME || "TaskPilot";

const features = [
  {
    icon: Kanban,
    title: "Kanban boards",
    description: "Organize work in columns with a JIRA-like experience.",
  },
  {
    icon: Users,
    title: "Team collaboration",
    description: "Assign tasks, delegate work, and stay aligned in real time.",
  },
  {
    icon: BarChart3,
    title: "Worklogs & reports",
    description: "Track effort and measure productivity across your org.",
  },
] as const;

export function AuthBrandingPanel() {
  return (
    <div className="relative hidden md:flex flex-col justify-between overflow-hidden p-10 text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-black/25 via-transparent to-indigo-900/20"
      />

      <div className="relative z-10 space-y-10">
        <div className="flex items-center gap-3">
          <Image
            src="/globe.svg"
            alt=""
            width={36}
            height={36}
            className="invert"
          />
          <span className="text-2xl font-semibold tracking-tight">{APP_NAME}</span>
        </div>

        <div className="space-y-3 max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">
            Ship work with clarity
          </h2>
          <p className="text-base text-white/80 leading-relaxed">
            {APP_NAME} helps teams manage tasks, collaborate efficiently, and
            deliver with confidence.
          </p>
        </div>

        <ul className="space-y-5">
          {features.map(({ icon: Icon, title, description }) => (
            <li key={title} className="flex gap-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20 backdrop-blur-sm">
                <Icon className="h-5 w-5 text-white/90" aria-hidden />
              </span>
              <div className="space-y-0.5">
                <p className="font-medium text-white/95">{title}</p>
                <p className="text-sm text-white/70 leading-relaxed">{description}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function AuthMobileHeader() {
  return (
    <div className="mb-6 flex items-center justify-center gap-2.5 md:hidden">
      <Image src="/globe.svg" alt="" width={28} height={28} className="invert" />
      <span className="text-lg font-semibold tracking-tight text-white drop-shadow-sm">
        {APP_NAME}
      </span>
    </div>
  );
}
