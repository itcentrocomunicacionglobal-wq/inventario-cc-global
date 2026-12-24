export function normalizeText(value: string | undefined | null): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizeSerial(serial: string | undefined | null): string {
  if (!serial) return '';
  return serial.trim().toUpperCase();
}

export function normalizeCedula(raw: string | undefined | null): string {
  if (!raw) return '';
  const cleaned = raw.trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (cleaned.length === 14) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 9)}-${cleaned.slice(9, 14)}`;
  }
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export const CEDULA_REGEX = /^\d{3}-\d{6}-\d{4}[A-Z]$/;

export function isValidCedula(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const normalized = normalizeCedula(raw);
  return CEDULA_REGEX.test(normalized);
}

/**
 * Masks a cedula for audit logs so the full national ID is never written unnecessarily into technical logs.
 * Example: "001-123456-1234A" -> "001-******-**34A".
 */
export function maskCedulaForAudit(raw: string | undefined | null): string {
  const value = normalizeCedula(raw);
  if (!CEDULA_REGEX.test(value)) return value ? '[FORMATO INVÁLIDO]' : '';
  return `${value.slice(0, 3)}-******-**${value.slice(13)}`;
}

/**
 * Formats user typing into the canonical 000-000000-0000A mask while auto-uppercasing the trailing letter.
 */
export function formatCedulaInput(raw: string): string {
  const upper = raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
  let digits = '';
  let letter = '';
  for (const ch of upper) {
    if (digits.length < 13 && /[0-9]/.test(ch)) {
      digits += ch;
    } else if (digits.length === 13 && /[A-Z]/.test(ch) && !letter) {
      letter = ch;
    }
  }
  const b1 = digits.slice(0, 3);
  const b2 = digits.slice(3, 9);
  const b3 = digits.slice(9, 13) + letter;
  if (digits.length <= 3) return b1;
  if (digits.length <= 9) return `${b1}-${b2}`;
  return `${b1}-${b2}-${b3}`;
}

/**
 * Strict validation for saving a collaborator's cedula.
 * Requires exact format 000-000000-0000A (converts trailing lowercase letter to uppercase).
 */
export function validateStrictCedula(raw: string | undefined | null): {
  valid: boolean;
  formatted: string;
  error?: string;
} {
  const trimmed = (raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!trimmed) {
    return {
      valid: false,
      formatted: '',
      error: 'Ingrese el número de cédula en formato exacto 000-000000-0000A.',
    };
  }

  let candidate = trimmed;
  if (/^\d{13}[A-Z]$/.test(trimmed)) {
    candidate = `${trimmed.slice(0, 3)}-${trimmed.slice(3, 9)}-${trimmed.slice(9, 14)}`;
  }

  if (!CEDULA_REGEX.test(candidate)) {
    return {
      valid: false,
      formatted: candidate,
      error: 'Formato inválido. Use exactamente 000-000000-0000A (3 dígitos, guion, 6 dígitos, guion, 4 dígitos y 1 letra final).',
    };
  }

  return { valid: true, formatted: candidate };
}

export function parseBrandAndModel(combined: string): { brand: string; exactModel: string } {
  const cleaned = (combined || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return { brand: 'SIN MARCA', exactModel: 'SIN MODELO' };

  const upper = cleaned.toUpperCase();
  if (upper.startsWith('DELL')) {
    return { brand: 'Dell', exactModel: cleaned };
  }
  if (upper.startsWith('HEWLETT-PACKARD') || upper.startsWith('HP')) {
    return { brand: 'HP', exactModel: cleaned };
  }
  if (upper.startsWith('LENOVO')) {
    return { brand: 'Lenovo', exactModel: cleaned };
  }
  if (upper.startsWith('GPU COMPANY') || upper.startsWith('GATEWAY')) {
    return { brand: 'Gateway', exactModel: cleaned };
  }
  if (upper.startsWith('TOSHIBA')) {
    return { brand: 'Toshiba', exactModel: cleaned };
  }
  if (upper.startsWith('ACER')) {
    return { brand: 'Acer', exactModel: cleaned };
  }
  if (upper.startsWith('ASUS')) {
    return { brand: 'Asus', exactModel: cleaned };
  }
  if (upper.startsWith('APPLE') || upper.startsWith('MACBOOK')) {
    return { brand: 'Apple', exactModel: cleaned };
  }
  const firstWord = cleaned.split(' ')[0];
  return { brand: firstWord || 'Otra', exactModel: cleaned };
}

const CANONICAL_BRANDS: Record<string, string> = {
  dell: 'Dell',
  'dell inc': 'Dell',
  'dell inc.': 'Dell',
  hp: 'HP',
  'hewlett-packard': 'HP',
  'hewlett packard': 'HP',
  lenovo: 'Lenovo',
  gateway: 'Gateway',
  'gpu company': 'Gateway',
  toshiba: 'Toshiba',
  acer: 'Acer',
  asus: 'Asus',
  apple: 'Apple',
  macbook: 'Apple',
  samsung: 'Samsung',
  microsoft: 'Microsoft',
  msi: 'MSI',
  huawei: 'Huawei',
  xiaomi: 'Xiaomi',
  lg: 'LG',
  sony: 'Sony',
  fujitsu: 'Fujitsu',
  gigabyte: 'Gigabyte',
  alienware: 'Alienware',
  razer: 'Razer',
  ibm: 'IBM',
};

/**
 * Normalizes a brand name for consistent statistics and display without mutating stored records.
 * Example: "DELL", "dell", "  Dell  " -> "Dell".
 */
export function normalizeBrandDisplay(rawBrand?: string | null, rawModel?: string | null): string {
  const cleaned = (rawBrand || '').trim().replace(/\s+/g, ' ');
  const key = cleaned.toLowerCase();
  if (!key || key === 'sin marca' || key === 'n/a' || key === '-') {
    // Attempt inference only if exactModel starts with a known brand prefix
    const modelLead = (rawModel || '').trim().replace(/\s+/g, ' ');
    if (modelLead) {
      const upperModel = modelLead.toUpperCase();
      if (upperModel.startsWith('DELL')) return 'Dell';
      if (upperModel.startsWith('HEWLETT-PACKARD') || upperModel.startsWith('HP ')) return 'HP';
      if (upperModel.startsWith('LENOVO')) return 'Lenovo';
      if (upperModel.startsWith('TOSHIBA')) return 'Toshiba';
      if (upperModel.startsWith('ACER')) return 'Acer';
      if (upperModel.startsWith('ASUS')) return 'Asus';
      if (upperModel.startsWith('APPLE') || upperModel.startsWith('MACBOOK')) return 'Apple';
      if (upperModel.startsWith('GATEWAY')) return 'Gateway';
    }
    return 'Sin marca';
  }
  if (CANONICAL_BRANDS[key]) return CANONICAL_BRANDS[key];
  // Consistent title-case for unknown brands so casing variants merge cleanly
  return cleaned
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

/**
 * Extracts a clean display model combined with its normalized brand, e.g. "Dell Latitude 5500",
 * "Lenovo 82V6", or marks it as unspecified when no model exists.
 */
export function buildFullModelInfo(
  rawBrand?: string | null,
  rawModel?: string | null
): { brand: string; modelPart: string; fullModel: string; isUnspecified: boolean } {
  const brand = normalizeBrandDisplay(rawBrand, rawModel);
  const baseModel = extractShortModel(rawModel || '').trim();
  const lower = baseModel.toLowerCase();

  if (
    !baseModel ||
    lower === 'sin modelo' ||
    lower === 'modelo no especificado' ||
    lower === 'n/a' ||
    lower === '-' ||
    lower === brand.toLowerCase()
  ) {
    return {
      brand,
      modelPart: '',
      fullModel: `${brand} Modelo no especificado`,
      isUnspecified: true,
    };
  }

  // Strip duplicate leading brand prefix (including Hewlett-Packard for HP)
  let stripped = baseModel;
  const brandEscaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  stripped = stripped.replace(new RegExp(`^${brandEscaped}\\s+`, 'i'), '').trim();
  if (brand === 'HP') {
    stripped = stripped.replace(/^HEWLETT[-\s]?PACKARD\s+/i, '').trim();
  }
  if (brand === 'Dell') {
    stripped = stripped.replace(/^DELL\s+INC\.?\s+/i, '').trim();
  }

  if (!stripped || stripped.toLowerCase() === brand.toLowerCase()) {
    return {
      brand,
      modelPart: '',
      fullModel: `${brand} Modelo no especificado`,
      isUnspecified: true,
    };
  }

  const normalizedPart = stripped.replace(/\s+/g, ' ');
  return {
    brand,
    modelPart: normalizedPart,
    fullModel: brand === 'Sin marca' ? normalizedPart : `${brand} ${normalizedPart}`,
    isUnspecified: false,
  };
}

export function extractShortModel(exactModel: string): string {
  const s = (exactModel || '').trim();
  if (!s) return '';
  // Trim CPU / RAM / purchase suffixes for cleaner chart grouping while keeping exactModel intact on the asset
  const cut = s.split(/\s+(?:Intel\(R\)|INTEL\s+CORE|core\s+i|COREI|AMD\s+|Ryzen\s+)/i)[0].trim();
  return cut.replace(/\s+/g, ' ').slice(0, 48) || s.slice(0, 48);
}

export function isValidImageFile(file: File): { valid: boolean; error?: string } {
  const allowedMimes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  const mime = (file.type || '').toLowerCase().trim();
  const nameLower = (file.name || '').toLowerCase();
  const hasAllowedExt = /\.(png|jpe?g|webp)$/.test(nameLower);

  if (!allowedMimes.includes(mime) && !(mime === '' && hasAllowedExt)) {
    return {
      valid: false,
      error: 'Formato no permitido. Solo se aceptan imágenes PNG, JPG, JPEG o WEBP.',
    };
  }
  if (file.size <= 0) {
    return {
      valid: false,
      error: 'El archivo de imagen está vacío.',
    };
  }
  if (file.size > 10 * 1024 * 1024) {
    return {
      valid: false,
      error: 'La imagen supera el tamaño máximo permitido (10 MB).',
    };
  }
  return { valid: true };
}

export function isValidDepartmentLeader(dept: string | undefined | null): boolean {
  const n = normalizeText(dept);
  return (
    n.includes('lider') ||
    n.includes('sub lider') ||
    n.includes('gerente') ||
    n.includes('supervisor') ||
    n.includes('组长') ||
    n.includes('经理')
  );
}
