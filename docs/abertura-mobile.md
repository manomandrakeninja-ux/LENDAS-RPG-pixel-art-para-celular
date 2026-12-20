# Abertura no celular

Em celulares sem preferência salva, a primeira partida começa em 2D. Em Configurações → Gráficos, escolha 3D para carregar o motor e a cena. O computador continua abrindo em 3D. A escolha de modo já salva em cada navegador tem prioridade sobre o padrão.

Se um aparelho com preferência por 3D não abrir, use [Iniciar em 2D leve](https://manomandrakeninja-ux.github.io/LENDAS-RPG-pixel-art-para-celular/?mode=2d&gfx=low). Esse endereço tem prioridade sobre a preferência. Para persistir a escolha, selecione 2D nas configurações. A partida continua no armazenamento local do navegador. Evite apagar os dados do site.

## Implementação

- O Phaser usa Canvas no celular. A importação do Three.js só começa ao abrir o modo 3D. O instalador offline deixa o pacote 3D para o primeiro uso.
- O mundo continua com ladrilhos de 48 px. O gerador cria uma cópia compacta do terreno com amostragem pelo vizinho mais próximo. A janela ativa do Phaser reutiliza uma imagem por quadro distinto. A grade de colisão, as rotas e as posições usam os mesmos identificadores do mapa original.
- O terreno compacto ocupa 1,25 MB em PNG e usa um quarto dos pixels do atlas completo. Apenas a área ao redor do jogador recebe a ampliação para o tamanho do mundo.
- A resolução dos textos no Canvas móvel fica em 2. O botão de nova tentativa em 2D aparece se o carregamento inicial permanecer incompleto por 25 segundos.
- O build e os 493 testes passaram localmente. Foram usados perfis de teste isolados do Chrome no PC com emulação de tela, toque e identificação de iPhone. As medidas de memória JavaScript nesse ambiente não representam o consumo total do aparelho nem identificam com certeza a causa do encerramento no iOS. A validação em um iPhone físico continua pendente.
