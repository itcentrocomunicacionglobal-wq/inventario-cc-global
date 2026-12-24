/**
 * Extension contracts reserved for future backend & AI integrations in Visual Studio Code
 * (Django REST Framework + MySQL + Intelligent Rouji Excel Assistant + WhatsApp Global RH&IT).
 *
 * NOTE: No live AI or WhatsApp connection is implemented in this frontend stage.
 * Incoming events should call `ingestExternalTask` in `src/services/taskService.ts`
 * so the NotificationBellDrawer applies 72-hour deduplication automatically.
 */
import type { TaskMovementType } from './extended';

export interface RoujiDiffRow {
  rowIndex: number;
  serial: string;
  department: string;
  collaboratorName: string;
  rawStatus: string;
  comment: string;
  detectedChange: 'ALTA' | 'CAMBIO' | 'BAJA' | 'SIN_CAMBIOS';
  differences?: Record<string, { before: string; after: string }>;
}

export interface RoujiAssistantContract {
  parseExcelFile(file: File): Promise<RoujiDiffRow[]>;
  detectChineseColumns(headers: string[]): Record<string, string>;
  compareAgainstInventory(rows: RoujiDiffRow[]): Promise<RoujiDiffRow[]>;
  syncConfirmedChangesToBell(rows: RoujiDiffRow[]): Promise<number>;
}

export interface WhatsAppParsedMessage {
  externalMessageId: string;
  senderPhone: string;
  receivedAtISO: string;
  movementType: TaskMovementType;
  collaboratorName?: string;
  cedula?: string;
  serial?: string;
  consecutiveNumber?: string;
  photoUrl?: string;
  rawText: string;
  isNoise: boolean;
  confirmedByThumbsUp: boolean;
  missingDataReason?: string;
}

export interface WhatsAppAssistantContract {
  checkConnectionStatus(): Promise<{ connected: boolean; lastPingISO?: string }>;
  parseMessage(rawText: string, mediaUrl?: string): Promise<WhatsAppParsedMessage>;
  applySpellingDictionary(text: string): string;
  syncMessageToBell(msg: WhatsAppParsedMessage): Promise<void>;
}
