# Changelog

## 1.1.0
- **Portas, janelas e portões que se movem**: ao importar o `.sh3d`, o Co-House reconhece as folhas do projeto e as desenha
  na planta. Escolha o motor (`cover`) ou o sensor de cada uma. Sem aparelho, tocar na folha abre só naquele navegador.
- **Cortinas e persianas**: uma por janela, com escolha de tecido e cor (blackout com linho ou voil em duas camadas) e
  janela com persiana integrada. Tocar no ícone abre o controle. O tecido barra a luz conforme o quanto está fechado.
- **Brilho dos aparelhos**: TV, forno, abajur e outros iluminam o cômodo quando ligam, sem foto própria.
- Foto de uma luz regulável acompanha o brilho informado pela lâmpada. O editor avisa quando a luz muda de cor e a foto não.
- Trocar a câmera do projeto leva botões, indicadores e robô para o mesmo lugar da casa.
- Importar pergunta se é para atualizar esta casa ou começar do zero. "Começar do zero" guarda a planta de hoje com nome.
- **Versões**: ficam as 3 últimas e todas as que você guardou com nome (antes, as 20 últimas). Ao atualizar, guarde com
  nome as antigas que quiser manter.
- **Privacidade**: a configuração e o histórico da casa não abrem mais sem entrar no Home Assistant. As imagens continuam
  abrindo pelo endereço, como na pasta `/local`.
- O card sai das telas ao remover a integração, sem reiniciar. Card novo no painel já vem com a sua casa e tem editor.
- As fotos da planta devem ser geradas sem portas, janelas e cortinas; planta com fotos antigas continua funcionando.
- Saiu o cartão de teste "cobertura", que não tinha função.
- **Reinicie o Home Assistant** depois de atualizar e recarregue a página.

## 1.0.6
- Robô (editor): "Ver o que vai mudar" mostra na planta os cortes e as junções antes de aplicar as divisões no robô; o
  corte atravessa o cômodo do robô de ponta a ponta; se o robô recusar, a tela diz o que faltou (sem dizer que bateu).
- Robô (editor): zonas proibidas (desenhar com dois toques, tipo "proibida" ou "sem pano", enviar ao robô, desfazer).
- Robô (card): painel mais enxuto; "Ajustes do robô" abre o aparelho no HA (cronograma, pano, peças). Com o robô na
  base, "Ver a última limpeza" mostra a rota da limpeza anterior (na planta e de cima).
- Verde da limpeza só no chão que aparece na imagem: máscara por cômodo (não vaza para o cômodo da frente) e todo móvel
  esconde o chão que cobre (suspenso na altura real). A rota do cômodo em limpeza também fica só no chão dele. Gere de
  novo a máscara no Projeto 3D.
- Decoração de época (ex.: Natal): faixa própria na aba Imagens, com nome e "ligado agora". Imagem com par troca a
  normal (planta escura, luzes perto da árvore); imagem sem par vira luz só da decoração. Peças do projeto escolhidas
  entram e saem do verde do robô e da vista de cima. Desligada, a luz, o botão e o indicador da decoração somem.
- Qualquer luz pode piscar ("Piscar quando ligada"): jeito colorido, suave, pisca ou aleatório, tempo e brilho. Imagem
  "a casa com a luz acesa" pisca só a luz (a casa não muda de cor).

## 1.0.5
- Lista de Itens: no menu dos Excluídos, as explicações ("volta para a planta…", "tira da configuração…") ficam
  alinhadas à esquerda e usam a largura toda (antes ficavam espremidas à direita, em várias linhas).

## 1.0.4
- Aba Planta: escolher a entidade de um botão não fecha mais as Propriedades. Entidade que já é de outro botão junta os
  dois num só (como antes), agora com aviso e o botão escolhido (Ctrl+Z separa).
- Busca da lista de Itens volta a esconder o que não casa.
- Renomear um botão para um nome que já existe agora avisa (antes voltava ao nome antigo sem dizer nada).

## 1.0.3
- Botão aceita aparelhos e atalhos, além de luz: ar-condicionado (toque abre o controle do ar), cortina/persiana/portão
  (ligado = aberta), TV/som, umidificador, cena (toque executa) e script. Fechadura e alarme ficam de fora de propósito.
  Ícone padrão por tipo; esses aparelhos não contam em "Luzes acesas" nem são desligados pelo "Desligar todas".
  O campo "Liga e desliga" virou "Entidade" e o ícone dele segue a entidade escolhida.
- Aba Planta: a rodinha do mouse em cima da planta dá zoom no ponto do mouse (Shift + rodinha rola para os lados);
  com zoom, arrastar o fundo (ou o botão do meio) anda pela planta; Ctrl+C / Ctrl+V copia botões e indicadores.
- Editor: a rolagem não volta para o topo ao escolher uma entidade; menu "Adicionar" legível no tema claro.

## 1.0.2
- Botão que nasceu de uma imagem RGB agora aceita um interruptor (tecla) no "Liga e desliga": a tecla liga e desliga, e a
  imagem RGB vai sozinha para o Controle RGB do botão (abre ao segurar), onde se escolhe a lâmpada que dá a cor. A cor só
  aparece na planta com a tecla ligada. Luz que só liga e desliga (sem brilho nem cor) também conta como tecla.

## 1.0.1
- Led RGB pela foto da casa acesa: na aba Imagens, uma imagem marcada RGB pode ser "A casa com a luz acesa" (o card tira
  a planta apagada e pinta só o que a luz acrescentou, inclusive o que vaza para outro cômodo; o chiado fraco do render
  é cortado) ou "Só a luz, fundo preto" (o mapa pronto, como antes). Não precisa mais gerar o mapa à parte.
  Configurações antigas não mudam.
- Aba Imagens: a busca não redesenha mais a tela enquanto se digita (a letra não "volta"); botão "Apagar as N mostradas"
  (segue o filtro e a busca, pede confirmação; as salvas só são apagadas ao salvar, com "Não apagar" e desfazer).
- Projeto 3D: a vista de cima 2D é opcional. Ao importar o .sh3d, a máscara do piso sai sempre e a vista fica guardada,
  fora das Imagens; "Gerar" mostra na hora (sem pedir o arquivo de novo) e "Não usar" esconde. Casas que já usam a vista
  continuam iguais.

## 1.0.0
Primeira versão estável: marco antes das variações sazonais da planta.

- Faixa de cima do card (o visual padrão): pílulas iguais numa linha só quando cabe; senão duas ou três, sem nada se
  sobrepor. O que não cabe no celular vira **+N** e abre no centro o "Resumo da casa" (indicadores, robô e luzes).
- Enquadramento igual em qualquer tela: a casa sempre no maior tamanho em que cabe inteira; zoom e deslocamento
  continuam ao girar a tela, abrir painéis ou mudar o tamanho da letra. No celular deitado a planta vai até a borda
  da tela (o que passa em cima e embaixo fica no arraste).
- Celular em pé: o editor tem "Pedir para virar o celular" (olhinho › No celular), com o desenho do telefone deitado.
- Luzes acesas: texto do contador e do botão Desligar com **Padrão**, **Texto próprio** ou **Só o símbolo**.
- Botões "ao passar o mouse" não aparecem no celular: o contorno só acende enquanto o dedo encosta.
- Editor, imagens das luzes: busca nas miniaturas; imagens escolhidas numeradas (comum, cor fixa ou RGB, com × para
  tirar); caixa **Imagem RGB** decide qual imagem é pintada na cor da lâmpada; cores fixas escolhidas entre as opções
  do seletor, sem adivinhar pelo nome do arquivo.
- Editor, planta: a prévia da faixa de cima aparece acima da planta (indicadores "No resumo", luzes e saudação abrem o
  painel deles); botão e indicador novos nascem no meio, piscando até serem movidos; o olhinho esconde o robô da
  planta (a calibração fica guardada); a legenda mostra só o que está na tela.
- Indicador: propriedades reorganizadas, tamanho até 30% (a letra acompanha), "Excluir" no menu ⋮.
- Revisões de acabamento (textos, cores, tipografia, estados, desempenho e uso no toque) em card e editor.
- Integração: dados da entrada em `runtime_data`, descrição do campo do assistente em todos os idiomas, teste do
  assistente, ícone da integração e instruções para remover no README.

## 0.18.0
- Editor com cara nova: uma barra só (casa, abas Projeto 3D · Imagens · Planta, situação, Desfazer, Refazer, Versões,
  Salvar e Fechar), a área de trabalho no centro e um painel à direita.
- Aba Planta: a planta fica no centro, com zoom; Adicionar flutua sobre ela; a legenda fica embaixo. O painel tem as abas
  Itens (com busca) e Propriedades; dá para alargar e recolher. "Voltar ao padrão" e "Excluir" ficam no menu ⋮.
- Aba Projeto 3D: as paredes do projeto aparecem sobre a planta, para conferir a câmera; os detalhes ficam no painel.
- Aba Imagens: filtros (Luzes, Mapas de Led, Fundo, Não usadas), busca e a imagem escolhida grande no painel.
- Versões em linha do tempo, com a atual marcada.
- Robô no editor: Aparelho, Encaixe na planta, Cômodos do robô, Na planta e Avançado; a calibração manual virou um
  passo a passo (os mesmos pontos e comandos). Importar a calibração e tirar o robô ficam no menu ⋮.
- Visual do card igual ao protótipo aprovado, e agora é o padrão: hora e saudação no canto de cima; consumo, robô e
  engrenagem numa pílula no outro canto; "N acesas · Desligar todas" embaixo; luzes acesas com anel âmbar (ar, azul);
  robô com anel verde. Em Itens › Visual do card dá para escolher a ilha compacta ou voltar à posição livre de antes.
- Card, robô: escolher cômodos fica na planta em perspectiva (o chão do cômodo brilha em verde, sem os móveis); o 2D
  aparece só para desenhar a área ou quando você pede "Ver de cima". Abas Casa toda · Cômodos · Área; no computador o
  painel fica ao lado e a planta encolhe. Limpando: mostra o que está limpando, a bateria, "Ver a rota" e "Ver de cima";
  tocar no robô andando abre esse painel.
- Card, luzes e ar: segurar abre um painel próprio com o que o aparelho aceita (brilho, cor, efeitos, cores do seletor,
  temperatura, modo, ventilação). "Mais opções" abre a janela do Home Assistant. Interruptor simples vai direto para ela.

## 0.17.0
- Editor num lugar só: as três etapas viraram abas do mesmo rascunho, com uma barra fixa (situação "Tudo salvo" /
  "Mudanças não salvas", Desfazer, Refazer, Versões e um único **Salvar**). Abre direto na aba Planta quando a casa já
  está montada. Ctrl+S salva, Ctrl+Z / Ctrl+Y valem em todas as abas, Esc fecha menus e janelas.
- Nada muda na planta publicada antes do Salvar: importação do Sweet Home, imagens enviadas, vista de cima e máscara
  do piso ficam num rascunho no Home Assistant; imagens apagadas só somem ao salvar (e dá para desfazer).
- O Salvar publica tudo junto (configuração e imagens). Se o Home Assistant cair no meio, ele termina sozinho ao voltar.
- Outra tela salvou enquanto você editava? O Salvar pergunta: ver a versão nova ou salvar por cima (a outra fica em
  Versões). Página antiga em cache não consegue mais gravar: pede para recarregar.
- Versões guardam as imagens de cada uma (sem copiar as que não mudaram): voltar para uma versão traz as imagens dela.
  Ficam as 20 últimas, a última de cada dia por 30 dias e as guardadas antes de salvar por cima.
- Rascunho guardado no navegador: sair pela barra lateral ou fechar a aba não perde o trabalho; ao voltar, Recuperar
  ou Descartar. Sair do editor com mudança pergunta Salvar / Descartar / Continuar.
- Erro ao ler a casa mostra o erro e "Tentar de novo" (antes abria o assistente vazio).
- Aba Planta: menu **+ Adicionar** (botão, indicador, robô, saudação, luzes acesas), legenda num botão "?" e, sem nada
  selecionado, a lista **Itens da planta** (o que falta, botões, indicadores, excluídos com "Trazer de volta").
- Aba Sweet Home 3D: cômodos ↔ áreas do Home Assistant à vista; trocar a câmera refaz a vista de cima e a máscara.
- Miniaturas leves (WebP) das imagens nas listas, feitas em segundo plano; os renders originais não mudam.
- Card: guardar área do robô e mover a base mudam só esses campos (não apagam o que o editor salvou).
- Robô no editor: a calibração automática fica à vista; o resto foi separado em **Ajustes do robô na planta** (base,
  foto de cima, suavidade, botão de voltar) e **Calibração manual** (pontos à mão, importar arquivo, números dos cômodos,
  ajuste do 3D), cada um com uma frase de quando usar. Nenhuma calibração saiu.
- Cor de cada imagem: ajusta-se só na aba Planta (com as opções do seletor de cor); a aba Imagens mostra a cor.
- Título sempre "Co-House · casa", com a marca "Editando" no editor; posição em números recolhida em "Posição exata";
  ícones no lugar de emojis nos títulos da aba Imagens; cantos arredondados padronizados.
- Card: a barra "Limpar área" é uma só (com ou sem a planta 2D); texto alternativo da planta em português.
- Celular em pé: no lugar do aviso "Vire o celular", a planta ocupa a altura toda e desliza para os lados (abre no
  meio e lembra onde você parou). O aviso antigo continua com `portrait_warning: true`.
- Acessibilidade do card: cada botão diz o nome e o estado ao leitor de tela ("Luz Cozinha, ligado"); Shift+Enter faz o
  mesmo que segurar (abre a cor); saudação e chips com texto branco também no tema claro; letra mínima de 12 px;
  botões "ao passar o mouse" aparecem fracos no celular; botões da folha do robô com 44 px no toque.
- Acessibilidade do editor: áreas, indicadores, saudação, luzes acesas e robô recebem foco; Enter seleciona e as setas
  movem (Shift = passo maior), entrando no Desfazer; Esc fecha a imagem ampliada; mensagens anunciadas ao leitor de tela;
  alvos de 44 px em tela de toque (no computador a densidade fica igual).

- Mais robusto no dia a dia:
  - Mensagens de erro em português e sem jargão ("Sem conexão com o Home Assistant…", "O Co-Vacuum não está
    instalado ou está desligado…"), no card e no editor.
  - Card: se o Home Assistant está reiniciando ou a rede cai, a planta que estava na tela fica e ele tenta de novo
    sozinho; quando a conexão volta, recarrega. Ao voltar para a tela, volta a acompanhar as mudanças salvas.
  - Card: imagem da planta que não carrega mostra um aviso (antes ficava tudo preto); tocar num botão indisponível abre
    os detalhes do Home Assistant (antes não fazia nada).
  - Arquivo da planta danificado: o card explica; o editor oferece "Voltar para a última versão boa" (o danificado fica
    guardado em Versões).
  - Editor: se a lista de imagens falha ao abrir, ele não abre "vazio" (um Salvar tiraria as imagens da planta): mostra
    "Tentar de novo". Imagens da planta que sumiram da pasta, imagens que não abrem e entidades que não existem mais
    aparecem em "Precisa de atenção".
  - Envio de imagem cortada ou corrompida é recusado com explicação.
  - Sweet Home: arquivo que não é .sh3d, projeto cortado ou corrompido, navegador antigo e projeto sem câmera salva têm
    mensagem própria; projeto acima de 200 MB pergunta antes de ler.
  - Configurações antigas ou incompletas (indicador sem número, robô sem calibração, campos com tipo errado) abrem sem
    travar. Nomes longos de casa, cômodos, áreas e robô cortam com "…" (o nome inteiro aparece ao passar o mouse).
- Mais leve:
  - A planta abre bem mais rápido: primeiro a planta e as luzes acesas, depois (aos poucos) as outras imagens. Num
    celular em Wi-Fi, medido: a planta aparecia em 6 s e as luzes em 14 s; agora as duas em cerca de 3 s. As imagens e a
    qualidade são as mesmas.
  - A contagem "Ajustando" do Led troca só o número a cada segundo (antes redesenhava a planta inteira).
  - Com o painel em outra aba, o card não fica redesenhando à toa.
  - Importar o projeto do Sweet Home: a tela não congela mais durante a vista de cima (antes travava até ~20 s num
    celular; agora as pausas são curtas). O resultado é idêntico.
  - Editor: corrigida uma falha rara ao reabrir o editor enquanto ele posicionava os botões sozinho.

## 0.16.11
- A máscara do piso tinha sempre o mesmo endereço e o navegador continuava usando a antiga (com vazamento na geladeira,
  pia e máquina) mesmo depois de "Gerar de novo". Agora o endereço muda a cada geração e a nova aparece sozinha.
- Depois de confirmar a limpeza, o verde usa a mesma regra da máscara do Sweet Home: no 3D só o chão que aparece (sem
  móveis e paredes); na 2D o cômodo ou a área sem os móveis que ficam no chão (o robô passa por baixo dos suspensos).

## 0.16.10
- Robô ao vivo: horário de cada ponto pela chegada (com avisos a cada 0,5 s, contar só os avisos com ponto subestimava o
  ritmo e o atraso crescia). Novo nível 0 na Suavidade, "tempo real (como o app)": vai logo para o ponto mais novo
  (simulação: ~24 cm da posição real e ~1 s de atraso, contra ~46 cm e ~2 s no padrão), com pequenas pausas entre pontos.
- O destaque verde do que ele está limpando volta depois de recarregar a página (e aparece em qualquer aparelho): o
  Co-Vacuum 0.4.3 guarda o alvo (cômodos ou área, com o nome) e manda junto com a posição; some quando ele volta para a
  base depois de limpar ou quando passa a limpar a casa toda. Áreas em várias partes aparecem inteiras.
- Editor › etapa 1: avisa quando a máscara do piso foi gerada por uma versão antiga do gerador (ex.: antes dos móveis
  em blocos sólidos, que pintava por cima dos móveis no 3D) e mostra o "Gerar de novo" ali mesmo.

## 0.16.9
- Sempre claro o que o robô vai fazer e está fazendo:
  - o botão principal diz a ação: "Limpar a casa toda" (nada escolhido), "Pausar" (limpando), "Continuar" (pausada);
    com cômodos escolhidos, o principal passa a ser "Limpar <cômodo>" no rodapé;
  - no topo, junto da situação, o que ele está limpando ("Limpando · Cozinha", "· área desenhada", "· «Frente do sofá»");
  - o destaque do cômodo/área some quando a limpeza acaba (antes a área desenhada ficava na vista de cima e parecia que
    "Iniciar" ia para ela); começar a casa toda apaga destaques antigos.

## 0.16.8
- Robô no tamanho real: o desenho ocupa os ~33 cm do robô na escala da planta (no 3D com a perspectiva do ponto onde
  ele está; no 2D em cm). Configurável em robo.diametro_cm. Antes era um tamanho fixo de tela, maior que o robô.

## 0.16.7
- Desenho do robô com a frente clara: os arcos laranja abrem todos centrados na frente (faixa livre reta, junto do
  sensor); como o desenho gira para onde ele anda, a faixa aponta para a direção do movimento.

## 0.16.6
- Robô ao vivo com metade do atraso: com o Co-Vacuum 0.4.1 o caminho chega a cada ~0,5 s enquanto ele limpa; o card
  acompanha o ritmo novo (simulação: atraso ~1,8 s, antes ~3,2 s; continua só pelos pontos reais, sem repique).

## 0.16.5
- Robô ao vivo sem repiques: a previsão (que adiantava nas curvas e depois voltava) agora vem desligada. Ele anda só
  pelos pontos reais, com atraso automático e freio suave se um aviso atrasar (simulação: sai do caminho real no
  máximo ~1,5 cm, antes ~9 cm; sem paradas).
- Editor › Robô › Avançado: "Suavidade do movimento" (1 segue de perto … 5 bem macio; padrão 2, fiel e fluido) e "Prever entre os
  avisos" (opcional).
- Robô menor no 3D e no 2D (do tamanho do ícone da base).

## 0.16.4
- Desenho de área: o que barra é PAREDE. Porta, folha de porta, porta de vidro e portal no chão deixam a linha passar
  para o cômodo vizinho; cômodos sem parede entre eles também. Janelas e buracos altos não contam como passagem.
  Fora da casa continua barrado pelas paredes de fora; o canto do retângulo fica no piso da casa.

## 0.16.3
- Área desenhada presa ao cômodo: o 1º ponto (ou o 1º canto do retângulo) escolhe o cômodo do Sweet Home; daí em
  diante pontos, linha de prévia e o canto do retângulo não passam das paredes dele (param na parede). Tocou fora da
  casa: vai para o cômodo mais perto. Vale para qualquer planta.

## 0.16.2
- Corrige "+ Área" (e "Desenhar uma área"): o modo de escolher cômodos ficava ligado por trás, então a vista de cima
  só ouvia toque nos cômodos e não deixava desenhar retângulo nem linhas; e "Cancelar" deixava a tela presa. Agora
  desenhar desliga a escolha de cômodos, e Cancelar (ou guardar a área) volta ao painel do robô.

## 0.16.1
- Editor mais limpo:
  - Etapa 1: uma linha ("✓ 11 cômodos · 17 luzes · vista de cima pronta") com a câmera ao lado; prévia, listas e
    "Gerar de novo" em "Conferir detalhes" (aberto só numa importação nova).
  - Etapa 2: uma linha ("28 de 30 imagens ligadas a 20 luzes · fundo: …"); a lista em "Ver e ajustar as imagens"
    (aberta só se falta o fundo); a caixa de envio encolhe depois da primeira vez.
  - Etapa 3: dica de uma linha, "Versões e mais", Salvar fixo embaixo com "a versão anterior fica guardada".
  - Robô: só o robô, a calibração e as divisões à vista; base, botão de voltar, ajuste do 3D, importar arquivo,
    pontos manuais, números dos cômodos e foto de cima em "Avançado"; "Tirar o robô" pede confirmação.

## 0.16.0
- Painel do robô mais limpo (crítica de interface: "estética e minimalismo" era 1/4):
  - uma ação principal que muda com o estado (Iniciar / Pausar / Continuar) e "Voltar à base" em ícone;
  - Localizar, Ver a rota e Desenhar área no menu ⋯; avisos no topo;
  - "Limpar": cômodos escolhidos e áreas guardadas como chips, "+ Área";
  - "Como": só Modo e Potência à vista; Água só quando o modo usa pano; Passadas, Pano em Y, tapete, ajuste de cada
    cômodo, continuar e pano em "Mais ajustes" (lembra se ficou aberto), com chaves de verdade;
  - um conjunto de ajustes só: com cômodo escolhido, edita o que está guardado no robô para ele; senão, o geral;
  - "Limpar <cômodo>" fixo no rodapé, sempre à vista; o painel rola por dentro (celular deitado incluso).

## 0.15.0
- Calibração AUTOMÁTICA robô ↔ planta no editor (Configurar › Robô): encaixa o mapa do robô no piso do Sweet Home
  (giro, espelho e posição; a escala vem da resolução do mapa) e descobre o número de cada cômodo. Roda sozinha quando o
  robô tem mapa e ainda não foi calibrado. Avisa se a planta for simétrica demais. Sem arquivo nem script.
- Divisões do robô pela planta: mostra o que não bate (dois cômodos juntos no robô, um repartido) e "Ajustar as
  divisões do robô pela planta" corta e junta no robô, um passo por vez, conferindo pelo mapa (se o robô recusar um corte
  por sobrar pedaço pequeno, junta antes e corta depois). Opcional: dar ao robô os nomes da planta. Precisa do Co-Vacuum 0.4.
- O arquivo co-house-robo.json virou reserva ("Importar de um arquivo").

## 0.14.3
- Ajustes de cada cômodo guardados no robô (Co-Vacuum 0.3.3): escolheu o cômodo na planta, o painel mostra e deixa
  mudar Potência, Água do pano e Passadas dele; o app da marca mostra o mesmo. Na vista de cima, cada cômodo ganha a
  etiqueta "2× · forte · muita água", como no app.

## 0.14.2
- "Passadas" no painel do robô (1×, 2×, 3×), vinda da entidade Passadas do Co-Vacuum 0.3.2: fica guardada no HA
  (sobrevive ao reinício, igual no PC e no celular) e vale para limpar cômodo e área.

## 0.14.1
- "Como limpar" usa as funções que o Co-Vacuum 0.3 lê da lista oficial do robô: Modo de limpeza (aspirar e passar
  pano / só aspirar / só passar pano), Potência, Água do pano, Pano em Y, Mais força no tapete, Ajuste de cada cômodo
  e Pano (encaixado). Sincronizado com o app da marca (o valor fica no robô). Sem o Co-Vacuum 0.3, continua o básico.

## 0.14.0
- Painel do robô mais direto: com a vista de cima, abrir o robô já deixa escolher cômodos (passar o mouse destaca,
  tocar escolhe/tira; junta vários) e o botão "Limpar …" aparece no próprio painel.
- "Como limpar" no painel: aspiração (as potências que o aspirador oferece) e água do pano (o seletor de água do mesmo
  aparelho, se existir).
- Tocar na robô que anda na planta (3D ou 2D) mostra/esconde a rota.

## 0.13.6
- Robô ao vivo mais fiel à posição real (como o app): atraso curto (~0,9 s) e, enquanto o próximo aviso não chega,
  ele segue na velocidade e na curva que vinha fazendo (previsão); quando os pontos chegam, uma mola macia (0,45 s)
  corrige sem tranco. Na simulação: ~29 cm da posição real (0.13.5: ~71 cm), andando contínuo.
- A robô anda por cima da linha da rota (antes a linha ficava na frente dela) e a linha termina onde ela está
  desenhada (antes a linha corria à frente, porque o desenho vinha com atraso).
- Fim do tranco a cada 2–4 s: o mapa chega de novo várias vezes durante a limpeza (o robô vai atualizando) e o card
  redesenhava a planta inteira a cada vez, recriando a robô. Agora só redesenha se a base mudou (medido ao vivo 05/12).

## 0.13.5
- Robô ao vivo na velocidade real dele: cada ponto do caminho ganha o horário em que foi gravado (período medido sozinho)
  e a tela mostra onde ele estava com um atraso fixo e folgado, que se calibra sozinho pelo ritmo dos avisos (~3,5 s no
  X9, que manda o caminho a cada 2 s): prioridade é andar contínuo. Curva suave com velocidade contínua passando pelos
  pontos reais, amortecedor (mola macia, 0,25 s) contra repiques e freio suave se um aviso atrasar muito.
  Acabou o acelera/desacelera da 0.13.4.

## 0.13.4
- Robô ao vivo anda liso, sem trancos (3D e 2D): os pontos que chegam a cada ~2 s são tocados ao longo do intervalo,
  seguindo o caminho de verdade (curvas inclusas), com uma folga que aguenta aviso atrasado; a frente gira suave.
  Antes ele ia em linha reta de um ponto ao outro, parava esperando o próximo aviso e no 2D pulava.

## 0.13.3
- A área que o robô está limpando (o retângulo verde no 3D) também fica só no chão: não pinta mais por cima de móveis e paredes.
- Máscara do piso sem vazamentos: cada móvel entra como um bloco sólido do seu tamanho (largura × profundidade × altura do
  projeto), em vez do modelo 3D — modelos baixados têm buracos (porta da geladeira, tampo de pia, pés) por onde o chão vazava.
  Suspensos ficam na altura certa (o chão embaixo continua visível). Frestas finas e manchinhas soltas também somem.
  Gera em ~0,4 s. Vale para qualquer planta (gerar de novo na etapa 1).
- Máscara para qualquer projeto do Sweet Home: casa com andares usa só o andar do robô (o mais baixo com cômodos),
  paredes curvas seguem o arco e meia-parede inclinada usa a ponta mais alta.

## 0.13.2
- **Base automática**: com o mapa do Co-Vacuum conectado, o ícone da base (3D e vista de cima) vai sozinho para onde o robô diz que
  a base está (posição que vem no próprio mapa dele); a robô sai exatamente do ícone. A base marcada à mão vira só reserva (sem mapa).
- Vista de cima: a base usa o mesmo ícone do 3D (círculo com o robô), no lugar do emoji.
- O ícone da base e a robô ao vivo ficam proporcionais à largura da planta (menores no celular; 20–40 px).

## 0.13.1
- Corrigido: salvar a etapa 2 (imagens) apagava o nome da máscara do piso da configuração; agora mantém. A máscara não aparece mais
  na lista de imagens da etapa 2 (é técnica, gerada junto com a vista de cima).

## 0.13.0
- **Nada desenhado por cima das paredes no 3D**: ao importar o Sweet Home (ou em "Gerar de novo"), o editor gera também a
  **máscara do piso** — o chão visível pela mesma câmera da imagem 3D (paredes e móveis escondem; tapetes não). A rota, a área
  e os cômodos no 3D só aparecem onde o chão aparece; o robô atrás de uma parede vira uma sombra clarinha.
  As portas recortam a parede como no Sweet Home (pelo vão dá para ver o chão do outro lado, ex.: o corredor);
  janelas continuam escondendo.
- O "Ajustar o 3D" virou ajuste manual de reserva (recolhido): o normal é tudo automático.
- Editor: os pinos da calibração à mão somem quando a calibração automática está ativa.

## 0.11.0
- **A robô em desenho** (vista de cima, estilo do modelo: preta, arcos laranja, quadrado metálico), virada para onde anda,
  com **anel de LED**: verde = limpando bem; amarelo = pausada/voltando; vermelho piscando = travou/defeito (fica onde parou).
  Na vista de cima ela aparece no tamanho real.
- **"Ver a rota"** no painel do robô: o caminho da limpeza (ao vivo enquanto limpa) na vista de cima e no 3D.
- **Ajustar o 3D** no editor do robô: mover e esticar os contornos dos cômodos até encaixarem nas paredes da imagem; corrige
  tudo o que é desenhado no 3D (robô ao vivo, área, cômodos). A câmera guardada não batia 100% com a imagem (o erro crescia
  para baixo da foto).

## 0.10.0
- **Robô ao vivo na planta**: com o Co-Vacuum 0.2.0 e o mapa conectado, um marcador verde mostra onde o robô está enquanto
  limpa, andando suave no 3D e na vista de cima (converte a posição do robô para o chão pela calibração). Some quando ele
  está na base (aí vale o ícone da base). Só o marcador se move a cada atualização; a planta não é redesenhada.

## 0.9.9
- Editor do robô: o botão "Mandar" virou **"Limpar aqui"** e os textos explicam que o robô limpa um quadrado de ~1,5 m em
  volta do ponto (não vai e para); na calibração à mão, o ponto é o centro desse quadrado.

## 0.9.8
- **Calibração automática pelo mapa do robô**: no editor (Robô › "Importar do mapa do robô") escolhe-se um arquivo gerado a
  partir do mapa que o próprio robô manda: ele traz a calibração (encaixe das paredes do robô nas do Sweet Home, com pontos
  já no chão, em cm) e o número de cada cômodo no robô. Substitui os pontos marcados à mão (dá para voltar a eles).
  Na tela da casa, limpar cômodo e limpar área passam a usar essa calibração (`robo.calib_chao`).

## 0.9.7
- Editor do robô: as caixas de escolha cabem no quadro (a da foto vista de cima passava da borda e cobria o texto).

## 0.9.6
- **Gerador da foto vista de cima** dentro do Co-House: ao salvar a importação do Sweet Home (etapa 1), o editor monta a casa
  a partir do .sh3d (pisos, topo das paredes, cada móvel com o modelo e as cores/texturas escolhidas no projeto) e tira a
  foto reta de cima, nas medidas do projeto e girada como o render; envia como imagem da casa, já como "Vista de cima (robô)".
  Na etapa 1 há "Gerar de novo". Roda no navegador, sem internet (three.js 0.160, licença MIT, em www/vendor).

## 0.9.5
- A base do robô se ajusta **no editor** (Robô › "Ajustar a base na vista de cima"): a planta vira a foto de cima e um ponto
  se arrasta o desenho do robô até a base; salva com o resto. Na tela da casa a base aparece com o desenho do robô (não arrasta mais).
- O ícone da vista 3D ficou independente da base de cima (no 3D, a parede e a inclinação mudam onde a base "aparece").

## 0.9.4
- **Base do robô no lugar certo**: com o painel do robô aberto, arraste o 🤖 (contorno amarelo) na planta de cima até onde a
  base está; fica salvo no chão (cm do Sweet Home) e o ícone da vista 3D vai para o mesmo ponto.

## 0.9.3
- Etapa Imagens: tipo novo **Vista de cima (robô)**, com caixa própria. Imagem com "vista de cima" no nome já entra assim
  (e uma que tinha sido salva como luz, sem entidade, é corrigida sozinha). O robô usa essa imagem automaticamente; no editor
  do robô dá para trocar.

## 0.9.2
- **Foto vista de cima para o robô**: no editor (Robô › Foto vista de cima), escolha uma imagem da casa feita de cima, reta, com
  as medidas do Sweet Home; ao tocar no robô, a planta vira essa foto, com os cômodos invisíveis por cima (brilho e nome só ao
  passar ou quando escolhidos). Retângulo, linhas e cômodos funcionam por cima da foto. Sem foto, fica a planta desenhada.

## 0.9.1
- **Planta 2D do robô**: ao abrir o robô, a planta vira uma vista de cima desenhada a partir do Sweet Home (pisos coloridos
  por cômodo, paredes, portas e **móveis no lugar**; o que é suspenso aparece tracejado, porque o robô passa por baixo),
  virada igual ao render. Fechou, volta para o 3D. Precisa importar o projeto do Sweet Home de novo (etapa 1) para trazer
  os móveis.
- **Duas ferramentas de área**: ▭ Retângulo (arrastar) e ✎ Linhas (tocar nos cantos, um por um; com "Cantos retos" as linhas
  encaixam em 90°; tocar no primeiro ponto fecha). Um L ou um U é dividido sozinho em retângulos (até 5), que é o que o
  robô aceita. Áreas guardadas na 2D ficam em centímetros do chão.
- **Limpar um cômodo tocando no piso**: com o projeto do Sweet Home, cada cômodo vira uma área com o formato do piso (na
  perspectiva do render); passar o mouse dá um brilho, tocar escolhe (dá para juntar vários) e o piso fica pulsando
  enquanto o robô limpa. No editor, cada cômodo recebe o número que o app do robô usa (room6 = 6): o robô limpa pelo mapa
  dele; sem número, limpa pelo desenho do piso.
- **Calibração pelo chão**: com o Sweet Home, a conversão planta → robô é feita no piso de verdade (cm), sem o erro da
  perspectiva longe da base.
- Editor: marcadores da calibração arrastáveis, planta só com o robô e os pisos ao configurar, tamanho do ícone do robô.
- Corrigido: em alguns carregamentos o toque podia ser ligado duas vezes (o painel do robô abria e fechava sozinho).

## 0.9.0
- **Robô aspirador na planta** (opcional; funciona com qualquer `vacuum.*`, e com tudo quando o robô está na integração
  **Co-Vacuum**):
  - ícone no lugar da base (arraste no editor; mudou a base de lugar, é só arrastar de novo), com situação e bateria,
    pulsando enquanto limpa;
  - tocar abre um painel com **Iniciar, Pausar, Voltar à base e Localizar** (o "voltar" pode ser um interruptor ou botão
    separado, para robôs que funcionam assim);
  - **Limpar uma área**: desenhe o retângulo na planta e o robô vai lá; dá para **guardar a área com nome** ("Mesa de
    jantar") e mandar depois com um toque; a área fica marcada na planta enquanto ele limpa;
  - **calibração** no editor (+ Robô): mande o robô a 2 ou 3 pontos e toque na planta onde ele parou; dá para testar
    tocando num lugar e vendo se ele vai até lá.

## 0.8.3
- Etapa **Imagens** mais clara: lista agrupada (planta apagada, uma caixa por luz com as imagens dela e as cores, e as
  não usadas), títulos das colunas, passo a passo curto, nome da luz sempre com cara de campo e miniatura que abre a
  imagem grande.

## 0.8.2
- Indicador com ícone **Do Home Assistant** ou **Colorido (emoji)**: paleta com 30 emojis prontos (⚡ 🔥 🚶 🚪 💧 🌡️ 🔔 🚨…)
  ou qualquer outro colado; aumenta sem perder a nitidez e também pulsa.
- Saudação com **caixa de texto em linhas**: cada linha escrita é uma linha na planta, com prévia enquanto digita e botões
  para inserir emoji do horário, Bom dia/tarde/noite, hora, data e dia da semana (a linha da hora sai grande; a da data,
  pequena; as outras, como título). A saudação de antes vira o mesmo texto em linhas, sem mudar nada na planta.

## 0.8.1
- **Desfazer / Refazer** na etapa Planta: botões na barra e Ctrl+Z / Ctrl+Y (dentro de um campo de texto vale o do campo).
- Tecla **Delete** apaga o que está selecionado (botão, medidor, saudação ou quadro de luzes); Ctrl+Z traz de volta.
- **Versões salvas** (Mais opções): as 20 configurações anteriores com data, hora e quantidade de botões, e "Voltar para
  esta" (a atual também fica guardada).
- O medidor virou **indicador** (+ Novo indicador), com ícone escolhível e dois tipos:
  - **Consumo (W)**: como antes (⚡ + potência, some abaixo do mínimo);
  - **Sensor / estado** (presença, movimento, porta…): aparece quando ligado/detectado, sempre, ou com um estado
    escolhido; ao lado do ícone mostra nada, o estado dele, a mensagem de outra entidade ou um texto fixo; pode pulsar.
- O indicador **gira** (bolinha verde em cima, encosta a cada 45°, ou o ângulo em graus).
- **Saudação editável**: texto próprio ({saudacao} = Bom dia / Boa tarde / Boa noite), escolher texto, hora e data, com
  fundo ou só o texto. **Luzes acesas**: mostrar o contador e/ou o botão, e o texto do botão.
- Aumentar/diminuir a saudação, o quadro de luzes e o medidor redesenha o texto no tamanho novo (fica nítido).
- "Esta lâmpada inteligente recebe energia de um interruptor" só aparece quando a entidade é uma lâmpada (`light`), com a
  explicação do que acontece; botão sem entidade explica no quadro que não vai para a planta.

## 0.8.0
- Assistente em **3 etapas**: Sweet Home 3D (opcional), Imagens e **Planta**, uma tela só para tudo:
  - os botões já vêm criados, um por luz das imagens, no lugar da lâmpada no Sweet Home ou, sem ele, na parte que clareia
    na imagem acesa;
  - clicar num botão abre o quadro ao lado (maior, e a borda arrasta para alargar): imagens que acendem (toque nas
    miniaturas), entidade, "Muda de cor por um seletor", "Tem interruptor que alimenta esta lâmpada" (ao desligar: o
    interruptor ou só a lâmpada), formato **Ícone · Círculo · Retângulo**, aparência e ícone;
  - **+ Novo botão** (com ou sem imagem), **Excluir botão** (volta por "Mais opções") e **Voltar ao padrão**.
- **Medidor de consumo**: ⚡ com a potência de um sensor (W) em cima da planta, livre para arrastar e aumentar/diminuir;
  some abaixo do mínimo escolhido; "Só ícone e valor" (padrão) ou "Com fundo". Tocar abre o sensor.
- Saudação e quadro "luzes acesas / Desligar todas": além de arrastar, o canto amarelo aumenta e diminui.
- A configuração existente abre direto na etapa nova, sem perder nada.

## 0.7.1
- Botão que voltava de círculo/retângulo para **ponto** continuava como retângulo na planta: agora o formato escolhido sempre
  substitui o anterior.
- Quadro do botão: **formato** primeiro; **ponto** = ícone (sempre, ao passar o mouse ou invisível) com o seletor de ícone logo
  abaixo; **círculo/retângulo** = área sem ícone (invisível ou contorno ao passar o mouse).
- "Ícone ao passar o mouse" mostra o ícone de verdade quando o mouse passa.
- Quadro "luzes acesas / Desligar todas": se o sensor de contagem configurado não existir no Home Assistant, conta as luzes
  da própria planta (antes o quadro nunca aparecia).

## 0.7.0
- **Mais leve**: a planta só redesenha quando muda algo que ela usa (antes redesenhava a cada mudança de qualquer entidade da
  casa, e o toque às vezes travava). As imagens das luzes já ficam carregadas: acender é instantâneo.
- O item da barra lateral usa o **nome dado à casa** na instalação.
- Etapa 4: **saudação** e **luzes acesas / Desligar todas** com chave para mostrar e posição livre (arrastar na prévia).
- Etapa 4: ícone escolhido no **seletor de ícones do Home Assistant** (quando disponível; senão, campo com a figura ao lado).
- Etapa 1: câmeras separadas em "pontos de vista salvos" e "posição atual (não salva)".
- Etapa 2: o campo da direita aparece como **"Luz:"** (o nome que agrupa as imagens).
- "Avançar" salva sozinho e tem o nome certo ("cômodos e entidades", "botões"). Sem áreas no HA, a etapa 3 avisa.

## 0.6.2
- Primeira versão publicada.
- Item **Casa** na barra lateral, com a planta em tela cheia; engrenagem (administrador) abre o assistente.
- Assistente em 4 etapas: importar o Sweet Home 3D (opcional), enviar imagens, ligar cômodos e entidades, posicionar os
  botões e salvar.
- Pontos de toque livres: ícone, invisível ou ao passar o mouse; ponto, círculo ou retângulo.
- Luz por imagem, luz com cores por seletor, Led RGB pintado na cor com relé de energia opcional, ar-condicionado com modo
  e temperatura.
- Card `custom:co-house-card` para usar a planta em qualquer painel.
