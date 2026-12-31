"""Co-House — planta da casa no Home Assistant.

A integração guarda a configuração de cada casa (imagens, luzes, ícones) em /config/co_dados/co_house/<casa>/ e entrega o
card `custom:co-house-card` (carregado sozinho em todas as telas, sem adicionar recurso). O card pede a configuração pelo
websocket: no painel basta `type: custom:co-house-card` e `casa: <casa>`.

Também põe o item "Co-House" na barra lateral (sem criar painel à mão): mostra a planta e, para o administrador, o
assistente que monta a casa (importar o Sweet Home 3D, imagens, luzes).

Gravação (0.17, protocolo 2): o editor trabalha num rascunho (imagens em rascunhos/<sessão>/) e Salvar publica tudo de uma
vez, conferindo a revisão que ele leu. Editor ou card antigo (em cache, sem o protocolo) é recusado: a página pede para
recarregar. Detalhes em casa.py."""
from __future__ import annotations

from dataclasses import dataclass, field
import logging
from pathlib import Path
from typing import Any
from urllib.parse import quote

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.components.frontend import add_extra_js_url, remove_extra_js_url
from aiohttp import web
from homeassistant.components.http import HomeAssistantView, StaticPathConfig
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.exceptions import ConfigEntryNotReady
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.http import KEY_HASS
from homeassistant.helpers.typing import ConfigType

from .casa import MAX_IMAGEM, PROTOCOLO, Casa, Conflito, Danificado, Falha, Imagens, arquivo_publico, casas, pillow_disponivel, recuperar_todas
from .const import CONF_CASA, CONF_NOME, DOMAIN, PAINEL_ICONE, PAINEL_URL, URL_ARQUIVOS, URL_STATIC, VERSAO

_LOG = logging.getLogger(__name__)
PASTA_WWW = Path(__file__).parent / "www"
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)  # só pela tela (nada no configuration.yaml)
SCRIPTS = (f"{URL_STATIC}/co-house-card.js?v={VERSAO}",)  # o card
MSG_DESATUALIZADO = "O Co-House foi atualizado. Recarregue a página (Ctrl+F5) e tente de novo."


@dataclass
class DadosCoHouse:
    """O que a integração usa enquanto a entrada está carregada (Quality Scale: runtime-data)."""

    base: Path
    miniaturas: set[str] = field(default_factory=set)  # casas com miniaturas sendo geradas agora


type CoHouseConfigEntry = ConfigEntry[DadosCoHouse]


def _entrada(hass: HomeAssistant) -> CoHouseConfigEntry | None:
    """A entrada carregada do Co-House (só existe uma: single_config_entry), ou None se não está carregada."""
    for e in hass.config_entries.async_entries(DOMAIN):
        if e.state in (ConfigEntryState.LOADED, ConfigEntryState.SETUP_IN_PROGRESS) and isinstance(getattr(e, "runtime_data", None), DadosCoHouse):
            return e
    return None


def _base(hass: HomeAssistant) -> Path:
    return Path(hass.config.path("co_dados", "co_house"))


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Caminhos, envio de imagem e comandos do websocket: uma vez por execução do HA (não dá para tirar nem repetir). Sem a
    entrada carregada, os comandos respondem "não carregado"."""
    await hass.http.async_register_static_paths([StaticPathConfig(URL_STATIC, str(PASTA_WWW), False)])
    for cmd in (ws_casas, ws_ler, ws_salvar, ws_assinar, ws_imagens, ws_imagem_apagar, ws_historico, ws_restaurar, ws_nomear,
                ws_rascunho_descartar, ws_robo):
        websocket_api.async_register_command(hass, cmd)
    hass.http.register_view(VistaImagem())
    hass.http.register_view(VistaArquivo())
    return True


async def async_setup_entry(hass: HomeAssistant, entry: CoHouseConfigEntry) -> bool:
    base = _base(hass)
    try:
        await hass.async_add_executor_job(lambda: base.mkdir(parents=True, exist_ok=True))
    except OSError as e:  # disco cheio ou fora do ar: o HA tenta de novo sozinho
        raise ConfigEntryNotReady(f"Co-House: não deu para usar a pasta {base}: {e}") from e
    # publicação que ficou pela metade (HA caiu durante um Salvar): termina antes de qualquer leitura
    try:
        feitas = await hass.async_add_executor_job(recuperar_todas, base)
        if feitas:
            _LOG.warning("Co-House: terminei uma gravação que tinha ficado pela metade (%s)", ", ".join(feitas))
    except Exception:  # noqa: BLE001 - não impede o card de funcionar
        _LOG.exception("Co-House: não deu para conferir gravações pela metade")
    entry.runtime_data = DadosCoHouse(base=base)

    # o card entra em todas as telas (sem adicionar recurso) enquanto a entrada está carregada
    for url in SCRIPTS:
        add_extra_js_url(hass, url)

    # item da barra lateral: a planta da casa (e o assistente para montá-la). Se falhar, o card segue funcionando.
    try:
        from homeassistant.components import panel_custom
        await panel_custom.async_register_panel(
            hass, frontend_url_path=PAINEL_URL, webcomponent_name="co-house-panel",
            module_url=f"{URL_STATIC}/co-house-panel.js?v={VERSAO}", sidebar_title=entry.data.get(CONF_NOME) or "Casa", sidebar_icon=PAINEL_ICONE,
            require_admin=False, embed_iframe=False)
    except Exception:  # noqa: BLE001 - a barra lateral é acessório
        _LOG.exception("Co-House: não deu para pôr o item na barra lateral")
    return True


async def async_unload_entry(hass: HomeAssistant, entry: CoHouseConfigEntry) -> bool:
    from homeassistant.components.frontend import async_remove_panel
    async_remove_panel(hass, PAINEL_URL)
    for url in SCRIPTS:
        remove_extra_js_url(hass, url)
    return True


def _ativa(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> Path | None:
    entrada = _entrada(hass)
    if entrada is None:
        conn.send_error(msg["id"], "nao_carregado", "O Co-House não está carregado.")
        return None
    return entrada.runtime_data.base


def _protocolo_ok(conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> bool:
    """Quem grava tem de ser o editor/card desta versão (o antigo, em cache, passaria por cima da proteção)."""
    if msg.get("protocolo") != PROTOCOLO:
        conn.send_error(msg["id"], "desatualizado", MSG_DESATUALIZADO)
        return False
    return True


def _avisar(hass: HomeAssistant, casa: str, revisao: str) -> None:
    """Avisa os cards e editores abertos (recarregam a planta; o editor com mudanças mostra um aviso)."""
    hass.bus.async_fire(f"{DOMAIN}_atualizada", {"casa": casa, "revisao": revisao})


@websocket_api.websocket_command({vol.Required("type"): "co_house/casas"})
@websocket_api.async_response
async def ws_casas(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    entry = _entrada(hass)
    if entry is None:
        conn.send_error(msg["id"], "nao_carregado", "O Co-House não está carregado.")
        return
    conn.send_result(msg["id"], {"casas": await hass.async_add_executor_job(casas, base), "padrao": entry.data.get(CONF_CASA),
                                 "nome": entry.data.get(CONF_NOME), "versao": VERSAO, "protocolo": PROTOCOLO})


@websocket_api.websocket_command({vol.Required("type"): "co_house/config", vol.Optional("casa"): str})
@websocket_api.async_response
async def ws_ler(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    entrada = _entrada(hass)
    casa = msg.get("casa") or (entrada.data.get(CONF_CASA) if entrada else None) or ""
    try:
        config, revisao = await hass.async_add_executor_job(Casa(base, casa).ler_com_revisao)
    except Danificado as e:
        conn.send_error(msg["id"], "danificado", str(e))
        return
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    conn.send_result(msg["id"], {"casa": casa, "config": config, "revisao": revisao, "protocolo": PROTOCOLO})


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): "co_house/salvar", vol.Required("casa"): str, vol.Required("config"): dict,
    vol.Optional("revisao"): str, vol.Optional("forcar", default=False): bool, vol.Optional("sessao"): str,
    vol.Optional("apagar", default=[]): [str], vol.Optional("protocolo"): int, vol.Optional("guardar_como"): str,
})
@websocket_api.async_response
async def ws_salvar(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None or not _protocolo_ok(conn, msg):
        return
    if "revisao" not in msg:
        conn.send_error(msg["id"], "desatualizado", MSG_DESATUALIZADO)
        return
    try:
        salvo, revisao = await hass.async_add_executor_job(
            lambda: Casa(base, msg["casa"]).publicar(msg["config"], msg["revisao"], msg["forcar"], msg.get("sessao"), msg["apagar"],
                                                  msg.get("guardar_como")))
    except Conflito as e:
        conn.send_error(msg["id"], "conflito", str(e))
        return
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    _avisar(hass, msg["casa"], revisao)
    conn.send_result(msg["id"], {"ok": True, "config": salvo, "revisao": revisao})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "co_house/robo", vol.Required("casa"): str,
                                  vol.Required("mudanca"): dict, vol.Optional("protocolo"): int})
@websocket_api.async_response
async def ws_robo(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Card: guarda/apaga área com nome ou move a base do robô. Muda só esses campos (lê e grava dentro da trava)."""
    base = _ativa(hass, conn, msg)
    if base is None or not _protocolo_ok(conn, msg):
        return
    try:
        salvo, revisao = await hass.async_add_executor_job(Casa(base, msg["casa"]).mudar_robo, msg["mudanca"])
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    _avisar(hass, msg["casa"], revisao)
    conn.send_result(msg["id"], {"ok": True, "config": salvo, "revisao": revisao})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "co_house/historico", vol.Required("casa"): str})
@websocket_api.async_response
async def ws_historico(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    try:
        conn.send_result(msg["id"], {"versoes": await hass.async_add_executor_job(Casa(base, msg["casa"]).historico)})
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "co_house/nomear", vol.Required("casa"): str,
                                  vol.Required("arquivo"): str, vol.Required("nome"): str, vol.Optional("protocolo"): int})
@websocket_api.async_response
async def ws_nomear(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Versões: dá nome a uma planta guardada (não some com o tempo). Nome vazio tira o nome."""
    base = _ativa(hass, conn, msg)
    if base is None or not _protocolo_ok(conn, msg):
        return
    try:
        await hass.async_add_executor_job(Casa(base, msg["casa"]).nomear, msg["arquivo"], msg["nome"])
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    conn.send_result(msg["id"], {"ok": True})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "co_house/restaurar", vol.Required("casa"): str, vol.Required("arquivo"): str,
                                  vol.Optional("revisao"): str, vol.Optional("forcar", default=False): bool,
                                  vol.Optional("protocolo"): int})
@websocket_api.async_response
async def ws_restaurar(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None or not _protocolo_ok(conn, msg):
        return
    if "revisao" not in msg:
        conn.send_error(msg["id"], "desatualizado", MSG_DESATUALIZADO)
        return
    try:
        r = await hass.async_add_executor_job(
            lambda: Casa(base, msg["casa"]).restaurar(msg["arquivo"], msg["revisao"], msg["forcar"], conferir=True))
    except Conflito as e:
        conn.send_error(msg["id"], "conflito", str(e))
        return
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    _avisar(hass, msg["casa"], r["revisao"])
    conn.send_result(msg["id"], {"ok": True, **r})


@websocket_api.websocket_command({vol.Required("type"): "co_house/assinar"})
@callback
def ws_assinar(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Avisa o card quando a planta é salva (qualquer usuário; o subscribe_events do HA é só para administrador)."""

    @callback
    def _encaminhar(ev: Event) -> None:
        conn.send_message(websocket_api.event_message(msg["id"], {"casa": ev.data.get("casa"), "revisao": ev.data.get("revisao")}))

    conn.subscriptions[msg["id"]] = hass.bus.async_listen(f"{DOMAIN}_atualizada", _encaminhar)
    conn.send_result(msg["id"])


class VistaImagem(HomeAssistantView):
    """Recebe uma imagem do editor: POST /api/co_house/imagem?casa=<casa>&sessao=<sessão>&nome=<arquivo> (corpo = a imagem).
    Vai para o rascunho da sessão; a planta publicada só muda ao Salvar. Só administrador."""

    url = "/api/co_house/imagem"
    name = "api:co_house:imagem"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app[KEY_HASS]
        user = request.get("hass_user")
        if not user or not user.is_admin:
            return self.json({"ok": False, "mensagem": "Só o administrador pode enviar imagens."}, status_code=403)
        entrada = _entrada(hass)
        if entrada is None:
            return self.json({"ok": False, "mensagem": "O Co-House não está carregado."}, status_code=503)
        sessao = request.query.get("sessao", "")
        if not sessao:  # editor antigo gravava direto na planta publicada
            return self.json({"ok": False, "mensagem": MSG_DESATUALIZADO}, status_code=409)
        dados = bytearray()
        async for parte in request.content.iter_chunked(1 << 16):  # lido aos pedaços: imagem grande passa do limite padrão
            dados.extend(parte)
            if len(dados) > MAX_IMAGEM:
                return self.json({"ok": False, "mensagem": "Imagem grande demais (máximo 40 MB)."}, status_code=413)
        try:
            casa = Casa(entrada.runtime_data.base, request.query.get("casa", ""))
            info = await hass.async_add_executor_job(Imagens(casa).gravar, request.query.get("nome", ""), bytes(dados), sessao)
        except Falha as e:
            return self.json({"ok": False, "mensagem": str(e)}, status_code=400)
        return self.json({"ok": True, **info})


class VistaArquivo(HomeAssistantView):
    """Entrega só as fotos da casa (imagens, miniaturas e rascunhos). Sem login, porque a foto da página não manda o login;
    a planta (config.json), o histórico e o cofre não saem por aqui: só pelo websocket, que exige login."""

    url = URL_ARQUIVOS + "/{casa}/{resto:.*}"
    name = "co_house:arquivos"
    requires_auth = False

    async def get(self, request: web.Request, casa: str, resto: str) -> web.StreamResponse:
        hass = request.app[KEY_HASS]
        p = await hass.async_add_executor_job(arquivo_publico, _base(hass), casa, resto)
        return web.FileResponse(p) if p else web.Response(status=404)


def _gerar_miniaturas(hass: HomeAssistant, imgs: Imagens, faltam: list[dict[str, Any]], sessao: str | None) -> None:
    """Gera as miniaturas que faltam em segundo plano (uma tarefa por casa); o editor abre sem esperar."""
    entrada = _entrada(hass)
    if entrada is None:  # descarregada no meio: não gera (antes: erro de chave fora do laço do HA)
        return
    andando: set[str] = entrada.runtime_data.miniaturas
    chave = imgs.casa.nome
    if not faltam or chave in andando:
        return
    andando.add(chave)

    async def _tarefa() -> None:
        try:
            await hass.async_add_executor_job(imgs.gerar_miniaturas, faltam, sessao)
        finally:
            andando.discard(chave)

    hass.async_create_background_task(_tarefa(), f"co_house_miniaturas_{chave}")


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "co_house/imagens", vol.Required("casa"): str, vol.Optional("sessao"): str})
@websocket_api.async_response
async def ws_imagens(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    casa, sessao = msg["casa"], msg.get("sessao")
    def _ler() -> tuple[list[dict[str, Any]], list[dict[str, Any]], bool]:
        lista = imgs.listar(sessao)
        com_pillow = pillow_disponivel()
        faltam = imgs.faltam_miniaturas(lista) if com_pillow else []
        for i in lista:
            i["tem_miniatura"] = imgs.miniatura(i).is_file()
        return lista, faltam, com_pillow

    try:
        imgs = Imagens(Casa(base, casa))
        lista, faltam, com_pillow = await hass.async_add_executor_job(_ler)
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    raiz = f"{URL_ARQUIVOS}/{casa}"
    _gerar_miniaturas(hass, imgs, faltam, sessao)
    for i in lista:
        pasta = f"rascunhos/{sessao}" if i["origem"] == "rascunho" else "imagens"
        i["url"] = f"{raiz}/{pasta}/{quote(i['arquivo'])}?v={i['impressao'][:12]}"
        i["miniatura"] = f"{raiz}/miniaturas/{i['impressao']}.webp" if i.pop("tem_miniatura") else None
    gerando = bool(faltam)
    conn.send_result(msg["id"], {"url": f"{raiz}/imagens/", "imagens": lista,
                                 "miniaturas": "indisponivel" if not com_pillow else "gerando" if gerando else "prontas"})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "co_house/imagem_apagar", vol.Required("casa"): str, vol.Required("arquivo"): str,
                                  vol.Optional("sessao"): str})
@websocket_api.async_response
async def ws_imagem_apagar(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Tira uma imagem do rascunho. As publicadas só saem ao Salvar (o editor manda a lista em co_house/salvar)."""
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    if not msg.get("sessao"):
        conn.send_error(msg["id"], "desatualizado", MSG_DESATUALIZADO)
        return
    try:
        await hass.async_add_executor_job(Imagens(Casa(base, msg["casa"])).apagar_do_rascunho, msg["sessao"], msg["arquivo"])
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    conn.send_result(msg["id"], {"ok": True})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "co_house/rascunho_descartar", vol.Required("casa"): str, vol.Required("sessao"): str})
@websocket_api.async_response
async def ws_rascunho_descartar(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Descartar: apaga as imagens do rascunho. A planta publicada não muda."""
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    try:
        await hass.async_add_executor_job(Casa(base, msg["casa"]).descartar_rascunho, msg["sessao"])
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    conn.send_result(msg["id"], {"ok": True})
