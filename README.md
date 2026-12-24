# INVENTARIO CC-GLOBAL

Sistema empresarial de gestión de activos tecnológicos para **Global Comunicaciones** (IT & Recursos Humanos).

## Tecnologías

- React 19 + TypeScript + Vite
- Tailwind CSS v4 (paleta Dark Modern Blue)
- React Router (`react-router-dom`)
- Lucide React, Recharts, SheetJS (`xlsx`), `qrcode`
- Context API + Servicios desacoplados sobre **IndexedDB (esquema v2)**

## Acceso Inicial

- **Usuario:** `ama`
- **Contraseña inicial:** `123` (almacenada como hash PBKDF2-SHA256 con sal aleatoria por usuario)
- El sistema exige cambiar la contraseña obligatoriamente en el primer inicio de sesión.

## Roles y Permisos

- **SUPER_ADMIN** (único activo permitido): acceso completo, gestión de usuarios, restauración de respaldos y eliminación definitiva en papelera.
- **IT**: inventario, importación CSV/Excel, asignaciones, préstamos, garantías, mantenimiento, conteo físico, auditoría física, etiquetas NIIMBOT, exportación Excel y generación de respaldos.
- **RRHH**: consulta de inventario, liberación de equipos, bajas/renuncias, teletrabajo, condición de líderes, reporte de pérdidas y documentos imprimibles.

## Reglas de Integridad Implementadas

1. **Exactamente 3 estados principales:** `ASIGNADO`, `DISPONIBLE`, `MANTENIMIENTO_INTERIOR`.
2. **6 indicadores independientes no excluyentes:** `isLoaned`, `isWarranty`, `telework.isActive`, `isLeader`, `isLost`, `missingPhotoAlert`.
3. **Zona horaria oficial:** `America/Managua` (reloj en vivo en barra superior y sellos de auditoría).
4. **Serial único y normalizado** en mayúsculas; **consecutivo automático** no reutilizable mientras el equipo permanezca en papelera.
5. **Validación de cédula:** formato `000-000000-0000A`.
6. **Idiomas sin recarga:** Español (`ES`), English (`EN`) y 中文 (`ZH`).

## Módulos Implementados (Etapa 1)

- Dashboard interactivo con gráficos Recharts y navegación por filtro.
- Inventario General con búsqueda avanzada, paginación (10–1000), ficha detallada, fotografía de asociado y edición silenciosa separada.
- Importación CSV/Excel con drag-and-drop, carga directa de `roujie_bd8c318a.csv` (657 registros), mapeo editable, equivalencias de estado, vista previa de conflictos/errores y descarga de errores.
- Asignaciones, cambio rápido atómico, liberaciones y bajas/renuncias bloqueadas ante equipos activos.
- Préstamos temporales (sin alterar estado principal).
- Garantías con alertas de vencimiento (90/60/30/15/vencida), reclamaciones y adjuntos locales.
- Mantenimiento Interior (M&G) con KPIs, diagnósticos, repuestos, equipo de respaldo y cierre controlado.
- Equipos perdidos e incidencias con línea de tiempo y recuperación física.
- Teletrabajo con alertas de vigencia e historial.
- Líderes con historial de cambios.
- Documentos imprimibles tamaño Carta (Acta de Entrega, Acta de Devolución, Hoja de Control de Firmas).
- Etiquetas NIIMBOT 50×30 mm con QR estable (`CCGLOBAL|id|serial|consecutivo`).
- Conteo Físico con escáner USB y Auditoría Física con conciliación y acta imprimible.
- Historial/Auditoría global, Reportes `.xlsx`, Papelera, Usuarios, Respaldos JSON (sin contraseñas ni tokens) y Configuración.

## Limitaciones de Persistencia Local y Respaldos

Los datos se almacenan localmente en **IndexedDB** dentro del navegador. Para proteger la información antes de migrar a un servidor central, utilice regularmente el módulo **Respaldos** para descargar una copia JSON.

## Integraciones Diferidas a Etapa 2 (Visual Studio Code)

- **Asistente WhatsApp Global RH&IT** (webhook y envío de notificaciones).
- **Sincronización automática Rouji** vía API programada.
- **Funciones de inteligencia artificial / OCR**.
- **Almacenamiento centralizado de imágenes y documentos**.

## Evolución a Python / Django REST Framework + MySQL

La lógica de negocio reside en `src/services/` y accede al almacenamiento únicamente a través de `src/services/db/indexedDbRepository.ts`. Para migrar a Django REST Framework + MySQL basta con implementar los endpoints REST equivalentes con autenticación JWT y reemplazar el adaptador de repositorio conservando intactas las vistas y reglas de UI.
