import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';

export function ForcePasswordChangePage() {
  const { session, updatePassword, signOut } = useAuth();
  const { tr } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError(tr('Complete todos los campos.', 'Please fill in all fields.', '请填写所有字段。'));
      return;
    }
    if (newPassword.length < 6) {
      setError(
        tr(
          'La nueva contraseña debe tener al menos 6 caracteres.',
          'The new password must be at least 6 characters long.',
          '新密码至少需要 6 个字符。'
        )
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(
        tr(
          'La confirmación no coincide con la nueva contraseña.',
          'Password confirmation does not match.',
          '两次输入的新密码不一致。'
        )
      );
      return;
    }
    setSubmitting(true);
    try {
      await updatePassword(currentPassword, newPassword);
      toast.success(tr('Contraseña actualizada correctamente.', 'Password updated successfully.', '密码更新成功。'));
      navigate('/', { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr('No se pudo actualizar la contraseña.', 'Could not update password.', '无法更新密码。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070D19] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-[#111C33] border border-[#334155] rounded-xl p-8">
        <div className="flex items-start gap-3 mb-5">
          <ShieldAlert className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-lg font-bold text-[#F1F5F9]">
              {tr('Cambio obligatorio de contraseña', 'Mandatory password change', '必须更改密码')}
            </h1>
            <p className="text-xs text-[#94A3B8] mt-1">
              {tr('Por seguridad, la cuenta ', 'For security, account ', '出于安全考虑，账户 ')}
              <span className="font-mono text-[#F1F5F9]">{session?.username}</span>
              {tr(
                ' debe establecer una nueva contraseña antes de acceder al sistema.',
                ' must set a new password before accessing the system.',
                ' 必须在进入系统前设置新密码。'
              )}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              {tr('Contraseña actual', 'Current password', '当前密码')}
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              {tr(
                'Nueva contraseña (mínimo 6 caracteres)',
                'New password (minimum 6 characters)',
                '新密码（至少 6 个字符）'
              )}
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              {tr('Confirmar nueva contraseña', 'Confirm new password', '确认新密码')}
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          {error && (
            <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-sm font-semibold text-[#F1F5F9] transition-colors disabled:opacity-50"
          >
            <KeyRound className="w-4 h-4" />
            {submitting
              ? tr('Guardando...', 'Saving...', '保存中...')
              : tr('Actualizar contraseña y continuar', 'Update password and continue', '更新密码并继续')}
          </button>

          <button
            type="button"
            onClick={signOut}
            className="w-full py-2 text-xs text-[#94A3B8] hover:text-[#F1F5F9]"
          >
            {tr('Cerrar sesión', 'Sign out', '退出登录')}
          </button>
        </form>
      </div>
    </div>
  );
}
