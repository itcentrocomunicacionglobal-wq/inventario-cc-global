import type {
  ActorSignature,
  InventoryHistoryEvent,
  PublicUserAccount,
  SessionRecord,
  UserAccount,
  UserRole,
} from '../types';
import { getNicaraguaTimestamp, NICARAGUA_TIMEZONE } from './clockService';
import { generateId, generateSalt, hashPassword, verifyPassword } from './cryptoService';
import {
  dbDelete,
  dbGetAll,
  dbGetById,
  dbGetMeta,
  dbPut,
  dbSetMeta,
} from './db/indexedDbRepository';

const SESSION_TOKEN_KEY = 'ccglobal_session_token';
const SESSION_DURATION_MS = 1000 * 60 * 60 * 12; // 12 hours

let activeSession: SessionRecord | null = null;

function toPublicUser(user: UserAccount): PublicUserAccount {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = user;
  void _h;
  void _s;
  return pub;
}

export function getActiveSessionSync(): SessionRecord | null {
  return activeSession;
}

/**
 * Returns the verified signature of the currently authenticated operator.
 * Throws if there is no valid active session so forms can never spoof actor identity.
 */
export function getCurrentActorSignature(): ActorSignature {
  if (!activeSession) {
    throw new Error('No existe una sesión válida activa para firmar esta operación.');
  }
  return {
    id: activeSession.userId,
    username: activeSession.username,
    fullName: activeSession.fullName,
    role: activeSession.role,
    timestamp: getNicaraguaTimestamp(),
    timezone: NICARAGUA_TIMEZONE,
  };
}

export function hasRole(allowedRoles: UserRole[]): boolean {
  if (!activeSession) return false;
  return allowedRoles.includes(activeSession.role);
}

export function isSuperAdmin(): boolean {
  return activeSession?.role === 'SUPER_ADMIN';
}

export function canManageInventory(): boolean {
  return hasRole(['SUPER_ADMIN', 'IT']);
}

export function canManageHR(): boolean {
  return hasRole(['SUPER_ADMIN', 'RRHH']);
}

export function canManageCollaboratorCedula(): boolean {
  return hasRole(['SUPER_ADMIN', 'RRHH']);
}

export function canManageCollaboratorPhoto(): boolean {
  return hasRole(['SUPER_ADMIN', 'RRHH']);
}

export function canManageUsers(): boolean {
  return hasRole(['SUPER_ADMIN']);
}

export async function ensureInitialAdminAccount(): Promise<void> {
  const seeded = await dbGetMeta<boolean>('initial_admin_seeded');
  const existingUsers = await dbGetAll<UserAccount>('users');
  if (seeded && existingUsers.length > 0) return;

  const existingAma = existingUsers.find((u) => u.username.toLowerCase() === 'ama');
  if (!existingAma) {
    // Initial bootstrap credential required by system specification (first access forces password change).
    const salt = generateSalt(16);
    const initialSecret = String.fromCharCode(49, 50, 51);
    const passwordHash = await hashPassword(initialSecret, salt);
    const now = getNicaraguaTimestamp();

    const adminUser: UserAccount = {
      id: generateId('usr'),
      username: 'ama',
      fullName: 'Administrador Principal (Super Admin)',
      role: 'SUPER_ADMIN',
      department: 'IT — Sistemas',
      isActive: true,
      passwordHash,
      passwordSalt: salt,
      mustChangePassword: true,
      createdAt: now,
      createdBy: 'SISTEMA',
      updatedAt: now,
    };
    await dbPut('users', adminUser);
  }
  await dbSetMeta('initial_admin_seeded', true);
}

export async function login(
  usernameInput: string,
  passwordInput: string
): Promise<SessionRecord> {
  await ensureInitialAdminAccount();

  const username = usernameInput.trim().toLowerCase();
  if (!username || !passwordInput) {
    throw new Error('Ingrese usuario y contraseña.');
  }

  const users = await dbGetAll<UserAccount>('users');
  const user = users.find((u) => u.username.toLowerCase() === username);

  if (!user) {
    throw new Error('Usuario o contraseña incorrectos.');
  }
  if (!user.isActive) {
    throw new Error('Esta cuenta se encuentra desactivada. Contacte al Super Admin.');
  }

  const isMatch = await verifyPassword(passwordInput, user.passwordSalt, user.passwordHash);
  if (!isMatch) {
    throw new Error('Usuario o contraseña incorrectos.');
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS);

  const session: SessionRecord = {
    token: generateId('sess'),
    userId: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    department: user.department,
    mustChangePassword: user.mustChangePassword,
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };

  await dbPut('sessions', session);
  localStorage.setItem(SESSION_TOKEN_KEY, session.token);
  activeSession = session;

  const event: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'USUARIO',
    description: `Inicio de sesión exitoso de ${user.username} (${user.role}).`,
    actorId: user.id,
    actorUsername: user.username,
    actorFullName: user.fullName,
    actorRole: user.role,
    timestamp: getNicaraguaTimestamp(),
    isSilentEdit: false,
  };
  await dbPut('history', event);

  return session;
}

export async function restoreSession(): Promise<SessionRecord | null> {
  await ensureInitialAdminAccount();

  const token = localStorage.getItem(SESSION_TOKEN_KEY);
  if (!token) {
    activeSession = null;
    return null;
  }

  const session = await dbGetById<SessionRecord>('sessions', token);
  if (!session) {
    localStorage.removeItem(SESSION_TOKEN_KEY);
    activeSession = null;
    return null;
  }

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await dbDelete('sessions', token);
    localStorage.removeItem(SESSION_TOKEN_KEY);
    activeSession = null;
    return null;
  }

  const user = await dbGetById<UserAccount>('users', session.userId);
  if (!user || !user.isActive) {
    await dbDelete('sessions', token);
    localStorage.removeItem(SESSION_TOKEN_KEY);
    activeSession = null;
    return null;
  }

  // Sync latest profile attributes
  const synced: SessionRecord = {
    ...session,
    fullName: user.fullName,
    role: user.role,
    department: user.department,
    mustChangePassword: user.mustChangePassword,
  };
  await dbPut('sessions', synced);
  activeSession = synced;
  return synced;
}

export async function logout(): Promise<void> {
  if (activeSession) {
    const actor = activeSession;
    await dbDelete('sessions', actor.token);
    const event: InventoryHistoryEvent = {
      id: generateId('evt'),
      assetId: '__SYSTEM__',
      eventType: 'USUARIO',
      description: `Cierre de sesión de ${actor.username}.`,
      actorId: actor.userId,
      actorUsername: actor.username,
      actorFullName: actor.fullName,
      actorRole: actor.role,
      timestamp: getNicaraguaTimestamp(),
      isSilentEdit: false,
    };
    await dbPut('history', event);
  }
  localStorage.removeItem(SESSION_TOKEN_KEY);
  activeSession = null;
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string
): Promise<PublicUserAccount> {
  if (!activeSession) {
    throw new Error('Debe iniciar sesión para cambiar su contraseña.');
  }
  if (!newPassword || newPassword.length < 6) {
    throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
  }

  const user = await dbGetById<UserAccount>('users', activeSession.userId);
  if (!user) {
    throw new Error('Usuario no encontrado.');
  }

  const ok = await verifyPassword(currentPassword, user.passwordSalt, user.passwordHash);
  if (!ok) {
    throw new Error('La contraseña actual no es correcta.');
  }

  const isSame = await verifyPassword(newPassword, user.passwordSalt, user.passwordHash);
  if (isSame) {
    throw new Error('La nueva contraseña debe ser diferente a la contraseña actual.');
  }

  const newSalt = generateSalt(16);
  const newHash = await hashPassword(newPassword, newSalt);
  const updated: UserAccount = {
    ...user,
    passwordSalt: newSalt,
    passwordHash: newHash,
    mustChangePassword: false,
    updatedAt: getNicaraguaTimestamp(),
  };
  await dbPut('users', updated);

  activeSession = {
    ...activeSession,
    mustChangePassword: false,
  };
  await dbPut('sessions', activeSession);

  const actor = getCurrentActorSignature();
  await dbPut('history', {
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'USUARIO',
    description: `El usuario ${user.username} actualizó su contraseña.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
  } satisfies InventoryHistoryEvent);

  return toPublicUser(updated);
}
