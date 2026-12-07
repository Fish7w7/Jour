A v1.9.1 reúne melhorias desenvolvidas a partir do uso da versão 1.9.0 no iPhone, especialmente durante a captura e a conferência de comprovantes térmicos.

- **Digitalização.** O Jour confirma o salvamento, mostra quais comprovantes foram associados e indica o que pode ser feito em seguida. Você pode digitalizar a saída primeiro, concluir com um único comprovante ou abrir a jornada correspondente.
- **OCR térmico.** A leitura local verifica trechos de data, horário e NSR quando necessário. Recortes ampliáveis ajudam a conferir a impressão e as alternativas ficam visíveis quando há divergência.
- **Releitura e edição.** Em **Comprovantes → Detalhes do comprovante → Editar informações → Reler fotografia original**, compare a nova leitura com os valores salvos. As mudanças exigem confirmação. A edição preserva a fotografia original e o horário pessoal.
- **Interface e iOS.** Chevrons nas seções expansíveis, botão de retorno compacto, detalhes dos comprovantes reorganizados e resumo semanal com legenda. Campos nativos de data e hora foram ajustados para caber nos cartões.
- **Importação em lote.** O resumo distingue conclusão, conclusão parcial, cancelamento e falhas de armazenamento. Os itens gravados permanecem disponíveis e os itens com erro podem ser reprocessados.
- **Privacidade e compatibilidade.** O OCR roda no dispositivo e funciona offline após o preparo do leitor. A atualização mantém os registros, as preferências e a leitura de backups JSON e ZIP existentes.

### Avaliação do OCR

| Medida | Antes | Depois |
| --- | ---: | ---: |
| Datas corretas | 6/6 | 6/6 |
| Horários corretos | 3/4 | 4/4 |
| NSRs corretos | 5/6 | 6/6 |
| Campos corretos com resposta inequívoca | 14/16 | 16/16 |
| Valores incorretos entre os campos preenchidos | 1/15 | 0/16 |
| Tempo mediano até a revisão | 2,71 s | 3,47 s |

A comparação executou o Tesseract.js no WebKit em um computador, com os mesmos sete comprovantes sintéticos e uma execução por imagem e versão. A amostra não garante precisão equivalente em comprovantes reais. A confirmação manual continua obrigatória.

### Limitações conhecidas

A precisão em papel térmico real, o desempenho do OCR no iPhone XR físico e o comportamento da orientação EXIF em capturas reais ainda aguardam avaliação. A apresentação dos seletores nativos depende do navegador e do sistema. O recorte e o ajuste de inclinação são manuais.

[Abrir o Jour](https://jour.portalnexo.workers.dev/) · [Histórico completo](https://github.com/Fish7w7/Jour/blob/v1.9.1/CHANGELOG.md) · [Capturas com dados fictícios](https://github.com/Fish7w7/Jour/tree/v1.9.1/docs/screenshots/v1.9.1)
