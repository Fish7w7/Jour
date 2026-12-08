# Jour · Fase 4 · Hoje e Datas

Hoje reúne a programação efetiva, o próximo compromisso e o estado do Ponto pessoal. Datas dá espaço ao contrato e aproxima favoritos, aniversários e o diretório. A entrega roda no workspace com a versão oficial **1.9.1**.

## Hoje

A data real fica sob o título da aba. Ao percorrer a faixa semanal, uma linha indica a data consultada e oferece volta para hoje. Um dia atual fica sublinhado e recebe `aria-current="date"`. A escolha recebe contorno e `aria-pressed`. Símbolos indicam as categorias e um losango indica que há um item pessoal. Os botões anteriores e seguintes mudam de semana mantendo o dia da semana.

O cartão azul original e os estilos Aurora, Minimalista e Horizonte recebem a mesma composição interna. A categoria identifica o contexto, o título nomeia a atividade, e a hora ocupa uma linha própria. Folgas e dias fora da programação recebem uma superfície mais leve. A prévia de Aparência usa o próprio cabeçalho, a faixa semanal e o cartão com dados de exemplo.

| Estado | Informação em primeiro plano |
| --- | --- |
| Hospital antes do horário previsto | Atividade prática, intervalo previsto, tempo até o início e Hora de sair se configurada e ainda pertinente. O Ponto oferece acesso ao fluxo de registro. |
| Atividade prevista em andamento | A programação indica o horário em curso. O Ponto mostra a entrada somente depois que há uma marcação e então pode informar quanto falta para a saída prevista. |
| Depois da atividade | O Ponto usa os horários pessoais para indicar duração, conferência e pendências. |
| Senac | Atividade teórica, horário, programação do dia e próximo compromisso. |
| Folga, feriado ou falta de programação | O cartão indica a situação efetiva. Compromissos pessoais e datas continuam acessíveis. |
| Outra data | Programação e histórico correspondentes à data consultada. Estados do relógio são exclusivos da data real. |

A lista usa o mesmo índice de eventos do Calendário. Cada item tem rótulo, hora ou indicação de dia inteiro ou de ausência de horário. Sobreposições usam o cálculo compartilhado do Calendário. Uma referência compacta à atividade principal preserva a sequência da lista. Os formulários compartilhados criam compromissos, lembretes e anotações a partir do dia consultado. O próximo compromisso pode ser pessoal. Hoje, a comparação começa pelos itens com início posterior ao momento atual. Para outras datas, o cálculo parte do dia seguinte à seleção.

## Ponto pessoal

O resumo usa a atividade efetiva, a política de exibição, a data inicial, a previsão da jornada e as regras que já apuram as pendências. A ação rápida foca o controle existente do Ponto e a pessoa confirma o registro ali. Pendências passadas podem abrir o registro manual com a data e o tipo preenchidos. O atalho de digitalização abre o scanner existente. Um comprovante associado conta pela sua identidade, inclusive quando foi salvo somente com dados.

## Datas

A barra do contrato mede tempo civil decorrido. A contagem indica dias corridos restantes e o texto distingue os quatro estados de vigência. Favoritas aparecem entre o contrato e aniversários. As próximas datas da visão geral excluem as favoritas para evitar repetição. O diretório completo traz todas as ocorrências agrupadas por mês e aceita busca por nome ou mês e filtro de favoritas.

Aniversários são ordenados pela próxima ocorrência. Hoje recebe destaque em texto e a idade aparece quando a data de nascimento é válida. A lista oferece busca após a expansão quando há pelo menos oito entradas. Os painéis mantêm favoritos, calendário, lembretes e confirmação explícita de exclusão de aniversário. Ao voltar do diretório, o aplicativo restaura a rolagem e o foco em “Ver todas”. Uma tentativa de fechar um painel com campos alterados pede confirmação.

## Layout e desempenho

Em celulares, as seções fluem em uma coluna. Em desktop, a faixa semanal ocupa a largura do conteúdo e atividade e programação ficam ao lado dos compromissos seguintes e marcos. As listas usam divisórias simples. Cores, tipografia, foco e densidade seguem os tokens existentes.

A consulta da data passou de uma chamada por segundo para um temporizador alinhado ao minuto. O relógio verifica a data no retorno à página e para enquanto ela está oculta. As mudanças de minuto afetam o componente de contexto de Hoje. O índice dos eventos é reutilizado enquanto as fontes permanecem iguais. As transições da data usam a animação compartilhada e respeitam a preferência de movimento reduzido.

## Referências de design

O arranjo temporal de Apple Calendário e Structured orientou a relação entre dia e agenda. Apple Saúde inspirou a leitura conjunta de valor e unidade, e Things 3 e Apple Lembretes serviram como referência de densidade e linhas separadas por divisórias.

| Referência local da skill apple-design | Aplicação |
| --- | --- |
| Layout › Visual hierarchy e Typography › Conveying hierarchy | Título compacto, horário em linha própria e agrupamento do conteúdo em desktop. |
| Lists and tables › Best practices e Collections › Best practices | Lista cronológica e faixa de sete dias com controles familiares. |
| Tab bars › Best practices | Navegação flutuante compartilhada. Ações ficam no contexto de cada aba. |
| Accessibility › Vision e Color › Best practices | Símbolos nas categorias, seleção por forma e rótulo acessível, texto ampliável. |
| Feedback › Best practices e Motion › Best practices | Estado próximo do dado correspondente e movimentos associados à seleção. |

## Arquivos da fase

- `components/today-view.tsx`, `components/schedule-views.tsx`, `components/dates-view.tsx`, `app/routine.css` e `app/layout.tsx` implementam as telas e o layout.
- `components/agenda.tsx`, `components/sheets.tsx`, `components/calendar-actions.tsx`, `components/appearance-settings.tsx` e `components/time-screen.tsx` conectam a navegação, os formulários, a prévia e os fluxos do Ponto.
- `lib/today.ts` e `components/civil-clock.ts` derivam os estados e atualizam o relógio. Os testes ficam em `tests/today.test.mjs` e `scripts/test-today-dates.mjs`.

## Validação

| Verificação | Resultado |
| --- | --- |
| Suíte | Os 62 testes de `npm test` passaram. Os cinco casos novos cobrem estados da programação e do Ponto, eventos simultâneos e sem hora, aniversários, viradas e contrato. |
| TypeScript e produção | `npm run typecheck` e `npm run build` passaram. A versão 1.9.1, os 34 recursos offline do PWA e os três arquivos do leitor OCR foram verificados. |
| Navegadores | Chromium e WebKit em 320 e 414 CSS px e desktop. A navegação da semana, a consulta de outro dia, os estados do Ponto, a volta de foco e a edição de itens pessoais foram exercitadas com IndexedDB em perfis descartáveis. |
| Acessibilidade representativa | O texto a 200% em 320 CSS px manteve Hoje e Datas sem rolagem horizontal. O menor contraste nos pares amostrados em claro e escuro foi 5,45:1. A amostra inclui texto secundário contra o fundo, texto branco contra a cor inicial do cartão e número do dia atual contra o destaque. |
| Persistência e offline | Alterações de favorito, nome de aniversário e anotação refletiram nas listas correspondentes. O aplicativo reabriu e navegou entre Hoje e Datas com o servidor local indisponível. A inicialização de Hoje não fez requisições aos arquivos do OCR. |

A versão de produção foi verificada com emulação de viewport e preferência por movimento reduzido. Hardware iPhone XR e VoiceOver ficam fora desta verificação. O calendário principal conserva o fluxo existente.

## Capturas com dados fictícios

| Estado | Captura |
| --- | --- |
| Hospital antes do início e durante o horário previsto | [Antes](screenshots/today-dates/hoje-antes.png) · [Durante, com entrada registrada](screenshots/today-dates/hoje-durante.png) |
| Consulta de outras datas | [Senac](screenshots/today-dates/hoje-senac.png) · [Folga com compromisso pessoal](screenshots/today-dates/hoje-livre.png) |
| Composição e aparência | [Hoje no desktop](screenshots/today-dates/hoje-desktop.png) · [Hoje em tema escuro e densidade compacta](screenshots/today-dates/hoje-escuro.png) |
| Datas | [Contrato, favoritas e aniversários](screenshots/today-dates/datas.png) · [Diretório completo](screenshots/today-dates/diretorio.png) |
