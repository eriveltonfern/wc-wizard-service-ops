// Formulário "Não consegui limpar": motivo (lista da API), foto obrigatória e observação. Sem internet, vai para a fila do aparelho.
import { useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { createImpediment, listImpedimentReasons } from "@/lib/endpoints";
import { STORAGE_ERROR, enqueueImpediment, isOffline, toImpedimentInput, type QueuedImpediment } from "@/lib/outbox";
import { shrinkPhoto } from "@/lib/photo";
import type { ImpedimentReason } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SkeletonBlock } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** Usada só quando a lista da API não carrega (ex.: sem internet), para o registro não se perder. */
export const OFFLINE_REASONS: ImpedimentReason[] = [
  { code: "portao_fechado", label: "Portão fechado", notes_required: false },
  { code: "acesso_bloqueado", label: "Acesso bloqueado", notes_required: false },
  { code: "banheiro_ocupado", label: "Banheiro em uso / ocupado", notes_required: false },
  { code: "banheiro_interditado", label: "Banheiro interditado / em manutenção", notes_required: false },
  { code: "falta_material", label: "Falta de material", notes_required: false },
  { code: "area_insegura", label: "Condição insegura", notes_required: false },
  { code: "outro", label: "Outro", notes_required: true },
];

export function ImpedimentForm({ bathroom }: { bathroom: { id: number; name: string } }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const reasonsQ = useQuery({ queryKey: ["impediment-reasons"], queryFn: listImpedimentReasons, staleTime: Infinity, retry: false });
  const reasons = reasonsQ.data ?? (reasonsQ.isError ? OFFLINE_REASONS : []);
  const [reason, setReason] = useState("");
  const [photo, setPhoto] = useState<string | undefined>();
  const [notes, setNotes] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID());
  const input = useRef<HTMLInputElement>(null);
  const picked = reasons.find((r) => r.code === reason);

  async function pick(f?: File) {
    if (!f) return;
    setBusy(true);
    try { setPhoto(await shrinkPhoto(f)); setFields((x) => ({ ...x, photo: "" })); }
    catch { setPhoto(undefined); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  async function submit() {
    setError(null);
    const f: Record<string, string> = {};
    if (!picked) f["reason"] = "Escolha o motivo.";
    if (!photo) f["photo"] = "Tire uma foto para mostrar por que não deu para limpar.";
    if (picked?.notes_required && !notes.trim()) f["notes"] = "Explique o motivo na observação.";
    setFields(f);
    if (!picked || !photo || Object.keys(f).length) return;
    const item: QueuedImpediment = {
      kind: "impediment", bathroom_id: bathroom.id, bathroom_name: bathroom.name, reason: picked.code, reason_label: picked.label,
      notes: notes.trim() || undefined, client_at: new Date().toISOString(), photo, idempotency_key: key.current,
    };
    const finish = (queued: boolean) => {
      if (queued) toast.message(`Guardado no celular: ${picked.label}. Vamos enviar assim que a internet voltar.`);
      else toast.success(`Registrado: ${picked.label}`);
      void qc.invalidateQueries({ queryKey: ["field"] });
      void qc.invalidateQueries({ queryKey: ["impediments"] });
      void navigate({ to: "/hoje" });
    };
    // Só avisa "Guardado no celular" se gravou de verdade no aparelho.
    const queue = async () => {
      try { await enqueueImpediment(item); finish(true); }
      catch { setError(STORAGE_ERROR); }
    };
    if (isOffline()) { await queue(); return; }
    setSending(true);
    try {
      await createImpediment(toImpedimentInput(item));
      finish(false);
    } catch (e) {
      if (e instanceof ApiError) { setFields(e.fields ?? {}); setError(e.message); }
      else await queue(); // sem conexão com o servidor: guarda no celular
    } finally {
      setSending(false);
    }
  }

  const fieldError = (k: string) => fields[k] ? <p role="alert" className="text-sm font-semibold text-danger">{fields[k]}</p> : null;
  return (
    <div className="space-y-5">
      {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">{error}</p>}

      <fieldset className="space-y-2">
        <legend className="text-base font-bold text-ink">Motivo</legend>
        {reasonsQ.isPending ? <SkeletonBlock rows={4} /> : (
          <div className="grid gap-2">
            {reasons.map((r) => (
              <button key={r.code} type="button" aria-pressed={reason === r.code} onClick={() => { setReason(r.code); setFields((x) => ({ ...x, reason: "" })); }}
                className={cn("min-h-14 rounded-lg border px-4 text-left text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  reason === r.code ? "border-primary bg-primary text-primary-foreground" : "bg-card text-ink hover:bg-secondary")}>
                {r.label}
              </button>
            ))}
          </div>
        )}
        {fieldError("reason")}
      </fieldset>

      <section className="space-y-2">
        <h2 className="text-base font-bold text-ink">Foto <span className="ml-1 inline-flex items-center rounded-full bg-danger-soft px-2 py-0.5 align-middle text-xs font-semibold text-danger">• Obrigatória</span></h2>
        <p className="text-sm text-muted-foreground">Mostre o que impediu a limpeza (portão, bloqueio, aviso…).</p>
        <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Foto do motivo" onChange={(e) => void pick(e.target.files?.[0])} />
        {photo ? (
          <>
            <img src={photo} alt="Foto do motivo" className="aspect-[4/3] w-full rounded-[10px] border object-cover" />
            <Button type="button" variant="outline" className="h-12 w-full" onClick={() => input.current?.click()}><RotateCcw className="h-4 w-4" />Refazer foto</Button>
          </>
        ) : (
          <button type="button" onClick={() => input.current?.click()} disabled={busy}
            className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-[10px] border-2 border-dashed border-primary/40 bg-info-soft text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {busy ? <Loader2 className="h-10 w-10 animate-spin" /> : <Camera className="h-10 w-10" />}
            <span className="text-base font-bold">Tirar foto</span>
          </button>
        )}
        {fieldError("photo")}
      </section>

      <div className="space-y-2">
        <Label htmlFor="imp-obs">Observação {picked?.notes_required ? "(obrigatória)" : "(opcional)"}</Label>
        <Textarea id="imp-obs" value={notes} maxLength={1000} rows={3} placeholder="Ex.: portaria informou que a área abre só às 10h"
          onChange={(e) => { setNotes(e.target.value); setFields((x) => ({ ...x, notes: "" })); }} />
        {fieldError("notes")}
      </div>

      <Button className="h-14 w-full text-base" onClick={() => void submit()} disabled={sending || reasonsQ.isPending}>
        {sending && <Loader2 className="h-5 w-5 animate-spin" />}Enviar
      </Button>
    </div>
  );
}
