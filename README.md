<div align="center">

# Gran Rifa FIIS — Sistema Digital de Rifas

**Plataforma web oficial de venta, emisión de boletos digitales, ranking en tiempo real y verificación de vouchers para la Facultad de Ingeniería Industrial y de Sistemas (FIIS - UNI).**

Impulsado por el **CEIIS - UNI** · Diseñado y desarrollado por **Leonel Cruzado**

[![Astro](https://img.shields.io/badge/Astro-7.x-BC52EE?style=for-the-badge&logo=astro&logoColor=white)](https://astro.build/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=000000)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_%2B_Storage-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Vercel](https://img.shields.io/badge/Vercel-Deploy-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)

</div>

---

## ¿Qué es?

**Gran Rifa FIIS** es una aplicación web integral creada para digitalizar de principio a fin la gestión de rifas universitarias organizadas por el **Centro de Estudiantes de Ingeniería Industrial y de Sistemas (CEIIS - UNI)**.

Reemplaza los talonarios físicos y las hojas de cálculo manuales por un sistema unificado donde cada estudiante de la facultad puede registrar ventas por su código de ingreso, generar boletos virtuales automáticamente, compartir comprobantes por WhatsApp y permitir que los delegados y la directiva supervisen la recaudación en tiempo real.

---

## Propósito

- **Transparencia y trazabilidad:** centralizar cada venta con su número correlativo único, vendedor responsable, comprobante de pago (voucher) y estado de verificación.
- **Cero duplicidades ni errores manuales:** asignar números de boletos de forma atómica en base de datos, evitando colisiones incluso cuando decenas de vendedores registran ventas al mismo tiempo.
- **Competencia sana entre códigos:** ofrecer un ranking en vivo por código de ingreso y destacar al estudiante mejor vendedor de la facultad.
- **Experiencia rápida en móvil y escritorio:** interfaz responsiva, ligera y lista para usar desde cualquier celular durante la campaña.

---

## Uso

La plataforma cuenta con rutas diferenciadas según el rol de cada usuario:

| Ruta | Destinatario | Funcionalidad principal |
| :--- | :--- | :--- |
| `/` | Público general | Portada con ganadores oficiales del sorteo, premios de la rifa, canal oficial de recaudación y códigos participantes. |
| `/vender` | Estudiantes vendedores | Registro de ventas seleccionando código de ingreso, validación por código UNI, carga de voucher y generación automática del boleto virtual + enlace de WhatsApp. |
| `/ranking` | Público general | Tablero en tiempo real con el **Vendedor N° 1**, avance global de la facultad y tarjetas por cada código y CEIIS. |
| `/consultar` | Compradores | Verificador oficial de boletos por número de boleto, celular o ID de venta (con enmascaramiento de privacidad). |
| `/panel` | Delegados y CEIIS | Puerta de acceso autenticada que redirige automáticamente al panel correspondiente según el rol. |
| `/delegados` | Delegados de código | Supervisión en solo lectura de las ventas y vendedores pertenecientes exclusivamente a su código. |
| `/admin` | Directiva CEIIS | Control total: aprobación/rechazo de vouchers, navegación con teclado, vista de vendedores, cierre/apertura global de ventas, exportación a CSV y copiado/descarga de lista de boletos `.txt`. |

---

## Manejo

### Gestión operativa
- **Flujo de estados:** cada venta nace como `Pendiente` y es validada por el equipo CEIIS revisando el voucher adjunto para pasar a `Aprobada` o `Rechazada`.
- **Control global de ventas:** la directiva puede abrir o cerrar el registro de ventas en tiempo real desde el panel administrativo.
- **Reportes para sorteo y auditoría:**
  - **Exportar CSV:** descarga segura de los registros filtrados para respaldo y control.
  - **Copiar / `.txt`:** genera la lista numerada y ordenada de boletos vendidos respetando los filtros activos, lista para el sorteo.

### Seguridad
- **Credenciales aisladas:** gestión de claves exclusivamente mediante variables de entorno, sin secretos en el repositorio.
- **Acceso controlado a datos:** políticas de seguridad en base de datos y permisos diferenciados según rol.
- **Autenticación y cabeceras:** contraseñas cifradas, sesiones temporales y cabeceras de seguridad HTTP en producción.

---

## Stack Tecnológico

- **Framework Web:** [Astro 7](https://astro.build/) (arquitectura de islas + generación estática rápida)
- **Interactividad UI:** [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- **Estilos:** [Tailwind CSS v4](https://tailwindcss.com/) con tema oscuro neón personalizado y diseño responsivo
- **Backend & Base de Datos:** [Supabase](https://supabase.com/) (PostgreSQL y almacenamiento de archivos)
- **Iconografía y Efectos:** [Lucide React](https://lucide.dev/), `canvas-confetti`
- **Despliegue:** [Vercel](https://vercel.com/)

---

## Estructura del Proyecto

Los componentes están organizados de forma modular por página para mantener cada vista limpia y mantenible:

```text
src/
├── assets/                 # Imágenes optimizadas (.webp) de premios, códigos y boletos
├── components/
│   ├── index/              # Secciones y cards del Home (Winners, Hero, Plin, Prizes, Codes)
│   ├── ranking/            # Leaderboard, TopSellerCard, GlobalProgressBanner, PromoRankingCard
│   ├── vender/             # Formulario de registro de ventas (SellerRegistrationForm)
│   ├── consultar/          # Verificador público de boletos (TicketViewer)
│   ├── panel/              # Puerta de acceso autenticada (PanelGateway)
│   ├── admin/              # Panel general de administración CEIIS (AdminDashboard)
│   ├── delegados/          # Panel de supervisión por código (DelegateDashboard)
│   └── shared/             # Componentes compartidos (LoginForm, VirtualTicketCard)
├── data/                   # Constantes y configuración base de códigos
├── layouts/                # Layout principal con navbar responsiva animada y footer
├── lib/                    # Configuración del cliente de base de datos
├── pages/                  # Rutas de la aplicación (index, vender, ranking, consultar, panel, etc.)
├── styles/                 # Estilos globales y utilidades Tailwind v4
├── types/                  # Definiciones de tipos TypeScript
└── utils/                  # Utilidades de sesión, datos y recursos
```
