# Histórico de versões

## 1.15.0 — Visual mais claro e gestos

- Hoje mostra entrada, saída prevista e quanto falta numa única barra. "Pendente" aparece somente quando o registro faltou.
- Na janela do registro rápido, um botão em Hoje abre o painel do ponto e a aba Ponto recebe um selo.
- Arrastar a faixa de dias troca a semana. Puxar o topo de um painel para baixo fecha, com confirmação quando há rascunho. Tocar na aba atual volta ao topo.
- Compromissos com horário em coluna e mais espaço para o título. As cores personalizadas são as mesmas em Hoje e no Calendário.
- Marcas de ponto maiores no Calendário, com cores próprias para jornada completa e para o que pede atenção.
- Histórico do Ponto em linhas compactas, com dia, horários, situação, duração e total do mês.
- No registro manual, Entrada e Saída são escolhidas por botões.
- Aparência mantém Salvar e Descartar visíveis durante a edição.
- Corrigidos a prévia de Hoje em Aparência, o botão "Revisar" quebrado em duas linhas e a jornada sem saída que continuava como em andamento.

## 1.14.0 — Ponto pelo aviso

- Tocar em um aviso de entrada ou saída abre um painel com o horário atual e o botão de registro. O painel funciona sem internet e mantém aberto o formulário que estava em edição.
- Contagem do tempo até a saída prevista na aba Hoje e no painel, com barra de progresso.
- Fora da janela do registro rápido, o painel indica o registro manual.
- Os avisos de entrada e saída informam o horário previsto ou até quando registrar.
- O aviso da conferência semanal abre direto a conferência.

## 1.13.0 — Conferência semanal e registro seguro

- Registro rápido disponível somente dentro da tolerância de entrada ou de saída. Registro manual e comprovante continuam sem essa restrição.
- Conferência semanal com o último dia de prática calculado pelo calendário, situação de cada jornada e resumo antes de concluir.
- Lançamento de vários dias numa única tela, com revisão antes de salvar.
- Fila de digitalização: uma foto por vez, com pausa, retomada, nova tentativa e continuação depois de fechar o app.
- Lembrete semanal com horário próprio ou contado a partir do fim da última jornada. Dias dispensados deixam de contar.
- Uma conferência desfeita por uma alteração, inclusive ao mesclar um backup, fica registrada no histórico.
- Conferência semanal mais compacta: pendências primeiro, jornadas conferidas em linhas recolhidas e a digitalização como ação principal.
- O cartão "Sua semana" usa os mesmos indicadores da conferência, inclusive em dias anteriores ao início do acompanhamento que já têm registros.

## 1.12.1 — Melhorias na digitalização de comprovantes

### Enquadramento

- O papel passa a ser encontrado também quando está na sombra ou sobre uma toalha estampada, procurando a cor do papel ao redor das letras.
- Corrigida a perspectiva nesses casos. Quando o recorte não é seguro, a foto continua inteira.
- A imagem ajustada nivela a iluminação sem transformar a foto em preto e branco chapado.

### Leitura

- Em impressoras térmicas de letras estreitas, a linha de data e hora é relida de perto.
- Datas impossíveis ou com leituras divergentes ficam em branco, com o motivo indicado.
- O tipo (entrada ou saída) é sugerido de novo quando você corrige a data ou o horário, sem trocar uma escolha sua.

### Limitações

- Nas letras estreitas, o NSR fica em branco para ser digitado: o zero cortado é confundido com outros algarismos.
- A data ainda pode ficar em branco em fotos difíceis. Confira sempre os campos antes de salvar.

## 1.12.0 — OCR inteligente e Ponto pessoal

### Comprovantes

- Melhorado o enquadramento automático, inclusive para comprovantes pequenos ou inclinados.
- Aprimorada a correção de perspectiva e a preservação do conteúdo. Quando o recorte não é seguro, a foto é mantida inteira.
- Mantidas as opções de comparação e ajuste manual.
- Corrigido o desaparecimento dos campos da revisão durante a edição da data. Uma nova leitura mantém o que já foi corrigido.
- Datas no futuro ou com mais de um ano passam a ser sinalizadas para conferência.

### Desempenho

- Reconhecimento de texto otimizado com um motor mais rápido em dispositivos compatíveis.
- Reduzidas as tentativas desnecessárias em fotografias com leitura confiável.
- Melhorados o reaproveitamento dos resultados e o cancelamento das leituras.

### Ponto pessoal

- Reorganizada a apresentação das jornadas e dos horários.
- Melhoradas as informações de entrada, saída e duração. Dias dispensados não mostram pendências.
- Aprimorada a comparação entre registros pessoais e comprovantes.
- Facilitado o acesso à digitalização, ao registro manual e aos comprovantes associados.

## 1.11.2 — Correções de interface e navegação

### Navegação

- Restaurada a barra inferior flutuante no celular, com margens, cantos arredondados e a aba atual destacada por um fundo preenchido. A navegação lateral em telas largas não mudou.
- O cabeçalho mantém a mesma altura durante a rolagem.

### Hoje

- O próximo compromisso passa a considerar também os que começam mais tarde no mesmo dia.
- A programação do dia não repete a atividade principal nem o próximo compromisso, e não aparece vazia.
- O cartão do dia ficou mais compacto, com a ação de adicionar junto a ele quando não há outros itens.

### Datas e Calendário

- Favoritos, aniversários e próximas datas aparecem agrupados, com menos espaço vazio.
- Corrigidos separadores duplicados e quebras de texto do Calendário em telas de 320 px.

### Ponto e comprovantes

- Corrigidos os contornos duplicados dos seletores na revisão de comprovantes.

## 1.11.1 — Correções visuais e usabilidade

### Interface

- Refinada a apresentação das quatro abas, com hierarquia visual mais consistente e melhor aproveitamento do espaço no celular.
- A aba Hoje recebeu uma organização mais clara da atividade principal e do Ponto pessoal.
- O Calendário passou a destacar a grade e utilizar controles e filtros mais discretos.
- As informações de jornadas e datas ficaram mais compactas e organizadas.

### Comprovantes

- Corrigida a disposição dos campos na revisão, eliminando espaços vazios desnecessários.
- Melhorada a apresentação de leituras divergentes e alternativas de reconhecimento.
- Reorganizados a prévia da imagem e os controles de ajuste.

### Navegação

- Reduzida a altura da barra inferior e padronizados títulos, espaçamentos e áreas de toque.
- Corrigidos problemas de disposição dos elementos em telas pequenas.

## 1.11.0 — Comprovantes e navegação

### Comprovantes

- O Jour tenta girar, recortar e melhorar a legibilidade da foto antes de ler o comprovante. A foto original fica disponível para comparação e o ajuste manual continua à mão.
- Data, horário, tipo e NSR ficam juntos na revisão. O Jour sinaliza leituras incertas ou divergentes e sugere empresa ou local quando identifica essa informação.

### Interface

- O cabeçalho fica mais compacto ao rolar no celular. O cartão de Ponto pessoal diferencia horários previstos, registros em andamento e jornadas concluídas.
- O cartão do contrato mostra os dados principais e permite expandir os detalhes. O resumo mensal do Calendário dá mais espaço aos indicadores principais e agrupa as outras contagens em **Mais do período**.

### Navegação

- A aba Hoje mostra a data consultada no título e oferece **Voltar para hoje** quando outra data está selecionada.
- Ao voltar entre telas, o Jour recupera a seleção, os filtros e a posição da página quando aplicável. Se você abrir a jornada durante a revisão de um comprovante, pode voltar ao formulário com a edição em andamento.

## 1.10.0 — Experience & Design Rework

### Jour Design System

- Tokens centralizados de cor, tipografia, espaçamento, densidade e movimento. Botões, formulários, listas, seletores, feedback e painéis compartilham os mesmos padrões. Os temas claro e escuro usam cores semânticas, com foco visível e contraste revisto.

### Ajustes e personalização

- A busca abre diretamente a configuração encontrada. As linhas mostram valores atuais, preferências independentes salvam imediatamente e formulários pendentes pedem confirmação antes de sair.
- Aparência oferece prévias de Hoje, Calendário e Ponto, cinco cores de destaque, quatro estilos de cartão e densidades Confortável e Compacta. Notificações, permissões, privacidade, instalação, uso offline e atualizações ganharam páginas próprias.

### Dados e armazenamento

- A central mostra o espaço estimado das fotografias. Filtre por período, exporte uma seleção em ZIP e remova imagens individualmente ou em lote, mantendo datas, horários, NSRs, associações, conferências e histórico. Uma foto removida deixa de estar disponível para consulta e releitura por OCR.
- Identifique comprovantes sem foto e reanexe uma imagem a um registro existente. Backups JSON e ZIP, restauração e mesclagem respeitam descartes intencionais e verificam falhas e conflitos entre abas.

### Políticas de armazenamento

- **Dados e fotografia** continua sendo o padrão. **Somente dados** guarda os dados confirmados. **Perguntar ao salvar** permite decidir em cada novo salvamento. Essas opções valem para novas digitalizações e preservam as fotos anteriores.

### Hoje

- Faixa semanal, cartão de atividade, situação do Ponto e atalhos acompanham a data consultada. O próximo compromisso considera eventos pessoais e oficiais. A programação cronológica usa o espaço disponível em telas largas.

### Datas

- O cartão do contrato mostra progresso e dias corridos restantes. Favoritos e aniversários têm grupos próprios. O diretório cronológico oferece busca e filtros.

### Calendário

- Mês, Semana e Agenda têm seleção, filtros e indicadores refinados. A programação usa as mesmas linhas de Hoje, identifica simultaneidade e mantém o resumo mensal. Ao voltar de uma jornada, o Calendário recupera o contexto de origem.

### Ponto pessoal

- O cartão da jornada distingue previsão, marcações, tolerância e tempo registrado. Histórico, pendências, biblioteca, estatísticas e conferência semanal ganharam hierarquia mais clara. A biblioteca separa os comprovantes registrados das fotografias disponíveis.

### Navegação e movimento

- Barra flutuante em telas compactas e navegação lateral em telas largas. O redimensionamento preserva o estado. Voltar recupera a origem e o foco, e confirma a saída quando houver rascunho ou digitalização em andamento. As transições respeitam a preferência por movimento reduzido.

### Desempenho e acessibilidade

- O módulo Ponto carrega quando aberto e continua disponível offline após o preparo do cache. O relógio de Hoje acompanha o minuto e pausa quando oculto. Navegação por teclado, foco, contraste, texto ampliado e composição responsiva foram verificados em laboratório.

## 1.9.1

### Interface e experiência de usuário

- Chevrons substituem os marcadores triangulares das seções expansíveis, com suporte a teclado e à preferência de movimento reduzido.
- Cabeçalhos secundários com botão de retorno à esquerda. A navegação recupera o contexto da biblioteca, dos filtros e dos relatórios.
- Detalhes dos comprovantes com foto ampliável, ações frequentes agrupadas e exclusão separada. O histórico da jornada exibe eventos relacionados em uma linha do tempo.
- Resumo semanal com ícones, legenda e contagens de práticas previstas, acompanhadas, decorridas e concluídas. Textos e estados do módulo de ponto revisados em português brasileiro.

### Digitalização de comprovantes

- Confirmação após a gravação efetiva, com data, tipo, horário, classificação de tolerância e situação dos comprovantes associados.
- A entrada e a saída podem ser digitalizadas em qualquer ordem. É possível concluir com apenas um comprovante, digitalizar o próximo ou abrir a jornada.
- Recorte com indicação durante o arraste, ajuste fino de inclinação e trechos ampliáveis junto aos campos de data, horário e NSR.

### Reconhecimento por OCR

- Preparação de imagem com resolução própria para a prévia e para a leitura. O Tesseract.js pode reler seletivamente palavras, linhas ou regiões e ajustar o contraste de trechos quando necessário.
- Extração de horários compactos e NSRs com separações e zeros à esquerda. O parser trata caracteres semelhantes em contextos identificáveis.
- Leituras divergentes aparecem como alternativas para conferência. Quando identifica mais de um comprovante, o Jour pede que o usuário recorte apenas um documento.
- Processamento local, disponível offline após o preparo do leitor, com confirmação manual antes de salvar.

### Gerenciamento de comprovantes

- Edição de data, horário, NSR e tipo. A releitura usa a fotografia original e compara o resultado com os dados salvos.
- A correção confirmada preserva a fotografia e os horários pessoais, registra o histórico e reabre a conferência. Mudanças de data, tipo ou remoção do horário podem desassociar o comprovante mediante confirmação.

### Importação em lote

- Resumo com total salvo e estados de conclusão, conclusão parcial e cancelamento. Duplicidades, falhas e associações pendentes aparecem quando relevantes.
- Mensagens específicas para limite de armazenamento, transação interrompida e armazenamento bloqueado. Itens já salvos permanecem na biblioteca e itens com erro podem ser reprocessados.

### Correções gerais

- Campos nativos de data e hora respeitam a largura dos cartões, com empilhamento em telas estreitas. Ajustes de responsividade e acessibilidade verificados em WebKit.
- Resumo semanal e estatísticas usam a mesma regra para jornadas decorridas, respeitando a data de início do acompanhamento. Textos exibem datas no formato brasileiro e o seletor nativo mantém a apresentação do navegador.
- Compatibilidade com registros e backups JSON e ZIP existentes. Os novos campos de comprovantes são opcionais e dispensam migração do IndexedDB.

## 1.9.0

### Calendário

- Calendário mensal redesenhado, visão geral da semana, modo semanal por dia e nova visualização Agenda.
- Navegação por gestos, filtros por categoria, indicadores em pontos, barras ou fundos e resumo mensal. As células representam várias categorias na mesma data.
- Criação rápida de compromissos, anotações e lembretes, preferências de visualização e melhorias para telas pequenas e navegação por teclado.

### Controle de Ponto Pessoal

- Módulo opcional integrado a Hoje e Calendário. A programação efetiva determina os dias de prática e dispensa o registro nos dias de Senac.
- Entrada e saída rápidas ou manuais, horários e tolerâncias configuráveis, exceções por data, contagem regressiva e progresso da jornada.
- Data de início do acompanhamento, histórico com correções, ocorrências e justificativas, central de pendências e conferência semanal.

### Digitalização de comprovantes

- Captura e importação em lote com recorte, rotação, brilho e contraste. O OCR local sugere data, horário e NSR para revisão.
- Detecção de possíveis duplicidades e comparação de horários. É possível aceitar a diferença, corrigir o registro ou arquivar o comprovante.
- Biblioteca em grade e lista com fotografias originais, exportação individual e seleção múltipla em ZIP.

### Assistência por localização

- Consulta opcional com local de trabalho e raio configuráveis. A tela indica distância e precisão. O usuário escolhe se deseja associar proximidade ou coordenadas ao registro.

### Notificações

- Lembretes de entrada e saída, avisos de tolerância e pendências e lembretes de conferência semanal e mensal. O plano segue a programação e é recalculado após a sincronização dos registros.

### Relatórios e armazenamento

- Painel de estatísticas, exportação CSV e relatório personalizado em PDF pela impressão do navegador.
- Jornadas e imagens no IndexedDB, com backup JSON ou ZIP com fotografias e leitura de backups anteriores. O uso básico funciona offline e o OCR fica disponível após a preparação dos recursos.

### Melhorias gerais

- Refinamentos nos temas claro e escuro, em acessibilidade e na experiência móvel. Atualização das ferramentas de desenvolvimento do Cloudflare.

## 1.8.0

- Novo ícone do Jour com o enquadramento Retrato da foto Cat_Working, incluindo versões para a tela inicial, o navegador e as notificações.
- Ajustes → Aparência reúne os temas Claro, Escuro e Automático e as cores de destaque Original, Lavanda, Sálvia, Coral e Grafite.
- O cartão de Hoje ganhou os estilos Original, Aurora, Minimalista e Horizonte, com as cores de cada categoria preservadas.
- A aparência pode ser visualizada antes de salvar e restaurada separadamente dos outros dados. As preferências visuais funcionam offline e acompanham o backup JSON.
- A prévia destaca a cor escolhida e indica quando há mudanças pendentes. Aurora usa um degradê contínuo e Horizonte usa camadas curvas.

## 1.7.0

- Hora de sair em Ajustes → Notificações, com horários opcionais para Hospital e Senac de acordo com a programação oficial.
- O Jour usa o horário de São Paulo, evita um segundo aviso no mesmo horário para o mesmo compromisso e inclui as preferências no backup JSON.

## 1.6.0

- Rotina Aprendiz passa a se chamar Jour na agenda, na instalação e nas notificações, com o mesmo ícone azul de calendário.
- O novo endereço é `jour.portalnexo.workers.dev`. Os backups JSON das versões anteriores continuam compatíveis. Na nova origem, reinstale a PWA e ative as notificações novamente.

## 1.5.3

- O cartão Próximo compromisso destaca o dia da semana e a data, com instituição, horário e atividade abaixo.
- O cartão principal de um dia livre só oferece detalhes quando há informações adicionais, como aniversários, datas importantes ou ajustes pessoais.

## 1.5.2

- O cabeçalho da aba Hoje acompanha a data selecionada em Sua semana e oferece a ação Voltar para hoje.
- A seção A seguir mostra o próximo compromisso da data selecionada e informa quando não há compromissos posteriores.
- O seletor nativo de horário do lembrete respeita os limites do painel, com o rótulo acima do campo em telas estreitas.

## 1.5.1

- O painel de datas importantes destaca o nome e a data e reúne as preferências em Personalização e Notificações, com interruptores acessíveis.
- O horário e as orientações do lembrete aparecem quando a opção de aviso está ligada.

## 1.5.0

- A aba Datas agora mostra o progresso do contrato, acesso direto ao cadastro de aniversários e uma lista com as três próximas datas importantes.
- A lista completa de datas importantes ganhou uma visualização própria, com as próximas ocorrências agrupadas por mês e ano.

## 1.4.3

- Corrigido o contorno que aparecia ao voltar dos detalhes de um compromisso aberto por toque. A seleção mantém o fundo suave e o traço lateral, e a navegação por teclado mantém o contorno de foco.

## 1.4.2

- A Agenda da semana ganhou um cartão único, com data, destino, atividade e horário alinhados. O destaque da seleção ficou mais discreto, e o resumo do fim de semana livre passou a integrar o cartão.

## 1.4.1

- A Agenda da semana ocupa o lugar do resumo individual na visão semanal. A seleção acompanha a faixa dos sete dias e destaca a linha correspondente, inclusive em dias livres.
- Sábado e domingo sem atividades ou datas pessoais aparecem juntos como “Fim de semana livre”.
- Na grade mensal, os dias de outros meses continuam navegáveis e aparecem sem indicadores coloridos.

## 1.4.0

- Grade mensal mais limpa, com colunas de fim de semana em fundo neutro e indicadores apenas para atividades, feriados e datas pessoais.
- A data de hoje tem um contorno discreto, e a data selecionada recebe um fundo suave.
- Agenda semanal com horários, feriados, ajustes e datas pessoais, junto à faixa dos sete dias.
- Seleção direta de mês e ano pelo título do calendário.
- Resumo e detalhes do dia reorganizados, com as informações da agenda oficial em uma seção expansível.

## 1.3.0

- Verificação de novas versões ao abrir ou voltar ao app, com intervalo de 15 minutos entre verificações automáticas na mesma sessão.
- Cartão na aba Hoje e indicador em Ajustes quando uma atualização estiver pronta. A opção Depois oculta o cartão por 24 horas.
- A atualização aguarda a confirmação do usuário para recarregar a página e preserva os dados locais e as inscrições de notificações.
- Novidades e histórico de versões disponíveis em Ajustes → Sobre o aplicativo, inclusive offline.

## 1.2.0

- Convite discreto na aba Hoje para instalar o Rotina Aprendiz. O convite fica oculto no modo instalado e a dispensa é lembrada neste navegador.
- Guia visual de instalação no iPhone e no Android, disponível também em Ajustes. Quando o navegador oferece instalação nativa, o guia abre o diálogo do navegador.

## 1.1.0 — 2026-11-05

- Ajustes agrupados em Preferências e Aplicativo, com navegação interna, cabeçalho fixo e rolagem independente.
- Seleção de tema Claro, Escuro ou Automático e transições que respeitam a preferência por movimento reduzido.
- Tela de Notificações com os mesmos controles de inscrição, permissão, horários, sincronização e envio de teste.
- Tela de Instalação e offline com orientações conforme o dispositivo e estados de acesso offline e atualização.
- Tela de Dados e backup com exportação JSON, validação do arquivo e confirmação antes de restaurar.
- Tela Sobre com a versão do app, a agenda oficial em uso e as notas da versão.

## 1.0.0

- Versão inicial da agenda, com as abas Hoje, Calendário e Datas, dados pessoais locais, acesso offline e notificações Web Push.
