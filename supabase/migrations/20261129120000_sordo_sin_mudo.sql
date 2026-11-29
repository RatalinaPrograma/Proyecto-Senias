-- Corrige el término "sordo mudo" (y variantes como "sordomudo" o "sorda muda") por "sordo" / "sorda"
-- en el contenido de la app. Una persona sorda no es muda: el término correcto es "sordo".
-- Afecta solo textos visibles (nombres y descripciones); los id no cambian, así que el
-- progreso de los usuarios, las muestras del dataset y el modelo de IA siguen funcionando.
-- Se puede ejecutar más de una vez sin problema.

-- "Sordo Mudo" -> "Sordo", "sordomudos" -> "sordos", "sorda muda" -> "sorda"
create or replace function pg_temp.sin_mudo(texto text) returns text
language sql immutable as $$
  -- el género y el plural los marca "mudo/muda/mudos/mudas" (en "sordomuda" el "sordo" no cambia)
  select regexp_replace(texto, '([Ss])ord[oa]s?[ -]?[Mm]ud([oa])(s?)', '\1ord\2\3', 'g')
$$;

update public.senas
   set palabra = pg_temp.sin_mudo(palabra),
       descripcion = pg_temp.sin_mudo(descripcion)
 where palabra ~* 'sord[oa]s?[ -]?mud[oa]' or descripcion ~* 'sord[oa]s?[ -]?mud[oa]';

update public.subniveles
   set nombre = pg_temp.sin_mudo(nombre),
       descripcion = pg_temp.sin_mudo(descripcion)
 where nombre ~* 'sord[oa]s?[ -]?mud[oa]' or descripcion ~* 'sord[oa]s?[ -]?mud[oa]';

update public.niveles
   set nombre = pg_temp.sin_mudo(nombre),
       descripcion = pg_temp.sin_mudo(descripcion),
       etiqueta = pg_temp.sin_mudo(etiqueta)
 where nombre ~* 'sord[oa]s?[ -]?mud[oa]' or descripcion ~* 'sord[oa]s?[ -]?mud[oa]'
    or etiqueta ~* 'sord[oa]s?[ -]?mud[oa]';
