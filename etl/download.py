from __future__ import annotations

import time
from datetime import date
from pathlib import Path

import requests

from config import ANAC_STATS_URL

RAW_DIR = Path(__file__).parent.parent / "data" / "raw"
CHUNK = 1024 * 1024


def _expected_total(resp: requests.Response) -> int | None:
    content_range = resp.headers.get("Content-Range")
    if content_range and "/" in content_range:
        total = content_range.rsplit("/", 1)[-1]
        if total.isdigit():
            return int(total)
    if resp.status_code == 200 and resp.headers.get("Content-Length", "").isdigit():
        return int(resp.headers["Content-Length"])
    return None


def _download_once(url: str, dest: Path) -> None:
    existing = dest.stat().st_size if dest.exists() else 0
    headers = {"Range": f"bytes={existing}-"} if existing else {}
    with requests.get(url, stream=True, timeout=(30, 180), headers=headers) as resp:
        if resp.status_code == 416 and existing:
            return
        if resp.status_code == 200 and existing:
            dest.unlink()
            existing = 0
        resp.raise_for_status()
        expected = _expected_total(resp)
        mode = "ab" if resp.status_code == 206 else "wb"
        with open(dest, mode) as f:
            for chunk in resp.iter_content(chunk_size=CHUNK):
                if chunk:
                    f.write(chunk)
        if expected is not None and dest.stat().st_size < expected:
            raise IOError(
                f"download incompleto: {dest.stat().st_size} de {expected} bytes"
            )


def _download(url: str, dest: Path, attempts: int = 5) -> Path:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    print(f"  Baixando {dest.name}...")
    last_error: Exception | None = None
    for attempt in range(1, attempts + 1):
        try:
            _download_once(url, dest)
            size_mb = dest.stat().st_size / 1024 / 1024
            print(f"  {dest.name}: {size_mb:.1f} MB")
            return dest
        except Exception as e:
            last_error = e
            print(f"  tentativa {attempt}/{attempts} falhou para {dest.name}: {e}")
            if attempt < attempts:
                time.sleep(min(30, 2 ** attempt))
    assert last_error is not None
    raise last_error


def _try_download(url: str, dest: Path) -> Path | None:
    try:
        return _download(url, dest)
    except Exception as e:
        print(f"  AVISO: falha ao baixar {dest.name}: {e}")
        return None


def _rab_urls() -> list[str]:
    today = date.today()
    months = [(today.year, today.month)]
    if today.month == 1:
        months.append((today.year - 1, 12))
    else:
        months.append((today.year, today.month - 1))
    base = "https://sistemas.anac.gov.br/dadosabertos/Aeronaves/RAB/Historico_RAB"
    return [f"{base}/{year}-{month:02d}.csv" for year, month in months]


def download_all() -> dict[str, Path | None]:
    stats = _download(ANAC_STATS_URL, RAW_DIR / "Dados_Estatisticos.csv")
    rab = None
    for url in _rab_urls():
        rab = _try_download(url, RAW_DIR / "RelatorioRAB.csv")
        if rab is not None:
            break
    return {"stats": stats, "rab": rab}
