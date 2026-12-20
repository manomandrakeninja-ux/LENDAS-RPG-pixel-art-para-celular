# LENDAS na web • v1.11.0

## Começando

- A mochila começa com 24 espaços e evolui para 36 e 48. A migração lê o nível e a capacidade antes de distribuir os itens. Cada pilha continua aceitando 1.000 unidades.
- No Diário, abra **Poderes** para equipar uma magia por botão. Raio em Cadeia atinge até três alvos desde o nível 1. Nova de Gelo libera no nível 2. No PC, use as teclas 6 a 9. Trocar de magia mantém a recarga do botão. Sem preferência salva, os atalhos passam a oferecer Bola de Fogo e Muralha Arcana nos níveis 3 e 5.
- Em **Vale**, escolha entre Corte duplo, Impacto e Geada para o golpe especial (Q). A primeira missão libera um evento por dia de jogo. Resolva o pedido da enfermaria, encontre o comboio a leste ou defenda o portão oeste para ganhar 35 moedas.
- Orum e Aru podem ser rastreados nos níveis 3 e 8. Desvie das marcas no chão. Cada vitória concede 80 moedas e um troféu permanente. O Coração de gelo recupera 5 de vigor ao finalizar combos. A Pedra solar acrescenta 20% ao dano dos contra-ataques.
- Em **Ofícios**, acompanhe pesca, mineração, agricultura e alquimia. Cada três ações bem-sucedidas rendem produção extra. Prédios de níveis 4 e 8 atraem moradores. Converse diariamente, peça ajuda e recolha a produção a partir do próximo dia.
- Entre na casa, taverna ou loja pela visão geral do acampamento ou pelas entradas dos vilarejos. Use o toque ou as setas para andar e interaja com os móveis pelo botão de ação ou com E. Esc sai do lugar.

## Controles e compatibilidade

A etapa atual aparece no rastreador do celular. Os comandos de pesca, farol e socorro usam a mesma interação do teclado. Abrir a mochila pausa o jogo. O carregamento da vida considera os bônus ativos. O modo 2D em Canvas filtra objetos fora da câmera antes de desenhar. Em 3D, a cena atrás dos menus pausados é redesenhada com menos frequência.

## Verificação

Rode `node --test "tests/*.test.js"` e `npm run build`. Para uma conferência manual, teste uma partida nova e um personagem antigo, abra a mochila nas duas orientações, use os dois poderes iniciais contra um grupo, conclua uma extração e recarregue a página. Confira a capacidade, a técnica, a vida e os ofícios salvos.
