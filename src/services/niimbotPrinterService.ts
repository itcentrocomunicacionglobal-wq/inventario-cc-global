import type { LaptopAsset } from '../types';

/**
 * Known BLE UUIDs reported for NIIMBOT thermal label printers (B21 / B1 / D11 / D110 / B3S).
 * Proprietary binary raster protocol details are documented in docs/NIIMBOT_BLUETOOTH.md.
 */
export const NIIMBOT_BLE_SERVICE_UUID = 'e7810a71-73ae-499d-8c15-faa9aef0c3f2';
export const NIIMBOT_BLE_CHARACTERISTIC_UUID = 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f';

export const NIIMBOT_NAME_PREFIXES = ['NIIMBOT', 'B21', 'B1', 'B3S', 'D11', 'D110', 'D101'];

export type PrinterConnectionStatus =
  | 'unsupported'
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface NiimbotPrintResult {
  ok: boolean;
  printedCount: number;
  code:
    | 'PRINTED'
    | 'NOT_CONNECTED'
    | 'NO_VALID_LABELS'
    | 'PROTOCOL_DRIVER_PENDING'
    | 'PRINT_ERROR';
  message: string;
}

export interface NiimbotPrinterState {
  isSupported: boolean;
  status: PrinterConnectionStatus;
  deviceId: string | null;
  deviceName: string | null;
  hasGattService: boolean;
  hasWriteCharacteristic: boolean;
  protocolDriverReady: boolean;
  lastError: string | null;
  lastMessage: string | null;
  updatedAt: string | null;
}

/**
 * Decoupled adapter interface so the full proprietary NIIMBOT packet/raster driver
 * (e.g. @mmote/niimbluelib) can be registered in Visual Studio Code without rewriting UI components.
 */
export interface NiimbotPrinterAdapter {
  readonly driverName: string;
  connect(): Promise<{
    deviceId: string;
    deviceName: string;
    hasGattService: boolean;
    hasWriteCharacteristic: boolean;
  }>;
  disconnect(): Promise<void>;
  printLabels(assets: LaptopAsset[]): Promise<NiimbotPrintResult>;
}

// Minimal local Web Bluetooth types to avoid depending on global experimental DOM lib types.
interface BleCharacteristicLike {
  uuid: string;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  writeValue?: (data: BufferSource) => Promise<void>;
}

interface BleServiceLike {
  uuid: string;
  getCharacteristic(uuid: string): Promise<BleCharacteristicLike>;
}

interface BleGattServerLike {
  connected: boolean;
  connect(): Promise<BleGattServerLike>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<BleServiceLike>;
}

interface BleDeviceLike {
  id: string;
  name?: string;
  gatt?: BleGattServerLike;
  addEventListener(type: 'gattserverdisconnected', listener: () => void): void;
  removeEventListener(type: 'gattserverdisconnected', listener: () => void): void;
}

interface WebBluetoothLike {
  requestDevice(options: {
    filters?: Array<{ services?: string[]; namePrefix?: string }>;
    optionalServices?: string[];
  }): Promise<BleDeviceLike>;
}

function getWebBluetooth(): WebBluetoothLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as unknown as { bluetooth?: WebBluetoothLike };
  return nav.bluetooth ?? null;
}

export function isWebBluetoothSupported(): boolean {
  return getWebBluetooth() !== null;
}

/**
 * Builds the exact combined Code 128 payload: "SERIAL  CONSECUTIVO" (exact two spaces).
 * Example: "PF4GZBAY  35". Matches the physical NIIMBOT 50x30mm reference label.
 */
export function buildNiimbotBarcodePayload(asset: Pick<LaptopAsset, 'serial' | 'consecutiveNumber'>): string {
  const serial = (asset.serial || '').trim();
  const consecutive = String(asset.consecutiveNumber ?? '').trim();
  if (!serial) return consecutive;
  if (!consecutive) return serial;
  return `${serial}  ${consecutive}`;
}

type Listener = (state: NiimbotPrinterState) => void;

const listeners = new Set<Listener>();
let activeAdapter: NiimbotPrinterAdapter | null = null;
let connectedDevice: BleDeviceLike | null = null;
let connectedGattServer: BleGattServerLike | null = null;
let connectedCharacteristic: BleCharacteristicLike | null = null;

function createInitialState(): NiimbotPrinterState {
  const supported = isWebBluetoothSupported();
  return {
    isSupported: supported,
    status: supported ? 'disconnected' : 'unsupported',
    deviceId: null,
    deviceName: null,
    hasGattService: false,
    hasWriteCharacteristic: false,
    protocolDriverReady: activeAdapter !== null,
    lastError: null,
    lastMessage: null,
    updatedAt: null,
  };
}

let state: NiimbotPrinterState = createInitialState();

function emit(patch: Partial<NiimbotPrinterState>): void {
  state = {
    ...state,
    ...patch,
    isSupported: isWebBluetoothSupported(),
    protocolDriverReady: activeAdapter !== null,
    updatedAt: new Date().toISOString(),
  };
  for (const listener of listeners) {
    listener(state);
  }
}

function handleUnexpectedDisconnect(): void {
  connectedDevice = null;
  connectedGattServer = null;
  connectedCharacteristic = null;
  emit({
    status: isWebBluetoothSupported() ? 'disconnected' : 'unsupported',
    deviceId: null,
    deviceName: null,
    hasGattService: false,
    hasWriteCharacteristic: false,
    lastError: 'La impresora NIIMBOT se desconectó.',
    lastMessage: null,
  });
}

export function registerNiimbotAdapter(adapter: NiimbotPrinterAdapter | null): void {
  activeAdapter = adapter;
  emit({
    protocolDriverReady: adapter !== null,
  });
}

export function getNiimbotPrinterState(): NiimbotPrinterState {
  return state;
}

export function subscribeNiimbotPrinter(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
  };
}

export async function connectNiimbotPrinter(): Promise<NiimbotPrinterState> {
  if (activeAdapter) {
    emit({ status: 'connecting', lastError: null, lastMessage: 'Solicitando conexión con la impresora NIIMBOT...' });
    try {
      const info = await activeAdapter.connect();
      emit({
        status: 'connected',
        deviceId: info.deviceId,
        deviceName: info.deviceName,
        hasGattService: info.hasGattService,
        hasWriteCharacteristic: info.hasWriteCharacteristic,
        lastError: null,
        lastMessage: `Conectada a ${info.deviceName} (${activeAdapter.driverName}).`,
      });
      return state;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo conectar la impresora NIIMBOT.';
      emit({
        status: 'error',
        deviceId: null,
        deviceName: null,
        hasGattService: false,
        hasWriteCharacteristic: false,
        lastError: message,
        lastMessage: null,
      });
      throw new Error(message);
    }
  }

  const bt = getWebBluetooth();
  if (!bt) {
    const msg =
      'Este navegador no soporta Web Bluetooth. Use Chrome, Edge, Brave u Opera en HTTPS/localhost, o utilice el diálogo de impresión del navegador.';
    emit({
      status: 'unsupported',
      lastError: msg,
      lastMessage: null,
    });
    throw new Error(msg);
  }

  emit({
    status: 'connecting',
    lastError: null,
    lastMessage: 'Seleccione su impresora NIIMBOT en la ventana del navegador...',
  });

  try {
    const device = await bt.requestDevice({
      filters: [
        { services: [NIIMBOT_BLE_SERVICE_UUID] },
        ...NIIMBOT_NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
      ],
      optionalServices: [NIIMBOT_BLE_SERVICE_UUID],
    });

    if (!device.gatt) {
      throw new Error('El dispositivo seleccionado no expone un servidor GATT Bluetooth LE compatible.');
    }

    if (connectedDevice) {
      connectedDevice.removeEventListener('gattserverdisconnected', handleUnexpectedDisconnect);
    }

    device.addEventListener('gattserverdisconnected', handleUnexpectedDisconnect);
    const server = await device.gatt.connect();

    let hasGattService = false;
    let hasWriteCharacteristic = false;
    let characteristic: BleCharacteristicLike | null = null;

    try {
      const service = await server.getPrimaryService(NIIMBOT_BLE_SERVICE_UUID);
      hasGattService = true;
      try {
        characteristic = await service.getCharacteristic(NIIMBOT_BLE_CHARACTERISTIC_UUID);
        hasWriteCharacteristic = true;
      } catch {
        hasWriteCharacteristic = false;
      }
    } catch {
      hasGattService = false;
    }

    connectedDevice = device;
    connectedGattServer = server;
    connectedCharacteristic = characteristic;

    const displayName = device.name?.trim() || 'Impresora BLE NIIMBOT';
    const note = hasWriteCharacteristic
      ? `Canal Bluetooth GATT conectado a ${displayName}. Nota: el envío térmico directo requiere el controlador propietario (@mmote/niimbluelib) pendiente para Visual Studio Code.`
      : `Conectado a ${displayName} por Bluetooth, pero no se confirmó el servicio propietario NIIMBOT (${NIIMBOT_BLE_SERVICE_UUID}).`;

    emit({
      status: 'connected',
      deviceId: device.id,
      deviceName: displayName,
      hasGattService,
      hasWriteCharacteristic,
      lastError: null,
      lastMessage: note,
    });
    return state;
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Error al conectar por Bluetooth.';
    const isCancel =
      rawMsg.toLowerCase().includes('cancel') || rawMsg.toLowerCase().includes('user cancelled');
    const message = isCancel
      ? 'Selección de impresora cancelada por el usuario.'
      : `No se pudo establecer conexión Bluetooth: ${rawMsg}`;

    emit({
      status: connectedGattServer?.connected ? 'connected' : 'disconnected',
      lastError: isCancel ? null : message,
      lastMessage: isCancel ? message : null,
    });
    throw new Error(message);
  }
}

export async function disconnectNiimbotPrinter(): Promise<void> {
  try {
    if (activeAdapter) {
      await activeAdapter.disconnect();
    } else {
      if (connectedDevice) {
        connectedDevice.removeEventListener('gattserverdisconnected', handleUnexpectedDisconnect);
      }
      if (connectedGattServer?.connected) {
        connectedGattServer.disconnect();
      }
    }
  } finally {
    connectedDevice = null;
    connectedGattServer = null;
    connectedCharacteristic = null;
    emit({
      status: isWebBluetoothSupported() ? 'disconnected' : 'unsupported',
      deviceId: null,
      deviceName: null,
      hasGattService: false,
      hasWriteCharacteristic: false,
      lastError: null,
      lastMessage: 'Impresora desconectada.',
    });
  }
}

export async function sendLabelsViaBluetooth(assets: LaptopAsset[]): Promise<NiimbotPrintResult> {
  const valid = assets.filter((a) => a.serial.trim() && a.consecutiveNumber > 0);
  if (valid.length === 0) {
    const res: NiimbotPrintResult = {
      ok: false,
      printedCount: 0,
      code: 'NO_VALID_LABELS',
      message: 'No hay etiquetas válidas (serial y consecutivo requeridos) para imprimir.',
    };
    emit({ lastError: res.message, lastMessage: null });
    return res;
  }

  const genuinelyConnected =
    state.status === 'connected' && (activeAdapter !== null || Boolean(connectedGattServer?.connected));

  if (!genuinelyConnected) {
    const res: NiimbotPrintResult = {
      ok: false,
      printedCount: 0,
      code: 'NOT_CONNECTED',
      message: 'No hay ninguna impresora NIIMBOT conectada mediante Web Bluetooth.',
    };
    emit({ status: isWebBluetoothSupported() ? 'disconnected' : 'unsupported', lastError: res.message, lastMessage: null });
    return res;
  }

  if (activeAdapter) {
    try {
      const res = await activeAdapter.printLabels(valid);
      emit({
        lastError: res.ok ? null : res.message,
        lastMessage: res.ok ? res.message : null,
      });
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al enviar trabajo a la impresora.';
      emit({ lastError: message, lastMessage: null });
      return {
        ok: false,
        printedCount: 0,
        code: 'PRINT_ERROR',
        message,
      };
    }
  }

  // Honest behavior: NEVER simulate a successful thermal print job when only raw BLE GATT is active.
  const deviceLabel = state.deviceName || 'NIIMBOT';
  const hasChannel = Boolean(connectedCharacteristic);
  const res: NiimbotPrintResult = {
    ok: false,
    printedCount: 0,
    code: 'PROTOCOL_DRIVER_PENDING',
    message: hasChannel
      ? `Impresora "${deviceLabel}" conectada vía GATT, pero el controlador de protocolo binario NIIMBOT (@mmote/niimbluelib) aún no está integrado en este entorno. No se envió impresión simulada. Use el diálogo de impresión del navegador o complete la integración en Visual Studio Code.`
      : `El dispositivo "${deviceLabel}" está emparejado por GATT, pero no expuso la característica de escritura NIIMBOT (${NIIMBOT_BLE_CHARACTERISTIC_UUID}). No se envió impresión.`,
  };
  emit({ lastError: res.message, lastMessage: null });
  return res;
}
