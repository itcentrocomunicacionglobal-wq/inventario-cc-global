# Integración Web Bluetooth e Impresión Térmica NIIMBOT (50 × 30 mm)

## 1. Formato de Etiqueta Implementado

- **Tamaño físico obligatorio:** `50 × 30 mm` (`.niimbot-label-print` en `src/index.css`).
- **Tipo de código:** Código de barras lineal **Code 128** horizontal (generado con `jsbarcode`). No se utiliza código QR.
- **Cadena codificada:** `<SERIAL> <CONSECUTIVO>` (ejemplo: `HK4D3R1 160`).
  - Separador inequívoco: un único espacio (` `).
  - Compatible con lectores USB de código de barras en `Inventario General` y `Conteo Físico`.
- **Texto visible:** Exclusivamente `SERIAL: <valor>` y `CONSECUTIVO: <valor>` con fondo blanco, barras negras y texto negro.

## 2. Arquitectura Desacoplada

- `src/services/niimbotPrinterService.ts`:
  - Gestiona descubrimiento y conexión real mediante **Web Bluetooth (`navigator.bluetooth.requestDevice`)**.
  - Expone la interfaz `NiimbotPrinterAdapter` y el método `registerNiimbotAdapter(adapter)` para conectar el controlador térmico propietario en Visual Studio Code **sin reescribir la interfaz**.
  - **Regla de honestidad:**
    - Estar emparejado en la configuración Bluetooth de Windows **NO** se considera una conexión activa de la aplicación web.
    - La aplicación **NO** simula impresiones exitosas cuando no hay sesión real o cuando falta el controlador de paquetes binarios.
- `src/hooks/useNiimbotPrinter.ts`:
  - Sincroniza el estado real de conexión entre `Inventario General`, `Etiquetas NIIMBOT` y el modal de previsualización.

## 3. Compatibilidad de Navegadores (Web Bluetooth)

| Navegador / Plataforma | Soporte Web Bluetooth |
| --- | --- |
| Google Chrome (Windows / macOS / Linux / Android) | Soportado (HTTPS o `localhost`) |
| Microsoft Edge (Windows / macOS) | Soportado (HTTPS o `localhost`) |
| Brave / Opera (Chromium) | Soportado (requiere permisos Bluetooth) |
| Mozilla Firefox | No soportado de forma nativa |
| Safari (macOS / iOS) | No soportado de forma nativa (en iOS requiere navegadores dedicados como Bluefy) |

## 4. Parámetros BLE y Protocolo Propietario NIIMBOT

- **Service UUID:** `e7810a71-73ae-499d-8c15-faa9aef0c3f2`
- **Characteristic UUID (NOTIFY / WRITE_NO_RESPONSE):** `bef8d6c9-9c21-4c9e-b632-bd58c1009f9f`
- **Trama binaria base:** `[0x55, 0x55, cmd, len, ...data, crcXOR, 0xAA, 0xAA]`
- **Resolución típica:**
  - `B21 / B1 / D11 / D110`: ~203 DPI (50 × 30 mm ≈ `400 × 240 px` en mapa de bits monocromo).
  - Variantes Pro / H: ~300 DPI.

## 5. Integración Completa en Visual Studio Code

Para habilitar impresión térmica directa sin pasar por el diálogo del navegador:

1. Instalar la librería comunitaria del protocolo propietario:
   ```bash
   npm install @mmote/niimbluelib
   ```
2. Crear un adaptador que implemente `NiimbotPrinterAdapter` (`connect`, `disconnect`, `printLabels`):
   - Renderizar cada etiqueta (`50 × 30 mm`) en un `<canvas>` monocromo con `JsBarcode` (Code 128) + `SERIAL:` + `CONSECUTIVO:`.
   - Codificar el canvas con `ImageEncoder.encodeCanvas(...)` de `@mmote/niimbluelib` y enviar la tarea usando `NiimbotBluetoothClient`.
3. Registrar el adaptador al iniciar la aplicación mediante `registerNiimbotAdapter(miAdaptador)`.
4. Mientras el adaptador no esté registrado, la aplicación mantiene disponible la **previsualización 50 × 30 mm** y el **diálogo de impresión del navegador**.
