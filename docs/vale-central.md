# LENDAS para navegador • atualização do Vale central

## Como explorar

Abra o mapa com **M** no PC ou toque no minimapa. **Mundo** mostra a superfície inteira. Selecione uma das 11 regiões para aproximar ou use a mira para localizar o herói. Arraste para mover a vista. Toque em um local e escolha **Marcar destino** para seguir a seta verde. O botão **Limpar destino** remove a marca. No PC, Shift + clique também funciona.

A praça fica no centro exato da superfície, em (13.440, 10.080) de um total de 26.880 × 20.160 pixels. O herói nasce 85 pixels ao sul para não ficar sobre a fogueira. A faixa técnica de cavernas fica fora desse cálculo. A estrada oeste cruza a floresta, a norte alcança os picos, a leste segue ao cânion e a sul leva ao litoral. A muralha construída mantém o portão ao sul. Na volta, toque na vila já descoberta e use a viagem gratuita.

As 15 rotas do continente e 5 trilhas das ilhas aparecem no atlas. Os trajetos marítimos tracejados indicam travessias próximas. O barqueiro oferece os outros portos por 15 moedas. A Aldeia da Colina Verde fica na ligação entre as estradas leste e sul.

Dois tocos próximos à saída sudeste dão 3 madeiras cada. Segure **Atacar** ou a tecla de ataque (J por padrão). Após uma esquiva perfeita, o próximo acerto básico em até 1,4 segundo ganha 75% de dano. O terceiro golpe e o contra-ataque finalizam inimigos comuns com até 15% de vida. Fogo em alvo lento e gelo em alvo queimando causam choque térmico em inimigos comuns e elites.

Em **Diário → Reino**, escolha Guarda, Duelista ou Batedor. É possível trocar de classe. A especialização entra no nível 10. O conselho mostra moradores, renda e o progresso em seis etapas conforme os prédios sobem de nível. A investigação opcional **A carga desaparecida** usa quatro destinos do Vale. A escolha final concede vida máxima ou renda diária e fica registrada na partida.

Na rede local, o botão de compartilhar envia o destino ou a posição do herói. Marcas azuis duram 15 segundos no mapa. Participantes próximos com o Golem de Fogo liberado podem ajudar com golpes de até 500 pontos por mensagem. Cada jogo mantém seu próprio chefe, posição, progresso e recompensas. Pausas, distância e limites de frequência podem fazer os totais de vida divergirem.

## Manutenção e validação local

- A geometria principal fica em `src/data/worldRegions.js`. O terreno permanece em ladrilhos de 48 pixels. As rotas e os pontos de campanha usam coordenadas relativas ao Vale. O atlas e os controles estão em `WorldMapOverlay.js`, `MapRenderer.js` e `src/atlas.css`.
- O gerador de terreno em `scripts/generate-world-assets.js` preservou as 5.130 peças anteriores pixel a pixel e completou a folha até 5.899. A referência de estradas foi renovada com `scripts/gerar-referencia-estradas.mjs`.
- A revisão 2 em `src/game/worldMigration.js` ajusta os dados antigos uma vez. O primeiro salvamento cria a cópia local `lendas-antes-do-vale-central` quando encontra a versão anterior. A distribuição de coleta passou de 50 para 157 posições distintas. A geração restaura saque, coleta, descoberta e regeneração por ID. A localização antiga de um recurso pode mudar.
- `node --test "tests/*.test.js"` passou nos 482 testes. A varredura da grade conferiu acesso por terra aos portos, povoados, marcos, cavernas, torres e tesouros a partir do centro ou do desembarque de cada ilha. A varredura não simula os movimentos de todos os NPCs.
- O Vite gerou a versão local em `dist`. Foram usados perfis isolados no Chrome, PC de 1366 × 768 e celular emulado em 844 × 390, 667 × 375 e 390 × 844. A cobertura do chão 3D foi de 10.000 em 10.000 pontos no teste de 844 × 390. A rotação, a coleta inicial e os controles de mapa foram conferidos no navegador. Testes de viagem, investigação, coleta e cooperação usaram reposicionamento do personagem, e o teste LAN liberou o chefe temporariamente nas duas sessões.
- Foram preservadas as alterações preexistentes do projeto. As cópias em `art-pro/backups/20261219-2057-web` e `art-pro/backups/20261219-vale-central-integrado` registram o estado anterior e o integrado.

## Limites no primeiro checkpoint do Vale

A etapa seguinte, descrita em [Dez melhorias para PC e celular](dez-atualizacoes.md), implementa parte das pendências abaixo.

A campanha de 160 missões continua em vigor. A investigação é paralela. A evolução do reino usa os prédios existentes e suas aparências por nível. Os moradores seguem horários e o trabalho de cada prédio. As classes usam o equipamento e as animações existentes.

Continuam pendentes da proposta mais ampla a construção livre e os interiores, a expansão visual das seis etapas, diplomacia, facções, territórios e guerras, caravanas e reconstrução autônoma, ecologia, relações individuais ampliadas, novas caçadas, masmorras e equipamentos exclusivos, montarias com novas habilidades, outras ramificações de história, revisão completa dos modelos e animações, personalização livre dos botões e sincronização automática entre dispositivos. O backup manual existente continua disponível. A validação em aparelhos físicos e a publicação online não foram realizadas.
