import type {
  InventoryHistoryEvent,
  PublicUserAccount,
  UserAccount,
  UserRole,
} from '../types';
import { getCurrentActorSignature, isSuperAdmin } from './authService';
import { getNicaraguaTimestamp } from './clockService';
import { generateId, generateSalt, hashPassword } from './cryptoService';
import { dbGetAll, dbGetById, dbPut } from './db/indexedDbRepository';

function sanitizeUser(user: UserAccount): PublicUserAccount {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = user;
  void _h;
  void _s;
  return pub;
}

function assertSuperAdmin(): void {
  if (!isSuperAdmin()) {
    throw new Error('Solo el Super Admin activo puede administrar cuentas y privilegios.');
  }
}

export async function listUsers(): Promise<PublicUserAccount[]> {
  const users = await dbGetAll<UserAccount>('users');
  return users
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(sanitizeUser);
}

export async function createUser(input: {
  username: string;
  fullName: string;
  role: UserRole;
  department: string;
  initialPassword: string;
}): Promise<PublicUserAccount> {
  assertSuperAdmin();
  const actor = getCurrentActorSignature();

  const username = input.username.trim().toLowerCase();
  if (!username || username.length < 3) {
    throw new Error('El nombre de usuario debe tener al menos 3 caracteres.');
  }
  if (!/^[a-z0-9._-]+$/.test(username)) {
    throw new Error('El usuario solo puede contener letras minúsculas, números, punto, guion y guion bajo.');
  }
  if (!input.fullName.trim()) {
    throw new Error('El nombre completo es obligatorio.');
  }
  if (!input.department.trim()) {
    throw new Error('El departamento es obligatorio.');
  }
  if (!input.initialPassword || input.initialPassword.length < 6) {
    throw new Error('La contraseña inicial debe tener al menos 6 caracteres.');
  }

  const users = await dbGetAll<UserAccount>('users');
  if (users.some((u) => u.username.toLowerCase() === username)) {
    throw new Error(`El usuario "${username}" ya existe.`);
  }

  if (input.role === 'SUPER_ADMIN') {
    const activeSuperAdmins = users.filter((u) => u.role === 'SUPER_ADMIN' && u.isActive);
    if (activeSuperAdmins.length >= 1) {
      throw new Error('Solo puede existir un único Super Admin activo en el sistema.');
    }
  }

  const salt = generateSalt(16);
  const passwordHash = await hashPassword(input.initialPassword, salt);
  const now = getNicaraguaTimestamp();

  const newUser: UserAccount = {
    id: generateId('usr'),
    username,
    fullName: input.fullName.trim(),
    role: input.role,
    department: input.department.trim(),
    isActive: true,
    passwordHash,
    passwordSalt: salt,
    mustChangePassword: true,
    createdAt: now,
    createdBy: actor.username,
    updatedAt: now,
  };

  await dbPut('users', newUser);

  const event: InventoryHistoryEvent = {
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'USUARIO',
    description: `Cuenta creada: ${newUser.username} (${newUser.fullName}) — Rol: ${newUser.role}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      targetUserId: newUser.id,
      targetUsername: newUser.username,
      role: newUser.role,
      department: newUser.department,
    },
  };
  await dbPut('history', event);

  return sanitizeUser(newUser);
}

export async function updateUser(
  userId: string,
  updates: {
    fullName: string;
    role: UserRole;
    department: string;
  }
): Promise<PublicUserAccount> {
  assertSuperAdmin();
  const actor = getCurrentActorSignature();

  const user = await dbGetById<UserAccount>('users', userId);
  if (!user) throw new Error('Usuario no encontrado.');

  if (user.role === 'SUPER_ADMIN' && updates.role !== 'SUPER_ADMIN') {
    const users = await dbGetAll<UserAccount>('users');
    const otherActiveAdmins = users.filter(
      (u) => u.id !== user.id && u.role === 'SUPER_ADMIN' && u.isActive
    );
    if (otherActiveAdmins.length === 0) {
      throw new Error('No se puede cambiar el rol del único Super Admin activo.');
    }
  }

  if (user.role !== 'SUPER_ADMIN' && updates.role === 'SUPER_ADMIN') {
    const users = await dbGetAll<UserAccount>('users');
    const activeSuperAdmins = users.filter((u) => u.role === 'SUPER_ADMIN' && u.isActive);
    if (activeSuperAdmins.length >= 1) {
      throw new Error('Ya existe un Super Admin activo. No se permite más de uno.');
    }
  }

  const updated: UserAccount = {
    ...user,
    fullName: updates.fullName.trim() || user.fullName,
    role: updates.role,
    department: updates.department.trim() || user.department,
    updatedAt: getNicaraguaTimestamp(),
  };

  await dbPut('users', updated);

  await dbPut('history', {
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'USUARIO',
    description: `Cuenta actualizada: ${updated.username} (Rol: ${updated.role}, Depto: ${updated.department}).`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      targetUserId: updated.id,
      targetUsername: updated.username,
      previousRole: user.role,
      newRole: updated.role,
    },
  } satisfies InventoryHistoryEvent);

  return sanitizeUser(updated);
}

export async function setUserActiveState(
  userId: string,
  isActive: boolean
): Promise<PublicUserAccount> {
  assertSuperAdmin();
  const actor = getCurrentActorSignature();

  const user = await dbGetById<UserAccount>('users', userId);
  if (!user) throw new Error('Usuario no encontrado.');

  if (!isActive && user.role === 'SUPER_ADMIN') {
    throw new Error('No se permite desactivar al único Super Admin activo.');
  }

  const updated: UserAccount = {
    ...user,
    isActive,
    updatedAt: getNicaraguaTimestamp(),
  };
  await dbPut('users', updated);

  await dbPut('history', {
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'USUARIO',
    description: `Cuenta ${isActive ? 'activada' : 'desactivada'}: ${updated.username}.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      targetUserId: updated.id,
      targetUsername: updated.username,
      isActive,
    },
  } satisfies InventoryHistoryEvent);

  return sanitizeUser(updated);
}

export async function resetUserPassword(
  userId: string,
  newTemporaryPassword: string
): Promise<PublicUserAccount> {
  assertSuperAdmin();
  const actor = getCurrentActorSignature();

  if (!newTemporaryPassword || newTemporaryPassword.length < 6) {
    throw new Error('La contraseña temporal debe tener al menos 6 caracteres.');
  }

  const user = await dbGetById<UserAccount>('users', userId);
  if (!user) throw new Error('Usuario no encontrado.');

  const salt = generateSalt(16);
  const passwordHash = await hashPassword(newTemporaryPassword, salt);

  const updated: UserAccount = {
    ...user,
    passwordSalt: salt,
    passwordHash,
    mustChangePassword: true,
    updatedAt: getNicaraguaTimestamp(),
  };
  await dbPut('users', updated);

  await dbPut('history', {
    id: generateId('evt'),
    assetId: '__SYSTEM__',
    eventType: 'USUARIO',
    description: `Contraseña restablecida para la cuenta ${updated.username} (cambio obligatorio en próximo acceso).`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: actor.timestamp,
    isSilentEdit: false,
    metadata: {
      targetUserId: updated.id,
      targetUsername: updated.username,
    },
  } satisfies InventoryHistoryEvent);

  return sanitizeUser(updated);
}
