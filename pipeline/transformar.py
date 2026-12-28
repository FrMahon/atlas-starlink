"""Limpia lo descargado y lo cruza, en SQL sobre DuckDB."""

from datetime import date
from pathlib import Path

RADIO_TIERRA_KM = 6378.137
MU_TIERRA = 398600.4418  # km³/s²


def _lista(archivos: list[Path]) -> list[str]:
    return [archivo.as_posix() for archivo in archivos]


def _guardar(con, consulta: str, destino: Path) -> Path:
    """Escribe al lado y renombra: un corte a mitad no deja un archivo roto."""
    destino.parent.mkdir(parents=True, exist_ok=True)
    parcial = destino.with_name(destino.name + ".parcial")
    con.execute(f"copy ({consulta}) to '{parcial.as_posix()}' (format parquet, compression zstd)")
    parcial.replace(destino)
    return destino


def cargar_orbitas(con, archivo: Path) -> None:
    con.execute(
        f"""
        create or replace table orbitas as
        select
            NORAD_CAT_ID as norad,
            OBJECT_NAME as nombre,
            left(OBJECT_ID, 8) as lanzamiento,
            EPOCH as epoca,
            -- tercera ley de Kepler: de vueltas por día a distancia al centro de la Tierra
            cbrt({MU_TIERRA} / pow(MEAN_MOTION * 2 * pi() / 86400, 2)) - {RADIO_TIERRA_KM} as altura_km,
            *
        from read_json(?, format = 'array', columns = {{
            OBJECT_NAME: 'VARCHAR', OBJECT_ID: 'VARCHAR', EPOCH: 'TIMESTAMP', MEAN_MOTION: 'DOUBLE',
            ECCENTRICITY: 'DOUBLE', INCLINATION: 'DOUBLE', RA_OF_ASC_NODE: 'DOUBLE',
            ARG_OF_PERICENTER: 'DOUBLE', MEAN_ANOMALY: 'DOUBLE', EPHEMERIS_TYPE: 'INTEGER',
            CLASSIFICATION_TYPE: 'VARCHAR', NORAD_CAT_ID: 'INTEGER', ELEMENT_SET_NO: 'INTEGER',
            REV_AT_EPOCH: 'INTEGER', BSTAR: 'DOUBLE', MEAN_MOTION_DOT: 'DOUBLE', MEAN_MOTION_DDOT: 'DOUBLE'
        }})
        """,
        [archivo.as_posix()],
    )


def cargar_catalogo(con, archivos: list[Path]) -> None:
    with archivos[0].open(encoding="utf-8") as texto:
        columnas = {nombre: "VARCHAR" for nombre in texto.readline().lstrip("#").rstrip("\n").split("\t")}
    # Las fechas vienen como "2024 Oct  2 1930?": alcanza con los primeros 11 caracteres.
    dia = "try_strptime(regexp_replace(left(trim({}), 11), ' +', ' ', 'g'), '%Y %b %d')::date"
    con.execute(
        f"""
        create or replace table catalogo as
        select
            try_cast(trim(Satcat) as integer) as norad,
            upper(replace(trim(Name), ' ', '-')) as nombre,
            trim(Launch_Tag) as lanzamiento,
            {dia.format('LDate')} as nacimiento,
            trim(Status) as estado_gcat,
            {dia.format('DDate')} as caida,
            case when Bus like '%V3%' then 'v3' when Bus like '%V2%' then 'v2' else 'v1' end as tipo,
            try_cast(trim(Mass) as integer) as masa_kg,
            try_cast(trim(Span) as double) as envergadura_m
        from read_csv(?, columns = {columnas}, auto_detect = false, header = true, delim = '\t',
                      quote = '', escape = '', null_padding = true)
        where Type like 'P%' and Name like 'Starlink%' and norad is not null
        """,
        [_lista(archivos)],
    )


def cargar_lanzamientos(con, archivos: list[Path], guardados: Path) -> None:
    """Suma lo nuevo a lo guardado; si un lanzamiento se repite, vale lo último que llegó."""
    if not archivos:
        con.execute(f"create or replace table lanzamientos as from '{guardados.as_posix()}'")
        return
    con.execute(
        """
        create or replace table lanzamientos as
        select
            l ->> '$.launch_designator' as lanzamiento,
            (l ->> '$.net')::timestamptz at time zone 'UTC' as fecha,
            l ->> '$.pad.location.name' as base,
            l ->> '$.rocket.launcher_stage[0].launcher.serial_number' as propulsor,
            (l ->> '$.rocket.launcher_stage[0].launcher_flight_number')::integer as vuelo
        from (
            select unnest(results) as l
            from read_json(?, columns = {results: 'JSON[]'}, maximum_object_size = 100000000)
        )
        where lanzamiento is not null
        qualify row_number() over (partition by lanzamiento) = 1
        """,
        [_lista(archivos)],
    )
    if guardados.exists():
        con.execute(
            f"""
            insert into lanzamientos
            select * from '{guardados.as_posix()}'
            where lanzamiento not in (select lanzamiento from lanzamientos)
            """
        )
    _guardar(con, "from lanzamientos order by lanzamiento", guardados)


def guardar_foto(con, dia: date, carpeta: Path) -> Path:
    return _guardar(
        con,
        """
        select norad, nombre, lanzamiento, epoca, altura_km, INCLINATION as inclinacion, BSTAR as bstar
        from orbitas order by norad
        """,
        carpeta / f"{dia}.parquet",
    )


def calcular_estados(con, carpeta_fotos: Path, hoy: date) -> None:
    """Una fila por satélite visto alguna vez, con cómo está hoy."""
    con.execute(
        """
        create or replace table fotos as
        select * exclude filename, regexp_extract(filename, '(\\d{4}-\\d{2}-\\d{2})\\.parquet$', 1)::date as dia
        from read_parquet(?, filename = true)
        """,
        [(carpeta_fotos / "*.parquet").as_posix()],
    )
    con.execute(
        """
        create or replace table satelites as
        with hoy as (from fotos where dia = $hoy),
        ultima as (from fotos qualify row_number() over (partition by norad order by dia desc) = 1),
        -- la foto más parecida a "hace una semana"
        antes as (
            select norad, altura_km from fotos
            where dia between $hoy::date - 9 and $hoy::date - 5
            qualify row_number() over (partition by norad order by abs(dia - ($hoy::date - 7)), dia) = 1
        )
        select
            norad,
            coalesce(ultima.nombre, catalogo.nombre) as nombre,
            coalesce(ultima.lanzamiento, catalogo.lanzamiento) as lanzamiento,
            coalesce(catalogo.nacimiento, lanzamientos.fecha::date) as nacimiento,
            catalogo.caida,
            hoy.altura_km,
            case
                when catalogo.estado_gcat = 'R' then 'reentrado'
                when hoy.norad is null or hoy.epoca < $hoy::date - 7 then 'sin_datos'
                -- más arriba, bajar puede ser solo un cambio de órbita
                when hoy.altura_km - antes.altura_km <= -5 and hoy.altura_km < 300 then 'cayendo'
                when hoy.altura_km - antes.altura_km <= -5 then 'bajando'
                when hoy.altura_km - antes.altura_km >= 5 then 'subiendo'
                when antes.norad is not null then 'estable'
                -- ningún satélite en servicio vuela tan bajo; los recién lanzados sí, mientras suben
                when hoy.altura_km < 300 and nacimiento < $hoy::date - 180 then 'cayendo'
                else 'sin_historia'
            end as estado,
            catalogo.tipo,
            catalogo.masa_kg,
            catalogo.envergadura_m
        from catalogo
        full join ultima using (norad)
        left join hoy using (norad)
        left join antes using (norad)
        left join lanzamientos on lanzamientos.lanzamiento = coalesce(ultima.lanzamiento, catalogo.lanzamiento)
        """,
        {"hoy": hoy},
    )
