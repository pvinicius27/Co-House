# Co-House

Planta da sua casa no Home Assistant, com **as luzes acendendo de verdade na imagem**: cada luz tem a sua imagem renderizada
(feita no Sweet Home 3D ou em outro programa) e o Co-House sobrepõe na planta quando a luz liga. Led RGB é pintado na cor
real da lâmpada, ar-condicionado mostra modo e temperatura, e os pontos de toque ficam onde você quiser.

Tudo roda no seu Home Assistant: nada vai para a internet.

## O que ele faz
- **Item "Casa" na barra lateral**, com a planta em tela cheia (computador, tablet e celular deitado; deitado, ela vai
  até a borda da tela). Com o celular em pé, a planta ocupa a altura toda e desliza para os lados, ou mostra o aviso
  "Vire o celular" (editor › olhinho › No celular).
- **Luz acesa por imagem**: uma imagem por luz; luz com cores (ex.: Amarela/Neutra/Branca) troca a imagem conforme um seletor.
- **Led RGB** pintado na cor e no brilho que a lâmpada, o Led ou o grupo informam ao HA, com relé de energia opcional.
- **Pontos de toque livres**: ícone, círculo ou retângulo, do tamanho que quiser; sempre visível, só ao passar o mouse ou
  invisível. Tocar liga/desliga; segurar abre os detalhes do próprio Home Assistant (cor, brilho, efeitos; no ar-condicionado, modo e temperatura). Lâmpada inteligente atrás de um interruptor: o toque cuida dos dois; com o interruptor desligado, segurar mostra um aviso no centro da tela com "Ligar para ajustar" (só liga se você tocar).
- **Portas, janelas, cortinas, persianas e portões que se movem na planta**: vêm sozinhos do projeto do Sweet Home 3D e
  abrem e fecham conforme o motor (`cover`) ou o sensor escolhido. Sem aparelho, o toque abre só naquele navegador. Porta
  fechada e tecido barram a luz do cômodo ao lado. Para isso, gere as fotos sem as folhas e os tecidos.
- **Brilho dos aparelhos**: TV, forno, abajur e outros iluminam o cômodo quando ligam, sem precisar de uma foto para cada.
- **Indicadores** livres na planta: consumo de um aparelho (⚡ 1.250 W, some abaixo do mínimo) ou um sensor (presença,
  movimento, porta…) que aparece quando liga, com a mensagem que você quiser; ícone do Home Assistant ou emoji colorido,
  do tamanho e no ângulo que quiser.
- **Saudação** (texto livre em linhas, com hora, data e dia da semana) e **luzes acesas / Desligar todas**, cada um onde
  e do tamanho que você quiser.
- **Assistente pela tela** (engrenagem, só administrador), sem escrever código:
  1. **Sweet Home 3D** (opcional): o projeto `.sh3d` é lido no navegador; vão para o Home Assistant as posições das
     luzes, dos cômodos, das paredes e dos móveis, a câmera dos renders e o desenho das portas e janelas (medida, cor e
     um pedaço pequeno da textura). As paredes aparecem por cima da imagem para conferir a câmera.
  2. **Imagens**: envie a planta apagada e as acesas; pelo nome do arquivo ele sugere a luz de cada uma, e a lista mostra
     as imagens agrupadas por luz.
  3. **Planta**, uma tela só: os botões já vêm criados (no lugar da lâmpada no Sweet Home ou, sem ele, na parte que
     clareia na imagem). Clique num botão para escolher as imagens que ele acende, a entidade (busca por nome, código ou
     área), cor por seletor, formato e ícone. Arraste para mover; Delete apaga; Ctrl+Z desfaz.
  Cada Salvar guarda a configuração anterior: dá para voltar às 3 últimas, ou a qualquer uma que você
  guardou com nome, pela tela.
- **Card** `custom:co-house-card` para pôr a planta em qualquer painel (`casa: <nome da casa>`).

## Instalação
1. Adicione o repositório pelo **Marketplace** (Configurações › Marketplace, no Home Assistant 2026.11 ou mais novo):
   [abrir no Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=pvinicius27&repository=Co-House&category=integration)
   › procure **Co-House** › Baixar. É preciso ter o GitHub conectado ao Marketplace.
   Antes da 2026.11 o mesmo é feito pelo **HACS** (a integração de terceiros que deu origem ao Marketplace):
   [abrir no HACS](https://my.home-assistant.io/redirect/hacs_repository/?owner=pvinicius27&repository=Co-House&category=integration)
   ou ⋮ › Repositórios personalizados › `https://github.com/pvinicius27/Co-House` (tipo **Integração**).
2. Reinicie o Home Assistant.
3. Configurações › Dispositivos e serviços › Adicionar integração › **Co-House** › dê um nome para a casa.
4. Abra **Casa** na barra lateral: na primeira vez abre o assistente.

Requer Home Assistant 2025.1 ou mais novo.

## Como preparar as imagens
- Todas com **a mesma câmera e o mesmo tamanho** (ex.: 2560 × 1280). No Sweet Home 3D, salve o ponto de vista da câmera
  com um nome (de preferência com "HA", ex.: "Render HA") e use sempre ele: o assistente sugere essa câmera sozinho.
- **Uma imagem com tudo apagado** e **uma imagem por luz acesa** (só ela acesa).
- Nomes que ajudam o assistente (não é obrigatório: dá para escolher tudo pela tela):
  - `Render_Planta Escura.png` → planta apagada (palavras: *planta*, *apagada*, *escura*);
  - `Render_Luz Cozinha.png` → luz "Luz Cozinha";
  - `Render_Luz Sala - Amarela.png`, `- Neutra`, `- Branca` → a mesma luz em cores;
  - `Render_Led Quarto - Mapa.png` → mapa de luz RGB (a luz RGB acesa em branco: Led, lâmpada ou luminária; o card pinta na cor).
- Para o Led RGB, renderize o Led **branco** e marque a imagem como **Imagem RGB** (aba Imagens). Ela pode ser a casa
  inteira com o Led aceso (o Co-House tira a planta apagada e pinta só o que a luz acrescentou, até o que ela ilumina
  em outro cômodo) ou só a luz com o resto preto (um mapa pronto): escolha em "Esta imagem é".
- Para luz com cores, uma imagem por cor e um `input_select` com os mesmos nomes.
- A **vista de cima 2D** (fundo do mapa do robô) é opcional: sai do projeto do Sweet Home e fica guardada; para usar,
  toque em **Gerar** no Projeto 3D.

## Card em outro painel
```yaml
type: custom:co-house-card
casa: casa        # o nome da casa em minúsculas, sem acento (o mesmo da pasta)
```
O card é carregado pela própria integração (não precisa adicionar recurso).

## Remover
1. Configurações › Dispositivos e serviços › **Co-House** › ⋮ › Excluir. O item da barra lateral some na hora e o card
   deixa de ser carregado (recarregue a página).
2. Tire o `custom:co-house-card` dos painéis em que você o pôs.
3. Para apagar os arquivos baixados: Marketplace (ou HACS) › Co-House › ⋮ › Remover.
4. **Os dados da casa ficam** (configuração, histórico e imagens em `/config/co_dados/co_house/`): apague essa pasta à
   mão se não for usar mais. Nada fica fora do seu Home Assistant.

## Onde ficam os dados
`/config/co_dados/co_house/<casa>/`: `config.json` (a configuração, com as 3 versões anteriores e as que você guardou com nome em `historico/`) e
`imagens/`. As imagens são servidas pelo Home Assistant em `/co_house/arquivos/` sem pedir login (como a pasta `/local`);
a configuração e o histórico só são lidos por quem entrou no Home Assistant.

## Licença
Software proprietário: veja [LICENSE](LICENSE).

O pacote leva o **three.js** r160 (MIT), que continua com a licença dele: o aviso completo está em
`custom_components/co_house/www/vendor/`. Os modelos e as texturas da casa vêm do
seu próprio projeto do Sweet Home 3D e ficam só no seu Home Assistant.
