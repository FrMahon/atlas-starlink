import json
import socket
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


@pytest.mark.parametrize("hay_guardados", [True, False])
def test_lanzamientos_que_no_son_datos(servidor, tmp_path, monkeypatch, hay_guardados):
    """Una página de mantenimiento con código 200 cuenta como caída, y no queda guardada."""
    base, respuestas, _ = servidor
    monkeypatch.setattr(fuentes, "URL_LANZAMIENTOS", base + "/l?offset={offset}")
    respuestas["/l?offset=0"] = (200, b"<html>en mantenimiento</html>")
    with pytest.raises(fuentes.FuenteError):
        fuentes.bajar_lanzamientos(tmp_path, hay_guardados)
    assert list(tmp_path.iterdir()) == []


def test_gcat_trae_tambien_el_catalogo_extendido(servidor, tmp_path, monkeypatch):
    """Los satélites con número desde 100000 están en un archivo aparte."""
    base, respuestas, pedidos = servidor
    monkeypatch.setattr(fuentes, "URL_GCAT", base + "/{nombre}")
    respuestas["/satcat.tsv"] = respuestas["/satcat100k.tsv"] = (200, b"x")
    assert [a.name for a in fuentes.bajar_gcat(tmp_path)] == ["satcat.tsv", "satcat100k.tsv"]


def test_respuesta_por_partes_que_se_corta(tmp_path):
    """El servidor promete 100 bytes, manda 5 y cuelga."""
    escucha = socket.create_server(("127.0.0.1", 0))

    def atender():
        conexion, _ = escucha.accept()
        conexion.recv(4096)
        conexion.sendall(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n64\r\nhola!")
        conexion.close()

    threading.Thread(target=atender, daemon=True).start()
    with escucha, pytest.raises(fuentes.FuenteError):
        fuentes.descargar(f"http://127.0.0.1:{escucha.getsockname()[1]}/a", tmp_path / "a.txt")
    assert list(tmp_path.iterdir()) == []
