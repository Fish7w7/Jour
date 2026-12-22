# Jour Design System

## Identidade e composição

Simplicidade, consistência, identidade, fluidez e confiabilidade orientam a interface. O cartão de atividade mostra o dia em primeiro plano. O azul Original e o ícone oficial identificam o Jour. Os quatro estilos de cartão preservam a escolha de quem usa o app. Superfícies discretas e listas com divisórias dão destaque ao calendário, à hora e ao próximo passo.

Em telas compactas, Ajustes ocupa a janela e o conteúdo rola sob o cabeçalho. Em desktop, o mesmo fluxo se apresenta em um painel central. Os painéis de tarefa usam uma largura limitada e podem manter uma ação de rodapé visível. A ordem de leitura e os controles são os mesmos nas duas composições.

```text
Compacto                        Amplo
┌─ Jour ─────────── Ajustes ┐   ┌─ Jour ─────┬─ Conteúdo ─────────┐
│ Conteúdo                  │   │ Hoje       │                    │
│                           │   │ Calendário │                    │
│                           │   │ Ponto      │                    │
│ Hoje Calendário Ponto Datas│   │ Datas      │                    │
└───────────────────────────┘   │ Ajustes    │                    │
                                └────────────┴────────────────────┘
```

`AppNavigation` apresenta os mesmos controles em barra flutuante compacta ou barra lateral a partir de `68rem` (1088 CSS px com fonte inicial de 16 px). A lateral usa de 176 a 214 CSS px e o conteúdo fica limitado a `65rem`. A barra compacta reserva seu próprio espaço no fim da janela, respeita as áreas seguras e usa ícone e texto lado a lado na horizontal baixa. Quando o teclado reduz a área visual durante a edição em uma tela compacta sensível ao toque, a barra cede espaço e o painel se ajusta à altura visível.

## Tokens

`app/design-tokens.css` concentra os papéis CSS. `globals.css` aplica os padrões compartilhados. `navigation.css` define a composição adaptativa. `calendar.css` e `time.css` contêm os estilos específicos de cada módulo.

| Papel | Tokens e uso |
| --- | --- |
| Fundo e superfícies | `--bg`, `--surface`, `--muted-surface`. Fundo da aplicação, grupos/painéis e superfície secundária. `--dock` é usado na barra flutuante e `--sheet-scrim` na camada atrás do diálogo. |
| Texto | `--ink`, `--muted`. Texto principal e apoio, ambos legíveis contra as superfícies previstas. |
| Marca, seleção, ação | `--jour-blue`, `--jour-blue-bg` para identidade. `--accent`, `--accent-bg`, `--on-accent` para seleção, anéis de foco e amostras. `--action`, `--on-action` para botões primários e interruptores ativos. No tema escuro Original, a ação tem um azul claro próprio. |
| Divisão e controle | `--line` para divisórias, `--control-border` para limites de controles, `--border-width`, `--focus-width` e `--focus-offset` para desenho da borda e do foco. |
| Situação | `--success`, `--warning`, `--danger`, `--info` e suas variantes `-bg`. Use texto e um símbolo quando a situação afeta uma decisão. Os estados da jornada têm rótulos próprios. Completa usa sucesso, pendência ou divergência de tolerância usa alerta e estados sem atividade usam texto secundário. |
| Categorias | `--cal-hospital`, `--cal-senac`, `--cal-holiday`, `--cal-personal` são definidos pelo calendário. A categoria recebe a cor escolhida para ela. Os cartões de atividade têm cores próprias por tipo de atividade. |
| Espaço e toque | `--space-1/2/3/4/6/8` correspondem a 4, 8, 12, 16, 24 e 32 CSS px na base de 16 px. `--touch-target` tem piso de 44 CSS px e cresce com `rem`. A densidade Compacta reduz `--content-gap`, `--settings-gap` e `--settings-inset`, preservando o alvo e a escala de texto. |
| Raios e elevação | `--radius-control`, `--radius-card`, `--radius-panel`, `--radius-pill`, `--shadow`, `--sheet-shadow`, `--dock-shadow` e `--layer-sticky`. O `<dialog>` ocupa a camada modal do navegador. |
| Estados | `--opacity-disabled` acompanha a semântica nativa de `disabled`. `aria-pressed`, `aria-current`, `:checked`, `open`, `aria-invalid` e `aria-busy` representam seleção, navegação, abertura, erro e progresso. |

| Tipografia | Uso |
| --- | --- |
| `--text-display` e `--text-title` | Título de tela, painel e cabeçalho principal de Ajustes. |
| `--text-section` | Seções e páginas internas de Ajustes. |
| `--text-body`, `--text-label` e `--leading-body` | Texto geral, valor de campo e rótulos de ações. |
| `--text-support` e `--text-caption` | Valores secundários, instruções, dados técnicos e navegação compacta. |
| `tabular-nums` | Horários, contagens, calendário e números de conferência que precisam de alinhamento estável. |

`--font-system` usa a pilha do sistema. Cabeçalhos têm altura de linha própria (`--leading-heading`). Datas e contagens ganham hierarquia por peso e alinhamento. Deixe as linhas crescerem com a fonte e permita quebra de rótulos longos.

Temas Claro, Escuro e Automático usam as mesmas funções e composições. Automático segue `prefers-color-scheme`. `color-scheme` informa a aparência aos controles nativos. As opções Original, Lavanda, Sálvia, Coral e Grafite continuam escolhendo a cor de destaque. O estado semântico permanece estável em todas elas. Original, Aurora, Minimalista e Horizonte continuam disponíveis. Prévia, preferência persistida e categorias do calendário mantêm seus responsáveis atuais.

## Componentes em uso

| Padrão | Implementação |
| --- | --- |
| Ações | `Button` em `components/ui.tsx` usa as classes já adotadas no Jour. Variantes primária, secundária, textual e ícone. `destructive` combina o rótulo explícito com o papel de erro. `busyLabel` descreve a operação pendente e desabilita nova ativação. Use um `<button>` por ação e uma ação principal por tarefa. |
| Listas | `.settings-card` agrupa linhas. A linha de navegação é botão com rótulo, valor opcional e seta. Para informação estática, use lista ou `<dl>` como `settings-facts`. Para seleção, use rádio, checkbox ou botão com `aria-pressed`, conforme a interação. `SwitchRow` dá ação de toque à linha inteira e preserva o checkbox nativo. `DisclosureTitle` preserva `<details>/<summary>` e funciona por teclado. |
| Formulários | `.form-stack`, `.form-columns` e `.field` organizam `<label>`, `<input>`, `<select>`, `<textarea>`, `<fieldset>` e `<legend>`. Mantenha tipos nativos para data, horário e número. Use `aria-describedby` para instruções e mensagens de validação e `aria-invalid` no campo relacionado. Aplique `minmax(0, 1fr)` nas colunas e preserve os ajustes de padding e largura para WebKit. |
| Navegação | `AppNavigation` e a prévia de Aparência compartilham `NavigationItems`. Hoje, Calendário, Ponto e Datas sempre têm rótulos visíveis. A aba Ponto ocupa espaço apenas quando ativada. Use `aria-current="page"` para o destino, `aria-pressed` para segmentos e `:focus-visible` para indicar foco, inclusive sobre a seleção. O link “Ir para o conteúdo” leva ao `main`. |
| Cabeçalhos e retorno | Use `.page-heading`, `.section-heading` e `.time-page-heading` nos pontos já integrados. Mostre uma ação de retorno em páginas secundárias com origem válida e uma ação de fechamento em painéis. `useBackStep` encaminha o Voltar do navegador primeiro ao painel, depois à subtela e à aba anterior. O retorno de uma jornada aberta por Hoje ou pelo Calendário recupera o foco, a rolagem e a data consultada. |
| Painéis | `Sheet` mantém `<dialog>` com cabeçalho e rolagem próprios. O rodapé opcional `actions` aceita botões com `form` para acionar um formulário no corpo. Mantenha a confirmação junto da tarefa e decida no fluxo se fechar requer confirmação. O scanner já possui uma proteção de saída para trabalho em andamento. As margens do cabeçalho, do corpo e do rodapé consideram as safe areas. No celular, puxar o cabeçalho para baixo chama `onClose`, com a mesma confirmação de rascunho do botão. Ajustes ocupa a tela inteira e dispensa o gesto. |
| Feedback | `Feedback` tem tons informativo, sucesso, alerta, erro, vazio e carregamento. Regiões de status permanecem disponíveis para mudanças de mensagem. Use `role="alert"` para erros imediatos, texto junto ao controle e `<progress>` acessivelmente rotulado para progresso mensurável. Para destruição, o bloco de confirmação de backup exemplifica ações nomeadas, efeito explicado e cancelamento. |
| Ícones | SVGs da biblioteca existente. O ícone acompanha o peso do texto e fica oculto à árvore de acessibilidade. Botões que só têm ícone recebem o nome no botão. Na navegação, o texto visível identifica o destino. |

O formulário de ajuste pessoal associa a mensagem ao campo que precisa de revisão. Aparência apresenta a confirmação só após a conclusão de `onSave`. Notificações e Calendário exemplificam interruptores controlados.

```tsx
<SwitchRow name="showSummary" icon="calendar" checked={draft.showSummary}
  onChange={showSummary => change({ showSummary })}>Mostrar resumo mensal</SwitchRow>

<Button type="submit" disabled={pending}>Salvar preferências</Button>
<Feedback tone="success">{saved ? "Preferências do calendário salvas." : null}</Feedback>
```

O painel de data importante usa `actions` com `<Button type="submit" form="date-preferences-form">`. A ação passa pela validação nativa e pela função de envio do formulário, mesmo quando corpo e rodapé estão em regiões de layout distintas.

## Movimento e acessibilidade

| Situação | Token | Aplicação |
| --- | --- | --- |
| Toque e seleção | `--motion-press` · 100 ms | Fundo e realce de pressão. A aba selecionada usa fundo suave, ícone e rótulo com maior peso. |
| Interruptor | `--motion-toggle` · 160 ms | Deslocamento do botão e cor da trilha. |
| Expansão | `--motion-disclosure` · 200 ms | Indicador e revelação leve. |
| Navegação | `--motion-navigation` · 200 ms | Entrada suave da aba e das páginas de Ajustes. |
| Painel | `--motion-sheet` · 260 ms | Entrada breve. Fechamento imediato com retorno do foco. |

As transições compartilhadas exigem `prefers-reduced-motion: no-preference`. O foco, as indicações por texto e as mudanças de estado continuam funcionando com movimento reduzido. A barra usa uma cor levemente translúcida concentrada na camada de navegação e oferece superfície opaca sob `prefers-reduced-transparency`. O material dispensa desfoque.

Use 4,5:1 para texto comum e 3:1 para texto grande, limites de controle e indicação de foco conforme aplicável. Preserve os sete dias do calendário em 320 CSS px. A grade é uma exceção deliberada à meta de 44 CSS px de largura. Use legenda e rótulos acessíveis quando a cor indica categoria. Abra painéis a partir de gatilhos focáveis, preserve Escape e confira a devolução de foco. [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

Hierarquia, agrupamento, foco, feedback local e movimento contingente à preferência vêm das referências da Apple. Barra flutuante, identidade azul, cores personalizáveis, quatro estilos de cartão e pilha do sistema são decisões do Jour. A [auditoria da Fase 1](design-audit-v1.10.0.md) relaciona as referências e prepara Ajustes, armazenamento de fotos, Hoje, Datas, Calendário e Ponto.

## Padrões de Ajustes na Fase 2

- **Busca e foco.** Use uma entrada nativa de busca, resultados com título e caminho e uma região de status para a contagem. Cada destino tem um ID estável para o `Sheet` revelar a seção, posicionar e focar. Voltar restaura a consulta e o acionador.
- **Rascunhos.** Formulários de confirmação registram alterações no contexto de Ajustes. Sair, voltar ou seguir atalhos passa pela confirmação compartilhada quando necessário. Controles que persistem imediatamente continuam mostrando os valores confirmados e oferecem nova tentativa após erro.
- **Permissões e sincronização.** Apresente a permissão junto da inscrição e da sincronização quando o navegador reportar o estado. Use os tons semânticos para comunicar sucesso ou erro e mantenha a confirmação de gravação temporária.
- **Controles nativos.** A superfície do `<select>` de Ajustes recebe tokens CSS e preserva o seletor do navegador. Data e hora continuam com seus tipos HTML e comportamento nativo.

[Organização, decisões e capturas da Fase 2](settings-personalization-v1.10.0.md).

## Fotografias e armazenamento

- Mostre a contagem de comprovantes junto da contagem de fotografias disponíveis. Use uma barra simples acompanhada dos valores em texto e identifique medidas estimadas. Preserve a mesma informação nos temas claro e escuro.
- Apresente as ausências conhecidas com um ícone neutro e um rótulo específico. Reserve “indisponível” para uma imagem esperada que o aplicativo não consegue acessar. Mantenha os dados do registro legíveis nesse estado.
- Para remoção, mostre o objeto, o volume e o efeito sobre a consulta futura. Em lotes, acrescente o período e eventuais revisões pendentes. Ofereça exportação e cancelamento junto da confirmação. A ação destrutiva exige uma escolha própria.
- Use o mesmo gerenciador a partir de Ajustes e da biblioteca. Comece com a seleção vazia. Ao alterar um filtro, limpe a seleção e deixe essa regra visível.

[Modelo, validação e capturas da Fase 3](data-storage-v1.10.0.md).

## Rotina e datas

- Identifique a data atual e a data consultada com rótulos próprios. Use seleção, sublinhado e estado acessível na faixa semanal. Ícones dão significado à categoria.
- Em listas cronológicas, alinhe o horário e permita que o título quebre linha. Preserve rótulos para dia inteiro, anotação sem horário e sobreposição.
- Use o cartão de atividade como a superfície principal. Mostre o estado do registro de ponto no contexto dos horários pessoais.
- Em indicadores temporais, apresente o valor junto da unidade e identifique o intervalo. Nas listas de Datas, o cartão de contrato reserva a superfície de maior destaque.

[Relatório da Fase 4](today-dates-v1.10.0.md).

## Listas de programação e seleção de visualização

- Use `RoutineRow` em Hoje e no Calendário para alinhar horário, título, categoria e informação de simultaneidade. Início e fim ficam em duas linhas numa coluna estreita, e o título recebe a largura restante. Anotações mantêm o rótulo “Sem horário”. As cores personalizadas do Calendário se aplicam à barra e ao símbolo da linha nas duas telas.
- Use `Segmented` para modos da mesma tela. O fundo elevado (`--raised`) e o peso de texto indicam seleção. Dentro do cartão do Calendário, o controle usa abas com linha inferior. `aria-pressed` comunica a escolha e o foco conserva seu indicador próprio.
- Use `JourneySummary` para exibir previsão e marcações reais no Ponto e nas prévias. Tipo de atividade, estado, tolerância e associação com comprovante mantêm seus rótulos.

- Use `JourneyMeter` para a jornada em andamento: entrada à esquerda, saída prevista à direita e a barra entre as duas. Enquanto a saída ainda está por vir, mostre o horário previsto. “Pendente” fica para o registro que faltou.
- Quando a janela do registro rápido abre, a ação ocupa a largura do cartão em Hoje e abre o painel do ponto. A aba Ponto recebe um selo no mesmo intervalo, com descrição acessível.
- No Histórico, cada linha traz dia, horários, situação e duração. Destaque só o que pede revisão ou já foi conferido.

[Relatório da Fase 5](calendar-point-v1.10.0.md).

## Navegação, movimento e acessibilidade

No mês, mantenha a faixa de fim de semana contínua e o destaque individual para o dia selecionado. Nos filtros, combine símbolo, texto e estado pressionado com alvo de 44 CSS px. Na biblioteca, agrupe data e horário com maior peso, seguido por tipo, conferência, associação e situação da foto. Consulte o NSR nos detalhes. Nas estatísticas, preserve o tempo registrado como métrica principal e use a largura disponível para agrupar as demais contagens.

[Medições, verificações e capturas da Fase 6](navigation-motion-v1.10.0.md).

## Capturas da Fase 1

- [Ajustes em tema claro](screenshots/design-foundation/ajustes-claro.png)
- [Aparência em tema escuro e destaque Lavanda](screenshots/design-foundation/aparencia-escura.png)
- [Interruptores, expansão e confirmação](screenshots/design-foundation/interruptores.png)
- [Validação de formulário em 320 CSS px](screenshots/design-foundation/formulario-320.png)
- [Painel com ação de rodapé](screenshots/design-foundation/painel-data.png)
- [Calendário e navegação flutuante em desktop](screenshots/design-foundation/calendario-desktop.png)
