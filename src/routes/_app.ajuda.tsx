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
  "/painel": "Em 'Precisa de atenção' ficam só coisas de agora: limpezas atrasadas de hoje, chamados urgentes, avaliações com nota 1–2 das últimas 24 horas, empresas sem fiscal e contratos parados. Os cartões do topo mostram a meta do mês por banheiro; o detalhe fica em Relatórios → Metas por banheiro.",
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
          <li>Meta por banheiro: cada banheiro tem a sua meta do mês. Meta inicial = 1 limpeza por dia de limpeza do mês, ou a quantidade digitada no cadastro do banheiro (campo "Meta do mês").</li>
          <li>Meta ajustada = meta inicial − dias inativos. Dia inativo = banheiro inativado, "Inativar por período" (data inicial, data final e motivo), feriado ou folga marcados no contrato.</li>
          <li>Todas as limpezas contam para a meta, inclusive a 2ª do mesmo dia. Pendentes = meta ajustada − realizadas. % de cumprimento = realizadas ÷ meta ajustada.</li>
          <li>Situação da meta: Cumprida, Em andamento (o período ainda não acabou), Não cumprida ou Sem meta.</li>
          <li>Não existe aprovação posterior: a limpeza vale assim que é registrada. A marca "Enviado sem internet" é só informativa e aparece no detalhe da limpeza.</li>
          <li>No checklist não é obrigatório responder todos os itens. Os itens sem resposta não aparecem no registro.</li>
          <li>Cada limpeza guarda o check-in (hora em que o registro foi aberto) e a conclusão (hora do envio).</li>
          <li>Excel: em Relatórios → Metas por banheiro, "Exportar Excel" baixa a planilha com os mesmos filtros da tela.</li>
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
