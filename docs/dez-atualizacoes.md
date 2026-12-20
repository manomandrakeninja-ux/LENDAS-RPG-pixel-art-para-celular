# LENDAS • Dez melhorias para PC e celular

O projeto web mantém o Vale com a vila no centro. Esta etapa aproveita a campanha e o mapa descritos em [Vale central](vale-central.md). Os controles, os ofícios e a história abaixo já estão no jogo.

## Como experimentar

1. **Gráficos e toque.** Abra Configurações no celular e escolha Mover botões. Arraste Atacar, Interagir, Esquiva e Especial. Salvar registra posições separadas por orientação e lado do joystick. Padrão restaura o arranjo daquela configuração. No modo clássico, o jogo só inicia o renderizador 3D quando necessário. Se a GPU perder o contexto, a vista passa para 2D enquanto se recupera.
2. **Interface.** O rastreador ocupa menos espaço durante o combate. As abas do Diário acompanham a seleção em telas estreitas. No celular, deslize a faixa de abas para ver as últimas.
3. **Início.** Abra Diário → Guia. Acenda a fogueira, abra o mapa, ataque, esquive, escolha uma classe e vença um inimigo. Resgate 25 moedas uma vez por partida.
4. **Combate.** Ao cair para metade da vida, o inimigo de elite corpo a corpo tenta se deslocar para o lado. Após uma esquiva perfeita, o contra-ataque interrompe inimigos comuns por 650 ms. O Golem ganha marcas conforme perde vida em 2D e brasas em movimento em 3D.
5. **Cenários.** A forja solta fumaça em 3D. A casa e a fazenda ganham luz quente à noite. Cinco novos adereços acompanham a evolução da vila nos dois modos gráficos.
6. **Moradores.** Abra Diário → Fronteira. A partir de Povoado, a feira rende duas moedas por etapa ao amanhecer. A oficina restaura seis pontos de durabilidade por etapa na construção mais danificada. Os moradores podem comentar o destino dos mercadores.
7. **Reino.** As seis etapas vão de Acampamento a Reino. Consulte a renda e a próxima meta em Diário → Reino. A renda inclui feira e decisões da história. A passagem de dia só concede cada benefício uma vez.
8. **Classes e relíquias.** A missão da caravana libera um espaço próprio em Fronteira. O Broche do abrigo cura ao contra-atacar, o Rubi do capitão recupera vigor no terceiro golpe e a Bússola âmbar rende moedas por baixa. O efeito dobra a partir do nível 10 ao combinar a relíquia com Guarda, Duelista ou Batedor, respectivamente.
9. **Campanha.** Em Fronteira, socorra a caravana na estrada oeste. Após a emboscada, escolha entre escoltar a família até a vila e receber seis moedas por dia, ou derrotar o capitão e conseguir doze pontos diários de reparo. A decisão é permanente. Na escolta, o viajante espera se você se afastar. Use Marcar destino para reencontrá-lo.
10. **Cooperativo.** O Grito de Fúria recupera até 12 de vida dos aliados a até 240 unidades de distância, com intervalo de 20 segundos por emissor. O grupo também compartilha destinos e pode ajudar na luta contra o Golem já liberado. Cada jogador conserva a própria campanha.

## Passar a partida entre PC e celular

- Na mesma rede de confiança, inicie o servidor no PC com `npm run lan`. Para servir o jogo pela rede local em desenvolvimento, use `npm run dev:celular` em outro terminal. Use o endereço de rede indicado pelo servidor. O link 127.0.0.1 só funciona na própria máquina.
- Abra 🌐 nos dois aparelhos e conecte ao mesmo servidor. Em Sincronizar partida, escolha Receber neste aparelho no destino. Digite o código de seis números na origem e escolha Enviar minha partida. Autorize no destino em até dois minutos.
- A cada salvamento, a origem envia uma cópia compactada. O destino valida e substitui apenas a cópia recebida. Ao ver a confirmação, encerre o vínculo, selecione Usar cópia e confirme. Voltar à partida anterior permite desfazer a troca. Não há fusão de duas partidas.
- O vínculo termina ao sair do servidor. O transporte padrão pela rede local não é criptografado. Use um servidor de confiança. A compactação depende do suporte do navegador a CompressionStream e DecompressionStream com deflate-raw. O limite do vínculo é de 1.024 blocos de 1.400 caracteres.

## Implementação e verificação

- Controles, interface e guia em `ControlLayout.js`, `TouchControls.js`, `SettingsPanel.js`, `UI.js`, `QuestUI.js`, `Training.js`, `main.js` e `expansion.css`.
- Mundo, combate e campanha em `GameScene.js`, `World3DRenderer.js`, `BiomeBoss.js`, `Enemies.js`, `Frontier.js`, `RegionWorld.js`, `Villagers.js` e `realm.js`.
- Rede e persistência em `LanSync.js`, `SaveLink.js`, `save.js`, `server/lan-server.mjs` e `server/save-relay.mjs`.
- Build Vite em `dist`. Suíte Node com 490 testes aprovados, incluindo oito em `tests/expansion.test.js`.
- Chrome com perfis de teste isolados. Verificações em 1440×900, 768×1024, 844×390 e 375×812. Foram testados controles, terreno 3D, perda e recuperação do contexto, adereços do Reino, os dois desfechos da caravana, cura, transferência, troca e restauração. As verificações de estados avançados usaram progressão, posição e derrotas simuladas no jogo. A conexão entre os dois navegadores usou o servidor local na mesma máquina.
- Checkpoints em `art-pro/backups/20261219-10-itens-antes` e `art-pro/backups/20261219-10-itens-integrado`. Os saves pessoais ficaram fora dos testes.
- A etapa local foi seguida pela [otimização de abertura no celular](abertura-mobile.md). Continuam fora da entrega a sincronização em nuvem, um mundo persistente compartilhado e a validação em aparelhos físicos. A expansão usa os prédios e as animações existentes com novos efeitos. Construção livre, guerras territoriais e substituição de todos os modelos continuam como possibilidades futuras.
