import { useCallback, useEffect, useState } from 'react';
import type { LaptopAsset } from '../types';
import {
  connectNiimbotPrinter,
  disconnectNiimbotPrinter,
  getNiimbotPrinterState,
  sendLabelsViaBluetooth,
  subscribeNiimbotPrinter,
  type NiimbotPrinterState,
  type NiimbotPrintResult,
} from '../services/niimbotPrinterService';

export function useNiimbotPrinter() {
  const [printer, setPrinter] = useState<NiimbotPrinterState>(() => getNiimbotPrinterState());

  useEffect(() => {
    return subscribeNiimbotPrinter(setPrinter);
  }, []);

  const connect = useCallback(() => connectNiimbotPrinter(), []);
  const disconnect = useCallback(() => disconnectNiimbotPrinter(), []);
  const printLabels = useCallback(
    (assets: LaptopAsset[]): Promise<NiimbotPrintResult> => sendLabelsViaBluetooth(assets),
    []
  );

  return {
    ...printer,
    isConnected: printer.status === 'connected',
    isConnecting: printer.status === 'connecting',
    connect,
    disconnect,
    printLabels,
  };
}
