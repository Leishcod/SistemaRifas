-- ==============================================================================
-- BLINDAJE FASE 1: FUNCIONES RPC SEGURAS Y SESIONES (EJECUTAR ANTES DEL DEPLOY)
-- Sistema de Rifas FIIS 2026 - CEIIS
-- ==============================================================================
-- INSTRUCCIONES:
-- 1. Ve a Supabase Dashboard -> SQL Editor -> New query
-- 2. Pega todo este archivo y presiona "Run" (NO rompe la web actual mientras despliegas)
-- 3. Despliega el frontend actualizado (git push / Vercel / Netlify)
-- 4. Luego ejecuta "supabase_lockdown_2_close_rls.sql" para cerrar el acceso directo.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 0. Extensión pgcrypto para encriptación bcrypt de contraseñas
-- ------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------------------------
-- 1. Tabla privada de sesiones (inaccesible vía REST API pública)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_sessions (
    token text PRIMARY KEY,
    student_code text NOT NULL,
    role text NOT NULL,
    promo_code text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days')
);

ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_sessions FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. Eliminar vista pública antigua si existía (para evitar listados masivos)
-- ------------------------------------------------------------------------------
DROP VIEW IF EXISTS public.students_public;

-- ------------------------------------------------------------------------------
-- 3. Trigger automático de encriptación (bcrypt) + Login seguro
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.hash_student_password_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
    IF NEW.password IS NOT NULL AND TRIM(NEW.password) <> '' THEN
        IF NEW.password !~ '^\$2[aby]\$[0-9]{2}\$' THEN
            NEW.password := crypt(TRIM(NEW.password), gen_salt('bf', 10));
        END IF;
    ELSE
        NEW.password := NULL;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_hash_student_password ON public.students;
CREATE TRIGGER trg_hash_student_password
    BEFORE INSERT OR UPDATE OF password ON public.students
    FOR EACH ROW
    EXECUTE FUNCTION public.hash_student_password_trigger();

DROP FUNCTION IF EXISTS public.verify_student_login(text, text);

CREATE FUNCTION public.verify_student_login(
    p_student_code text,
    p_password text
)
RETURNS TABLE (
    success boolean,
    student_code text,
    full_name text,
    promo_code text,
    role text,
    error_message text,
    session_token text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_code text := UPPER(TRIM(COALESCE(p_student_code, '')));
    v_pass text := TRIM(COALESCE(p_password, ''));
    v_student record;
    v_token text;
    v_password_ok boolean := false;
BEGIN
    IF v_code = '' OR v_pass = '' THEN
        RETURN QUERY SELECT false, NULL::text, NULL::text, NULL::text, NULL::text,
            'Por favor ingresa tu código UNI y contraseña.'::text, NULL::text;
        RETURN;
    END IF;

    SELECT st.student_code, st.full_name, st.promo_code, st.role, st.password
    INTO v_student
    FROM public.students st
    WHERE UPPER(st.student_code) = v_code
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN QUERY SELECT false, NULL::text, NULL::text, NULL::text, NULL::text,
            'Código UNI no encontrado en el padrón.'::text, NULL::text;
        RETURN;
    END IF;

    IF v_student.role IS NULL OR v_student.role NOT IN ('delegado', 'ceiis') THEN
        RETURN QUERY SELECT false, NULL::text, NULL::text, NULL::text, NULL::text,
            'Acceso Denegado: Tu código no cuenta con permisos de Delegado ni de Administración CEIIS.'::text, NULL::text;
        RETURN;
    END IF;

    IF v_student.password IS NOT NULL THEN
        IF v_student.password ~ '^\$2[aby]\$[0-9]{2}\$' THEN
            v_password_ok := (crypt(v_pass, v_student.password) = v_student.password);
        ELSE
            v_password_ok := (v_student.password = v_pass);
        END IF;
    END IF;

    IF NOT v_password_ok THEN
        RETURN QUERY SELECT false, NULL::text, NULL::text, NULL::text, NULL::text,
            'Contraseña incorrecta. Verifica tu clave o solicita un reseteo al CEIIS.'::text, NULL::text;
        RETURN;
    END IF;

    -- Limpiar sesiones expiradas y crear nuevo token de sesión
    DELETE FROM public.user_sessions us WHERE us.expires_at < now();

    v_token := gen_random_uuid()::text || '-' || replace(gen_random_uuid()::text, '-', '');

    INSERT INTO public.user_sessions (token, student_code, role, promo_code)
    VALUES (v_token, v_student.student_code, v_student.role, v_student.promo_code);

    RETURN QUERY SELECT
        true,
        v_student.student_code,
        v_student.full_name,
        v_student.promo_code,
        v_student.role,
        NULL::text,
        v_token;
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_student_login(text, text) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Cerrar sesión en servidor: logout_session
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.logout_session(p_session_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_session_token IS NOT NULL AND TRIM(p_session_token) <> '' THEN
        DELETE FROM public.user_sessions us WHERE us.token = TRIM(p_session_token);
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.logout_session(text) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Búsqueda individual de vendedor por código exacto (NO permite listar padrón)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.find_student_public(p_code text)
RETURNS TABLE (
    student_code text,
    full_name text,
    promo_code text,
    role text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := UPPER(TRIM(COALESCE(p_code, '')));
BEGIN
    -- Exigir código UNI completo (mínimo 8 caracteres)
    IF length(v_code) < 8 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        st.student_code,
        st.full_name,
        st.promo_code,
        COALESCE(st.role, 'ninguno')::text
    FROM public.students st
    WHERE UPPER(st.student_code) = v_code
    LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.find_student_public(text) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. Padrón de alumnos por código para Delegados/CEIIS autenticados
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_promo_students(
    p_session_token text,
    p_promo_code text
)
RETURNS TABLE (
    student_code text,
    full_name text,
    promo_code text,
    role text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth record;
BEGIN
    SELECT st.student_code, st.role, st.promo_code
    INTO v_auth
    FROM public.user_sessions us
    JOIN public.students st ON UPPER(st.student_code) = UPPER(us.student_code)
    WHERE us.token = TRIM(COALESCE(p_session_token, ''))
      AND us.expires_at > now()
      AND st.role IN ('delegado', 'ceiis')
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;

    IF v_auth.role = 'delegado' AND v_auth.promo_code <> p_promo_code THEN
        RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;

    RETURN QUERY
    SELECT
        st.student_code,
        st.full_name,
        st.promo_code,
        COALESCE(st.role, 'ninguno')::text
    FROM public.students st
    WHERE st.promo_code = p_promo_code
    ORDER BY st.full_name ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_promo_students(text, text) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 7. Resumen público de ventas para Ranking y progreso de vendedor (SIN PII)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_sales_summary()
RETURNS TABLE (
    seller_student_code text,
    seller_name text,
    promo_code text,
    tickets_count integer,
    ticket_numbers integer[],
    total_amount numeric,
    status text,
    created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT
        s.seller_student_code,
        s.seller_name,
        s.promo_code,
        s.tickets_count,
        s.ticket_numbers,
        s.total_amount,
        s.status,
        s.created_at
    FROM public.sales s
    ORDER BY s.created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_sales_summary() TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 8. Consulta pública de boletos (/consultar): enmascara PII en modo 'ticket'
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.lookup_public_ticket(
    p_query_type text,
    p_query_value text
)
RETURNS TABLE (
    id text,
    buyer_name text,
    buyer_phone text,
    seller_student_code text,
    seller_name text,
    promo_code text,
    tickets_count integer,
    ticket_numbers integer[],
    total_amount numeric,
    status text,
    created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_type text := LOWER(TRIM(COALESCE(p_query_type, '')));
    v_val text := TRIM(COALESCE(p_query_value, ''));
    v_digits text;
    v_ticket_num integer;
    v_sale record;
    v_masked_name text;
    v_masked_phone text;
BEGIN
    IF v_val = '' THEN
        RETURN;
    END IF;

    IF v_type = 'id' THEN
        SELECT s.*
        INTO v_sale
        FROM public.sales s
        WHERE LOWER(s.id) = LOWER(v_val)
        LIMIT 1;

        IF NOT FOUND THEN
            RETURN;
        END IF;

        v_masked_phone := RIGHT(regexp_replace(COALESCE(v_sale.buyer_phone, ''), '\D', '', 'g'), 3);

        RETURN QUERY SELECT
            v_sale.id,
            v_sale.buyer_name,
            v_masked_phone,
            v_sale.seller_student_code,
            v_sale.seller_name,
            v_sale.promo_code,
            v_sale.tickets_count,
            v_sale.ticket_numbers,
            v_sale.total_amount,
            v_sale.status,
            v_sale.created_at;
        RETURN;

    ELSIF v_type = 'phone' THEN
        v_digits := regexp_replace(v_val, '\D', '', 'g');
        IF length(v_digits) = 11 AND LEFT(v_digits, 2) = '51' THEN
            v_digits := SUBSTRING(v_digits FROM 3);
        END IF;
        IF length(v_digits) < 9 THEN
            RETURN;
        END IF;

        SELECT s.*
        INTO v_sale
        FROM public.sales s
        WHERE regexp_replace(COALESCE(s.buyer_phone, ''), '\D', '', 'g') = v_digits
           OR regexp_replace(COALESCE(s.buyer_phone, ''), '\D', '', 'g') = ('51' || v_digits)
        ORDER BY (s.status <> 'rejected') DESC, s.created_at DESC
        LIMIT 1;

        IF NOT FOUND THEN
            RETURN;
        END IF;

        v_masked_phone := RIGHT(regexp_replace(COALESCE(v_sale.buyer_phone, ''), '\D', '', 'g'), 3);

        RETURN QUERY SELECT
            v_sale.id,
            v_sale.buyer_name,
            v_masked_phone,
            v_sale.seller_student_code,
            v_sale.seller_name,
            v_sale.promo_code,
            v_sale.tickets_count,
            v_sale.ticket_numbers,
            v_sale.total_amount,
            v_sale.status,
            v_sale.created_at;
        RETURN;

    ELSIF v_type = 'ticket' THEN
        v_digits := regexp_replace(v_val, '\D', '', 'g');
        IF v_digits = '' OR length(v_digits) > 6 THEN
            RETURN;
        END IF;
        v_ticket_num := v_digits::integer;

        SELECT s.*
        INTO v_sale
        FROM public.sales s
        WHERE v_ticket_num = ANY(s.ticket_numbers)
        ORDER BY (s.status <> 'rejected') DESC, s.created_at DESC
        LIMIT 1;

        IF NOT FOUND THEN
            RETURN;
        END IF;

        -- Enmascarar nombre y teléfono desde PostgreSQL para que nadie los extraiga por API
        SELECT string_agg(LEFT(part, 1) || '***', ' ')
        INTO v_masked_name
        FROM unnest(regexp_split_to_array(TRIM(COALESCE(v_sale.buyer_name, '')), '\s+')) AS part
        WHERE part <> '';

        v_masked_phone := RIGHT(regexp_replace(COALESCE(v_sale.buyer_phone, ''), '\D', '', 'g'), 3);

        RETURN QUERY SELECT
            ''::text,
            COALESCE(v_masked_name, '***'),
            COALESCE(v_masked_phone, '***'),
            v_sale.seller_student_code,
            v_sale.seller_name,
            v_sale.promo_code,
            v_sale.tickets_count,
            v_sale.ticket_numbers,
            v_sale.total_amount,
            v_sale.status,
            v_sale.created_at;
        RETURN;
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.lookup_public_ticket(text, text) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 9. Lectura completa de ventas SOLO para sesiones autenticadas (CEIIS / Delegado)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_authorized_sales(p_session_token text)
RETURNS TABLE (
    id text,
    buyer_name text,
    buyer_phone text,
    seller_student_code text,
    seller_name text,
    promo_code text,
    tickets_count integer,
    ticket_numbers integer[],
    total_amount numeric,
    voucher_url text,
    notes text,
    status text,
    created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth record;
BEGIN
    SELECT st.student_code, st.role, st.promo_code
    INTO v_auth
    FROM public.user_sessions us
    JOIN public.students st ON UPPER(st.student_code) = UPPER(us.student_code)
    WHERE us.token = TRIM(COALESCE(p_session_token, ''))
      AND us.expires_at > now()
      AND st.role IN ('delegado', 'ceiis')
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;

    IF v_auth.role = 'ceiis' THEN
        RETURN QUERY
        SELECT
            s.id, s.buyer_name, s.buyer_phone, s.seller_student_code,
            s.seller_name, s.promo_code, s.tickets_count, s.ticket_numbers,
            s.total_amount, s.voucher_url, s.notes, s.status, s.created_at
        FROM public.sales s
        ORDER BY s.created_at DESC;
    ELSE
        RETURN QUERY
        SELECT
            s.id, s.buyer_name, s.buyer_phone, s.seller_student_code,
            s.seller_name, s.promo_code, s.tickets_count, s.ticket_numbers,
            s.total_amount, s.voucher_url, s.notes, s.status, s.created_at
        FROM public.sales s
        WHERE s.promo_code = v_auth.promo_code
        ORDER BY s.created_at DESC;
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_authorized_sales(text) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 10. Registro atómico y validado de venta: create_sale_safe
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_sale_safe(
    p_buyer_name text,
    p_buyer_phone text,
    p_seller_student_code text,
    p_promo_code text,
    p_tickets_count integer,
    p_voucher_url text,
    p_notes text DEFAULT NULL
)
RETURNS TABLE (
    id text,
    buyer_name text,
    buyer_phone text,
    seller_student_code text,
    seller_name text,
    promo_code text,
    tickets_count integer,
    ticket_numbers integer[],
    total_amount numeric,
    voucher_url text,
    notes text,
    status text,
    created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_seller record;
    v_seller_code text := UPPER(TRIM(COALESCE(p_seller_student_code, '')));
    v_promo text := TRIM(COALESCE(p_promo_code, ''));
    v_buyer_name text := UPPER(TRIM(COALESCE(p_buyer_name, '')));
    v_buyer_phone text := regexp_replace(COALESCE(p_buyer_phone, ''), '\D', '', 'g');
    v_voucher text := TRIM(COALESCE(p_voucher_url, ''));
    v_notes text := NULLIF(TRIM(COALESCE(p_notes, '')), '');
    v_tickets integer[];
    v_sale_id text;
    v_total numeric;
    v_now timestamptz := clock_timestamp();
BEGIN
    -- Bloqueo transaccional para evitar cruce/duplicación de boletos en envíos simultáneos
    PERFORM pg_advisory_xact_lock(hashtext('sales_ticket_allocation'));

    IF length(v_buyer_name) < 2 THEN
        RAISE EXCEPTION 'COMPRADOR_INVALIDO';
    END IF;

    IF length(v_buyer_phone) = 11 AND LEFT(v_buyer_phone, 2) = '51' THEN
        v_buyer_phone := SUBSTRING(v_buyer_phone FROM 3);
    END IF;
    IF v_buyer_phone !~ '^9\d{8}$' THEN
        RAISE EXCEPTION 'TELEFONO_INVALIDO';
    END IF;

    IF p_tickets_count IS NULL OR p_tickets_count < 1 OR p_tickets_count > 200 THEN
        RAISE EXCEPTION 'CANTIDAD_INVALIDA';
    END IF;

    -- Validar que el vendedor exista en students
    SELECT st.student_code, st.full_name, st.promo_code, COALESCE(st.role, 'ninguno') AS role
    INTO v_seller
    FROM public.students st
    WHERE UPPER(st.student_code) = v_seller_code
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'VENDEDOR_NO_ENCONTRADO';
    END IF;

    -- Validar que el código/promo pertenezca al vendedor (solo CEIIS puede elegir 'CEIIS' o su promo)
    IF v_seller.role = 'ceiis' THEN
        IF v_promo NOT IN ('CEIIS', v_seller.promo_code) THEN
            RAISE EXCEPTION 'PROMO_NO_COINCIDE';
        END IF;
    ELSE
        IF v_promo <> v_seller.promo_code THEN
            RAISE EXCEPTION 'PROMO_NO_COINCIDE';
        END IF;
    END IF;

    -- Validar voucher: debe ser URL del bucket vouchers con extensión de imagen o dataURL de imagen real >= 100 bytes
    IF NOT (
        v_voucher ~* '^https://hazmgfjnevtdtssthnso\.supabase\.co/storage/v1/object/public/vouchers/[A-Za-z0-9_.-]+\.(png|jpe?g|webp)$'
        OR v_voucher ~* '^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]{100,}$'
    ) THEN
        RAISE EXCEPTION 'VOUCHER_INVALIDO';
    END IF;

    -- Asignar los próximos boletos disponibles (del 1 al 2000) evitando colisiones con ventas activas
    WITH used AS (
        SELECT DISTINCT unnest(s.ticket_numbers) AS num
        FROM public.sales s
        WHERE s.status <> 'rejected'
    ),
    avail AS (
        SELECT gs AS num
        FROM generate_series(1, 2000) AS gs
        LEFT JOIN used u ON u.num = gs
        WHERE u.num IS NULL
        ORDER BY gs
        LIMIT p_tickets_count
    )
    SELECT array_agg(avail.num ORDER BY avail.num)
    INTO v_tickets
    FROM avail;

    IF COALESCE(array_length(v_tickets, 1), 0) < p_tickets_count THEN
        RAISE EXCEPTION 'NO_HAY_BOLETOS_DISPONIBLES';
    END IF;

    v_total := p_tickets_count * 3.00;
    v_sale_id := 'sale-' || floor(extract(epoch FROM v_now) * 1000)::bigint::text || '-' || substr(md5(gen_random_uuid()::text), 1, 4);

    INSERT INTO public.sales (
        id,
        buyer_name,
        buyer_phone,
        seller_student_code,
        seller_name,
        promo_code,
        tickets_count,
        ticket_numbers,
        total_amount,
        voucher_url,
        notes,
        status,
        created_at
    )
    VALUES (
        v_sale_id,
        v_buyer_name,
        v_buyer_phone,
        v_seller.student_code,
        UPPER(v_seller.full_name),
        v_promo,
        p_tickets_count,
        v_tickets,
        v_total,
        v_voucher,
        v_notes,
        'pending',
        v_now
    );

    RETURN QUERY SELECT
        v_sale_id,
        v_buyer_name,
        v_buyer_phone,
        v_seller.student_code,
        UPPER(v_seller.full_name),
        v_promo,
        p_tickets_count,
        v_tickets,
        v_total,
        v_voucher,
        v_notes,
        'pending'::text,
        v_now;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_sale_safe(text, text, text, text, integer, text, text) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 11. Cambio de estado seguro SOLO para CEIIS: update_sale_status_safe
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_sale_status_safe(
    p_session_token text,
    p_sale_id text,
    p_new_status text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_auth record;
    v_sale record;
    v_conflict boolean;
BEGIN
    SELECT st.student_code, st.role
    INTO v_auth
    FROM public.user_sessions us
    JOIN public.students st ON UPPER(st.student_code) = UPPER(us.student_code)
    WHERE us.token = TRIM(COALESCE(p_session_token, ''))
      AND us.expires_at > now()
      AND st.role = 'ceiis'
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'UNAUTHORIZED';
    END IF;

    IF p_new_status NOT IN ('pending', 'verified', 'rejected') THEN
        RAISE EXCEPTION 'ESTADO_INVALIDO';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('sales_ticket_allocation'));

    SELECT s.id, s.status, s.ticket_numbers
    INTO v_sale
    FROM public.sales s
    WHERE s.id = p_sale_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN false;
    END IF;

    -- Si se intenta reactivar una venta rechazada, verificar que sus boletos no hayan sido reasignados
    IF v_sale.status = 'rejected' AND p_new_status <> 'rejected' THEN
        SELECT EXISTS (
            SELECT 1
            FROM public.sales other
            WHERE other.id <> v_sale.id
              AND other.status <> 'rejected'
              AND other.ticket_numbers && v_sale.ticket_numbers
        ) INTO v_conflict;

        IF v_conflict THEN
            RAISE EXCEPTION 'BOLETOS_YA_REASIGNADOS';
        END IF;
    END IF;

    UPDATE public.sales s
    SET status = p_new_status
    WHERE s.id = p_sale_id;

    RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_sale_status_safe(text, text, text) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 12. Restringir tipos MIME y tamaño máximo del bucket 'vouchers'
-- ------------------------------------------------------------------------------
UPDATE storage.buckets
SET
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp'],
    file_size_limit = 5242880
WHERE id = 'vouchers';
