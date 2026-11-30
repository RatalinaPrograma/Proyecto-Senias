-- Permite eliminar la cuenta de alguien que regaló o recibió un congelador.
--
-- Por qué hace falta: `regalos_congelador` (migración tienda_congeladores)
-- apunta a auth.users SIN "ON DELETE CASCADE". Al borrar una cuenta
-- (Ajustes → Eliminar mi cuenta → Edge Function delete-account), Postgres
-- rechaza el borrado si esa persona tiene un regalo registrado, y la cuenta
-- no se puede eliminar. La política de privacidad promete que sí se puede.
--
-- Con esto, al borrar la cuenta también se borra el registro de los regalos
-- que dio o recibió (el congelador que ya recibió la otra persona se
-- mantiene en su user_stats). Se puede correr más de una vez.

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.regalos_congelador'::regclass
      AND contype = 'f'
      AND confrelid = 'auth.users'::regclass
  LOOP
    EXECUTE format('ALTER TABLE public.regalos_congelador DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.regalos_congelador
  ADD CONSTRAINT regalos_congelador_de_user_id_fkey
    FOREIGN KEY (de_user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD CONSTRAINT regalos_congelador_para_user_id_fkey
    FOREIGN KEY (para_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- Para revisar que ninguna otra tabla bloquee el borrado de cuentas, corre
-- esto aparte. Si devuelve filas, esas tablas tampoco dejan eliminar la
-- cuenta de quien tenga datos en ellas:
--
--   select conrelid::regclass as tabla, conname
--   from pg_constraint
--   where contype = 'f'
--     and confrelid = 'auth.users'::regclass
--     and confdeltype not in ('c', 'n');
