from pathlib import Path

import duckdb
import pytest

MUESTRAS = Path(__file__).parent / "muestras"


@pytest.fixture
def muestras():
    return MUESTRAS


@pytest.fixture
def con():
    with duckdb.connect() as conexion:
        yield conexion
