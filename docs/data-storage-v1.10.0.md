# Jour · Fase 3 · Dados e armazenamento

O Jour permite apagar apenas a fotografia de um comprovante, individualmente ou em lote. Data, horário, NSR, associação, histórico, conferência e identidade da digitalização continuam disponíveis. A versão oficial permanece em **1.9.1**.

## Onde encontrar

| Local | O que a pessoa pode fazer |
| --- | --- |
| Ajustes → Ponto pessoal → Comprovantes e armazenamento | Escolher como guardar novas digitalizações. O padrão para instalações novas e anteriores é **Dados e fotografia**. **Somente dados** usa a foto durante captura, recorte, OCR e revisão. **Perguntar ao salvar** exige a escolha antes da gravação. |
| Revisão da digitalização | Alterar a escolha individual e definir uma preferência para o lote. A conclusão distingue comprovantes salvos de fotos mantidas. Uma falha mantém o item disponível para nova tentativa. |
| Biblioteca → Detalhes do comprovante | Consultar os dados, exportar uma imagem disponível, confirmar a remoção ou anexar uma cópia. A exclusão do comprovante continua em uma ação própria. |
| Ajustes → Dados e armazenamento | Consultar as medidas locais e a última exportação gerada, exportar JSON ou ZIP, revisar um arquivo e escolher como restaurá-lo. |
| Gerenciar fotografias | Acessar a mesma tela pela central, pelos ajustes do Ponto ou pela biblioteca. Filtrar por mês, intervalo, conferência ou tamanho a partir de 1 MB. Selecionar uma imagem ou todos os resultados. |

## Modelo lógico e estrutura física

O schema lógico recebeu campos opcionais. O IndexedDB continua na **versão 1**, com o object store `local`, as preferências em `preferences` e um blob em `receipt:<id>`. Uma nova chave, `last-export`, contém data, formato e quantidade de imagens do último backup gerado no dispositivo. A atualização dispensa migração física e varredura de fotos antigas.

| Situação | Representação e leitura |
| --- | --- |
| Fotografia original disponível | `photo: true` e arquivo presente. A identidade original usa `hash`, `mime` e `size`. |
| Remoção autorizada | `photo: false`, `absence: removed` e evento no histórico de armazenamento. |
| Salvo somente com dados | `absence: data-only`. Uma reanexação preserva essa origem em `initiallyDataOnly`. |
| Registro antigo sem foto | `photo: false` sem causa registrada. A interface usa “Sem fotografia”. |
| Imagem esperada e ausente | O inventário verifica o blob. A ausência inesperada aparece como “Fotografia indisponível” e pode ser registrada no manifesto como `unavailable`. |
| Imagem omitida pelo formato | `omitted` identifica uma fotografia deixada fora do backup. |
| Fotografia reanexada | `attachedImage` guarda hash, tipo e tamanho da imagem atual. Os campos originais continuam identificando a digitalização. |

A preferência `config.retention` afeta digitalizações futuras. `config.images` continua definindo o formato de backup sugerido. Reanexar grava a imagem e um evento de armazenamento. A releitura por OCR é explícita e apresenta os campos reconhecidos ao lado dos salvos. Confirmar uma correção segue as regras existentes de histórico e reabertura. A deduplicação considera o hash original, o hash reanexado e os campos de contexto.

## Atomicidade e concorrência

1. A seleção guarda uma cópia dos comprovantes e da identidade das fotos apresentadas. A confirmação mostra quantas imagens e registros serão afetados, as datas e a soma dos bytes. Alterar um filtro limpa a seleção.
2. O lote verifica as imagens sequencialmente, com progresso por arquivo. O cálculo SHA-256 acontece fora da transação. A gravação de uma foto também compara o digest calculado com o metadado confirmado.
3. Uma única transação IndexedDB de leitura e escrita relê as preferências atuais. A operação compara os comprovantes selecionados, a identidade e a revisão da imagem. Revalida a condição de revisão no lote e verifica os blobs pelas chaves, tamanhos e tipos esperados.
4. A mesma transação remove os blobs e grava as preferências com os eventos de armazenamento. Cada evento contém momento, hash, revisão e origem individual ou em lote. A referência ao comprovante vem do registro que contém o evento.
5. O sucesso depende de `transaction.oncomplete`. Um conflito ou aborto cancela todo o lote. Uma repetição reconhecida pelo histórico preserva o resultado. Uma preferência independente já gravada por outra aba permanece no estado final.

O caminho de remoção altera apenas a presença da foto e seu histórico de armazenamento. As jornadas, marcações pessoais, divergências aceitas, datas de conferência e observações continuam nas estruturas anteriores. Estatísticas, CSV e relatório para impressão/PDF usam essas estruturas. O ponto pessoal continua complementar ao comprovante oficial do empregador.

## Inventário, desempenho e privacidade

O inventário percorre apenas as chaves de fotografias, num cursor, e guarda tamanho e tipo dos arquivos. A central soma os tamanhos dos blobs disponíveis e estima os metadados pelo JSON em UTF-8. A barra representa essa distribuição. Bytes dos arquivos excluídos medem o conteúdo removido. A liberação física de espaço depende do navegador e do sistema operacional.

A central omite a quota da origem porque essa medida também inclui recursos do aplicativo. A biblioteca cria miniaturas sob demanda em memória. O scanner libera arquivos salvos da fila e conserva o material dos itens recuperáveis. As URLs de prévia são revogadas quando a imagem muda ou a tela fecha. O service worker armazena recursos da aplicação e do leitor OCR em caches próprios. As operações de fotografia usam o IndexedDB e preservam esses caches.

## Backup e restauração

| Operação | Comportamento |
| --- | --- |
| JSON | Guarda preferências e metadados. Preserva a causa de ausência conhecida e marca imagens omitidas. Limite de 8 MB. |
| ZIP restaurável | Inclui `jour.json`, os metadados de todos os comprovantes e arquivos das fotos disponíveis. Confere identidade e tamanho. Limites de 128 MB em imagens para exportar e de 145 MB para o arquivo. Um ZIP sem imagens contém somente o manifesto. |
| ZIP da seleção | Contém apenas fotografias. A exportação disponibiliza o download. A remoção exige confirmação posterior e independente. |
| Mesclar | Registros locais prevalecem nas colisões. Mantém o descarte intencional e a decisão de guardar somente dados. Pode recuperar um arquivo omitido ou perdido quando as identidades são compatíveis. |
| Substituir | Depois da revisão e da confirmação, troca o conjunto local pelo conteúdo validado do arquivo. Pode recuperar imagens antigas, remover imagens atuais e mudar a política de retenção. |

O leitor continua aceitando os formatos anteriores, inclusive backups de 1.9.0 e 1.9.1 e as preferências da Fase 2. Os identificadores de formato continuam v1 e v2. Os campos adicionais são opcionais no leitor atual. O manifesto de um ZIP com imagem reanexada usa a identidade atual para nome, tamanho e verificação SHA-256. Versões antigas do aplicativo podem desconhecer essa distinção. “Última exportação gerada” registra o que o navegador preparou. A pessoa deve conferir a cópia externa.

## Decisões de interface

O registro profissional aparece primeiro, com o estado da foto em texto. Botões de imagem dependem da disponibilidade do arquivo. A confirmação de remoção oferece exportar, remover ou cancelar e recebe foco. A central usa valores numéricos e uma barra com categorias descritas. Os campos de tolerância se alinham pelo limite inferior quando cabem lado a lado e passam a uma coluna na largura estreita.

As referências locais da skill apple-design orientaram a adaptação para o PWA. A recomendação “Order content by relative importance” guiou a ordem da central. A seleção usa controles HTML nativos, o painel `Sheet` do Jour e mensagens `Feedback`.

| Referência da skill | Aplicação |
| --- | --- |
| Settings › Best practices e Privacy › Best practices | Padrão compatível e escolha de retenção visível antes de salvar. |
| File management › Creating and opening files e Lists and tables › Content | Seletores nativos, arquivos distinguíveis e linhas com data, estado e tamanho. |
| Alerts › Best practices e Action sheets › Best practices | A confirmação acompanha uma remoção iniciada pela pessoa e oferece saída explícita. |
| Feedback › Best practices | Progresso da verificação e mensagens de sucesso após a gravação. |
| Accessibility › Vision e Layout › Visual hierarchy | Contagens legíveis, estado indicado em texto, foco e alinhamento dos campos. |

## Arquivos da fase

- Modelo e integridade em `lib/time-model.ts`, `lib/storage.ts`, `lib/receipt-storage.ts`, `lib/receipts.ts`, `lib/time-files.ts` e `lib/settings-persistence.ts`. Os fluxos de arquivo reutilizam o serializador e o leitor de `lib/backup.ts`.
- Digitalização, detalhe e gerenciamento em `components/time-receipts.tsx`, `components/photo-manager.tsx` e `components/backup-panel.tsx`.
- Integração em `components/agenda.tsx`, `components/settings.tsx`, `components/time-settings.tsx`, `lib/settings-search.ts` e `app/settings.css`.
- Testes em `tests/photo-storage.test.mjs`, `tests/settings.test.mjs` e `scripts/test-photo-storage.mjs`. Os roteiros existentes `test-time-browser.mjs`, `test-time-usability.mjs` e `test-thermal-ocr.mjs` acompanham os novos rótulos.

## Validação e evidências

| Verificação | Resultado |
| --- | --- |
| Suíte automatizada | Os 57 testes de `npm test` passaram. Sete casos novos exercitam retenção, repetição da remoção, conflitos, metadados de JSON, mesclagem, reanexação e integridade de ZIP. |
| TypeScript e produção | `npm run typecheck` e `npm run build` passaram. A exportação estática preservou a identificação 1.9.1. |
| Chromium e WebKit | O roteiro `scripts/test-photo-storage.mjs` executou contra o build de produção, com IndexedDB real em perfis descartáveis e fotografias de documentos fictícios. |
| Preservação | O cenário começou com quatro comprovantes e dois arquivos presentes. A remoção individual reduziu o número de arquivos para um. A comparação campo a campo preservou o ID, o horário confirmado, a leitura inicial, o NSR, a associação e a divergência aceita. Jornadas, revisão semanal e indicadores permaneceram iguais. |
| Cancelamento e falha | Cancelar manteve o estado integral. Um erro de quota injetado na gravação de preferências, após enfileirar a exclusão do blob, abortou a transação. A foto continuou legível e o registro conservou o estado anterior. Uma nova tentativa concluiu a operação. |
| Concorrência | Depois da seleção, uma segunda aba editou um comprovante, trocou uma foto e excluiu outra em cenários sucessivos. Cada conflito interrompeu o lote e preservou as demais fotos. Uma alteração independente de densidade feita antes da gravação foi preservada. |
| Digitalização e OCR | Uma configuração antiga sem a nova preferência abriu em “Dados e fotografia”. Um lote iniciado em “Perguntar ao salvar” exigiu escolha, aceitou uma exceção individual e terminou com dois comprovantes e uma foto. “Somente dados” também foi verificado numa digitalização individual. A falha de gravação permitiu tentar novamente. A releitura da imagem reanexada reconheceu 13:04 e descartar a sugestão conservou o horário confirmado de 13:00. |
| Backup | O ZIP gerado com quatro comprovantes continha o manifesto e duas imagens. A mesclagem conservou uma remoção intencional e recuperou uma foto compatível que faltava. A substituição explícita recuperou o conteúdo anterior. O ZIP seletivo continha só as imagens e o backup após remover todas as fotos continha só o manifesto. |
| Uso offline e interface | Os dois motores reabriram o aplicativo sem acesso ao servidor e concluíram a remoção pelo gerenciador. A seleção começou vazia e foi limpa ao mudar o filtro. Foram verificados o acesso pela busca, os estados de erro e sucesso e o alinhamento dos campos de tolerância em 414 e 320 CSS px. |
| CSV e PDF | Nos dois motores, o CSV exportado e o texto da versão de impressão coincidiram antes e depois da remoção das fotografias. O Chromium também gerou um PDF válido em ambas as etapas. |

Para repetir o cenário, gere o build e execute `node scripts/test-photo-storage.mjs` com `JOUR_BROWSER=chromium` ou `JOUR_BROWSER=webkit`. O roteiro usa uma instalação de Playwright acessível por `PLAYWRIGHT_MODULE` e aceita `CHROMIUM_PATH`. Definir `JOUR_CAPTURES=1` grava as capturas desta fase. O perfil e o servidor de teste são criados especificamente para a execução.

### Limitações verificáveis

Os testes em navegador usaram emulação de viewport no Windows. Desempenho em um iPhone XR físico, VoiceOver e o local final de armazenamento de um download dependem de verificação no dispositivo. A central identifica presença, tipo e tamanho sem decodificar toda a biblioteca. Conteúdo e integridade são verificados quando a operação precisa da imagem. A geração de ZIP reúne em memória os arquivos dentro dos limites existentes. A interface informa o volume lógico e o navegador administra a recuperação física do espaço.

## Capturas com dados fictícios

| Fluxo | Captura |
| --- | --- |
| Central | [Tema claro](screenshots/data-storage/central.png) · [Tema escuro](screenshots/data-storage/central-escura.png) |
| Retenção | [Política](screenshots/data-storage/politica.png) · [Somente dados na revisão](screenshots/data-storage/digitalizacao-somente-dados.png) |
| Comprovante | [Antes de remover](screenshots/data-storage/remocao-individual.png) · [Detalhe sem fotografia](screenshots/data-storage/sem-fotografia.png) |
| Operações em lote | [Seleção e impacto](screenshots/data-storage/lote.png) · [Revisão do backup](screenshots/data-storage/revisao-backup.png) |
