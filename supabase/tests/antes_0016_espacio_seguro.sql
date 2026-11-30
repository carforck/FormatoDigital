-- Se corre justo ANTES de 0016 (scripts/probar-db.sh): un espacio como lo dejaba la app anterior,
-- con las claves del acta dentro del JSON. 20_espacio_seguro.sql comprueba que 0016 las sacó.
insert into public.organizaciones (id, slug, nombre) values ('30000000-0000-0000-0000-000000000003', 'legado', 'Empresa con datos viejos');
insert into public.espacios (organizacion_id, estado, version) values ('30000000-0000-0000-0000-000000000003', $j${
  "documentos": [
    {"id": "d-viejo", "tipo": "acta", "autorId": "u-x", "estado": "borrador",
     "datos": {"claveMaestra": "1111", "claveInstalador": "2222", "usuarios": [{"nombre": "A", "claveTelefonica": "3333"}]}},
    {"id": "d-otro", "tipo": "reporte", "autorId": "u-x", "estado": "borrador", "datos": {"asunto": "sin claves"}}
  ]
}$j$, 4) on conflict (organizacion_id) do update set estado = excluded.estado, version = excluded.version;
