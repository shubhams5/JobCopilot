import { cn } from "@/lib/utils";
import type { Application } from "./widgets/api";

const columns = [
  {
    name: "Applied",
    columnClassName: "border-sky-500/25 bg-sky-500/10",
    badgeClassName: "bg-sky-500 text-white",
  },
  {
    name: "HR",
    columnClassName: "border-amber-500/25 bg-amber-500/10",
    badgeClassName: "bg-amber-500 text-black",
  },
  {
    name: "Interview",
    columnClassName: "border-emerald-500/25 bg-emerald-500/10",
    badgeClassName: "bg-emerald-500 text-white",
  },
  {
    name: "Offer",
    columnClassName: "border-fuchsia-500/25 bg-fuchsia-500/10",
    badgeClassName: "bg-fuchsia-500 text-white",
  },
  {
    name: "Rejected",
    columnClassName: "border-rose-500/25 bg-rose-500/10",
    badgeClassName: "bg-rose-500 text-white",
  },
];

export default function KanbanBoard({ applications }: { applications: Application[] }) {
  return (
    <div className="grid w-full gap-4 xl:grid-cols-5 md:grid-cols-2">
      {columns.map((col) => (
        <section key={col.name} className={cn("rounded-2xl border p-3 shadow-sm backdrop-blur-sm", "bg-card/70 text-card-foreground", col.columnClassName)}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-tight">{col.name}</h2>
            <span className={cn("inline-flex min-w-8 items-center justify-center rounded-full px-2 py-1 text-xs font-semibold", col.badgeClassName)}>{applications.filter((app) => app.status === col.name).length}</span>
          </div>
          <div className="space-y-2">
            {applications
              .filter((app) => app.status === col.name)
              .map((app) => (
                <div key={app.id} className="rounded-xl border border-border/70 bg-background/90 p-3 shadow-sm">
                  <div className="font-semibold text-foreground">{app.company}</div>
                  <div className="text-xs text-muted-foreground">{app.role}</div>
                  <div className="text-xs text-muted-foreground/80">{app.recruiter?.name ?? "No recruiter"}</div>
                </div>
              ))}
            {applications.every((app) => app.status !== col.name) ? <div className="rounded-xl border border-dashed border-border bg-background/50 p-3 text-xs text-muted-foreground">No applications</div> : null}
          </div>
        </section>
      ))}
    </div>
  );
}
