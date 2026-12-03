-- ==============================================================================
-- BLINDAJE FASE 2: CERRAR RLS PÚBLICO, ROTAR CLAVES Y LIMPIAR INYECCIONES
-- Sistema de Rifas FIIS 2026 - CEIIS
-- ==============================================================================
-- IMPORTANTE: Ejecutar SOLO DESPUÉS de haber ejecutado "supabase_lockdown_1_rpcs.sql"
-- y haber desplegado el frontend actualizado en producción.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Cerrar todo acceso directo público a 'students' y 'sales'
-- ------------------------------------------------------------------------------
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    pol record;
BEGIN
    FOR pol IN
        SELECT tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('students', 'sales')
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
    END LOOP;
END $$;

REVOKE ALL ON TABLE public.students FROM anon, authenticated;
REVOKE ALL ON TABLE public.sales FROM anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. Endurecer políticas de Storage ('vouchers' y 'boletos')
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    pol record;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND (
              qual LIKE '%vouchers%'
              OR with_check LIKE '%vouchers%'
              OR qual LIKE '%boletos%'
              OR with_check LIKE '%boletos%'
              OR policyname IN ('Lectura publica boletos', 'Subida boletos', 'Actualizacion boletos')
          )
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', pol.policyname);
    END LOOP;
END $$;

-- Boletos: SOLO lectura pública (nadie puede subir/sobrescribir boletos oficiales)
CREATE POLICY "Lectura publica boletos"
ON storage.objects FOR SELECT
USING (bucket_id = 'boletos');

-- Vouchers: lectura pública e inserción únicamente de imágenes válidas (.png/.jpg/.jpeg/.webp)
CREATE POLICY "Lectura publica vouchers"
ON storage.objects FOR SELECT
USING (bucket_id = 'vouchers');

CREATE POLICY "Subida solo imagenes vouchers"
ON storage.objects FOR INSERT
WITH CHECK (
    bucket_id = 'vouchers'
    AND lower(name) ~ '^voucher_[0-9]+_[a-z0-9]+\.(png|jpe?g|webp)$'
    AND (
        metadata IS NULL
        OR metadata->>'mimetype' IS NULL
        OR metadata->>'mimetype' IN ('image/png', 'image/jpeg', 'image/jpg', 'image/webp')
    )
    AND (
        metadata IS NULL
        OR metadata->>'size' IS NULL
        OR (metadata->>'size' ~ '^\d+$' AND (metadata->>'size')::bigint >= 100)
    )
);

-- ------------------------------------------------------------------------------
-- 3. Limpiar registros inyectados/falsos detectados en auditoría
--    (Nota: los archivos 'dato.*' en Storage se borran desde Storage -> vouchers)
-- ------------------------------------------------------------------------------
-- Filas inyectadas con payload HTML/base64 de 1 byte o registros pendientes N°176, N°183, N°231, N°232
DELETE FROM public.sales
WHERE voucher_url LIKE 'data:text/html%'
   OR voucher_url = 'data:image/png;base64,Cg=='
   OR (status = 'pending' AND ticket_numbers && ARRAY[176, 183, 231, 232]);

-- Restricción dura en la tabla 'sales': prohíbe a nivel de BD guardar cualquier archivo o URL que no sea imagen
ALTER TABLE public.sales DROP CONSTRAINT IF EXISTS sales_voucher_must_be_image;
ALTER TABLE public.sales ADD CONSTRAINT sales_voucher_must_be_image
CHECK (
    voucher_url ~* '^https://hazmgfjnevtdtssthnso\.supabase\.co/storage/v1/object/public/vouchers/[A-Za-z0-9_.-]+\.(png|jpe?g|webp)$'
    OR voucher_url ~* '^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]{100,}$'
) NOT VALID;

-- ------------------------------------------------------------------------------
-- 4. ENCRIPTAR CONTRASEÑAS ACTUALES CON BCRYPT (SIN CAMBIARLAS) + INVALIDAR SESIONES
-- ------------------------------------------------------------------------------
UPDATE public.students
SET password = NULL
WHERE role IS NULL OR role = 'ninguno';

-- Encripta con bcrypt las contraseñas existentes (vía trigger) manteniendo tus claves actuales
UPDATE public.students
SET password = password
WHERE password IS NOT NULL
  AND password !~ '^\$2[aby]\$[0-9]{2}\$';

TRUNCATE TABLE public.user_sessions;
