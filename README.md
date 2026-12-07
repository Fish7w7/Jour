# Jour

Calendário pessoal para acompanhar a rotina de jovem aprendiz, com a programação de Hospital e Senac, datas pessoais e controle de ponto opcional.

[abrir o Jour](https://jour.portalnexo.workers.dev/)

## Jour 1.9.1

- Calendário mensal, semana em visão geral ou por dia e Agenda. Inclui filtros, indicadores personalizáveis, compromissos, notas e lembretes.
- Registro pessoal de entrada e saída, conferência semanal, comprovantes com OCR local e relatórios CSV e PDF.
- Confirmação após digitalizar, releitura de comprovantes existentes e recuperação de itens com erro na importação em lote.

| Calendário | Semana | Ponto | Comprovantes |
| --- | --- | --- | --- |
| ![Calendário mensal](docs/screenshots/v1.9.0/calendario.png) | ![Visão geral da semana](docs/screenshots/v1.9.0/semana.png) | ![Tela do ponto pessoal](docs/screenshots/v1.9.0/ponto.png) | ![Grade de comprovantes fictícios](docs/screenshots/v1.9.0/comprovantes.png) |

[Agenda](docs/screenshots/v1.9.0/agenda.png) · [Jornada em andamento](docs/screenshots/v1.9.0/jornada.png) · [Digitalização](docs/screenshots/v1.9.0/digitalizacao.png) · [Estatísticas](docs/screenshots/v1.9.0/estatisticas.png) · [Tema escuro](docs/screenshots/v1.9.0/escuro.png) · [Desktop](docs/screenshots/v1.9.0/desktop.png) · [Histórico de versões](CHANGELOG.md)

[Capturas da v1.9.1 com dados fictícios](docs/screenshots/v1.9.1) · [Notas da v1.9.1](docs/release-v1.9.1.md)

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

O IndexedDB do navegador guarda jornadas, histórico, conferências e metadados junto às preferências. Cada fotografia original é um Blob separado. A foto e suas referências são gravadas na mesma transação. O backup JSON contém os metadados. O ZIP opcional inclui as fotos e permite verificar seus hashes SHA-256 antes de restaurar. Guarde uma cópia fora do navegador para recuperar as imagens após a remoção dos dados do site.

Em **Ponto → Digitalizar comprovante**, fotografe ou importe uma imagem. Ajuste o recorte e confira data, horário e NSR nos trechos ampliáveis. Se houver leituras divergentes, escolha a alternativa que corresponde ao papel ou informe o valor manualmente. Após salvar, abra a jornada, conclua ou digitalize o próximo comprovante. Em lote, consulte o resumo para abrir os comprovantes salvos, resolver associações ou reprocessar apenas os itens com erro.

Para reler um comprovante, abra **Comprovantes → Detalhes do comprovante → Editar informações → Reler fotografia original**. Compare a nova leitura com os valores salvos. A correção requer confirmação, entra no histórico e pode reabrir a conferência. A fotografia original e os horários pessoais são preservados.

O Tesseract.js roda em um Web Worker local. A primeira leitura com conexão ou a opção **Preparar OCR offline** disponibiliza o motor e o modelo no dispositivo. Os ajustes de imagem usam uma cópia. O texto bruto do OCR é descartado. A localização usa uma consulta de primeiro plano iniciada pelo usuário. A preferência de coordenadas exatas é independente do registro de proximidade.

Com Web Push ativo, o servidor recebe a inscrição do dispositivo, a revisão e um plano de lembretes. Para o ponto, esse plano contém as categorias ativas, os horários previstos, as exceções, as datas das semanas conferidas e dois indicadores por data para suprimir avisos de entrada e saída. Uma dispensa suprime ambos. A opção de pendências antigas inclui a primeira data a rever. Horários registrados, motivos, coordenadas e imagens permanecem no dispositivo. Ao salvar mudanças, o cliente substitui o plano e o Worker recalcula as tarefas pendentes do D1. Desativar o ponto remove sua parte do plano na próxima sincronização. Desativar Web Push revoga a inscrição. Um registro offline só pode cancelar avisos no servidor quando o dispositivo volta a se comunicar com ele.

Para repetir a avaliação do OCR, gere o build e execute `node scripts/test-thermal-ocr.mjs` com Playwright e WebKit disponíveis. O roteiro usa somente comprovantes sintéticos.

## Limitações conhecidas

Revise a leitura do OCR antes de salvar. A precisão em papel térmico real, o desempenho no iPhone XR físico e a orientação EXIF em capturas reais ainda aguardam avaliação. O recorte e a correção de inclinação são manuais. O formato visual dos seletores de data depende do navegador e do sistema. GPS em campo, VoiceOver em aparelho e entrega de Web Push com o iPhone bloqueado ainda aguardam verificação. O PDF é gerado pela impressão do navegador e o backup com fotografias tem limite de 128 MB na exportação.
