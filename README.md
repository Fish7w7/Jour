# Jour

Calendário pessoal para acompanhar a rotina de jovem aprendiz, com a programação de Hospital e Senac, datas pessoais e controle de ponto opcional.

[abrir o Jour](https://jour.portalnexo.workers.dev/)

## Jour 1.15.0 — Visual mais claro e gestos

- **Hoje e Datas** reúnem a rotina, o próximo compromisso, o progresso do contrato e o diretório de datas pessoais.
- **Ponto pelo aviso** abre o registro de entrada ou saída com um toque na notificação e conta o tempo até a saída.
- **Gestos** trocam a semana em Hoje e fecham os painéis no celular.
- **Conferência semanal** mostra o que falta registrar, aceita vários dias de uma vez e digitaliza os comprovantes em fila.
- **Comprovantes** são enquadrados automaticamente e lidos no próprio aparelho, com revisão antes de salvar.
- **Calendário e Ponto** preservam o contexto ao abrir e voltar de uma jornada. A barra inferior flutuante vira uma navegação lateral em telas largas.
- **Ajustes** oferece busca com acesso direto ao resultado. Em **Aparência**, experimente temas, cores de destaque e estilos de cartão nas prévias. Escolha a densidade Confortável ou Compacta.

| Hoje no celular | Calendário no desktop |
| --- | --- |
| ![Hoje no celular em uma versão anterior](docs/screenshots/navigation/mobile.png) | ![Calendário com navegação lateral em uma versão anterior](docs/screenshots/navigation/lateral.png) |

[Notas da v1.15.0](docs/release-v1.15.0.md) · [Histórico de versões](CHANGELOG.md) · [Design System](docs/design-system.md) · [Release anterior](https://github.com/Fish7w7/Jour/releases/tag/v1.14.0)

## Rodar localmente

Node.js 22.18 ou superior.

```sh
npm ci
npm run dev
```

O Jour usa Next.js, React e TypeScript, com exportação estática e Service Worker. Cloudflare Workers e D1 mantêm as inscrições e os lembretes Web Push. Para testar esse fluxo localmente, use a configuração de exemplo em `wrangler.example.jsonc`, aplique a migração local com `npm run cf:migrate:local` e execute `npm run cf:dev` após o build.

Instale o Jour pelo navegador compatível ou pela opção **Adicionar à Tela de Início** no iOS. Depois do primeiro carregamento, o calendário e os registros locais funcionam offline. Ative o Web Push em **Ajustes → Notificações** e conceda a permissão do navegador para receber lembretes.

## Controle de Ponto Pessoal

Ative o módulo opcional em **Ajustes → Ponto pessoal**. Na programação atual, o ponto se aplica às atividades práticas do Hospital. Nos dias de Senac, o registro é dispensado. Os horários padrão são **13:00** para entrada e **17:00** para saída, com tolerância de **cinco minutos antes e depois** de cada registro. Horários, tolerâncias e exceções podem ser ajustados. No primeiro registro, o Jour guarda o título, a previsão e a tolerância daquela jornada. Use o relógio oficial do empregador para o registro oficial.

Em **Início do acompanhamento**, escolha hoje, o início do contrato ou uma data personalizada. Instalações anteriores começam a contabilizar dias vazios a partir da migração e exibem um aviso para conferir essa data. Os registros retroativos permanecem consultáveis. Uma diferença aceita mantém os dois horários e volta à revisão se o registro mudar.

O IndexedDB do navegador guarda jornadas, histórico, conferências e metadados junto às preferências. Cada fotografia original é armazenada separadamente. Em **Ajustes → Ponto pessoal → Comprovantes e armazenamento**, escolha **Dados e fotografia** (padrão), **Somente dados** ou **Perguntar ao salvar**. A escolha vale para novas digitalizações e preserva as imagens anteriores.

Em **Gerenciar fotografias**, filtre por período, exporte uma seleção ou remova fotos individualmente ou em lote. Os comprovantes conservam datas, horários, NSRs, associações, conferências e histórico. A imagem removida deixa de estar disponível para consulta e releitura por OCR. Nos detalhes, é possível reanexar uma imagem ao registro existente.

Em **Ajustes → Dados e armazenamento**, exporte um JSON com dados e preferências ou um ZIP com as fotografias disponíveis. O Jour verifica a integridade das imagens do ZIP e aceita backups anteriores. Na mesclagem, respeita as fotos descartadas intencionalmente. Guarde a cópia fora do navegador para recuperá-la se os dados do site forem apagados.

Em **Ponto → Digitalizar comprovante**, fotografe ou importe uma imagem e toque em **Reconhecer texto**. Confira data, horário, tipo e NSR na revisão. Se houver leituras divergentes, escolha a alternativa que corresponde ao papel ou informe o valor manualmente. Após salvar, abra a jornada, conclua ou digitalize o próximo comprovante. Em lote, consulte o resumo para abrir os comprovantes salvos, resolver associações ou reprocessar apenas os itens com erro.

Para reler um comprovante, abra **Comprovantes → Detalhes do comprovante → Editar informações → Reler fotografia original**. Compare a nova leitura com os valores salvos. A correção requer confirmação, entra no histórico e pode reabrir a conferência. A fotografia original e os horários pessoais são preservados.

O Tesseract.js roda em um Web Worker local. A primeira leitura com conexão ou a opção **Preparar OCR offline** disponibiliza o motor e o modelo no dispositivo. Navegadores com WebAssembly SIMD usam um motor mais rápido; os demais usam o motor básico. Os ajustes de imagem usam uma cópia. O texto bruto do OCR é descartado. A localização usa uma consulta de primeiro plano iniciada pelo usuário. A preferência de coordenadas exatas é independente do registro de proximidade.

Ao selecionar **Reconhecer texto**, o Jour procura o contorno do papel ou uma região de texto e lê primeiro a orientação mais provável. Outras orientações e tratamentos só são tentados quando a leitura é fraca. A foto inteira é mantida quando o recorte é incerto. A revisão permite alternar entre as imagens, corrigir data, horário e NSR e ajustar o recorte manualmente. **Auto ajustar** refaz a preparação automática.

Com Web Push ativo, o servidor recebe a inscrição do dispositivo, a revisão e um plano de lembretes. Para o ponto, esse plano contém as categorias ativas, os horários previstos, as exceções, as datas das semanas conferidas e dois indicadores por data para suprimir avisos de entrada e saída. Uma dispensa suprime ambos. A opção de pendências antigas inclui a primeira data a rever. Horários registrados, motivos, coordenadas e imagens permanecem no dispositivo. Ao salvar mudanças, o cliente substitui o plano e o Worker recalcula as tarefas pendentes do D1. Desativar o ponto remove sua parte do plano na próxima sincronização. Desativar Web Push revoga a inscrição. Um registro offline só pode cancelar avisos no servidor quando o dispositivo volta a se comunicar com ele.

Para repetir a avaliação do OCR, gere o build e execute `node scripts/test-thermal-ocr.mjs` com Playwright e WebKit disponíveis. O roteiro usa somente comprovantes sintéticos.

## Limitações conhecidas

Revise a leitura do OCR antes de salvar. Papel muito apagado, vários comprovantes na mesma foto e perspectiva acentuada podem exigir ajuste manual ou uma nova foto. Em papel térmico real, a leitura foi conferida no iPhone XR com um único comprovante; outras fotos, impressoras e a orientação EXIF em capturas reais ainda aguardam avaliação. Nas impressoras de letras estreitas, o NSR precisa ser digitado. O formato visual dos seletores de data depende do navegador e do sistema. GPS em campo, VoiceOver em aparelho e entrega de Web Push com o iPhone bloqueado ainda aguardam verificação. O PDF é gerado pela impressão do navegador e o backup com fotografias tem limite de 128 MB na exportação.
