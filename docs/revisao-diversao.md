# LENDAS • O que faria o jogador querer voltar à vila?

## Veredito

A fogueira na praça é o melhor ponto de partida. É fácil reconhecer o lugar, ver o que cresceu e decidir para onde sair. Eu faria da transformação desse lugar a assinatura do jogo. Hoje o jogador pode ganhar vários números e fechar várias janelas sem ver uma mudança à altura do que acabou de fazer.

O teste mais útil para a próxima versão é simples. Peça a alguém que jogou quinze minutos para descrever a aventura sem citar um número. Se a resposta for “peguei madeira, cogumelos e matei ratos”, falta uma história que ele possa contar. Se for “salvei o filhote e agora o lobo me deixa atravessar o vale”, o jogo começou a ter identidade.

Esta é uma avaliação de design. Examinei as definições das 160 missões e os sistemas de combate, história, eventos e fauna. Joguei trechos e testei cenas específicas no navegador. Uma avaliação de ritmo até o nível 150 ainda requer uma campanha completa com jogadores novos. As propostas abaixo não fazem parte da atualização de desempenho.

## Onde a experiência perde força

| Área | O que encontrei | O que mudaria primeiro |
|---|---|---|
| Primeiros minutos | O despertar, o fragmento vermelho e Bram criam um mistério que a lista de recursos logo interrompe. | Fazer o fragmento reagir ao primeiro perigo e deixar o jogador resolver algo com Raio em Cadeia ainda na praça. |
| História | A escolha do Golem na missão 95 e os rumos da Fronteira mostram que já existe suporte para consequências. O jogador demora a enxergar o peso das decisões na campanha. | Uma escolha pequena no primeiro passeio. Bram e Lívia devem lembrar dela no dia seguinte. Dar a cada capítulo uma cena curta que mude uma relação. |
| Missões | 79 de 160 têm ao menos um objetivo de abate, coleta ou entrega. São 38 nas primeiras 100 e 41 nas últimas 60. Todas as 16 missões com requisito de nível estão nas últimas 60. | Trocar os bloqueios mais repetitivos por provas opcionais de habilidade. Derrotar o Senhor do Abismo na missão 158 deve levar a um desfecho emocional mesmo para quem ainda não alcançou o nível 150. |
| Combate | O raio busca alvos próximos e a nova congela grupos. O jogador precisa de motivos para escolher o momento de usar cada um. | Dar sinais de ataque por gesto, som e silhueta. Uma esquiva no instante certo abre um contra-ataque. Usar gelo numa poça cria uma travessia curta. Testar sem som e sem depender da cor. |
| Chefes | Golem de Fogo, Capitão Malcor e Grifo compartilham investida, pancada e rajada com variações de ordem e fase. Orum e Aru já distinguem melhor os perigos pelo desenho no chão. | Malcor corta cordas e derruba a passarela. O Grifo desloca o herói com vento e exige abrigo atrás de pilares. O Golem quebra a própria armadura quando golpeia pedra resfriada. |
| Animais | Existe criação na fazenda, há bandos de aves e alguns encontros com animais chegam por texto. Falta a oportunidade de observar um comportamento e usá-lo como pista. | Corças fogem de predadores, gralhas pousam em ruínas e rastros levam a tocas. Começar com dois animais no Vale. Atualizar os distantes por região, sem simular cada animal a cada quadro. |
| Vila e interiores | O trabalho dos moradores traz recursos. Casa, taverna e loja têm funções diferentes, mas a distribuição dos móveis e o deslocamento são muito parecidos. | Fazer o ferreiro levar a entrega à praça, deslocar a feira quando chover e dar à taverna uma mesa com boatos sobre o que realmente aconteceu. Criar uma planta distinta para cada interior. |
| Arte | O fogo e a luz nas árvores funcionam bem em 2D. No 3D, os bonecos angulares, o chão pixelado e a ilustração da abertura têm graus de detalhe bem diferentes. | Escolher uma cena de referência da praça ao entardecer. Unificar proporções, paleta, densidade dos pixels e sombras de contato. Em 3D, priorizar pose durante o ataque, silhueta do cabelo e leitura da arma. |
| Interface | No celular vertical vi um rótulo de direção cortado na borda. No tablet houve um aviso de invasão por cima da escolha de nível. No PC, a missão inicial aparece no rastreador, na bússola e junto do mapa. | Dar prioridade às decisões bloqueantes. Enfileirar notícias, manter o destino dentro da área útil e recolher o texto da missão em combate. Mostrar nomes de NPCs ao se aproximar. |
| Som e impacto | O código já troca a música entre vila, exploração, combate e chefes. A próxima etapa é tornar os inimigos reconhecíveis de olhos fechados. | Reservar um som distinto para cada ameaça importante. Interromper o ambiente um instante antes do uivo do lobo. Oferecer pistas visuais equivalentes e intensidade ajustável de tremor. |
| Recompensa e retorno | Pedra, moedas e experiência sustentam a progressão, mas contam pouco sobre onde o jogador esteve. | Expor troféus na praça e destravar opções de jogo. A recompensa do lobo poderia revelar rastros ocultos. Permitir revisitar chefes com condições opcionais e prêmios cosméticos. |

As contagens consideram cada missão uma só vez por grupo, mesmo com vários objetivos. O campo de escolha explícita da campanha aparece uma vez. Existem outras decisões fora desse campo. Referências do projeto em [campanha](../src/data/campaign.js), [história](../src/data/story.js), [chefes](../src/data/boss.js), [Fronteira](../src/game/Frontier.js) e [Vale](../src/game/ValeLife.js).

## O primeiro capítulo que eu construiria

**A noite do Lobo Cinzento** reaproveita Bram, Lívia, o covil, o fragmento e o primeiro chefe. A meta é contar uma história completa em uma sessão curta. Os tempos abaixo são metas de projeto.

1. **Até 1 minuto.** A fogueira apaga e o fragmento pulsa perto de uma lamparina caída. O jogador usa o raio para reacender as luzes da praça. O clarão revela pegadas ensanguentadas. Quem explorar por conta própria também pode achar a trilha.
2. **De 1 a 4 minutos.** Uma corça sai da mata e as gralhas levantam voo. Seguir as pegadas revela uma carroça quebrada e um filhote preso. A madeira serve para fazer uma alavanca ou reforçar o portão. A escolha muda o próximo encontro.
3. **De 4 a 8 minutos.** O Lobo Cinzento investe em linha reta. Antes de atacar, ele baixa a cabeça e raspa a pata no chão. Na segunda fase, ele uiva e a alcateia tenta cercar o jogador. O gelo abre uma rota de fuga. Quem soltou o filhote pode interromper a luta e quebrar a armadilha que feriu o adulto.
4. **De 8 a 12 minutos.** Na volta, o jogador vê o portão reforçado ou uma passagem segura pela mata. Bram reage à escolha. Lívia reconhece no ferro da armadilha o mesmo símbolo do fragmento. Um novo mistério fica aberto e o primeiro arco já entregou sua recompensa.

Evitar um caminho obviamente superior. Ajudar o lobo abre atalhos e pistas. Defender a vila dá proteção e uma nova posição de vigia. As duas rotas devem permitir continuar a campanha, inclusive em saves antigos.

## Ordem de produção recomendada

1. **Primeiro, uma sessão excelente.** Corrigir a disputa de avisos na tela, construir a trilha do lobo e testar o combate com uma mão no direcional e outra nas ações. Preservar o progresso de quem já concluiu o capítulo.
2. **Depois, consequências visíveis.** Fazer a vila reagir, testar a fauna como orientação e variar dois chefes. Repetir com pessoas que nunca viram o jogo.
3. **Por fim, o restante da campanha.** Reduzir as sequências de coleta e abate dos capítulos 11 a 16. Levar o que funcionou no Vale para outros biomas com novas soluções. Adiar novas regiões até esse teste.

## Como saber se ficou divertido

Fazer uma rodada com cinco jogadores novos, incluindo pelo menos dois que só jogam no celular. Observar sem dar instruções. As metas são propostas, ainda sem resultados de jogadores.

- Pelo menos quatro descobrem uma ação divertida no primeiro minuto e chegam à primeira pista sem ajuda.
- Antes da segunda tentativa, pelo menos quatro conseguem explicar como evitar o ataque que os derrubou.
- Ao voltar à vila, pelo menos quatro apontam algo que mudou por causa da própria ação.
- No dia seguinte, perguntar qual cena lembram e o que gostariam de descobrir. Registrar se voltaram por vontade própria.
- Repetir com o áudio desligado e em retrato e paisagem. Validar também uma sessão de 20 minutos no aparelho aquecido, incluindo vila, chuva, invasão, chefe, caverna e retorno. Acompanhar duração dos quadros e travadas além da média de FPS.

## Desempenho medido na versão 1.11.1

No Galaxy Tab A9+ físico, comparei a versão anterior (1.11.0) com a compilação final. Usei o navegador com área de 1280 × 626, escala de pixel de 1,5 e qualidade equilibrada. Repeti o deslocamento automatizado entre a fogueira e a mata após aquecer a cena, cerca de 12 segundos por cenário e versão. Medi os intervalos entre os eventos de fim de renderização do jogo. A tela pode exibir menos quadros do que o jogo desenha.

| Cenário | FPS médio antes | FPS médio depois | Tempo por quadro no percentil 95, antes → depois |
|---|---:|---:|---:|
| 2D de dia | 54,2 | 68,0 | 22,0 → 17,0 ms |
| 2D à noite | 50,8 | 64,3 | 23,9 → 19,0 ms |
| 3D de dia | 43,6 | 53,5 | 42,3 → 34,9 ms |
| 3D à noite | 42,7 | 51,5 | 40,0 → 37,2 ms |

Para manter 60 FPS, cada quadro tem cerca de 16,7 ms. O percentil 95 mostra o limite de tempo em que 95% dos quadros ficaram. Ainda há quedas nos dois modos. São amostras curtas, sujeitas a diferenças de temperatura, clima do jogo e inimigos em cena. No celular, validei a interface e as transições por emulação no Chrome. Falta medir em um telefone físico.

A resolução, as texturas, a iluminação e as sombras mantêm os parâmetros anteriores. O 2D reaproveita blocos de terreno em memória, até 24 blocos de 384 × 384 pixels (13,5 MiB de pixels RGBA). O 3D agrupa objetos repetidos para desenhá-los juntos. A próxima medição prioritária é o tempo dos quadros mais lentos em combate 3D com o aparelho aquecido.
