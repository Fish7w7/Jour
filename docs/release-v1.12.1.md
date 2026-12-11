# Jour v1.12.1 — Melhorias na digitalização de comprovantes

O Jour encontra melhor o comprovante na foto, inclusive na sombra e sobre uma toalha estampada, e lê com mais cuidado as impressoras térmicas de letras estreitas.

## O que melhorou

- O papel é localizado pela cor ao redor das letras quando não é a parte mais clara da foto.
- A perspectiva é corrigida e a iluminação nivelada, sem transformar a imagem em preto e branco chapado.
- A linha de data e hora é relida de perto.
- Uma data impossível ou com leituras divergentes fica em branco, e a tela explica por quê.
- Ao corrigir a data ou o horário, o tipo (entrada ou saída) é sugerido de novo. Uma escolha sua não é trocada.

## O que foi verificado

- Teste no iPhone XR com **um** comprovante real: enquadramento, perspectiva e iluminação funcionaram; a data (com aviso de conferência), o horário e o tipo saíram corretos; o NSR não foi identificado. O reconhecimento levou cerca de 15 segundos.
- Os demais testes usaram comprovantes fictícios e navegadores de computador.

## Limitações

- O reconhecimento não acerta todos os comprovantes. Confira os campos antes de salvar.
- Nas impressoras de letras estreitas, o NSR fica em branco para ser digitado, porque o zero cortado é confundido com outros algarismos.
- A data pode ficar em branco em fotos difíceis.
- Fotos deitadas ou com poucos pixels podem não ser lidas. Uma foto difícil leva mais tempo.

## Atualização

Abra o Jour com conexão e toque em **Atualizar agora**. Seus registros, fotografias e configurações continuam no dispositivo, e os cálculos de jornada não mudaram.

[Abrir o Jour](https://jour.portalnexo.workers.dev/) · [Histórico de versões](../CHANGELOG.md)
