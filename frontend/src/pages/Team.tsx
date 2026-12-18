import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { DEPT_STYLE, errorText, fmt, money } from "@/lib/departments";
import type { NextCode, Worker, WorkerCreate, WorkerRole, WorkerUpdate } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROLES: { role: WorkerRole; title: string; hint: string }[] = [
  { role: "cutting", title: "Cutting", hint: "Choose who cuts each lot. The cutting number (C-01…) is given automatically." },
  { role: "fabrication", title: "Fabrication", hint: "Each fabricator's code goes into the full batch code." },
  { role: "cast", title: "Cast", hint: "Each cast code is added when pieces reach Cast." },
];

function AddWorker({ role }: { role: WorkerRole }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [touched, setTouched] = useState(false);
  const [rate, setRate] = useState("");
  const paid = role !== "cutting";
  const next = useQuery({ queryKey: ["next-worker-code", role], queryFn: () => apiGet<NextCode>(`/workers/next-code?role=${role}`) });
  const shown = touched ? code : (next.data?.code ?? "");
  const m = useMutation({
    mutationFn: (body: WorkerCreate) => apiPost<Worker>("/workers", body),
    onSuccess: (w) => {
      toast.success(`${w.name} added as ${w.code}`);
      setName("");
      setCode("");
      setTouched(false);
      setRate("");
      qc.invalidateQueries({ queryKey: ["workers"] });
      qc.invalidateQueries({ queryKey: ["next-worker-code", role] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) m.mutate({ name: name.trim(), role, code: shown.trim(), rate: Number(rate) || 0 });
      }}
    >
      <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} data-testid={`team-${role}-name-input`} />
      <Input
        className="w-24 font-mono uppercase"
        placeholder="Code"
        value={shown}
        onChange={(e) => {
          setTouched(true);
          setCode(e.target.value.toUpperCase());
        }}
        data-testid={`team-${role}-code-input`}
      />
      {paid && (
        <Input
          className="w-24 font-mono"
          type="number"
          min="0"
          step="0.01"
          placeholder="₹/pc"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          data-testid={`team-${role}-rate-input`}
        />
      )}
      <Button type="submit" size="icon" disabled={!name.trim() || m.isPending} data-testid={`team-${role}-add-button`} aria-label="Add person">
        <Plus className="size-4" />
      </Button>
    </form>
  );
}

function WorkerRow({ w }: { w: Worker }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(w.name);
  const [code, setCode] = useState(w.code);
  const [rate, setRate] = useState(String(w.rate));
  const paid = w.role !== "cutting";
  const m = useMutation({
    mutationFn: (body: WorkerUpdate) => apiPatch<Worker>(`/workers/${w.id}`, body),
    onSuccess: () => {
      setEditing(false);
      qc.invalidateQueries({ queryKey: ["workers"] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
  if (editing)
    return (
      <li className="flex gap-2 py-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} data-testid={`worker-edit-name-${w.code}`} />
        <Input className="w-24 font-mono uppercase" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} data-testid={`worker-edit-code-${w.code}`} />
        {paid && (
          <Input className="w-24 font-mono" type="number" min="0" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} data-testid={`worker-edit-rate-${w.code}`} />
        )}
        <Button
          size="sm"
          disabled={m.isPending || !name.trim() || !code.trim()}
          onClick={() => m.mutate(paid ? { name, code, rate: Number(rate) || 0 } : { name, code })}
          data-testid={`worker-save-${w.code}`}
        >
          Save
        </Button>
      </li>
    );
  return (
    <li className={cn("flex items-center gap-3 py-2.5", !w.active && "opacity-50")} data-testid={`worker-row-${w.code}`}>
      <span className={cn("font-mono text-xs rounded px-2 py-0.5 font-semibold", DEPT_STYLE[w.role])}>{w.code}</span>
      <div className="flex-1 min-w-0">
        <div className="font-medium truncate" title={w.name}>{w.name}</div>
        <div className="font-mono text-[11px] text-muted-foreground" data-testid={`worker-pieces-${w.code}`}>{fmt(w.current_pieces)} pcs with them now{w.role !== "cutting" ? ` · ${money(w.rate)}/pc` : ""}</div>
      </div>
      <Button variant="ghost" size="xs" onClick={() => setEditing(true)} data-testid={`worker-edit-${w.code}`}>Edit</Button>
      <Button variant="ghost" size="xs" disabled={m.isPending} onClick={() => m.mutate({ active: !w.active })} data-testid={`worker-toggle-${w.code}`}>
        {w.active ? "Pause" : "Activate"}
      </Button>
    </li>
  );
}

export default function TeamPage() {
  const q = useQuery({ queryKey: ["workers"], queryFn: () => apiGet<Worker[]>("/workers") });
  const workers = q.isError ? [] : (q.data ?? []);
  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">People &amp; codes</p>
        <h1 className="text-3xl font-extrabold tracking-tight mt-1">Team</h1>
        <p className="text-sm text-muted-foreground mt-1">Add each person once with a code. You pick them when sending pieces.</p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {ROLES.map(({ role, title, hint }) => {
          const list = workers.filter((w) => w.role === role);
          return (
            <section key={role} className="rounded-lg border bg-white p-5 space-y-4 animate-rise" data-testid={`team-section-${role}`}>
              <div>
                <h2 className="text-lg font-bold">{title}</h2>
                <p className="text-xs text-muted-foreground">{hint}</p>
              </div>
              <AddWorker role={role} />
              <ul className="divide-y">
                {list.map((w) => (
                  <WorkerRow key={`${w.id}-${w.code}-${w.name}-${w.rate}`} w={w} />
                ))}
                {q.isSuccess && list.length === 0 && <li className="py-3 text-sm text-muted-foreground">No one added yet.</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
