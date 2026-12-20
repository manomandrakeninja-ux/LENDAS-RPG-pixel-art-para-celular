// Rotas paralelas. O número identifica a missão original, sem mudar IDs ou progresso.
import { CAMP_POINT, REGION_CENTERS } from './worldRegions.js';

const areas = {
  vila:CAMP_POINT, mata:{x:CAMP_POINT.x-850,y:CAMP_POINT.y-170},
  ruina:{x:CAMP_POINT.x-1020,y:CAMP_POINT.y+590},
  neve:{x:CAMP_POINT.x+60,y:CAMP_POINT.y-730},
  duna:{x:CAMP_POINT.x+1020,y:CAMP_POINT.y+220},
  monte:{x:CAMP_POINT.x+850,y:CAMP_POINT.y+800}, ...REGION_CENTERS
};

// Cada linha contém uma pista que leva a uma ação física no mundo.
const paths = [
  [36,'mata',70,60,'spring','A água da fonte','Escolha quem vai receber a primeira água.','A nascente voltou. Só há um barril para transportar a água antes que escureça.'],
  [48,'ruina',-80,25,'trade','Uma dívida antiga','Negocie o penhor dos aldeões.','O mercador devolve os bens dos moradores ou paga em prata. Qual será o preço do silêncio?'],
  [57,'neve',60,80,'refuge','Sinais na nevasca','Escolha como socorrer a aldeia.','Há um trenó entre as casas vazias. Os sobreviventes esperam no passo da montanha.'],
  [66,'duna',40,-60,'oasis','A última caravana','Escolha um presente da caravana.','As tendas já estão sumindo na areia. A caravana oferece uma última bênção antes de partir.'],
  [1,'vila',0,16,'spark','A noite do Lobo Cinzento','Toque em Raio junto à fogueira.','O clarão revela pegadas de sangue. Uma delas é pequena demais para ser do lobo.'],
  [2,'vila',250,390,'pup','O laço de ferro','Siga o rastro até o filhote.','Só resta uma tábua da carroça. Solte o filhote com uma alavanca ou escore o portão antes da matilha chegar.'],
  [3,'vila',370,425,'protect','O último carro','Proteja a carroça dos lobos.','Debaixo do carro, uma caixa com o brasão da guarda. Quem mandou montar as armadilhas?'],
  [4,'vila',395,370,'chase','Um vulto entre as árvores','Siga a gralha que roubou o selo do mensageiro.','O mensageiro largou um cantil. Ainda está quente.'],
  [5,'vila',570,390,'ice','Água sob a cinza','Congele o vazamento da cisterna.','Do fundo da cisterna vem o som de um sino. Alguém pede socorro.'],
  [6,'vila',505,530,'riddle','O cadeado do cocheiro','Abra o baú do cocheiro.','A senha está nos riscos da madeira. Lua, pata, lua, pata. Qual desenho vem depois?','Lua|Pata|Sol',0],
  [7,'vila',365,575,'rescue','O sino enterrado','Siga o sino e resgate Lia.','A curandeira abre os olhos. “O lobo não me atacou. Estava tentando arrancar uma corrente.”'],
  [8,'vila',250,250,'escort','A maca de Bram','Escolte o curandeiro até a praça.','Bram aperta sua mão. “Eu conheço aquele ferro. Foi a minha patrulha que o levou para a mata.”'],
  [13,'vila',-307,246,'chase','Penas no celeiro','Siga a gralha que roubou as sementes.','Sob os sacos vazios, dois irmãos dividem o último pão. Foi o medo que os trouxe até aqui.'],
  [15,'vila',-163,276,'bread','A última fornada','Decida a quem Mel entrega o pão.','Há uma única cesta. Os irmãos não comem desde ontem. A patrulha parte sem provisões. Quem recebe a fornada?'],
  [18,'vila',-310,430,'escort','Mesa para mais dois','Leve a família até a fogueira.','Mel serve a sopa. A menina reconhece o sinete no cantil e desenha uma torre na mesa.'],
  [23,'vila',-342,-221,'riddle','A chave de Doran','Abra o cofre na velha oficina.','Três martelos dão dois golpes cada. O eco repete cada golpe uma vez. Quantos sons Doran ouviu?','Seis|Doze|Nove',1],
  [27,'vila',415,175,'protect','A carroça sem escolta','Proteja os mantimentos de Zeno.','Entre as caixas, uma planta das muralhas. Os saqueadores já sabem onde fica o portão.'],
  [17,'vila',-250,490,'rescue','Janelas fechadas','Encontre a família que faltou à chamada.','Uma mãe ainda segurava a chave da primeira casa do vale.'],
  [25,'vila',-540,310,'chase','A caça roubada','Recupere o couro do ladrão.','A sacola estava inteira. Dentro dela, uma ordem assinada pela guarda.'],
  [28,'vila',120,485,'wind','No caminho da muralha','Remova os escombros com vento.','Tobias encaixou os blocos antigos no portão.'],
  [33,'mata',-80,60,'riddle','Anel de esporos','Decifre os círculos da mata.','Um anel tem duas marcas, o próximo quatro, depois oito. Quantas marcas você procura?','Dez|Doze|Dezesseis',2],
  [44,'ruina',65,78,'sneak','A ronda de Valdora','Infiltre-se sem tocar o vigia.','Um uniforme vazio. Os soldados estão seguindo ordens de um morto.'],
  [53,'neve',-60,-55,'fire','Brasa no gelo','Acenda a fornalha do abrigo.','A fumaça anuncia aos montanhistas que o abrigo voltou a abrir.'],
  [63,'duna',-55,-90,'nature','Onde a água dorme','Faça brotar uma nascente.','Raízes puxam a água até os odres da caravana.'],
  [72,'vila',-610,-410,'protect','A marcha dos desertores','Defenda os desertores.','O capitão que vendeu a rota das crianças deixou o selo para trás.'],
  [73,'vila',-465,-530,'betray','A segunda assinatura','Abra a carta roubada.','Bram escondeu uma ordem para salvar as crianças. Malcor usou a assinatura dele para vender a rota. Revelar a carta pode dividir a vila.'],
  [90,'monte',-210,20,'protect','Uma vigília nas cinzas','Mantenha a última forja acesa.','O aço não dobrou. A forja está pronta.'],
  [93,'monte',-40,-70,'sneak','O olho de brasa','Passe pela sentinela.','O selo reconheceu sua mão antes que você o tocasse.'],
  [101,'vila',-85,215,'riddle','O mapa de sal','Decifre a rota de saída.','O sol nasce à minha direita e a sombra fica à esquerda. Para onde olho?','Sul|Norte|Oeste',1],
  [102,'brejo',40,180,'escort','A luz no lodo','Guie a barqueira pelo brejo.','Ela prende uma fita amarela na canoa. É assim que os vivos avisam que voltaram.'],
  [103,'brejo',-80,10,'nature','Jardim submerso','Faça renascer as ervas.','Entre os juncos, uma flor branca que Lia julgava extinta.'],
  [104,'brejo',130,-35,'spark','A draga partida','Ligue o guincho com raio.','A corrente ergue uma antiga âncora de ferro.'],
  [106,'esmeralda',160,75,'sneak','A bordo','Entre no porão sem ser visto.','Você corta a corda das velas. Os piratas vão ficar em terra.'],
  [110,'vila',95,-310,'protect','O trenó da capitã','Defenda os preparativos da partida.','O trenó atravessa o portão com todos os suprimentos.'],
  [111,'gelo',-200,105,'fire','O primeiro sinal','Acenda o farol da encosta.','Uma segunda chama responde do outro lado do vale.'],
  [112,'gelo',-170,-70,'chase','Rastro branco','Persiga o batedor da matilha.','A matilha mudou de rumo. As casas estão a salvo.'],
  [113,'gelo',-60,110,'rescue','Ponto por ponto','Resgate a costureira.','As peles velhas ainda servem para uma viagem.'],
  [116,'gelo',125,70,'wind','A cornija','Abra a passagem dos trenós.','A neve despenca no desfiladeiro vazio.'],
  [120,'vila',310,65,'escort','Água para a travessia','Leve o guia à vila.','O guia conhece um poço que nunca secou.'],
  [121,'areia',-190,50,'riddle','O relógio enterrado','Encontre o poço pelo sol.','Ao pôr do sol, para onde aponta a sombra da torre?','Leste|Oeste|Sul',0],
  [122,'areia',-50,-125,'protect','Veneno no poço','Defenda a água dos viajantes.','Você retira a última bolsa de veneno.'],
  [123,'areia',100,85,'nature','Oásis esquecido','Busque as raízes do oásis.','Uma criança é a primeira a ouvir a água.'],
  [124,'areia',140,-150,'chase','O escaravelho azul','Siga o brilho na areia.','Uma trilha de cristal leva à entrada da tumba.'],
  [126,'areia',240,-80,'sneak','Ouvidos sob a areia','Passe pelo vigia silenciosamente.','A areia parou de tremer.'],
  [130,'vila',-255,145,'spark','O elevador da mina','Reative o elevador.','O minério volta à superfície.'],
  [131,'brasa',-130,90,'ice','A praia de vidro','Esfrie o ponto de desembarque.','As botas já não afundam na lava.'],
  [132,'brasa',-220,-35,'protect','Os últimos barcos','Defenda o cais.','O último barco se afasta.'],
  [133,'brasa',-66,-170,'chase','O cão sem sombra','Siga o cão até a coleira.','A coleira exibe a mesma marca da armadilha do Vale.'],
  [136,'brasa',90,110,'sneak','Na boca da fornalha','Cruze a patrulha de fogo.','As sentinelas se voltam para o mar.'],
  [139,'brasa',75,-65,'rescue','O aprendiz de Doran','Salve o aprendiz na cratera.','O aprendiz guardou a liga que resiste ao calor.'],
  [140,'brasa',130,-130,'shadow','A costura do mundo','Atravesse o véu de sombra.','A pedra respira. Sob ela, você escuta seu nome.'],
  [141,0,0,0,'spark','A primeira corrente','Acenda o selo no primeiro andar.','O eco do metal marca quantos prisioneiros ainda respiram.'],
  [145,1,0,0,'ice','A garganta da brasa','Resfrie o duto no segundo andar.','O vapor baixa e revela inscrições de viajantes. Entre elas, a sua.'],
  [148,2,0,0,'wind','A nuvem de cinza','Limpe a galeria do terceiro andar.','Uma mão se estende entre as barras. Há gente viva nas celas.'],
  [151,3,0,0,'fire','As velas da entrada','Acenda o altar no último andar.','As velas acendem uma depois da outra, até o trono.'],
  [142,0,0,0,'sneak','Entre os espectros','Cruze a ronda do primeiro andar.','Os espectros esqueceram que ainda podiam ver.'],
  [143,0,0,0,'riddle','O nome da cura','Examine a inscrição do primeiro andar.','Quanto mais me tira, maior fico. O que sou?','Fogo|Fio|Buraco',2],
  [144,'vila',-130,200,'fire','O aço que canta','Tempere a obsidiana.','Doran ouve o metal cantar e larga o martelo.'],
  [146,1,0,0,'shadow','Avesso da luz','Passe pelo véu do segundo andar.','Sua sombra chegou antes de você.'],
  [147,'vila',90,180,'nature','Último jardim','Replante o jardim de Lia.','Lia deixa um frasco para cada família.'],
  [149,2,0,0,'rescue','A cela sem chave','Liberte a prisioneira do terceiro andar.','Ela reconhece seu rosto. Você esteve aqui antes da primeira fogueira.'],
  [150,2,0,0,'protect','Ninguém fica para trás','Guarde a saída do terceiro andar.','Todos passaram. Só falta você.'],
  [152,3,0,0,'spark','Almas na corrente','Quebre os grilhões no quarto andar.','As almas deixam a corrente como faíscas.'],
  [153,3,0,0,'sneak','Os cães adormecidos','Atravesse o canil do quarto andar.','O portão fecha atrás de você.'],
  [154,'vila',-115,-150,'riddle','Uma lâmina para quê?','Leia o juramento na bigorna.','O ferreiro gravou três palavras. Fio para cortar. Guarda para proteger. Cabo para…','Ferir|Segurar|Cegar',1],
  [155,'vila',395,-60,'protect','A última entrega','Defenda a carga ou escolha o pedido original no Diário → Vale Vivo.','Zeno entrega um frasco lacrado. Diante do Senhor do Abismo, abaixo de 45% de vida, ele restaura 35% automaticamente.'],
  [156,3,0,0,'protect','A última vigília','Defenda o altar do quarto andar.','Os últimos guardas baixam suas lanças.'],
  [157,3,0,0,'shadow','O outro lado do trono','Atravesse o último véu.','O Senhor do Abismo se lembra do seu primeiro nome.'],
  [160,'vila',0,55,'ending','A fogueira que ficou','Celebre na praça com os moradores.','Foi você quem guardou uma centelha de Eldoria dentro do fragmento. Agora ela pode voltar para casa.']
];

export const ROUTES = Object.fromEntries(paths.map(([number,area,dx,dy,kind,title,hint,text,answers,correct]) => {
  const base = areas[area];
  return [number, {number, kind, title, hint, text, answers:answers?.split('|'), correct,
    ...(base ? {x:base.x+dx,y:base.y+dy} : {floor:area})}];
}));

export const ELEMENTS = {
  spark:['Raio','chain'], ice:['Gelo','nova'], fire:['Fogo','fireball'],
  wind:['Vento','burst'], nature:['Natureza','heal'], shadow:['Sombras','ward']
};

export function routeProof(state, mission) {
  return !!ROUTES[mission.number] && state.flags['valeRoute'+mission.number] === true;
}
