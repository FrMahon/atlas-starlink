import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from pipeline import fuentes


@pytest.fixture
def servidor():
    """Servidor local: respuestas[ruta] = (codigo, cuerpo); anota cada pedido."""
    respuestas, pedidos = {}, []

    class Manejador(BaseHTTPRequestHandler):
        def do_GET(self):
            pedidos.append(self.path)
            codigo, cuerpo = respuestas[self.path]
            self.send_response(codigo)
            self.end_headers()
            self.wfile.write(cuerpo)

        def log_message(self, *args):
            pass

    http = HTTPServer(("127.0.0.1", 0), Manejador)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{http.server_port}", respuestas, pedidos
    http.shutdown()
    http.server_close()


def test_no_vuelve_a_bajar(servidor, tmp_path):
    base, respuestas, pedidos = servidor
    respuestas["/a"] = (200, b"hola")
    destino = tmp_path / "dia" / "a.txt"
    fuentes.descargar(base + "/a", destino)
    fuentes.descargar(base + "/a", destino)
    assert destino.read_bytes() == b"hola"
    assert pedidos == ["/a"]


def test_error_no_deja_archivo(servidor, tmp_path):
    base, respuestas, pedidos = servidor
    respuestas["/a"] = (403, b"no")
    destino = tmp_path / "a.txt"
    with pytest.raises(fuentes.FuenteError):
        fuentes.descargar(base + "/a", destino)
    assert pedidos == ["/a"]
    assert list(tmp_path.iterdir()) == []


@pytest.mark.parametrize("hay_guardados, paginas", [(True, 1), (False, 3)])
def test_lanzamientos_incremental(servidor, tmp_path, monkeypatch, hay_guardados, paginas):
    base, respuestas, pedidos = servidor
    monkeypatch.setattr(fuentes, "URL_LANZAMIENTOS", base + "/l?offset={offset}")
    for offset in (0, 100, 200):
        siguiente = "hay más" if offset < 200 else None
        respuestas[f"/l?offset={offset}"] = (200, json.dumps({"next": siguiente}).encode())
    archivos = fuentes.bajar_lanzamientos(tmp_path, hay_guardados)
    assert len(pedidos) == paginas
    assert [a.name for a in archivos] == [f"lanzamientos_{i * 100}.json" for i in range(paginas)]
