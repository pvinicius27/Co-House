"""Guarda e lê a configuração de cada casa em /config/co_dados/co_house/<casa>/config.json.

Sem nada do Home Assistant aqui (testável fora dele).

Pastas de cada casa (0.17, protocolo 2):
- config.json          a planta publicada (o card lê esta). Tem "arquivos": {imagem: impressão digital} do que estava publicado.
- imagens/             as imagens publicadas (o card usa estas).
- rascunhos/<sessão>/  imagens enviadas ou geradas pelo editor e ainda não salvas. Não afetam a planta publicada.
- historico/           as versões anteriores (config-AAAAMMDD-HHMMSS-mmm.json; "-f" = guardada antes de salvar por cima).
- historico/nomes.json  plantas guardadas com nome {versão: nome}: não somem com o tempo.
- cofre/<impressão>    imagens publicadas que foram trocadas ou apagadas, enquanto alguma versão guardada ainda as usa.
- miniaturas/<impressão>.webp  miniaturas do editor (os renders originais não são tocados).
- publicando.json      diário de uma publicação em andamento; se o HA cair no meio, a publicação é terminada na próxima vez.

Salvar = publicar: confere a revisão (dentro da trava), guarda no cofre o que vai ser trocado, guarda a versão anterior,
escreve o diário, troca as imagens e grava a configuração. Tudo de uma vez, ou é terminado depois pelo diário."""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import shutil
import threading
import time
import unicodedata
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from .const import ARQ_CONFIG

PROTOCOLO = 3  # 3 desde 13/12/2026 (imagens com outra entidade no mesmo botão, marca do editor); editor e card que gravam têm de mandar este número (os antigos, em cache, são recusados)
HIST_RECENTES = 3  # versões sem nome guardadas (as mais novas); as com nome ficam sempre
DIAS_RASCUNHO = 14  # rascunho de imagens esquecido some depois disso
LADO_MINIATURA = 400  # px (o maior lado)
ARQ_DIARIO = "publicando.json"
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
    "robo",  # robô aspirador (0.9.0): entidade, lugar da base, calibração planta→robô e áreas guardadas
    "portrait_warning",  # celular em pé: pedir para virar (olhinho do editor)
    "resumo",  # visual do card: "ilha" ou "livre" (sem a chave = a faixa no topo, o padrão)
    "arquivos",  # (0.17) imagens publicadas junto com esta configuração: {nome: impressão digital}; quem preenche é a integração
}
RE_HIST = re.compile(r"config-(\d{8})-(\d{6})(?:-(\d{3}))?(-f)?\.json")
RE_SESSAO = re.compile(r"[a-z0-9]{8,40}")
RE_IMPRESSAO = re.compile(r"[0-9a-f]{32}")


_LOGGER = logging.getLogger(__name__)

class Falha(Exception):
    """Erro para mostrar ao usuário (mensagem em português)."""


class Danificado(Falha):
    """config.json ilegível: o editor oferece voltar para a última versão boa (a danificada fica no histórico)."""


class Conflito(Falha):
    """A casa mudou depois que o editor leu (outra tela salvou)."""

    def __init__(self, revisao: str) -> None:
        super().__init__("A planta foi salva em outra tela depois que você começou a editar.")
        self.revisao = revisao


def slug(nome: str) -> str:
    """'Apartamento 1' → 'apartamento_1' (nome da pasta)."""
    s = unicodedata.normalize("NFKD", str(nome)).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    return s or "casa"


# ---------- utilidades de arquivo ----------
_travas: dict[str, threading.RLock] = {}
_travas_guarda = threading.Lock()
_impressoes: dict[tuple[str, int, int], str] = {}


def _trava(pasta: Path) -> threading.RLock:
    with _travas_guarda:
        return _travas.setdefault(str(pasta), threading.RLock())


def impressao(p: Path) -> str:
    """Impressão digital do conteúdo (sha256, 32 letras). Guardada em memória por tamanho e data do arquivo."""
    st = p.stat()
    chave = (str(p), st.st_size, st.st_mtime_ns)
    h = _impressoes.get(chave)
    if h is None:
        d = hashlib.sha256()
        with p.open("rb") as f:
            for bloco in iter(lambda: f.read(1 << 20), b""):
                d.update(bloco)
        h = d.hexdigest()[:32]
        if len(_impressoes) > 5000:
            _impressoes.clear()
        _impressoes[chave] = h
    return h


def _gravar_atomico(destino: Path, dados: bytes) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_name(destino.name + ".tmp")
    with tmp.open("wb") as f:
        f.write(dados)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, destino)


def _copiar_atomico(origem: Path, destino: Path) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_name(destino.name + ".tmp")
    shutil.copyfile(origem, tmp)
    os.replace(tmp, destino)


# ---------- imagens ----------
EXT_IMAGEM = {".png", ".jpg", ".jpeg", ".webp"}
MAX_IMAGEM = 40 * 1024 * 1024  # 40 MB por imagem


def nome_imagem(nome: str) -> str:
    """Nome seguro para o arquivo: só o nome (sem pasta), letras/números/espaço/-_.() e extensão de imagem."""
    base = Path(str(nome).replace("\\", "/")).name.strip()
    base = re.sub(r"[^\w .()\-]", "_", base, flags=re.UNICODE).strip(". ")
    if not base or Path(base).suffix.lower() not in EXT_IMAGEM:
        raise Falha("Envie imagens PNG, JPG ou WEBP.")
    return base[:150]


def _eh_imagem(p: Path) -> bool:
    return p.is_file() and p.suffix.lower() in EXT_IMAGEM


class Casa:
    def __init__(self, base: Path, casa: str) -> None:
        if not re.fullmatch(r"[a-z0-9_]{1,60}", casa):
            raise Falha("Nome de casa inválido.")
        self.nome = casa
        self.pasta = Path(base) / casa
        self.arq = self.pasta / ARQ_CONFIG
        self.imagens = self.pasta / "imagens"
        self.historico_dir = self.pasta / "historico"
        self.cofre = self.pasta / "cofre"
        self.miniaturas = self.pasta / "miniaturas"
        self.rascunhos = self.pasta / "rascunhos"
        self.diario = self.pasta / ARQ_DIARIO

    # ---------- leitura ----------
    def ler(self) -> dict[str, Any]:
        return self.ler_com_revisao()[0]

    def ler_com_revisao(self) -> tuple[dict[str, Any], str]:
        with _trava(self.pasta):
            self.recuperar()
            try:
                bruto = self.arq.read_bytes()
            except FileNotFoundError:
                return {}, ""
            except OSError as e:
                _LOGGER.warning("Co-House: não deu para ler %s: %s", self.arq, e)
                raise Falha("Não deu para ler a configuração da casa (o disco do Home Assistant não respondeu). Tente de novo.") from e
            try:
                dados = json.loads(bruto.decode("utf-8"))
            except ValueError as e:
                _LOGGER.warning("Co-House: %s está danificado: %s", self.arq, e)
                raise Danificado("O arquivo da planta está danificado.") from e
            if not isinstance(dados, dict):
                raise Danificado("O arquivo da planta está danificado.")
            return dados, self._revisao_de(bruto)

    @staticmethod
    def _revisao_de(bruto: bytes | None) -> str:
        return hashlib.sha256(bruto).hexdigest()[:16] if bruto is not None else ""

    def revisao(self) -> str:
        """Identifica a configuração publicada ("" = casa ainda sem configuração)."""
        try:
            return self._revisao_de(self.arq.read_bytes())
        except FileNotFoundError:
            return ""

    # ---------- gravação ----------
    def salvar(self, config: dict[str, Any]) -> dict[str, Any]:
        """Grava sem conferir a revisão e sem mexer em imagens (uso interno e testes)."""
        with _trava(self.pasta):
            self.recuperar()
            return self._publicar(config, {}, set(), forcado=False, mover=False)

    def publicar(self, config: dict[str, Any], revisao: str | None, forcar: bool = False, sessao: str | None = None,
                 apagar: list[str] | None = None, guardar_como: str | None = None) -> tuple[dict[str, Any], str]:
        """Salvar do editor: confere a revisão, publica as imagens do rascunho e grava a configuração.
        revisao = a que o editor leu ("" = leu a casa vazia). forcar = o usuário confirmou salvar por cima.
        guardar_como = nome para a planta de antes (o "começar do zero"): fica guardada sem prazo."""
        with _trava(self.pasta):
            self.recuperar()
            self._conferir(revisao, forcar)
            novos: dict[str, Path] = {}
            sdir = self.pasta_rascunho(sessao) if sessao else None
            if sdir and sdir.is_dir():
                novos = {p.name: p for p in sdir.iterdir() if _eh_imagem(p)}
            apaga = {nome_imagem(n) for n in (apagar or [])} - set(novos)
            salvo = self._publicar(config, novos, apaga, forcado=forcar, mover=True, sessao_dir=sdir, guardar_como=guardar_como)
            self.podar()
            return salvo, self.revisao()

    ROBO_CARD = {"areas", "base_chao", "x", "y"}  # o que o card pode mudar no robô sem o editor

    def mudar_robo(self, mudanca: dict[str, Any]) -> tuple[dict[str, Any], str]:
        """O card guarda uma área com nome ou a posição da base: muda só esses campos do robô, lendo e gravando dentro da
        trava (não apaga o que outra tela salvou)."""
        if not isinstance(mudanca, dict) or not mudanca or not set(mudanca) <= self.ROBO_CARD:
            raise Falha("Mudança do robô inválida.")
        areas = mudanca.get("areas", [])
        if not isinstance(areas, list) or len(areas) > 100 or not all(isinstance(a, dict) for a in areas):
            raise Falha("Áreas inválidas.")
        base = mudanca.get("base_chao", [0, 0])
        if not (isinstance(base, list) and len(base) == 2 and all(isinstance(v, (int, float)) for v in base)):
            raise Falha("Base inválida.")
        for k in ("x", "y"):
            if k in mudanca and not (isinstance(mudanca[k], (int, float)) and 0 <= mudanca[k] <= 100):
                raise Falha("Posição inválida.")
        with _trava(self.pasta):
            atual, _rev = self.ler_com_revisao()
            if not isinstance(atual.get("robo"), dict):
                raise Falha("A planta ainda não tem robô.")
            salvo = self._publicar({**atual, "robo": {**atual["robo"], **mudanca}}, {}, set(), forcado=False, mover=False)
            return salvo, self.revisao()

    def _conferir(self, revisao: str | None, forcar: bool) -> None:
        if revisao is None:
            raise Falha("O editor está desatualizado. Recarregue a página (Ctrl+F5) e tente de novo.")
        atual = self.revisao()
        if not forcar and revisao != atual:
            raise Conflito(atual)

    @staticmethod
    def _limpar(config: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(config, dict):
            raise Falha("Configuração inválida.")
        limpa = {k: v for k, v in config.items() if k in CHAVES}
        for k in ("layers", "icons"):
            if k in limpa and not isinstance(limpa[k], list):
                raise Falha(f"'{k}' tem de ser uma lista.")
        return limpa

    def _manifesto(self, novos: dict[str, Path], apaga: set[str]) -> dict[str, str]:
        """Imagens publicadas depois da troca: {nome: impressão}."""
        m: dict[str, str] = {}
        if self.imagens.is_dir():
            for p in self.imagens.iterdir():
                if _eh_imagem(p) and p.name not in apaga:
                    m[p.name] = impressao(p)
        for nome, origem in novos.items():
            m[nome] = impressao(origem)
        return dict(sorted(m.items()))

    def _publicar(self, config: dict[str, Any], novos: dict[str, Path], apaga: set[str], *, forcado: bool, mover: bool,
                  sessao_dir: Path | None = None, guardar_como: str | None = None) -> dict[str, Any]:
        limpa = self._limpar(config)
        limpa["arquivos"] = self._manifesto(novos, apaga)
        texto = json.dumps(limpa, ensure_ascii=False, indent=1)
        if len(texto) > 2_000_000:
            raise Falha("Configuração grande demais.")
        self.pasta.mkdir(parents=True, exist_ok=True)
        # 1. o que vai ser trocado ou apagado vai para o cofre (para as versões guardadas poderem voltar)
        for nome in set(novos) | apaga:
            p = self.imagens / nome
            if _eh_imagem(p):
                destino = self.cofre / impressao(p)
                if not destino.is_file():
                    _copiar_atomico(p, destino)
        # 2. a versão de antes vai para o histórico (com o manifesto das imagens dela)
        if self.arq.is_file():
            self._guardar_historico(self.arq.read_bytes(), forcado, guardar_como)
        # 3. diário: daqui em diante, se cair, a publicação é terminada depois
        diario = {"config": texto, "novos": {n: str(p) for n, p in novos.items()}, "apagar": sorted(apaga), "mover": mover,
                  "sessao": str(sessao_dir) if sessao_dir else None}
        _gravar_atomico(self.diario, json.dumps(diario, ensure_ascii=False).encode("utf-8"))
        # 4. troca as imagens e grava a configuração
        self._aplicar_diario(diario)
        return limpa

    def _aplicar_diario(self, d: dict[str, Any]) -> None:
        """Termina uma publicação. Pode ser repetido (se cair no meio, a próxima vez termina)."""
        self.imagens.mkdir(parents=True, exist_ok=True)
        for nome, origem in (d.get("novos") or {}).items():
            o, destino = Path(origem), self.imagens / nome_imagem(nome)
            if not o.is_file():
                continue  # já foi movida
            if d.get("mover"):
                os.replace(o, destino)
            else:
                _copiar_atomico(o, destino)
        for nome in d.get("apagar") or []:
            (self.imagens / nome_imagem(nome)).unlink(missing_ok=True)
        texto = d["config"].encode("utf-8")
        if not self.arq.is_file() or self.arq.read_bytes() != texto:
            _gravar_atomico(self.arq, texto)
        self.diario.unlink(missing_ok=True)
        if d.get("sessao"):
            shutil.rmtree(d["sessao"], ignore_errors=True)

    def recuperar(self) -> bool:
        """Se uma publicação ficou pela metade (HA caiu), termina. Devolve True se terminou alguma."""
        with _trava(self.pasta):
            self.diario.with_name(self.diario.name + ".tmp").unlink(missing_ok=True)  # diário que nem chegou a valer
            if not self.diario.is_file():
                return False
            try:
                d = json.loads(self.diario.read_text(encoding="utf-8"))
                if not isinstance(d, dict) or not isinstance(d.get("config"), str):
                    raise ValueError("formato")
            except (OSError, ValueError):
                # o diário é gravado de uma vez (temporário + troca): ilegível só se o disco corromper. A planta publicada
                # continua a de antes; o diário fica de lado para conferência.
                os.replace(self.diario, self.diario.with_name(f"publicando-ilegivel-{int(time.time())}.json"))
                return False
            self._aplicar_diario(d)
            return True

    # ---------- histórico ----------
    def _nomes(self) -> dict[str, str]:
        """Plantas guardadas com nome: {arquivo da versão: nome}."""
        try:
            d = json.loads((self.historico_dir / "nomes.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        return {str(k): str(v) for k, v in d.items() if v} if isinstance(d, dict) else {}

    def _por_nome(self, arquivo: str, nome: str) -> None:
        nomes = {k: v for k, v in self._nomes().items() if (self.historico_dir / k).is_file()}
        nome = " ".join(str(nome or "").split())[:80]
        if nome:
            nomes[arquivo] = nome
        else:
            nomes.pop(arquivo, None)
        _gravar_atomico(self.historico_dir / "nomes.json", json.dumps(nomes, ensure_ascii=False, indent=1).encode("utf-8"))

    def _ja_tem_nome(self) -> bool:
        """A planta publicada é igual a uma guardada com nome (ou não há planta)? Então não precisa de outro nome."""
        def corpo(p: Path) -> Any:
            d = json.loads(p.read_text(encoding="utf-8"))
            return {k: v for k, v in d.items() if k != "arquivos"} if isinstance(d, dict) else None

        try:
            atual = corpo(self.arq)
        except (OSError, ValueError):
            return True
        for nome in self._nomes():
            try:
                if corpo(self.historico_dir / nome) == atual:
                    return True
            except (OSError, ValueError):
                continue
        return False

    def nomear(self, arquivo: str, nome: str) -> None:
        """Dá nome a uma versão (fica guardada sem prazo); nome vazio = volta a ser uma versão comum."""
        if not RE_HIST.fullmatch(str(arquivo)):
            raise Falha("Versão inválida.")
        with _trava(self.pasta):
            if not (self.historico_dir / arquivo).is_file():
                raise Falha("Essa versão não existe mais.")
            self._por_nome(arquivo, nome)

    def _guardar_historico(self, bruto: bytes, forcado: bool, nome_planta: str | None = None) -> None:
        try:
            d = json.loads(bruto.decode("utf-8"))
        except ValueError:
            d = None
        if isinstance(d, dict) and not isinstance(d.get("arquivos"), dict):
            # versão de antes da 0.17: registra as imagens que ela usava (as publicadas agora, antes da troca)
            d["arquivos"] = self._manifesto({}, set())
            bruto = json.dumps(d, ensure_ascii=False, indent=1).encode("utf-8")
        self.historico_dir.mkdir(parents=True, exist_ok=True)
        agora = datetime.now()
        while True:
            nome = f"config-{agora:%Y%m%d-%H%M%S}-{agora.microsecond // 1000:03d}{'-f' if forcado else ''}.json"
            if not (self.historico_dir / nome).exists():
                break
            agora += timedelta(milliseconds=1)
        _gravar_atomico(self.historico_dir / nome, bruto)
        if nome_planta:
            self._por_nome(nome, nome_planta)
        self._podar_historico()

    def _versoes(self) -> list[tuple[datetime, bool, Path]]:
        out = []
        if self.historico_dir.is_dir():
            for p in self.historico_dir.glob("config-*.json"):
                m = RE_HIST.fullmatch(p.name)
                if m:
                    quando = datetime.strptime(m[1] + m[2], "%Y%m%d%H%M%S") + timedelta(milliseconds=int(m[3] or 0))
                    out.append((quando, bool(m[4]), p))
        return sorted(out, key=lambda x: x[0], reverse=True)

    def _podar_historico(self) -> None:
        """Guarda as com nome e as 3 mais novas sem nome; o resto sai (e o cofre solta as imagens que só elas usavam)."""
        v = self._versoes()
        nomes = self._nomes()
        manter = {p for _, _, p in v if p.name in nomes}
        manter.update([p for _, _, p in v if p.name not in nomes][:HIST_RECENTES])
        for _, _, p in v:
            if p not in manter:
                p.unlink(missing_ok=True)

    def historico(self) -> list[dict[str, Any]]:
        """Versões guardadas (mais nova primeiro), com o que dá para reconhecer cada uma."""
        out = []
        nomes = self._nomes()
        for quando, forcado, p in self._versoes():
            info: dict[str, Any] = {"arquivo": p.name, "tamanho": p.stat().st_size, "quando": quando.isoformat(timespec="seconds"),
                                    "forcado": forcado, **({"nome": nomes[p.name]} if p.name in nomes else {})}
            try:
                d = json.loads(p.read_text(encoding="utf-8"))
                info["botoes"] = len([i for i in d.get("icons") or [] if isinstance(i, dict) and not i.get("oculto")])
                info["medidores"] = len(d.get("medidores") or [])
                info["imagens"] = len(d["arquivos"]) if isinstance(d.get("arquivos"), dict) else None
            except (OSError, ValueError, AttributeError):
                info["ruim"] = True
            out.append(info)
        return out

    def restaurar(self, arquivo: str, revisao: str | None = None, forcar: bool = False, conferir: bool = False) -> dict[str, Any]:
        """Volta para uma versão guardada, com as imagens dela (as trocadas voltam do cofre).
        conferir=True (editor): confere a revisão como no salvar. Devolve {config, revisao, faltando}."""
        if not RE_HIST.fullmatch(str(arquivo)):
            raise Falha("Versão inválida.")
        with _trava(self.pasta):
            self.recuperar()
            if conferir:
                self._conferir(revisao, forcar)
            p = self.historico_dir / arquivo
            try:
                dados = json.loads(p.read_text(encoding="utf-8"))
            except FileNotFoundError as e:
                raise Falha("Essa versão não existe mais.") from e
            except (OSError, ValueError) as e:
                raise Falha(f"Não deu para ler essa versão: {e}") from e
            if not isinstance(dados, dict):
                raise Falha("Essa versão está com defeito.")
            manifesto = dados.get("arquivos") if isinstance(dados.get("arquivos"), dict) else {}
            novos: dict[str, Path] = {}
            faltando: list[str] = []
            for nome, h in manifesto.items():
                try:
                    nome = nome_imagem(nome)
                except Falha:
                    continue
                atual = self.imagens / nome
                if _eh_imagem(atual) and impressao(atual) == h:
                    continue
                guardada = self.cofre / str(h)
                if RE_IMPRESSAO.fullmatch(str(h)) and guardada.is_file():
                    novos[nome] = guardada
                else:
                    faltando.append(nome)
            # as imagens que não são desta versão saem (vão para o cofre): senão uma casa se mistura com a outra
            apaga: set[str] = set()
            if manifesto and self.imagens.is_dir():
                apaga = {i.name for i in self.imagens.iterdir() if _eh_imagem(i) and i.name not in manifesto}
            guardar_como = None
            if arquivo in self._nomes() and not self._ja_tem_nome():
                guardar_como = f"Planta de {datetime.now():%d/%m/%Y às %H:%M}"  # troca de casa: a de agora também não some
            salvo = self._publicar(dados, novos, apaga, forcado=forcar, mover=False, guardar_como=guardar_como)
            self.podar()
            return {"config": salvo, "revisao": self.revisao(), "faltando": sorted(faltando)}

    # ---------- rascunhos (imagens ainda não salvas) ----------
    def pasta_rascunho(self, sessao: str) -> Path:
        if not RE_SESSAO.fullmatch(str(sessao or "")):
            raise Falha("Rascunho inválido. Recarregue a página.")
        return self.rascunhos / sessao

    def descartar_rascunho(self, sessao: str) -> None:
        with _trava(self.pasta):
            shutil.rmtree(self.pasta_rascunho(sessao), ignore_errors=True)
            self.podar()

    # ---------- limpeza ----------
    def podar(self) -> None:
        """Tira do cofre o que nenhuma versão usa, as miniaturas sem imagem e os rascunhos esquecidos."""
        with _trava(self.pasta):
            usadas: set[str] = set()
            for p in [self.arq, *[x for _, _, x in self._versoes()]]:
                try:
                    d = json.loads(p.read_text(encoding="utf-8"))
                    if isinstance(d.get("arquivos"), dict):
                        usadas.update(str(h) for h in d["arquivos"].values())
                except (OSError, ValueError, AttributeError):
                    continue
            if self.cofre.is_dir():
                for p in self.cofre.iterdir():
                    if p.is_file() and p.name not in usadas:
                        p.unlink(missing_ok=True)
            limite = time.time() - DIAS_RASCUNHO * 86400
            vivas: set[str] = set()
            if self.rascunhos.is_dir():
                for s in self.rascunhos.iterdir():
                    if s.is_dir() and s.stat().st_mtime < limite:
                        shutil.rmtree(s, ignore_errors=True)
                    elif s.is_dir():
                        vivas.update(impressao(p) for p in s.iterdir() if _eh_imagem(p))
            if self.imagens.is_dir():
                vivas.update(impressao(p) for p in self.imagens.iterdir() if _eh_imagem(p))
            if self.miniaturas.is_dir():
                for p in self.miniaturas.iterdir():
                    if p.is_file() and (p.suffix != ".webp" or p.stem not in vivas):
                        p.unlink(missing_ok=True)


PUBLICAS = {"imagens": 2, "miniaturas": 2, "rascunhos": 3}  # pastas que o navegador pode ler e quantas partes tem o caminho


def arquivo_publico(base: Path, casa: str, resto: str) -> Path | None:
    """A foto pedida pelo navegador, ou None. Só imagem, só destas pastas e nunca fora da pasta da casa."""
    partes = str(resto).split("/")
    if not re.fullmatch(r"[a-z0-9_]{1,60}", str(casa)) or len(partes) != PUBLICAS.get(partes[0]):
        return None
    if any(p in ("", ".", "..") or "\\" in p or ":" in p or "\0" in p for p in partes):
        return None
    pasta = Path(base) / casa
    p = pasta.joinpath(*partes)
    try:
        return p if _eh_imagem(p) and p.resolve().is_relative_to(pasta.resolve()) else None
    except OSError:
        return None


def casas(base: Path) -> list[str]:
    """Casas que já têm configuração salva."""
    b = Path(base)
    return sorted(p.name for p in b.iterdir() if (p / ARQ_CONFIG).is_file()) if b.is_dir() else []


def recuperar_todas(base: Path) -> list[str]:
    """Na partida do HA: termina publicações que ficaram pela metade. Devolve as casas recuperadas."""
    b, feitas = Path(base), []
    if not b.is_dir():
        return feitas
    for p in b.iterdir():
        if p.is_dir() and (p / ARQ_DIARIO).is_file() and re.fullmatch(r"[a-z0-9_]{1,60}", p.name):
            if Casa(b, p.name).recuperar():
                feitas.append(p.name)
    return feitas


class Imagens:
    """Imagens de uma casa: as publicadas (imagens/) e as do rascunho de cada sessão do editor (rascunhos/<sessão>/)."""

    def __init__(self, casa: Casa) -> None:
        self.casa = casa
        self.pasta = casa.imagens

    @staticmethod
    def _info(p: Path, origem: str) -> dict[str, Any]:
        st = p.stat()
        return {"arquivo": p.name, "tamanho": st.st_size, "mudou": int(st.st_mtime), "impressao": impressao(p), "origem": origem}

    def listar(self, sessao: str | None = None) -> list[dict[str, Any]]:
        """Publicadas + as do rascunho (a do rascunho vale no lugar da publicada com o mesmo nome)."""
        itens: dict[str, dict[str, Any]] = {}
        if self.pasta.is_dir():
            for p in self.pasta.iterdir():
                if _eh_imagem(p):
                    itens[p.name] = self._info(p, "publicada")
        if sessao:
            sdir = self.casa.pasta_rascunho(sessao)
            if sdir.is_dir():
                for p in sdir.iterdir():
                    if _eh_imagem(p):
                        info = self._info(p, "rascunho")
                        if p.name in itens:
                            info["substitui"] = True
                        itens[p.name] = info
        return sorted(itens.values(), key=lambda i: i["arquivo"].lower())

    def gravar(self, nome: str, dados: bytes, sessao: str | None) -> dict[str, Any]:
        """Grava no rascunho da sessão (a planta publicada não muda até Salvar)."""
        if not sessao:
            raise Falha("O editor está desatualizado. Recarregue a página (Ctrl+F5) e envie de novo.")
        sdir = self.casa.pasta_rascunho(sessao)
        nome = nome_imagem(nome)
        if not dados:
            raise Falha("Imagem vazia.")
        if len(dados) > MAX_IMAGEM:
            raise Falha("Imagem grande demais (máximo 40 MB).")
        if not dados.startswith((b"\x89PNG", b"\xff\xd8\xff", b"RIFF")):
            raise Falha(f"{nome}: o arquivo não é uma imagem PNG, JPG ou WEBP.")
        if imagem_inteira(dados) is False:
            raise Falha(f"{nome}: a imagem está corrompida ou incompleta (o arquivo foi cortado). Exporte de novo e envie.")
        destino = sdir / nome
        _gravar_atomico(destino, dados)
        os.utime(sdir)  # rascunho em uso: não é "esquecido"
        return self._info(destino, "rascunho")

    def apagar_do_rascunho(self, sessao: str, nome: str) -> None:
        """Tira uma imagem do rascunho (a publicada com o mesmo nome, se houver, volta a valer). Publicadas só saem ao Salvar."""
        (self.casa.pasta_rascunho(sessao) / nome_imagem(nome)).unlink(missing_ok=True)

    def miniatura(self, info: dict[str, Any]) -> Path:
        return self.casa.miniaturas / f"{info['impressao']}.webp"

    def faltam_miniaturas(self, itens: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return [i for i in itens if not self.miniatura(i).is_file()]

    def gerar_miniaturas(self, itens: list[dict[str, Any]], sessao: str | None) -> int:
        """Gera as que faltam (uma por vez). Devolve quantas fez. Sem o Pillow: nenhuma (o editor usa a imagem inteira)."""
        if not pillow_disponivel():
            return 0
        feitas = 0
        for i in self.faltam_miniaturas(itens):
            origem = (self.casa.pasta_rascunho(sessao) if i.get("origem") == "rascunho" and sessao else self.pasta) / i["arquivo"]
            if origem.is_file() and gerar_miniatura(origem, self.miniatura(i)):
                feitas += 1
        return feitas


def imagem_inteira(dados: bytes) -> bool | None:
    """A imagem abre inteira? None = sem o Pillow para conferir (aceita, como antes)."""
    try:
        from io import BytesIO

        from PIL import Image
    except ImportError:
        return None
    try:
        with Image.open(BytesIO(dados)) as im:
            im.load()  # lê tudo: arquivo cortado dá erro aqui
        return True
    except Image.DecompressionBombError:
        return None  # imagem enorme, mas inteira: não é defeito (o tamanho máximo do arquivo já limita)
    except Exception:  # noqa: BLE001 - qualquer outra falha ao abrir = imagem ruim
        return False


def pillow_disponivel() -> bool:
    try:
        import PIL.Image  # noqa: F401  (o Home Assistant já traz o Pillow)
    except ImportError:
        return False
    return True


def gerar_miniatura(origem: Path, destino: Path) -> bool:
    """Miniatura WEBP (maior lado 400 px) só para as listas do editor. O original não muda."""
    try:
        from PIL import Image

        with Image.open(origem) as im:
            im.draft("RGB", (LADO_MINIATURA * 2, LADO_MINIATURA * 2))  # JPG grande abre já reduzido (mais rápido)
            im.thumbnail((LADO_MINIATURA, LADO_MINIATURA), Image.LANCZOS)
            transparente = im.mode in ("RGBA", "LA") or "transparency" in im.info
            im = im.convert("RGBA" if transparente else "RGB")
            destino.parent.mkdir(parents=True, exist_ok=True)
            tmp = destino.with_name(destino.name + ".tmp")
            im.save(tmp, "WEBP", quality=80, method=4)
            os.replace(tmp, destino)
        return True
    except Exception:  # noqa: BLE001 - miniatura é acessório: sem ela o editor usa a imagem inteira
        return False
