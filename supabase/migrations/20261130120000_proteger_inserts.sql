-- Cierra el mismo agujero que `proteger_es_admin` y `proteger_xp_usuario`,
-- pero en el INSERT (esos dos triggers solo corren en UPDATE).
--
-- Por qué hace falta: la fila de `profiles` la crea la propia app
-- (register.page.ts / getOCrearProfile con un upsert) y la de `user_stats`
-- también (getMisStats con un insert). Si la política RLS de INSERT es la
-- típica "auth.uid() = id", alguien que recién se registró puede llamar a
-- la API REST con su propio token ANTES de que la app cree su fila y
-- mandar, por ejemplo:
--   POST /rest/v1/profiles   { "id": "<su id>", "es_admin": true }
--   POST /rest/v1/user_stats { "user_id": "<su id>", "puntos_experiencia": 999999 }
-- y quedar como administrador (acceso al panel, al dataset y al dashboard)
-- o primero del ranking. Los triggers de UPDATE no se enteran porque no
-- hay fila vieja que comparar.
--
-- Igual que en las otras migraciones: solo se toca lo que viene de un
-- usuario autenticado normal (auth.role() = 'authenticated'). Dar admin a
-- mano desde el Table Editor / SQL Editor, la service role y las funciones
-- SECURITY DEFINER que levantan la bandera `signy.permitir_stats` siguen
-- funcionando igual. La app siempre crea estas filas con es_admin = false y
-- puntos_experiencia = 0, así que para ella no cambia nada.
--
-- Se puede correr más de una vez (CREATE OR REPLACE / DROP ... IF EXISTS).

CREATE OR REPLACE FUNCTION public.proteger_es_admin_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'authenticated' THEN
    NEW.es_admin := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_proteger_es_admin_insert ON public.profiles;

CREATE TRIGGER trigger_proteger_es_admin_insert
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_es_admin_insert();

CREATE OR REPLACE FUNCTION public.proteger_xp_usuario_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'authenticated'
     AND COALESCE(current_setting('signy.permitir_stats', true), '') <> 'on' THEN
    NEW.puntos_experiencia := 0;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_proteger_xp_usuario_insert ON public.user_stats;

CREATE TRIGGER trigger_proteger_xp_usuario_insert
  BEFORE INSERT ON public.user_stats
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_xp_usuario_insert();
