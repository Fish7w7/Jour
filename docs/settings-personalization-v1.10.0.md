# Jour v1.10.0 · Fase 2 · Ajustes e Personalização

A central de Ajustes mantém o `Sheet` e a identidade da Fase 1. A busca ocupa o início do fluxo, os grupos usam linhas com valores confirmados e páginas internas apresentam as decisões por assunto. O painel ocupa a tela no celular e usa mais largura no desktop, com o mesmo conteúdo e a mesma ordem de navegação. A versão que aparece no aplicativo é **1.9.1**.

| Grupo | Páginas |
| --- | --- |
| Preferências | Aparência, Calendário, Ponto pessoal, Notificações |
| Dados e privacidade | Privacidade e permissões, Dados e armazenamento |
| Aplicativo | Instalação e atualizações, Sobre o Jour |

## Busca e navegação

O índice `lib/settings-search.ts` reúne configurações reais, com descrição, seção, categoria e sinônimos em português. A busca ignora acentos e caixa, combina palavras e prioriza correspondências no título. `tolerância` leva aos campos da jornada, `foto` encontra os ajustes de comprovantes, e `cor` encontra tanto destaque quanto categorias. A data de início entra nos resultados quando o Ponto está ativo.

Cada resultado mostra seu caminho. Enter no campo foca o primeiro resultado. Tab percorre a lista e Enter abre o destino. O painel abre a seção necessária, posiciona o controle e devolve o foco ao mesmo resultado ao voltar, preservando consulta e rolagem. A limpeza devolve o foco ao campo. A contagem de resultados é anunciada em uma região de status. O índice é parte do aplicativo estático e funciona offline.

## Salvamento e personalização

| Área | Comportamento |
| --- | --- |
| Calendário | Visualização padrão, última visualização, modo semanal, filtros, resumo mensal e gestos gravam um campo por vez no IndexedDB. A interface usa o último valor confirmado pela transação. Falha mantém esse valor e libera nova tentativa. O padrão continua editável enquanto “Lembrar última visualização” está ativo e é usado quando essa opção for desativada. Indicadores e cores formam um rascunho de revisão. |
| Aparência | Alterações de tema, destaque, cartão e densidade são exibidas ao vivo. Salvar confirma o rascunho. Descartar restaura os valores persistidos e Restaurar padrão prepara valores padrão para revisão. Hoje, Calendário e Ponto têm prévias fictícias que reutilizam o cartão de atividade, a grade do calendário, o cartão do Ponto e os estilos de navegação. |
| Ponto pessoal | Acompanhamento, Jornada prevista, Exceções, Lembretes, Localização e Comprovantes têm seções próprias. O botão de salvar confirma os ajustes relacionados. Ações destrutivas ficam em uma seção separada, com consequências descritas e confirmação explícita. |
| Notificações | Programação diária, próximas atividades e Hora de sair são revisadas em um único formulário. Desligar um lembrete mantém seus horários. O app guarda essas preferências localmente mesmo quando Web Push está indisponível. |
| Dados e armazenamento | Exportação JSON e ZIP têm ações explícitas. O fluxo de restauração valida o arquivo e mantém a revisão anterior à mesclagem ou à substituição. |

Rascunhos complexos passam por confirmação antes de voltar, fechar ou seguir um atalho para outra página. Os controles bloqueiam uma segunda confirmação durante a transação. O salvamento combina alterações independentes com o estado mais recente e sinaliza conflitos no mesmo campo. O sucesso aparece junto da tarefa por aproximadamente 4,5 segundos. Erros permanecem disponíveis para revisão e nova tentativa.

`density` é o único campo novo de preferência. É opcional e aceita `comfortable` ou `compact`. Preferências antigas resolvem para Confortável. A opção Compacta ajusta os espaçamentos compartilhados e preserva a tipografia e a área mínima de toque. O formato, as versões 1 e 2 e os fluxos de backup JSON/ZIP foram mantidos. O valor opcional passa a ser exportado e restaurado quando presente.

## Dispositivo, privacidade e instalação

- **Notificações.** A central diferencia suporte do navegador, permissão, instalação, inscrição, sincronização e conexão. Ações são exibidas conforme o estado confirmado. A confirmação de teste informa que o serviço aceitou o pedido de envio. O exemplo ilustrativo apenas mostra a mensagem. Os atalhos levam a Ponto, Calendário e Datas.
- **Privacidade.** A página explica armazenamento local, OCR, câmera e geolocalização. Estados de câmera e localização aparecem somente quando a consulta do navegador retorna um valor. Abrir a página usa consultas passivas. O modelo Web Push continua enviando inscrição e plano de avisos, com datas, horários, categorias e identificadores necessários. Fotos, anotações e coordenadas ficam no navegador. [Permissions API](https://developer.mozilla.org/en-US/docs/Web/API/Permissions/query).
- **Instalação e atualizações.** A página distingue modo instalado, solicitação aceita e orientação do navegador. Exibe separadamente o cache da agenda e a presença dos três arquivos do OCR no cache existente. O leitor é preparado em Ponto pessoal por ação explícita. Atualização e instalação reutilizam os estados e ações do PWA. [CacheStorage.match](https://developer.mozilla.org/en-US/docs/Web/API/CacheStorage/match).
- **Sobre o Jour.** Ícone, versão e novidades aparecem primeiro. O histórico e os dados técnicos da programação oficial ficam em seções expansíveis.

As preferências de imagens em ZIP mantêm sua finalidade atual. Política de retenção, remoção seletiva de fotos e gerenciamento em lote seguem planejados na [Fase 1](design-audit-v1.10.0.md#remoção-futura-da-fotografia).

## Referências utilizadas

Consultei a skill `apple-design` em recortes de navegação e busca, formulários e personalização, notificações e privacidade. A aplicação usou HTML nativo, ARIA, CSS e APIs Web. [Apple Design Skill](https://github.com/dickwu/apple-design-skill).

| Orientação consultada | Aplicação no Jour |
| --- | --- |
| `settings.md › Best practices`, `searching.md › Best practices`, `search-fields.md › Best practices`, `lists-and-tables.md › Content` | Grupos claros, campo com escopo, busca imediata de títulos e sinônimos e linhas com o valor confirmado. [Ajustes](https://developer.apple.com/design/human-interface-guidelines/settings) · [Busca](https://developer.apple.com/design/human-interface-guidelines/searching) · [Campo de busca](https://developer.apple.com/design/human-interface-guidelines/search-fields) · [Listas](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) |
| `toggles.md › Best practices`, `pickers.md › Best practices`, `entering-data.md › Best practices`, `feedback.md › Best practices` | Interruptores rotulados, controles de data e hora nativos em contexto, campos dependentes discretos e mensagens próximas da tarefa. [Interruptores](https://developer.apple.com/design/human-interface-guidelines/toggles) · [Seletores](https://developer.apple.com/design/human-interface-guidelines/pickers) · [Entrada de dados](https://developer.apple.com/design/human-interface-guidelines/entering-data) · [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) |
| `notifications.md › Anatomy, Best practices`, `managing-notifications.md › Best practices`, `privacy.md › Best practices` | Estado de entrega formulado com precisão, exemplo identificado, uso local explicado e permissões solicitadas durante ações explícitas. [Notificações](https://developer.apple.com/design/human-interface-guidelines/notifications) · [Gerenciamento](https://developer.apple.com/design/human-interface-guidelines/managing-notifications) · [Privacidade](https://developer.apple.com/design/human-interface-guidelines/privacy) |
| `accessibility.md › Vision`, `color.md › Best practices`, `dark-mode.md › Best practices`, `layout.md › Visual hierarchy`, `typography.md › Ensuring legibility`, `designing-for-ios.md › Best practices` | Cor semântica independente, temas com controles nativos, foco visível, fonte ampliada e áreas confortáveis de toque. [Acessibilidade](https://developer.apple.com/design/human-interface-guidelines/accessibility) · [Cor](https://developer.apple.com/design/human-interface-guidelines/color) · [Modo escuro](https://developer.apple.com/design/human-interface-guidelines/dark-mode) |
| `tab-bars.md › Best practices`, `toolbars.md › Best practices`, `sheets.md › Anatomy`, `modality.md › Best practices` e `cross-platform.md › Vocabulary` | Navegação flutuante, caminho reversível, retorno ao gatilho e proteção do rascunho no mesmo diálogo. [Barras de abas](https://developer.apple.com/design/human-interface-guidelines/tab-bars) · [Barras de ferramentas](https://developer.apple.com/design/human-interface-guidelines/toolbars) · [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) · [Modalidade](https://developer.apple.com/design/human-interface-guidelines/modality) |

## Arquivos da Fase 2

- **Ajustes e UI** `components/settings.tsx`, `components/settings-support.tsx`, `components/device-settings.tsx`, `components/appearance-settings.tsx`, `components/calendar-settings.tsx`, `components/time-settings.tsx`, `components/notification-settings.tsx`, `components/backup-panel.tsx`.
- **Integração com padrões existentes** `components/agenda.tsx`, `components/sheets.tsx`, `components/ui.tsx`, `components/icon.tsx`, `components/disclosure-title.tsx`, `components/schedule-views.tsx`, `components/time-screen.tsx`, `components/dates-view.tsx`, `app/layout.tsx`, `app/settings.css`, `app/design-tokens.css`, `app/globals.css`.
- **Modelo e persistência** `lib/settings-search.ts`, `lib/settings-persistence.ts`, `lib/appearance.ts`, `lib/schedule.ts`, `lib/backup.ts`, `lib/use-push.ts`.
- **Testes** `tests/settings.test.mjs`, `tests/notifications.test.mjs`, `scripts/test-time-browser.mjs`, `scripts/test-time-usability.mjs`.

## Validação

| Checagem | Resultado |
| --- | --- |
| Suíte automatizada | `npm test` passou com 50 testes. A cobertura desta fase inclui busca com acentos, sinônimos e disponibilidade, conflitos de preferência e densidade em backups antigos e novos. |
| TypeScript e produção | `npm run typecheck` e `npm run build` passaram. A exportação manteve o metadado `1.9.1`. Foram verificados 34 recursos do PWA e os três arquivos do OCR usados pelo build. |
| Busca, foco e layout | Chromium e WebKit em 414 × 896, 320 × 760 e 1280 × 900 CSS px. Busca por teclado, expansão de destinos, foco de retorno, preservação da consulta e telas representativas claras e escuras. Ajustes, Aparência e Notificações verificados com fonte a 200% em 320 px. |
| Persistência e offline | Falha de quota simulada com valor anterior preservado e nova tentativa nos dois motores. Chromium também verificou conflito real entre duas abas do mesmo perfil e nova gravação após reconciliação. Os dois motores reabriram offline e mantiveram busca, personalização e gravação. |
| Dispositivo e privacidade | Estados ativo, desativado, permissão bloqueada, inscrição expirada e erro de sincronização verificados com Web Push controlado localmente. Abrir Privacidade não acionou câmera nem geolocalização. Chromium verificou o estado do OCR antes e depois da preparação explícita dos três arquivos. |
| Regressão do Ponto | O cenário existente em Chromium passou com registros e comprovantes fictícios. Incluiu jornada, localização emulada, digitalização, revisão, relatórios e restauração ZIP. |

As verificações de navegador usam emulação e perfis descartáveis. Entrega real de Web Push, hardware iOS e VoiceOver ficam para validação em dispositivos. As operações de armazenamento de fotografias da Fase 3 continuam no planejamento.

## Capturas

As capturas usam perfis de teste e exemplos fictícios. O estado Ativas em Notificações foi produzido com serviço local simulado.

- [Central de Ajustes](screenshots/settings-personalization/ajustes-claro.png) e [busca por lembretes](screenshots/settings-personalization/busca-claro.png)
- [Acesso direto à tolerância do Ponto](screenshots/settings-personalization/ponto-resultado.png)
- [Aparência com prévia do Calendário e destaque Lavanda](screenshots/settings-personalization/aparencia-calendario-escuro.png)
- [Notificações](screenshots/settings-personalization/notificacoes-desktop.png) e [Privacidade e permissões](screenshots/settings-personalization/privacidade-desktop.png)
- [Instalação, offline e atualizações](screenshots/settings-personalization/instalacao-escura.png)
