import { useEffect, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { KeyRound, Plus, Shield, UserCheck, UserX } from 'lucide-react';
import type { PublicUserAccount, UserRole } from '../types';
import {
  createUser,
  listUsers,
  resetUserPassword,
  setUserActiveState,
  updateUser,
} from '../services/userService';
import { formatNicaraguaDateTime } from '../services/clockService';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';

export default function UsersPage() {
  const { hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const isSuper = hasRole(['SUPER_ADMIN']);

  const [users, setUsers] = useState<PublicUserAccount[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<PublicUserAccount | null>(null);
  const [resetTarget, setResetTarget] = useState<PublicUserAccount | null>(null);
  const [newTempPass, setNewTempPass] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [createForm, setCreateForm] = useState({
    username: '',
    fullName: '',
    role: 'IT' as UserRole,
    department: 'IT',
    initialPassword: '',
  });

  const [editForm, setEditForm] = useState({
    fullName: '',
    role: 'IT' as UserRole,
    department: '',
  });

  const load = async () => {
    try {
      setUsers(await listUsers());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (isSuper) void load();
  }, [isSuper]);

  if (!isSuper) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <BackToDashboardButton />
          <h1 className="text-2xl font-bold text-[#F1F5F9]">
            {tr('Usuarios y Permisos', 'Users and Permissions', '用户与权限')}
          </h1>
        </div>
        <EmptyState
          title={tr('Acceso exclusivo para Super Admin', 'Super Admin access only', '仅限超级管理员访问')}
          description={tr(
            'Solo el único Super Admin activo puede crear, editar, desactivar o restablecer cuentas.',
            'Only the single active Super Admin can create, edit, deactivate, or reset accounts.',
            '仅唯一的活跃超级管理员可以创建、编辑、停用或重置账户。'
          )}
        />
      </div>
    );
  }

  const handleCreate = async () => {
    setSubmitting(true);
    try {
      await createUser(createForm);
      await load();
      toast.success(
        tr(
          `Usuario "${createForm.username}" creado. Se exigirá cambio de clave al ingresar.`,
          `User "${createForm.username}" created. Password change will be required on first sign-in.`,
          `已创建用户“${createForm.username}”，首次登录时将要求修改密码。`
        )
      );
      setCreateOpen(false);
      setCreateForm({ username: '', fullName: '', role: 'IT', department: 'IT', initialPassword: '' });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al crear usuario.', 'Error creating user.', '创建用户失败。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = async () => {
    if (!editTarget) return;
    setSubmitting(true);
    try {
      await updateUser(editTarget.id, editForm);
      await load();
      toast.success(tr('Cuenta actualizada.', 'Account updated.', '账户已更新。'));
      setEditTarget(null);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al actualizar usuario.', 'Error updating user.', '更新用户失败。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (u: PublicUserAccount) => {
    try {
      await setUserActiveState(u.id, !u.isActive);
      await load();
      toast.info(
        u.isActive
          ? tr(`Cuenta "${u.username}" desactivada.`, `Account "${u.username}" deactivated.`, `账户“${u.username}”已停用。`)
          : tr(`Cuenta "${u.username}" activada.`, `Account "${u.username}" activated.`, `账户“${u.username}”已启用。`)
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Acción bloqueada.', 'Action blocked.', '操作被阻止。')
      );
    }
  };

  const handleResetPass = async () => {
    if (!resetTarget) return;
    setSubmitting(true);
    try {
      await resetUserPassword(resetTarget.id, newTempPass);
      await load();
      toast.success(
        tr(
          `Contraseña temporal aplicada a "${resetTarget.username}".`,
          `Temporary password set for "${resetTarget.username}".`,
          `已为“${resetTarget.username}”设置临时密码。`
        )
      );
      setResetTarget(null);
      setNewTempPass('');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('No se pudo restablecer la clave.', 'Could not reset password.', '无法重置密码。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {tr('Usuarios y Permisos', 'Users and Permissions', '用户与权限')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Regla de seguridad: solo puede existir un único SUPER_ADMIN activo. Contraseñas cifradas con PBKDF2-SHA256.',
              'Security rule: only one active SUPER_ADMIN may exist. Passwords are hashed with PBKDF2-SHA256.',
              '安全规则：系统只能存在一个活跃的超级管理员（SUPER_ADMIN）。密码采用 PBKDF2-SHA256 加密。'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
        >
          <Plus className="w-4 h-4" /> {tr('Crear usuario', 'Create user', '创建用户')}
        </button>
      </div>

      <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
              <tr>
                <th className="py-3 px-4 font-medium">{tr('Usuario', 'Username', '用户名')}</th>
                <th className="py-3 px-4 font-medium">{tr('Nombre completo', 'Full name', '姓名')}</th>
                <th className="py-3 px-4 font-medium">{tr('Rol', 'Role', '角色')}</th>
                <th className="py-3 px-4 font-medium">{tr('Departamento', 'Department', '部门')}</th>
                <th className="py-3 px-4 font-medium">{tr('Estado', 'Status', '状态')}</th>
                <th className="py-3 px-4 font-medium">{tr('Última act.', 'Last update', '最后更新')}</th>
                <th className="py-3 px-4 font-medium text-right">{tr('Acciones', 'Actions', '操作')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#334155]/60">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-[#162442]/50">
                  <td className="py-2.5 px-4 font-mono text-[#F1F5F9] font-semibold">{u.username}</td>
                  <td className="py-2.5 px-4 text-[#F1F5F9]">{u.fullName}</td>
                  <td className="py-2.5 px-4">
                    <span className="inline-flex items-center gap-1 font-semibold text-sky-400">
                      <Shield className="w-3.5 h-3.5" /> {u.role}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-[#94A3B8]">{u.department}</td>
                  <td className="py-2.5 px-4 font-semibold">
                    {u.isActive ? (
                      <span className="text-emerald-400">{tr('Activa', 'Active', '启用')}</span>
                    ) : (
                      <span className="text-rose-400">{tr('Inactiva', 'Inactive', '停用')}</span>
                    )}
                    {u.mustChangePassword && (
                      <span className="ml-2 text-amber-300 font-normal">
                        {tr('(Cambio pendiente)', '(Change pending)', '（待修改密码）')}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-[#94A3B8] tabular-nums">{formatNicaraguaDateTime(u.updatedAt, language)}</td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditTarget(u);
                        setEditForm({ fullName: u.fullName, role: u.role, department: u.department });
                      }}
                      className="px-2.5 py-1.5 bg-[#162442] text-[#F1F5F9] border border-[#334155] rounded-lg"
                    >
                      {t.common.edit}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResetTarget(u);
                        setNewTempPass('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] text-amber-300 border border-[#334155] rounded-lg"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> {tr('Clave', 'Password', '密码')}
                    </button>
                    {u.role !== 'SUPER_ADMIN' && (
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#334155] rounded-lg ${
                          u.isActive ? 'bg-[#162442] text-rose-400' : 'bg-[#162442] text-emerald-400'
                        }`}
                      >
                        {u.isActive ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                        {u.isActive ? tr('Desactivar', 'Deactivate', '停用') : tr('Activar', 'Activate', '启用')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tr('Crear Cuenta de Usuario', 'Create User Account', '创建用户账户')}
        maxWidth="md"
        footer={
          <>
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg">
              {t.common.cancel}
            </button>
            <button type="button" disabled={submitting} onClick={handleCreate} className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg">
              {tr('Crear usuario', 'Create user', '创建用户')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Usuario (minúsculas) *', 'Username (lowercase) *', '用户名（小写）*')}</label>
            <input value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value.toLowerCase() })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm font-mono text-[#F1F5F9]" />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Nombre completo *', 'Full name *', '姓名 *')}</label>
            <input value={createForm.fullName} onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">{tr('Rol', 'Role', '角色')}</label>
              <select value={createForm.role} onChange={(e) => setCreateForm({ ...createForm, role: e.target.value as UserRole })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]">
                <option value="IT">IT</option>
                <option value="RRHH">{tr('RRHH', 'HR', '人力资源')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">{tr('Departamento *', 'Department *', '部门 *')}</label>
              <input value={createForm.department} onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]" />
            </div>
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Contraseña inicial (mín. 6 caracteres) *', 'Initial password (min. 6 chars) *', '初始密码（至少 6 位）*')}</label>
            <input type="password" value={createForm.initialPassword} onChange={(e) => setCreateForm({ ...createForm, initialPassword: e.target.value })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]" />
          </div>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={tr(`Editar usuario: ${editTarget?.username || ''}`, `Edit user: ${editTarget?.username || ''}`, `编辑用户：${editTarget?.username || ''}`)}
        maxWidth="md"
        footer={
          <>
            <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg">
              {t.common.cancel}
            </button>
            <button type="button" disabled={submitting} onClick={handleEdit} className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg">
              {t.common.saveChanges}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Nombre completo', 'Full name', '姓名')}</label>
            <input value={editForm.fullName} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]" />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Departamento', 'Department', '部门')}</label>
            <input value={editForm.department} onChange={(e) => setEditForm({ ...editForm, department: e.target.value })} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]" />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Rol', 'Role', '角色')}</label>
            <select value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })} disabled={editTarget?.role === 'SUPER_ADMIN'} className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9] disabled:opacity-50">
              <option value="SUPER_ADMIN">{tr('Super Admin', 'Super Admin', '超级管理员')}</option>
              <option value="IT">IT</option>
              <option value="RRHH">{tr('RRHH', 'HR', '人力资源')}</option>
            </select>
          </div>
        </div>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={tr(`Restablecer contraseña — ${resetTarget?.username || ''}`, `Reset password — ${resetTarget?.username || ''}`, `重置密码 — ${resetTarget?.username || ''}`)}
        maxWidth="md"
        footer={
          <>
            <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg">
              {t.common.cancel}
            </button>
            <button type="button" disabled={submitting} onClick={handleResetPass} className="px-4 py-2 text-sm font-medium bg-amber-600 hover:bg-amber-500 text-[#F1F5F9] rounded-lg">
              {tr('Restablecer', 'Reset', '重置')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-[#94A3B8]">
            {tr(
              'El usuario deberá cambiar obligatoriamente esta clave temporal en su próximo inicio de sesión.',
              'The user must change this temporary password on their next sign-in.',
              '用户下次登录时必须更改此临时密码。'
            )}
          </p>
          <input
            type="password"
            placeholder={tr('Nueva contraseña temporal (mín. 6 caracteres)', 'New temporary password (min. 6 chars)', '新临时密码（至少 6 位）')}
            value={newTempPass}
            onChange={(e) => setNewTempPass(e.target.value)}
            className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
          />
        </div>
      </Modal>
    </div>
  );
}
