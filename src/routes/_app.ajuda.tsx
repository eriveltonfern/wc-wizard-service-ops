import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { meQuery, navByRole, roleLabel } from "@/lib/auth";
import { PageHeader, PageHelp } from "@/components/layout/PageHeader";
import { DataCard } from "@/components/ui-kit";

export const Route = createFileRoute("/_app/ajuda")({
  head: () => ({
    meta: [
      { title: "Ajuda · WCCheck 2.0" },
      { name: "description", content: "Como usar o WCCheck 2.0: o que cada tela do menu faz." },
      { property: "og:title", content: "Ajuda · WCCheck 2.0" },
      { property: "og:description", content: "Como usar o WCCheck 2.0: o que cada tela do menu faz." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AjudaPage,
});

const about: Record<string, string> = {
  "/painel": "Em 'Precisa de atenção' ficam só coisas de agora: limpezas atrasadas de hoje, chamados urgentes, limpezas marcadas para conferir (com o motivo), avaliações com nota 1–2 das últimas 24 horas, empresas sem fiscal e contratos parados. Números do mês ficam nos cartões do topo e em Relatórios.",
  "/contratos": "Contratos, com banheiros, equipes e regras.",
  "/banheiros": "Busca de qualquer banheiro e seu QR.",
  "/empresas": "Empresas contratantes e seus fiscais.",
  "/pessoas": "Pessoas com acesso, equipes e histórico.",
  "/etiquetas": "Impressão das etiquetas com QR para os usuários avaliarem o banheiro.",
  "/avaliacoes": "Notas que os usuários dão aos banheiros pelo QR.",
};

function AjudaPage() {
  const { data: me } = useSuspenseQuery(meQuery);
  const items = navByRole[me.role].filter((i) => about[i.to]);
  const d = new Date(Date.now() + 60 * 86400000);
  const until = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  return (
    <div className="space-y-6">
      <PageHelp>Em toda tela, clique em "Ajuda desta tela" (ou no "?" no topo) para ver como ela funciona.</PageHelp>
      <PageHeader title="Ajuda" subtitle={`O que você pode fazer com o perfil ${roleLabel[me.role]}.`} />
      <DataCard title="Telas do seu menu">
        <ul className="divide-y">
          {items.map((i) => (
            <li key={i.to} className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm">
              <i.icon className="h-5 w-5 shrink-0 text-primary" />
              <span className="font-bold text-ink">{i.title}</span>
              <span className="text-muted-foreground">· {about[i.to]}</span>
            </li>
          ))}
        </ul>
      </DataCard>
      <DataCard title="Regras do sistema">
        <ul className="list-disc space-y-1.5 py-3 pl-9 pr-4 text-sm text-ink">
          <li>Extras aparecem à parte e não entram na meta.</li>
          <li>Meta diária: 1 limpeza por banheiro em cada dia de limpeza (dias da semana do contrato, sem feriados/folgas marcados). % da meta = executadas ÷ previstas até agora. Banheiros com falha = tiveram pelo menos 1 dia sem limpeza no período.</li>
          <li>No prazo = limpeza feita no dia, em qualquer horário.</li>
          <li>Não feita = o dia passou sem nenhuma limpeza naquele banheiro. A limpeza do dia seguinte não compensa a do dia anterior.</li>
          <li>A partir da 2ª limpeza no mesmo dia, conta como Extra.</li>
          <li>O turno mostra só em que período a limpeza foi feita.</li>
          <li>As fotos das limpezas e dos chamados ficam guardadas por 60 dias. Depois disso só a imagem é apagada; a limpeza, o checklist, quem fez e a hora continuam no histórico. Fotos de uma limpeza feita hoje ficam disponíveis até {until}.</li>
          <li>O QR da etiqueta serve só para os usuários avaliarem o banheiro. A limpeza escolhe o banheiro pela lista do dia ou pela busca.</li>
          <li>Cada contrato tem o seu percentual mínimo exigido (padrão 95%). Não é a quantidade de limpezas.</li>
          <li>Se o contrato tem menos limpezas por dia do que turnos marcados, cada limpeza vale por vários turnos seguidos. Ex.: 1 limpeza por dia com manhã, tarde e noite = pode limpar a qualquer hora do dia, sem "fora do turno".</li>
        </ul>
      </DataCard>
    </div>
  );
}
