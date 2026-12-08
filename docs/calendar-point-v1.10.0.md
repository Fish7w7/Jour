# Jour · Fase 5 · Calendário e Ponto pessoal

O Calendário passa a usar as linhas da programação de Hoje em Mês, Semana e Agenda. O Ponto distingue a previsão, as marcações pessoais e os itens que precisam de revisão. A versão oficial continua em **1.9.1**.

## Calendário

- O cabeçalho mantém Hoje e Adicionar à data junto do título. O seletor segmentado é compartilhado com a prévia de Aparência e a biblioteca de comprovantes.
- Na grade de sete colunas, o sublinhado identifica hoje e o preenchimento identifica a seleção. O foco de teclado usa o indicador de foco compartilhado. Finais de semana têm uma superfície própria e as datas adjacentes conservam o tamanho dos números.
- Pontos, Barras e Fundos mantêm as cores configuradas para cada categoria. As marcas preservam as categorias simultâneas e o número de itens que excede as categorias representadas.
- Os filtros usam símbolos, texto e `aria-pressed`. Desativar todos mostra uma orientação e mantém a ação para mostrar todas as categorias.
- A Semana agrupa a programação em linhas por dia e conserva o seletor Por dia. As linhas trazem intervalos, dia inteiro, anotações sem horário e sobreposições. A Agenda reutiliza as mesmas linhas.
- O resumo mensal expõe os totais de Hospital, Senac, feriados e compromissos. As demais contagens ficam em “Mais do período”. Os cálculos e o escopo de todas as categorias permanecem os mesmos.
- A criação começa na data selecionada. Os formulários mantêm seletores nativos e relatam validação junto da tarefa. O Calendário pede confirmação ao sair de uma edição alterada e confirma a gravação somente após salvar. Edições de um item pessoal verificam se a versão aberta ainda é a versão persistida.
- Abrir o Ponto pelo Calendário leva à data em contexto. Ao voltar, a grade mantém a visualização, o modo semanal, os filtros da sessão, a rolagem e o foco no atalho de origem.

## Ponto pessoal

O cartão da jornada apresenta a atividade efetiva e os horários previstos, seguidos do estado e das marcações. Entrada e saída mostram classificações, conferência e presença de comprovantes associados. A disponibilidade de fotografia é informação da biblioteca. A previsão e a classificação continuam usando os horários e tolerâncias da jornada. O relógio atualiza a apresentação no início de cada minuto visível. A marcação rápida continua usando o instante do acionamento.

Antes do horário de início, a previsão indica o tempo restante. Durante o horário previsto, a ausência de entrada é explícita. Depois de registrar a entrada, o cartão apresenta o tempo até a saída prevista enquanto ele for positivo. A duração registrada aparece apenas quando há horários válidos de início e fim e inclui a diferença para a duração prevista.

A legenda da semana mantém os estados existentes. A conferência apresenta o progresso de revisão dos registros, indica quando os horários estão completos e identifica separadamente uma jornada conferida. O histórico agrupa as linhas por mês e conserva a rolagem e o foco ao consultar uma jornada. Pendências mantêm os motivos calculados e o destino correspondente de revisão.

## Comprovantes e relatórios

A biblioteca reúne o número de comprovantes no filtro, a disponibilidade de fotos, a escolha entre grade e lista e o acesso ao gerenciador. Cada linha mantém horário, tipo, conferência, associação e estado da imagem. Os detalhes começam por data, horário e conferência, com dados técnicos e histórico nas expansões existentes. As miniaturas continuam sob demanda. O scanner recebeu nova hierarquia nas etapas e na revisão, usando os mesmos fluxos de captura, OCR, confirmação e armazenamento.

As estatísticas destacam o tempo efetivamente registrado e mantêm a base das práticas decorridas junto aos gráficos. Os totais de comprovantes e blobs identificados no período aparecem em métricas distintas. O inventário é consultado quando Estatísticas está visível e usa os metadados de tamanho e tipo, sem decodificar as imagens. As opções de relatório, os cálculos e a serialização CSV permanecem os existentes. A impressão mantém a aparência própria e a identificação do relatório como acompanhamento pessoal.

## Ajustes em Hoje, Datas e Aparência

Hoje usa apenas “Hoje, mais tarde” quando o próximo compromisso é do próprio dia. Os horários receberam mais espaço na lista e a faixa semanal usa um só preenchimento para o dia atual selecionado. Favoritas usa a estrela no título da seção e mantém a marca nas linhas do diretório completo. Aparência reutiliza a grade, a linha cronológica e o cartão da jornada com exemplos fictícios.

## Referências de design

Apple Calendário e Structured inspiraram o encadeamento entre grade e programação. Apple Saúde orientou o destaque do período e das métricas, e Apple Notas e Things 3 orientaram a hierarquia de listas e ações. A adaptação usa a tipografia, a cor de destaque e as superfícies do Jour.

| Referência local da skill apple-design | Aplicação |
| --- | --- |
| Layout › Visual hierarchy e Typography › Ensuring legibility | Grade compacta, hierarquia de valores e números tabulares. |
| Lists and tables › Best practices e Collections › Best practices | Linhas compartilhadas, agrupamento e cartões reservados para conteúdo de maior prioridade. |
| Segmented controls, Buttons e Toolbars › Best practices | Ações próximas ao contexto, seleção entre modos e controles de toque. |
| Charts › Anatomy e Marks | Barras de comparação com contagem e denominador em texto. |
| Sheets e Feedback › Best practices | Edição no painel compartilhado, retorno de foco, aviso de rascunho e feedback de gravação. |
| Accessibility › Vision, Color, Dark mode e Motion › Best practices | Seleção distinguível, contraste semântico, fonte ampliável e movimento reduzido. |

## Arquivos da fase

- Calendário e navegação em `components/calendar-screen.tsx`, `components/calendar-views.tsx`, `components/calendar-actions.tsx`, `components/agenda.tsx` e `app/calendar.css`.
- Jornada, biblioteca e relatórios em `components/time-screen.tsx`, `components/journey-summary.tsx`, `lib/journey-display.ts`, `components/time-receipts.tsx`, `components/time-report.tsx`, `components/photo-manager.tsx` e `app/time.css`.
- Apresentação compartilhada em `components/routine-row.tsx`, `components/ui.tsx`, `components/today-view.tsx`, `components/dates-view.tsx`, `components/appearance-settings.tsx` e `app/routine.css`.
- Testes da fase em `tests/journey-display.test.mjs` e `scripts/test-calendar-point.mjs`.

## Validação

| Verificação | Resultado |
| --- | --- |
| Suíte, TypeScript e produção | Os 64 testes automatizados, o TypeScript e o build estático passaram. O artefato identifica a versão 1.9.1. O manifesto offline contém 35 recursos do PWA e os três arquivos do OCR foram verificados. |
| Calendário | Chromium e WebKit exercitaram grades de quatro, cinco e seis semanas, seleção por teclado, data atual, estilos de indicador, múltiplas categorias, filtros persistidos, modos Semana e Por dia e Agenda. |
| Formulários e navegação | Os dois motores criaram e editaram uma anotação fictícia, confirmaram o descarte de um rascunho e voltaram do Ponto à mesma visualização com foco no atalho. A volta do Histórico preservou o foco da jornada consultada. |
| Ponto e biblioteca | Foram consultados início previsto, entrada registrada, jornada completa, datas futuras e anteriores ao acompanhamento, pendências, conferência semanal e comprovantes com e sem foto. A digitalização individual e em lote foi validada nas etapas de preenchimento manual, revisão, gravação e resumo. |
| Relatórios | O CSV manteve cabeçalho e valores esperados na jornada fictícia. Chromium e WebKit exibiram a versão de impressão e o Chromium também gerou um PDF válido. |
| Larguras e offline | Os dois motores passaram pelas larguras de 320 e 414 CSS px e pela composição desktop. Calendário e Ponto ficaram sem rolagem horizontal com fonte a 200% em 320 CSS px. O aplicativo reabriu e navegou offline. Os fluxos testados não iniciaram o OCR antes de uma ação de reconhecimento. |
| Contraste amostrado | Os dois motores mediram 6,17:1 no número do dia selecionado no tema claro e 10,98:1 no estado de jornada completa no tema escuro. |

As verificações de navegador usam perfis descartáveis e dados fictícios do roteiro `scripts/test-calendar-point.mjs`. O dispositivo físico, VoiceOver e os benchmarks de reconhecimento ficam fora da validação desta fase. O refinamento preservou a programação oficial, os cálculos de ponto e estatísticas, o pipeline de OCR, o armazenamento e a serialização dos relatórios.

## Capturas com dados fictícios

| Fluxo | Capturas |
| --- | --- |
| Calendário | [Mês](screenshots/calendar-point/mes.png) · [Semana](screenshots/calendar-point/semana.png) · [Agenda](screenshots/calendar-point/agenda.png) · [Desktop](screenshots/calendar-point/calendario-desktop.png) |
| Jornada | [Antes do início](screenshots/calendar-point/ponto-antes.png) · [Durante](screenshots/calendar-point/ponto-durante.png) · [Completa](screenshots/calendar-point/ponto-completo.png) |
| Comprovantes e estatísticas | [Biblioteca](screenshots/calendar-point/biblioteca.png) · [Estatísticas](screenshots/calendar-point/estatisticas.png) · [Tema escuro](screenshots/calendar-point/escuro.png) |
