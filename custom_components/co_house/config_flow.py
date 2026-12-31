"""Instalação pela tela (Configurações › Dispositivos e serviços › Adicionar integração › Co-House).

Pergunta só o nome da casa ("Apartamento"); a pasta dela é /config/co_dados/co_house/<nome em minúsculas>."""
from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant import config_entries

from .casa import slug
from .const import CONF_CASA, CONF_NOME, DOMAIN


class FluxoCoHouse(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, entrada: dict[str, Any] | None = None) -> config_entries.ConfigFlowResult:
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        erros: dict[str, str] = {}
        if entrada is not None:
            nome = str(entrada.get(CONF_NOME) or "").strip()
            if not nome:
                erros[CONF_NOME] = "nome"
            else:
                return self.async_create_entry(title=f"Co-House · {nome}", data={CONF_NOME: nome, CONF_CASA: slug(nome)})
        return self.async_show_form(step_id="user", data_schema=vol.Schema({vol.Required(CONF_NOME, default="Casa"): str}), errors=erros)
