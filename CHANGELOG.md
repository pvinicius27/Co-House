# Changelog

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
