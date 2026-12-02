"""Co-House — planta da casa no Home Assistant.

A integração guarda a configuração de cada casa (imagens, luzes, ícones) em /config/co_dados/co_house/<casa>/ e entrega o
card `custom:co-house-card` (carregado sozinho em todas as telas, sem adicionar recurso). O card pede a configuração pelo
websocket: no painel basta `type: custom:co-house-card` e `casa: <casa>`.

Também põe o item "Co-House" na barra lateral (sem criar painel à mão): mostra a planta e, para o administrador, o
assistente que monta a casa (importar o Sweet Home 3D, imagens, luzes)."""
from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.components.frontend import add_extra_js_url
from aiohttp import web
from homeassistant.components.http import HomeAssistantView, StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback

from .casa import MAX_IMAGEM, Casa, Falha, Imagens, casas
from .const import CONF_CASA, CONF_NOME, DOMAIN, PAINEL_ICONE, PAINEL_URL, URL_ARQUIVOS, URL_STATIC, VERSAO

_LOG = logging.getLogger(__name__)
PASTA_WWW = Path(__file__).parent / "www"


def _base(hass: HomeAssistant) -> Path:
    return Path(hass.config.path("co_dados", "co_house"))


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    base = _base(hass)
    await hass.async_add_executor_job(lambda: base.mkdir(parents=True, exist_ok=True))
    hass.data[DOMAIN] = {"base": base, "entry": entry}

    if not hass.data.get(f"{DOMAIN}_registrado"):
        await hass.http.async_register_static_paths([
            StaticPathConfig(URL_STATIC, str(PASTA_WWW), False),
            StaticPathConfig(URL_ARQUIVOS, str(base), False),
        ])
        add_extra_js_url(hass, f"{URL_STATIC}/co-house-card.js?v={VERSAO}")
        websocket_api.async_register_command(hass, ws_casas)
        websocket_api.async_register_command(hass, ws_ler)
        websocket_api.async_register_command(hass, ws_salvar)
        websocket_api.async_register_command(hass, ws_assinar)
        websocket_api.async_register_command(hass, ws_imagens)
        websocket_api.async_register_command(hass, ws_imagem_apagar)
        websocket_api.async_register_command(hass, ws_historico)
        websocket_api.async_register_command(hass, ws_restaurar)
        hass.http.register_view(VistaImagem())
        hass.data[f"{DOMAIN}_registrado"] = True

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


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    from homeassistant.components.frontend import async_remove_panel
    async_remove_panel(hass, PAINEL_URL)
    hass.data.pop(DOMAIN, None)
    return True


def _ativa(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> Path | None:
    ativa = hass.data.get(DOMAIN)
    if not ativa:
        conn.send_error(msg["id"], "nao_carregado", "O Co-House não está carregado.")
        return None
    return ativa["base"]


@websocket_api.websocket_command({vol.Required("type"): "co_house/casas"})
@websocket_api.async_response
async def ws_casas(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    entry = hass.data[DOMAIN]["entry"]
    conn.send_result(msg["id"], {"casas": await hass.async_add_executor_job(casas, base), "padrao": entry.data.get(CONF_CASA),
                                 "nome": entry.data.get(CONF_NOME), "versao": VERSAO})


@websocket_api.websocket_command({vol.Required("type"): "co_house/config", vol.Optional("casa"): str})
@websocket_api.async_response
async def ws_ler(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    casa = msg.get("casa") or hass.data[DOMAIN]["entry"].data.get(CONF_CASA)
    try:
        conn.send_result(msg["id"], {"casa": casa, "config": await hass.async_add_executor_job(Casa(base, casa).ler)})
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "co_house/salvar", vol.Required("casa"): str, vol.Required("config"): dict})
@websocket_api.async_response
async def ws_salvar(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    try:
        salvo = await hass.async_add_executor_job(Casa(base, msg["casa"]).salvar, msg["config"])
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    # avisa os cards abertos para recarregar a planta
    hass.bus.async_fire(f"{DOMAIN}_atualizada", {"casa": msg["casa"]})
    conn.send_result(msg["id"], {"ok": True, "config": salvo})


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
@websocket_api.websocket_command({vol.Required("type"): "co_house/restaurar", vol.Required("casa"): str, vol.Required("arquivo"): str})
@websocket_api.async_response
async def ws_restaurar(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    try:
        salvo = await hass.async_add_executor_job(Casa(base, msg["casa"]).restaurar, msg["arquivo"])
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    hass.bus.async_fire(f"{DOMAIN}_atualizada", {"casa": msg["casa"]})
    conn.send_result(msg["id"], {"ok": True, "config": salvo})


@websocket_api.websocket_command({vol.Required("type"): "co_house/assinar"})
@callback
def ws_assinar(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Avisa o card quando a planta é salva (qualquer usuário; o subscribe_events do HA é só para administrador)."""

    @callback
    def _encaminhar(ev: Event) -> None:
        conn.send_message(websocket_api.event_message(msg["id"], {"casa": ev.data.get("casa")}))

    conn.subscriptions[msg["id"]] = hass.bus.async_listen(f"{DOMAIN}_atualizada", _encaminhar)
    conn.send_result(msg["id"])


class VistaImagem(HomeAssistantView):
    """Recebe uma imagem do assistente: POST /api/co_house/imagem?casa=<casa>&nome=<arquivo> (corpo = a imagem). Só administrador."""

    url = "/api/co_house/imagem"
    name = "api:co_house:imagem"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        user = request.get("hass_user")
        if not user or not user.is_admin:
            return self.json({"ok": False, "mensagem": "Só o administrador pode enviar imagens."}, status_code=403)
        ativa = hass.data.get(DOMAIN)
        if not ativa:
            return self.json({"ok": False, "mensagem": "O Co-House não está carregado."}, status_code=503)
        dados = bytearray()
        async for parte in request.content.iter_chunked(1 << 16):  # lido aos pedaços: imagem grande passa do limite padrão
            dados.extend(parte)
            if len(dados) > MAX_IMAGEM:
                return self.json({"ok": False, "mensagem": "Imagem grande demais (máximo 40 MB)."}, status_code=413)
        try:
            imgs = Imagens(Casa(ativa["base"], request.query.get("casa", "")))
            info = await hass.async_add_executor_job(imgs.gravar, request.query.get("nome", ""), bytes(dados))
        except Falha as e:
            return self.json({"ok": False, "mensagem": str(e)}, status_code=400)
        return self.json({"ok": True, **info})


@websocket_api.websocket_command({vol.Required("type"): "co_house/imagens", vol.Required("casa"): str})
@websocket_api.async_response
async def ws_imagens(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    try:
        lista = await hass.async_add_executor_job(Imagens(Casa(base, msg["casa"])).listar)
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    conn.send_result(msg["id"], {"url": f"{URL_ARQUIVOS}/{msg['casa']}/imagens/", "imagens": lista})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "co_house/imagem_apagar", vol.Required("casa"): str, vol.Required("arquivo"): str})
@websocket_api.async_response
async def ws_imagem_apagar(hass: HomeAssistant, conn: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    base = _ativa(hass, conn, msg)
    if base is None:
        return
    try:
        await hass.async_add_executor_job(Imagens(Casa(base, msg["casa"])).apagar, msg["arquivo"])
    except Falha as e:
        conn.send_error(msg["id"], "falha", str(e))
        return
    conn.send_result(msg["id"], {"ok": True})

