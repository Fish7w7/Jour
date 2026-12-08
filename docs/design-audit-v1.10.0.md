# Jour v1.10.0 · Fase 1 · Auditoria de design

O Jour ajuda a entender o dia de aprendizagem, localizar compromissos e conferir uma jornada de trabalho. O cartão de atividade e a barra flutuante com destinos nomeados são os elementos mais reconhecíveis. A auditoria da 1.9.1 encontrou questões críticas de acessibilidade nos controles compartilhados, além de oportunidades de consistência. A fundação concentra o azul do Jour nas ações e na navegação, com superfícies discretas ao redor da programação.

## Base examinada

`main`, commit `087eeb4`, versão `1.9.1`, árvore de trabalho limpa na abertura. O remoto local aponta para [Fish7w7/Jour](https://github.com/Fish7w7/Jour). A análise combinou leitura de código, interação com o build estático, captura de referência e medição de cores efetivamente calculadas pelo navegador.

| Área | Arquitetura e pontos examinados |
| --- | --- |
| Estrutura e identidade | `app/layout.tsx` e `app/page.tsx` geram a entrada estática Next.js. `agenda.tsx` coordena as telas React e os painéis. TypeScript tipa preferências e operações. Tailwind, `globals.css`, `calendar.css` e `time.css` compõem a interface. `appearance.ts` mantém as chaves de tema, destaque e cartão. `icon.tsx` contém os ícones SVG. |
| Ajustes e navegação | `settings.tsx`, `appearance-settings.tsx`, `notification-settings.tsx`, `backup-panel.tsx`, `calendar-settings.tsx` e `time-settings.tsx`. A barra dá acesso a Hoje, Calendário, Datas e Ponto quando habilitado. Ajustes fica no cabeçalho. Aprofundamentos de Ajustes compartilham o mesmo diálogo, com retorno à linha de origem. |
| Programação, Calendário e Datas | `schedule-views.tsx`, `dates-view.tsx`, `calendar-screen.tsx`, `calendar-views.tsx`, `sheets.tsx` e `disclosure-title.tsx`. A programação oficial alimenta Hoje e Calendário, com ajustes e compromissos locais. Datas separa contagem do contrato, aniversários e datas importantes. O calendário oferece mês, semana e agenda com os mesmos dados. |
| Ponto, comprovantes e OCR | `time-screen.tsx`, `time-settings.tsx`, `time-receipts.tsx`, `time-report.tsx`, `proof-reading.tsx`, `slip-image.ts` e `slip-ocr.ts`. Há fluxos próprios para conferência, histórico e revisão de leituras. O worker OCR é carregado ao iniciar a leitura, com cancelamento e encerramento nas saídas já previstas. A biblioteca usa `IntersectionObserver`, redimensiona miniaturas quando entram na janela e libera URLs de objetos. |
| Persistência e PWA | `storage.ts` grava preferências e fotos no IndexedDB. `backup.ts`, `time-files.ts` e `backup-panel.tsx` dão suporte a JSON com metadados e ZIP com fotos. `use-pwa.ts`, `use-push.ts`, `scripts/sw.js` e `build-offline.mjs` separam cache estático, cache OCR sob demanda e notificações dependentes de conexão. |

## Descobertas verificadas

| Prioridade | Evidência no ponto de partida | Resposta da Fase 1 |
| --- | --- | --- |
| Crítica | O contorno de campos compartilhados usava a cor de divisória. Nos fundos efetivos dos campos, a relação era **1,17:1** no claro e **1,60:1** no escuro. O preenchimento primário Original em superfície escura tinha **2,67:1** com a superfície, embora o texto do botão tivesse **6,17:1** com o preenchimento. | Contorno de controle e tratamento de foco próprios. O contorno atingiu **3,65:1 / 5,16:1** nos fundos dos campos. A ação Original em superfície escura atingiu **7,16:1** no limite externo e **7,94:1** no texto. `accessibility.md › Vision`, `color.md › Best practices` e [WCAG 2.2, 1.4.11](https://www.w3.org/TR/WCAG22/#non-text-contrast). |
| Alta | `globals.css` dava contorno explícito de teclado a botões e campos. `summary` dependia do tratamento do navegador e os formulários não relacionavam a validação do ajuste pessoal ao campo incorreto. Abrir detalhes em pontos de entrada com clique sem foco explícito também dependia de como o navegador foca botões. | Foco visível em `summary`, erro associado ao campo por `aria-describedby` e `aria-invalid`, e foco explícito nos gatilhos de Hoje e Datas. `Sheet` usa nome acessível único, foco no título e devolução ao gatilho ou à linha de Ajustes. `accessibility.md › Mobility`, `modality.md › Best practices` e [WCAG 2.2, 2.4.7 e 3.3.1](https://www.w3.org/TR/WCAG22/#focus-visible). |
| Média | O mesmo diálogo tinha rolagem interna em Ajustes e rolagem do próprio painel nos demais fluxos. Em painéis longos, título e ações dependiam da estrutura de cada módulo. As telas misturavam confirmações de salvamento e erros em parágrafos com visuais distintos. | `Sheet` tem cabeçalho separado, corpo rolável e área opcional de ações. Datas usa o rodapé com envio nativo do formulário. Aparência, Calendário, Ajustes e backup adotam mensagens compartilhadas próximas da ação. `sheets.md › Anatomy` e `feedback.md › Best practices`. |
| Média | `DateSwitch` e Hora de sair duplicavam marcação do interruptor. O tema selecionado em Aparência era diferenciado visualmente pela cor. Botões e expansões usavam durações locais. | `SwitchRow` mantém o estado nativo e diferencia estados pela posição do botão. Seleção de tema e destino ativo ganham contornos. Estados de pressão e tempos de movimento passam a usar os mesmos papéis. `toggles.md › Best practices`, `buttons.md › Best practices` e `motion.md › Providing feedback`. |
| Baixa | O relógio civil de `agenda.tsx` consulta a data a cada segundo. A agenda monta módulos importados estaticamente no JavaScript inicial, embora o worker OCR tenha carregamento sob demanda. | O código mostra consultas periódicas e dependências iniciais. O perfil executado registrou transferência inicial e ausência de solicitações OCR. Tempo de CPU, custo de renderização e pressão de memória continuam sem perfil em hardware. |

## Aprimoramentos planejados

| Prioridade proposta | Próxima decisão |
| --- | --- |
| Alta | Fotografia e dados do comprovante têm ciclos de vida diferentes. Hoje o fluxo de leitura salva a fotografia junto dos metadados e a interface oferece a exclusão do comprovante inteiro. Planejar remoção seletiva e tratamento explícito da ausência com a estratégia ao final deste documento. |
| Média | A central de Ajustes já agrupa preferências e mostra alguns valores atuais. Na próxima fase, indexar rótulos e sinônimos em português, levar ao controle encontrado e manter uma volta previsível. Usar confirmação para operações complexas e salvamento imediato para preferências simples quando o estado persistido puder ser confirmado. Prever cartões de Hoje, Calendário e Ponto e controles de privacidade, notificações, instalação e atualizações. |
| Média | Usar seções para dar prioridade à jornada prática, atividade teórica, folga ou próximo compromisso em Hoje. Em Datas, dar acesso a programação pessoal, aniversários, datas importantes, contagens e progresso do contrato. Medir a descoberta dessas ações antes de ampliar a quantidade de camadas. |
| Média | Revisar no Calendário a descoberta de ações contextuais, o uso de indicadores na grade e os rótulos ao ampliar texto. No Ponto, manter data, horário e situação como leitura principal e aplicar os mesmos estados à conferência, ao histórico e ao relatório. As regras existentes são a base dessas telas. |
| Baixa | Medir o custo da consulta periódica de Hoje, do relógio de Ponto, do carregamento das áreas secundárias e do processamento de lotes OCR em aparelho representativo. A política atual de miniaturas sob demanda é um ponto de partida. |

## Referências consultadas

Usei o `SKILL.md` local de `apple-design` com seus modos de auditoria de código e aprimoramento. A leitura foi dividida entre fundações, os componentes usados nos fluxos auditados e as decisões das próximas etapas. As traduções abaixo aplicam as HIG à árvore de acessibilidade, ao CSS e aos controles HTML do PWA. [Apple Design Skill](https://github.com/dickwu/apple-design-skill).

| Referências na skill | Aplicação à web do Jour |
| --- | --- |
| `design-principles.md › Purpose, Familiarity, Flexibility, Simplicity, Craft, Delight` · `designing-for-ios.md › Best practices` · `branding.md › Best practices` | Interface centrada na programação e no registro. Azul, cartões de atividade e barra flutuante expressam a identidade em uma estrutura HTML familiar. [Princípios](https://developer.apple.com/design/human-interface-guidelines/design-principles) · [iOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-ios) · [Marca](https://developer.apple.com/design/human-interface-guidelines/branding) |
| `accessibility.md › Vision, Mobility` · `layout.md › Visual hierarchy, Adaptability, Guides and safe areas` · `typography.md › Ensuring legibility, Conveying hierarchy` | `rem`, quebra de linha, foco de teclado, rótulos, alvos preferenciais de 44 CSS px e `env(safe-area-inset-*)`. A grade tem sete colunas, com alvo compacto medido na menor tela. [Acessibilidade](https://developer.apple.com/design/human-interface-guidelines/accessibility) · [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) · [Tipografia](https://developer.apple.com/design/human-interface-guidelines/typography) |
| `color.md › Best practices, Inclusive color` · `dark-mode.md › Best practices, Dark Mode colors` | Papéis CSS para cada aparência, `color-scheme` nos controles nativos, cores de situação estáveis e indicação de seleção por forma. [Cor](https://developer.apple.com/design/human-interface-guidelines/color) · [Modo escuro](https://developer.apple.com/design/human-interface-guidelines/dark-mode) |
| `tab-bars.md › Best practices` · `toolbars.md › Titles, Navigation, Actions` · `sheets.md › Anatomy, Best practices` · `modality.md › Best practices` | `<nav>` com `aria-current`, cabeçalhos com ações rotuladas, `<dialog>` modal com Escape e devolução de foco, corpo rolável e alternativa explícita para sair. [Barras de abas](https://developer.apple.com/design/human-interface-guidelines/tab-bars) · [Barras de ferramentas](https://developer.apple.com/design/human-interface-guidelines/toolbars) · [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) · [Modalidade](https://developer.apple.com/design/human-interface-guidelines/modality) |
| `lists-and-tables.md › Best practices, Content` · `buttons.md › Best practices, Style` · `toggles.md › Best practices` · `entering-data.md › Best practices` · `icons.md › Best practices` | Listas agrupadas, ação principal com ênfase clara, checkbox nativo com `role="switch"`, preservação dos seletores nativos e nomes acessíveis nos botões de ícone. [Listas](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) · [Botões](https://developer.apple.com/design/human-interface-guidelines/buttons) · [Interruptores](https://developer.apple.com/design/human-interface-guidelines/toggles) · [Entrada de dados](https://developer.apple.com/design/human-interface-guidelines/entering-data) · [Ícones](https://developer.apple.com/design/human-interface-guidelines/icons) |
| `feedback.md › Best practices` · `motion.md › Best practices, Providing feedback` · `materials.md › Liquid Glass, Standard materials` · `liquid-glass.md › Review checklist` | Mensagem junto da operação, movimento curto condicionado à preferência do navegador e transparência leve concentrada na barra. O CSS auditado usa cor translúcida com alternativa opaca, sem filtro de desfoque. [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) · [Movimento](https://developer.apple.com/design/human-interface-guidelines/motion) · [Materiais](https://developer.apple.com/design/human-interface-guidelines/materials) |
| `settings.md › Best practices, General settings, Task-specific options` · `searching.md › Best practices` | Ajustes gerais e controles contextuais preservam suas posições nesta fase. A próxima central terá um campo identificado por escopo e navegação ao resultado. [Ajustes](https://developer.apple.com/design/human-interface-guidelines/settings) · [Busca](https://developer.apple.com/design/human-interface-guidelines/searching) |

Também consultei `cross-platform.md › Vocabulary` e `code-audit.md › How to run the audit` para traduzir componentes e verificar materiais no CSS. Na WCAG 2.2, usei 1.4.1, 1.4.3, 1.4.4, 1.4.10 e 1.4.11 para legibilidade e reflow, 2.1.1, 2.4.7, 2.4.11 e 2.5.8 para interação, e 3.3.1, 4.1.2 e 4.1.3 para erro, semântica e feedback. O objetivo de 44 CSS px é uma meta do Jour. O critério AA de tamanho 2.5.8 parte de 24 CSS px e tem exceções. [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

## Validação da implementação

| Checagem | Resultado |
| --- | --- |
| Suíte existente | `npm test` · 46 aprovados. Inclui agenda, datas, calendário, notificações, Service Worker, registro de ponto, OCR e backups. |
| TypeScript | `npm run typecheck` · aprovado. |
| Build de produção | `npm run build` · exportação estática aprovada. Manifesto offline com 34 recursos. Metadado de versão `1.9.1`, hash do cache e três arquivos principais do OCR verificados contra os originais. |
| Regressão do fluxo Ponto | `scripts/test-time-browser.mjs` passou em Chromium com dados sintéticos. Exercitou configuração, jornada, localização emulada, digitalização, revisão, divergências, biblioteca, relatório e exportação/restauração ZIP. |
| Reprodução visual e navegação | Chromium e WebKit desktop em Windows, com contextos de desktop 1280 × 900 e perfis móveis 414 × 896 e 320 × 760 CSS px. Verificados foco inicial e retorno, Escape, expansão por teclado, interruptor por Espaço, rótulos de campos e botões, contorno de erro e ação de rodapé. A grade manteve sete colunas, com alvos de cerca de 39 px de largura a 320 px. |
| Aparência e reflow | Claro, Escuro, Automático com mudança do sistema, cinco destaques, seleção dos quatro cartões e persistência após gravar. Fonte raiz a 200% em 320 px para Ajustes, Notificações e grade mensal. Controles de hora permaneceram dentro da janela. Checadas durações com e sem movimento reduzido. |
| Offline | Chromium com rede desligada na emulação e WebKit com a origem local indisponível. Ambos reabriram a agenda e recuperaram a preferência de aparência do IndexedDB. |

O contraste foi calculado a partir dos valores CSS computados nos cinco destaques em cada tema. WCAG AA orientou o limite de 4,5:1 para texto comum. Para limites de componentes e foco, o alvo foi 3:1 conforme o papel do elemento. [WCAG 2.2, contraste de texto e de elementos](https://www.w3.org/TR/WCAG22/#contrast-minimum).

| Par medido | Claro | Escuro |
| --- | ---: | ---: |
| Texto principal sobre superfície | 13,01 | 14,88 |
| Texto secundário sobre superfície | 5,80 | 8,24 |
| Seleção em fundo de destaque, menor entre as cinco cores | 5,16 | 6,24 |
| Texto do botão primário, menor entre as cinco cores | 6,08 | 7,94 |
| Contorno de campo em fundo secundário, menor superfície medida | 3,40 | 3,89 |
| Foco em superfície, menor entre as cinco cores | 6,08 | 8,75 |
| Sucesso, alerta, erro e informação sobre os respectivos fundos, menor relação | 5,94 | 7,29 |

### Desempenho de referência

Uma navegação fria em cada motor, no mesmo computador e em 414 × 896, sobre servidor local e com Service Worker inicialmente ausente no perfil. Os bytes são `decodedBodySize` para recursos JS e CSS iniciais de `_next`. O tamanho é uma referência reproduzível do que o navegador carregou. Os tempos são amostras isoladas sujeitas a variação do computador.

| Medida | 1.9.1 de referência | Com a Fase 1 |
| --- | ---: | ---: |
| JavaScript inicial | 823.785 B | 825.083 B |
| CSS inicial | 73.444 B | 74.736 B |
| Chromium, `DOMContentLoaded` / `load` | 68 / 323 ms | 78 / 249 ms |
| WebKit, `DOMContentLoaded` / `load` | 60 / 211 ms | 88 / 303 ms |
| Solicitações de recursos OCR na entrada | 0 | 0 |

O recorte de acessibilidade cobre os componentes e combinações acima. Desempenho, safe areas reais, funcionamento no iPhone XR físico e leitura por VoiceOver ficam pendentes de verificação em aparelho. A validação de navegador usou dados fictícios ou programação oficial do repositório. [Seis capturas](design-system.md#capturas-da-fase-1).

### Arquivos da Fase 1

- **Tokens e estilos** `app/design-tokens.css`, `app/globals.css`, `app/calendar.css`, `app/time.css`.
- **Componentes compartilhados** `components/ui.tsx`, `components/sheets.tsx`, `components/icon.tsx`.
- **Pontos de aplicação** `components/agenda.tsx`, `components/schedule-views.tsx`, `components/dates-view.tsx`, `components/settings.tsx`, `components/appearance-settings.tsx`, `components/calendar-settings.tsx`, `components/notification-settings.tsx`, `components/time-settings.tsx`, `components/backup-panel.tsx`.
- **Documentação** `docs/design-audit-v1.10.0.md`, `docs/design-system.md` e as capturas em `docs/screenshots/design-foundation/`.

## Remoção futura da fotografia

**O modelo de dados precisará evoluir para representar a política e a remoção intencional. A estrutura física atual do IndexedDB já permite remover somente a foto.** `receiptSchema` mantém data, hora, NSR, tipo, hash, MIME, tamanho, associação, conferência e histórico no metadado. `savePreferences` grava `preferences` e o blob `receipt:<id>` na mesma transação e já apaga o blob quando `photo` passa de `true` para `false`. Jornadas, registros pessoais e revisões permanecem vinculados pelos dados do comprovante. A opção atual `config.images` controla a inclusão de fotos no backup, enquanto a digitalização persiste a fotografia.

1. Acrescentar política retrocompatível para **Dados e fotografia** (padrão), **Somente dados** e **Perguntar ao salvar**. Aplicar a escolha prospectivamente. Um registro antigo com `photo: false` significa ausência de imagem com origem indeterminada. Um `photo: true` cujo blob falha ou está ausente indica indisponibilidade. Registrar a intenção de descarte em metadado explícito, distinto dos dois casos. Os mesmos object stores e chaves podem acomodar a evolução.
2. Permitir seleção individual ou em lote por período. Somar `Blob.size` das imagens presentes para a estimativa, mostrar comprovantes registrados e fotografias disponíveis como contagens próprias e oferecer exportação ZIP antes da confirmação. Mostrar falhas de leitura de imagem como indisponibilidade. `navigator.storage.estimate()` pode expor o uso da origem separadamente.
3. Revalidar os IDs e a versão das fotos na transação de gravação para proteger contra novas gravações de outra aba. Atualizar estado de presença e apagar blobs em um único commit IndexedDB, mantendo data, horário, NSR, tipo, jornada, registros pessoais, conferência, classificações, histórico e divergências aceitas. A repetição deve ser idempotente. Só mostrar sucesso após o evento de conclusão da transação.
4. Manter a reanexação como ação explícita. Separar a identificação da fotografia atual da evidência original quando os bytes mudarem. Preservar a deduplicação por conteúdo e contexto. Oferecer OCR após a associação de uma imagem válida, com revisão antes de qualquer alteração nos horários confirmados. Integrar a opção no scanner, na biblioteca e no detalhe, com tratamento para fotografia indisponível.
5. Ajustar validação, exportação, restauração e mesclagem de JSON/ZIP. `metadataOnly()` atualmente transforma todos os `photo` em `false`. `readArchive()` valida tamanho e hash, e `mergeBackup()` pode repor uma foto em um registro local sem blob quando o hash coincide. Esses caminhos devem preservar a marca de descarte, evitar reposição automática nesse caso e continuar aceitando backups antigos. Testar seleção em lote, falta de blob, falha parcial, repetição, exportação anterior ao descarte, mesclagem e reanexação antes de liberar a funcionalidade.

Os arquivos de integração para a próxima fase são `lib/time-model.ts`, `lib/storage.ts`, `lib/time-files.ts`, `lib/backup.ts`, `lib/receipts.ts`, `components/time-receipts.tsx`, `components/time-settings.tsx` e `components/backup-panel.tsx`.
