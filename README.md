# Co-House

Planta da sua casa no Home Assistant, com **as luzes acendendo de verdade na imagem**: cada luz tem a sua imagem renderizada
(feita no Sweet Home 3D ou em outro programa) e o Co-House sobrepõe na planta quando a luz liga. Led RGB é pintado na cor
real da lâmpada, ar-condicionado mostra modo e temperatura, e os pontos de toque ficam onde você quiser.

Tudo roda no seu Home Assistant: nada vai para a internet.

## O que ele faz
- **Item "Casa" na barra lateral**, com a planta em tela cheia (computador, tablet e celular deitado).
- **Luz acesa por imagem**: uma imagem por luz; luz com cores (ex.: Amarela/Neutra/Branca) troca a imagem conforme um seletor.
- **Led RGB** pintado na cor, no brilho e nos efeitos da lâmpada, com relé de energia opcional.
- **Pontos de toque livres**: ícone, invisível ou só ao passar o mouse; ponto, círculo ou retângulo, do tamanho que quiser.
  Tocar liga/desliga; segurar abre a cor.
- **Assistente pela tela** (engrenagem, só administrador), sem escrever código:
  1. **Sweet Home 3D** (opcional): o projeto `.sh3d` é lido no navegador; só as posições das luzes, dos cômodos e das
     paredes e a câmera dos renders vão para o Home Assistant. As paredes aparecem por cima da imagem para conferir a câmera.
  2. **Imagens**: envie a planta apagada e as acesas; pelo nome do arquivo ele sugere o que é cada uma.
  3. **Cômodos e entidades**: ligue cada luz à entidade do Home Assistant (busca por nome, código ou área) e cada cômodo a
     uma área.
  4. **Botões e salvar**: os botões já aparecem na posição das lâmpadas do Sweet Home; arraste, mude o formato e salve.
- **Card** `custom:co-house-card` para pôr a planta em qualquer painel (`casa: <nome da casa>`).

## Instalação
1. No HACS: ⋮ › Repositórios personalizados › `https://github.com/pvinicius27/Co-House` (tipo **Integração**) › Adicionar ›
   procure **Co-House** › Baixar.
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
  - `Render_Led Quarto - Mapa.png` → mapa de Led RGB (a imagem do Led aceso em branco; o card pinta na cor).
- Para o Led RGB, renderize o Led **branco**; para luz com cores, uma imagem por cor e um `input_select` com os mesmos nomes.

## Card em outro painel
```yaml
type: custom:co-house-card
casa: casa        # o nome da casa em minúsculas, sem acento (o mesmo da pasta)
```
O card é carregado pela própria integração (não precisa adicionar recurso).

## Onde ficam os dados
`/config/co_dados/co_house/<casa>/`: `config.json` (a configuração, com as 20 versões anteriores em `historico/`) e
`imagens/`. As imagens são servidas pelo Home Assistant em `/co_house/arquivos/` (como a pasta `/local`).

## Licença
Software proprietário: veja [LICENSE](LICENSE).
