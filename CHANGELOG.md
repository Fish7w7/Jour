# Histórico de versões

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
