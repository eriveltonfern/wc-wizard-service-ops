import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { ApiError } from "@/lib/api";
import { getCleaningForm } from "@/lib/endpoints";
import { PageHeader, PageHelp } from "@/components/layout/PageHeader";
import { ErrorState, SkeletonBlock } from "@/components/ui-kit";
import { PreviewBanner, SimOfflineToggle } from "@/components/field/kit";
import { ImpedimentForm } from "@/components/field/ImpedimentForm";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_app/nao-realizada/$id")({
  head: () => ({
    meta: [
      { title: "Não consegui limpar · WCCheck 2.0" },
      { name: "description", content: "Registre por que não foi possível limpar o banheiro, com motivo, foto e observação." },
      { property: "og:title", content: "Não consegui limpar · WCCheck 2.0" },
      { property: "og:description", content: "Registre por que não foi possível limpar o banheiro, com motivo, foto e observação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ImpedimentPage,
});

function ImpedimentPage() {
  const { id } = Route.useParams();
  const router = useRouter();
  const form = useQuery({ queryKey: ["field", "form", Number(id)], queryFn: () => getCleaningForm(Number(id)), retry: false });
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PreviewBanner />
      <PageHelp>
        Use quando não der para limpar (portão fechado, acesso bloqueado…). Escolha o motivo, tire uma foto e, se quiser, escreva uma observação. O dia continua sem limpeza, mas o gestor vê o motivo. Se a internet cair, o registro fica guardado no celular e é enviado depois.
        <br /><SimOfflineToggle />
      </PageHelp>
      <Button variant="outline" className="h-12 px-3" onClick={() => router.history.back()}><ArrowLeft className="h-5 w-5" />Voltar</Button>
      {form.data ? (
        <>
          <PageHeader title="Não consegui limpar" subtitle={`${form.data.bathroom.name} · ${form.data.bathroom.location ?? "Sem local"} · ${form.data.contract.code}`} />
          <ImpedimentForm key={id} bathroom={{ id: form.data.bathroom.id, name: form.data.bathroom.name }} />
        </>
      ) : form.isPending ? <SkeletonBlock rows={5} /> : (
        <ErrorState message={form.error instanceof ApiError ? form.error.message : "Não foi possível abrir este banheiro."} onRetry={() => void form.refetch()} />
      )}
    </div>
  );
}
