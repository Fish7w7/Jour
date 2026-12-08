# Jour v1.10.0 · Fase 6

## Navegação e retorno

O Jour usa uma única navegação principal. Em larguras compactas, a barra flutuante preserva os nomes e os ícones de Hoje, Calendário, Ponto e Datas. A desativação do módulo Ponto faz as outras três abas ocuparem a largura disponível. A seleção usa preenchimento suave, ícone mais espesso e rótulo com destaque. O foco de teclado tem indicação própria. A barra ocupa uma linha do layout fora da área de rolagem, com respiro inferior e margens de segurança. Na horizontal baixa, os rótulos ficam ao lado dos ícones. Em telas compactas sensíveis ao toque, `VisualViewport` permite recolher a barra e ajustar o painel quando um teclado reduz a altura disponível durante a edição.

A partir de `68rem` (1088 CSS px com tamanho inicial de 16 px), os mesmos controles passam para uma barra lateral de 176 a 214 CSS px, com marca e Ajustes à vista. O conteúdo tem limite de `65rem`. A ordem do DOM continua a mesma durante o redimensionamento. Seleção, data, modo e filtros do Calendário, subtelas e formulários usam o mesmo estado. A prévia de Aparência reutiliza os itens da barra flutuante.

O cabeçalho principal identifica o destino. Nas subtelas, Voltar leva ao contexto anterior. Nos painéis, Fechar encerra a tarefa e devolve o foco ao acionador. Ao abrir uma jornada por Hoje ou pelo Calendário, a origem fica montada e oculta até o retorno, recuperando data, foco e posição de rolagem. Menu principal, páginas de Ajustes, listagem de Datas, Ponto e painéis conservam suas funções e rótulos acessíveis.

Voltar no navegador segue a tarefa aberta, a subtela e depois a aba anterior. Escape usa o fluxo de fechamento do diálogo. A confirmação do próprio formulário continua valendo para Ajustes, registro manual e edição de ocorrência. A digitalização em andamento usa a proteção já existente. O histórico interno acompanha a sessão na URL atual. Avançar e recarregar seguem o comportamento do navegador sem reconstruir subtelas ou rascunhos. Na raiz de uma visita com uma página anterior identificável, Voltar pode sair do Jour. A ação de uma notificação continua trazendo a janela existente para frente ou abrindo o Jour na raiz.

## Movimento, superfícies e refinamentos

- **Movimento.** A seleção e o toque usam 100 ms. O interruptor usa 160 ms. Mudança de aba, Ajustes, revelação de data e expansão usam 200 ms. A entrada do painel usa 260 ms e o fechamento é imediato, com foco devolvido. Opacidade e deslocamentos pequenos acompanham a mudança que os causou. A atualização do relógio conserva os cartões montados. `prefers-reduced-motion` desativa essas animações e mantém as ações e indicações disponíveis.
- **Superfícies.** A camada flutuante tem translucidez leve, superfície opaca em `prefers-reduced-transparency` e contraste próprio. A lateral usa superfície opaca. Nenhuma das duas usa desfoque.
- **Calendário.** Sábado e domingo formam uma faixa contínua. O dia selecionado mantém o destaque individual. Filtros usam símbolos e rótulos maiores, estado pressionado e alvo de toque de pelo menos 44 CSS px.
- **Ponto.** O cartão da jornada agrupa previsão, marcações e conferência com menos espaço vertical. Na data atual, o controle ao lado da data mostra um relógio com o nome acessível “Data atual”. Em outra data, oferece novamente a ação “Hoje”.
- **Comprovantes.** Data e horário têm maior peso. Tipo, conferência, associação e situação da foto ficam logo abaixo. O NSR continua nos detalhes. Fotografias disponíveis, removidas, não armazenadas, indisponíveis e reanexadas conservam seus rótulos. A seleção, a exportação e o gerenciador de fotografias seguem disponíveis.
- **Estatísticas.** Tempo registrado mantém a posição principal. A última contagem ocupa a linha toda se ficar sozinha em uma grade de duas colunas. Com espaço para cinco colunas, as contagens usam uma linha. Gráficos, denominadores e classificações seguem os cálculos existentes.

## Acessibilidade e responsividade

O ensaio usou papéis e nomes acessíveis, incluindo `aria-current` na aba, `aria-pressed` em seleções, semântica de diálogo e devolução de foco. O link “Ir para o conteúdo” liga a navegação ao `main`. A largura de 44 CSS px é a meta dos controles compartilhados. Na grade mensal, as sete colunas continuam sendo a exceção de largura compacta. A estrutura, os rótulos visíveis e os estados não dependem só de cor. [WCAG 2.2](https://www.w3.org/TR/WCAG22/).

Foram comparados 12 pares de cores semânticas em cada combinação de tema claro e escuro com Original, Lavanda, Sálvia, Coral e Grafite, totalizando 120 pares por motor. A amostra cobre texto principal e secundário, seleção e ação, foco, limite de controle, indicadores e tons informativo, sucesso, alerta e erro. O cálculo usa a luminância dos valores sRGB opacos fornecidos pelos tokens CSS. Os limites do ensaio foram 4,5:1 para texto comum e 3:1 para foco, indicadores e controles. Em Chromium e WebKit, as menores razões foram 5,16:1 para texto e 3,65:1 para foco, indicadores e controles. Os resultados se referem aos pares amostrados.

O layout foi exercitado em 320, 375, 414, 768, 1024, 1088, 1440 e 1920 CSS px e em 844 × 390 na horizontal. Em 320 CSS px, as quatro abas e Ajustes foram verificados com texto a 200%. A sessão de teste também passou de compacta para ampla com o Calendário e com um rascunho de Aparência abertos. O tema escuro foi verificado em Lavanda e densidade Compacta. O Chromium recebeu uma redução simulada de `VisualViewport` com um campo de busca em foco. O teste verificou o ajuste do painel e a reaparição da barra ao recuperar a altura.

## Desempenho e funcionamento offline

O quadro soma os sete arquivos JS e os dois arquivos CSS únicos referenciados pelo HTML inicial dos builds de produção ao fim da Fase 5 e da Fase 6. Os valores gzip são calculados por arquivo com Node, em bytes.

| Recurso inicial | Fase 5 bruto | Fase 6 bruto | Fase 5 gzip | Fase 6 gzip |
| --- | ---: | ---: | ---: | ---: |
| JavaScript | 1.002.360 | 934.770 | 286.923 | 270.717 |
| CSS | 103.515 | 108.062 | 21.502 | 22.675 |

Dividir o módulo Ponto retirou 67.590 bytes brutos de JavaScript da entrada. A composição adaptativa acrescentou 4.547 bytes brutos de CSS. O total gzip desses arquivos passou de 308.425 a 293.392 bytes, redução de 4,9%. A medição cobre tamanho de arquivo e compressão local. Tempos de carregamento, latência de interação, uso de memória e transferência real ficaram fora do ensaio.

Hoje mantém seu relógio alinhado ao minuto e o suspende se a página ficar oculta ou enquanto a origem estiver oculta atrás de uma jornada. O registro rápido continua usando o instante do acionamento. A leitura das fotos da lista continua limitada às miniaturas que entram na janela, com liberação do bitmap e das URLs temporárias. Os detalhes carregam quando abertos, a biblioteca ZIP é importada sob demanda e o índice de eventos e os cálculos de relatórios conservam os responsáveis existentes. No ensaio, houve zero requisições de OCR na abertura e nos fluxos que usaram preenchimento manual.

O Service Worker controla o aplicativo de produção exportado. Depois da preparação do cache, os testes recarregaram o Jour sem rede e abriram pela primeira vez o módulo Ponto e a biblioteca de comprovantes. O build `9ff3ce844c6435f4` inclui 36 recursos de PWA e os três recursos de OCR previstos. A versão oficial é `1.9.1`.

## Arquivos desta fase

| Área | Arquivos |
| --- | --- |
| Navegação, histórico e origem | `components/navigation.tsx`, `components/app-back.ts`, `components/agenda.tsx`, `components/today-view.tsx`, `components/dates-view.tsx`, `components/sheets.tsx` |
| Aparência, calendário e ponto | `components/appearance-settings.tsx`, `components/calendar-screen.tsx`, `components/calendar-views.tsx`, `components/time-screen.tsx`, `components/time-receipts.tsx` |
| Composição e estilos | `app/layout.tsx`, `app/globals.css`, `app/navigation.css`, `app/calendar.css`, `app/time.css` |
| Verificação e documentação | `scripts/test-navigation.mjs`, `docs/design-system.md`, este relatório e as sete capturas abaixo |

## Validação

- `npm test` · 64 de 64 testes aprovados.
- `npm run typecheck` · aprovado.
- `npm run build` · exportação de produção e cache PWA gerados.
- `scripts/test-navigation.mjs` · aprovado em Chromium e WebKit com perfil isolado e dados fictícios. Cobriu presença condicional de Ponto, redimensionamento, retorno de Hoje e Calendário, retomada de foco, rascunhos, Escape, saída da digitalização, biblioteca, estatísticas, movimento, contraste, ampliação e funcionamento offline. O ensaio aceita `JOUR_BROWSER=chromium` ou `JOUR_BROWSER=webkit` com Playwright e o motor correspondente disponíveis. `JOUR_CAPTURES=1` grava as capturas.

## Capturas

| Vista | Captura com dados fictícios |
| --- | --- |
| Hoje com barra flutuante | [Mobile](screenshots/navigation/mobile.png) |
| Calendário com a navegação ampla | [Barra lateral](screenshots/navigation/lateral.png) |
| Mês, fins de semana e filtros | [Calendário mensal](screenshots/navigation/calendario.png) |
| Data atual e jornada | [Ponto pessoal](screenshots/navigation/ponto.png) |
| Hierarquia da lista | [Biblioteca de comprovantes](screenshots/navigation/biblioteca.png) |
| Tempo registrado e contagens | [Estatísticas](screenshots/navigation/estatisticas.png) |
| Lavanda e densidade Compacta | [Tema escuro](screenshots/navigation/escuro.png) |

## Referências e preparação da release

A skill `apple-design` orientou a escolha da barra flutuante e da lateral, hierarquia de cabeçalhos, retorno em painéis, adaptação do layout, materiais, cor, tema escuro, interação no iOS, acessibilidade e movimento. Foram consultadas as referências seletivas de navegação, tab bars, sidebars, toolbars, sheets, layout, motion, accessibility, feedback, materials, color, dark mode, iOS e cross-platform. [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/).

A preparação da release pode confirmar áreas seguras, teclado, VoiceOver e atalhos de notificação na PWA instalada no iPhone XR. O atalho “Ir para o conteúdo” recebeu foco com Tab no Chromium e por chamada explícita no WebKit. A ativação por Enter foi verificada nos dois. Os resultados são de laboratório e cobrem os fluxos e os pares de contraste descritos neste relatório.
