"""Guarda e lê a configuração de cada casa em /config/co_dados/co_house/<casa>/config.json.

Sem nada do Home Assistant aqui (testável fora dele). A gravação é atômica (arquivo temporário + troca) e a versão anterior
fica em historico/ (as últimas 20), para dar para voltar atrás."""
from __future__ import annotations

import json
import re
import time
import unicodedata
from pathlib import Path
from typing import Any

from .const import ARQ_CONFIG

HISTORICO = 20
# chaves que a configuração da casa pode ter (o resto é ignorado ao salvar)
CHAVES = {
    "image", "transparent_image", "lights_on_sensor", "turn_off_all", "rgb_effects", "layers", "icons",
    "scene_offset_x", "scene_offset_y", "scene_scale", "scene_origin", "shell_max_width", "aspect_ratio", "mobile_crop",
    "mobile_fit", "fit_screen", "mobile_height_offset", "show_in_portrait", "icon_size", "icon_size_desktop", "icon_size_tablet",
    "icon_size_mobile", "icon_hitbox_extra", "greeting_width", "greeting_width_mobile", "greeting_top", "greeting_top_mobile",
    "greeting_left", "greeting_left_mobile", "greeting_padding_y", "greeting_padding_x", "greeting_padding_y_mobile",
    "greeting_padding_x_mobile", "greeting_radius", "greeting_radius_mobile",
    "sh3d",  # o que veio do Sweet Home 3D: câmera escolhida, luzes, cômodos, paredes, portas (só posições, sem o arquivo)
    "imagens",  # etapa 2: qual imagem é a planta apagada e qual imagem acende cada luz
    "ligacoes",  # etapa 3: entidade de cada luz (e seletor de cor / energia) e área do HA de cada cômodo
    "botoes", "aplicado_em",  # posição/jeito de cada botão (por entidade) e quando a planta foi montada
    "mostrar_saudacao", "mostrar_luzes", "saudacao_pos", "luzes_pos",  # saudação e quadro de luzes (mostrar, onde e tamanho)
    "medidores",  # medidores de consumo: sensor, nome, mínimo, posição, tamanho, ângulo, com/sem fundo
    "saudacao_opcoes", "luzes_opcoes",  # o que a saudação e o quadro de luzes mostram (texto próprio, linhas, fundo)
}


class Falha(Exception):
    """Erro para mostrar ao usuário (mensagem em português)."""


def slug(nome: str) -> str:
    """'Apartamento 1' → 'apartamento_1' (nome da pasta)."""
    s = unicodedata.normalize("NFKD", str(nome)).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    return s or "casa"


class Casa:
    def __init__(self, base: Path, casa: str) -> None:
        if not re.fullmatch(r"[a-z0-9_]{1,60}", casa):
            raise Falha("Nome de casa inválido.")
        self.pasta = Path(base) / casa
        self.arq = self.pasta / ARQ_CONFIG

    def ler(self) -> dict[str, Any]:
        try:
            dados = json.loads(self.arq.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}
        except (OSError, ValueError) as e:
            raise Falha(f"Não deu para ler a configuração da casa: {e}") from e
        return dados if isinstance(dados, dict) else {}

    def salvar(self, config: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(config, dict):
            raise Falha("Configuração inválida.")
        limpa = {k: v for k, v in config.items() if k in CHAVES}
        for k in ("layers", "icons"):
            if k in limpa and not isinstance(limpa[k], list):
                raise Falha(f"'{k}' tem de ser uma lista.")
        texto = json.dumps(limpa, ensure_ascii=False, indent=1)
        if len(texto) > 2_000_000:
            raise Falha("Configuração grande demais.")
        self.pasta.mkdir(parents=True, exist_ok=True)
        if self.arq.exists():  # guarda a versão anterior
            hist = self.pasta / "historico"
            hist.mkdir(exist_ok=True)
            (hist / f"config-{time.strftime('%Y%m%d-%H%M%S')}.json").write_bytes(self.arq.read_bytes())
            for velho in sorted(hist.glob("config-*.json"))[:-HISTORICO]:
                velho.unlink()
        tmp = self.arq.with_suffix(".tmp")
        tmp.write_text(texto, encoding="utf-8")
        tmp.replace(self.arq)
        return limpa


    def historico(self) -> list[dict[str, Any]]:
        """Versões guardadas (mais nova primeiro), com o que dá para reconhecer cada uma."""
        hist = self.pasta / "historico"
        if not hist.is_dir():
            return []
        out = []
        for p in sorted(hist.glob("config-*.json"), reverse=True):
            info: dict[str, Any] = {"arquivo": p.name, "tamanho": p.stat().st_size}
            try:
                d = json.loads(p.read_text(encoding="utf-8"))
                info["botoes"] = len([i for i in d.get("icons") or [] if isinstance(i, dict) and not i.get("oculto")])
                info["medidores"] = len(d.get("medidores") or [])
            except (OSError, ValueError, AttributeError):
                info["ruim"] = True
            out.append(info)
        return out

    def restaurar(self, arquivo: str) -> dict[str, Any]:
        """Volta para uma versão guardada (a atual também fica guardada, como em qualquer salvar)."""
        if not re.fullmatch(r"config-\d{8}-\d{6}\.json", str(arquivo)):
            raise Falha("Versão inválida.")
        p = self.pasta / "historico" / arquivo
        try:
            dados = json.loads(p.read_text(encoding="utf-8"))
        except FileNotFoundError as e:
            raise Falha("Essa versão não existe mais.") from e
        except (OSError, ValueError) as e:
            raise Falha(f"Não deu para ler essa versão: {e}") from e
        return self.salvar(dados)


def casas(base: Path) -> list[str]:
    """Casas que já têm configuração salva."""
    b = Path(base)
    return sorted(p.name for p in b.iterdir() if (p / ARQ_CONFIG).is_file()) if b.is_dir() else []


# ---------- imagens da casa (/config/co_dados/co_house/<casa>/imagens) ----------
EXT_IMAGEM = {".png", ".jpg", ".jpeg", ".webp"}
MAX_IMAGEM = 40 * 1024 * 1024  # 40 MB por imagem


def nome_imagem(nome: str) -> str:
    """Nome seguro para o arquivo: só o nome (sem pasta), letras/números/espaço/-_.() e extensão de imagem."""
    base = Path(str(nome).replace("\\", "/")).name.strip()
    base = re.sub(r"[^\w .()\-]", "_", base, flags=re.UNICODE).strip(". ")
    if not base or Path(base).suffix.lower() not in EXT_IMAGEM:
        raise Falha("Envie imagens PNG, JPG ou WEBP.")
    return base[:150]


class Imagens:
    def __init__(self, casa: Casa) -> None:
        self.pasta = casa.pasta / "imagens"

    def listar(self) -> list[dict[str, Any]]:
        if not self.pasta.is_dir():
            return []
        out = []
        for p in sorted(self.pasta.iterdir(), key=lambda x: x.name.lower()):
            if p.is_file() and p.suffix.lower() in EXT_IMAGEM:
                st = p.stat()
                out.append({"arquivo": p.name, "tamanho": st.st_size, "mudou": int(st.st_mtime)})
        return out

    def gravar(self, nome: str, dados: bytes) -> dict[str, Any]:
        nome = nome_imagem(nome)
        if not dados:
            raise Falha("Imagem vazia.")
        if len(dados) > MAX_IMAGEM:
            raise Falha("Imagem grande demais (máximo 40 MB).")
        assinaturas = (b"\x89PNG", b"\xff\xd8\xff", b"RIFF")
        if not dados.startswith(assinaturas):
            raise Falha(f"{nome}: o arquivo não é uma imagem PNG, JPG ou WEBP.")
        self.pasta.mkdir(parents=True, exist_ok=True)
        final = self.pasta / nome
        tmp = final.with_name(final.name + ".tmp")
        tmp.write_bytes(dados)
        tmp.replace(final)
        st = final.stat()
        return {"arquivo": nome, "tamanho": st.st_size, "mudou": int(st.st_mtime)}

    def apagar(self, nome: str) -> None:
        alvo = self.pasta / nome_imagem(nome)
        if alvo.is_file():
            alvo.unlink()
