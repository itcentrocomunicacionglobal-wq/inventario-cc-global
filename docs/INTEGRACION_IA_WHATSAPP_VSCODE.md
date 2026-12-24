# INVENTARIO CC-GLOBAL — Requisitos Reservados para Visual Studio Code

Esta etapa cierra el **frontend y la experiencia funcional**. No se ejecutan ni simulan conexiones de Inteligencia Artificial, WhatsApp, Django REST Framework ni MySQL dentro de este entorno.

## 1. Futuro Asistente Inteligente de Excel Rouji

Contrato TypeScript preparado en: `src/types/integrationContracts.ts` (`RoujiAssistantContract`).

Requisitos a implementar en Visual Studio Code:
- Interpretación de archivos Excel reales (`.xlsx`, `.xls`, `.csv`).
- Detección automática de columnas en chino y sus equivalencias.
- Extracción de: número de serie, departamento, usuario, estado/condición y comentario.
- Comparación contra el inventario actual.
- Detección de altas, cambios y bajas.
- Vista previa de diferencias antes de confirmar cambios.
- Sincronización con la campanita central (`ingestExternalTask` en `src/services/taskService.ts`), respetando la ventana de deduplicación de 72 horas por `(serial, movementType)`.

## 2. Futuro Asistente de WhatsApp Global RH&IT

Contrato TypeScript preparado en: `src/types/integrationContracts.ts` (`WhatsAppAssistantContract`).

Requisitos a implementar en Visual Studio Code:
- Conexión real y prueba de estado (credenciales únicamente en el backend).
- Filtro anti-ruido para descartar mensajes irrelevantes.
- Interpretación de mensajes operativos y diccionario de errores ortográficos.
- Identificación de asignaciones, cambios, bajas, renuncias y préstamos.
- Interpretación de fotografías y vinculación con colaboradores y seriales.
- Edición y eliminación de solicitudes.
- Reacción 👍 como confirmación.
- Sincronización con la campanita central (`ingestExternalTask`) sin duplicar solicitudes ya ingresadas desde Excel Rouji.

## 3. Firma Digital Futura en Teletrabajo

Los documentos imprimibles (`src/pages/DocumentsPage.tsx`) conservan visualmente el orden requerido para firma digital (sin simular integración real):
1. Usuario
2. RRHH
3. Responsable de IT

## 4. Migración de Persistencia

- Sustituir `src/services/db/indexedDbRepository.ts` por llamadas REST autenticadas contra Django + MySQL conservando las interfaces de `src/services/*`.
- Los respaldos `.sql` exportables desde `Respaldos` están listos para importación en MySQL.
