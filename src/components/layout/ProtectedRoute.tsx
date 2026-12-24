import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatMessage } from '../../i18n/translations';
import type { UserRole } from '../../types';
import { EmptyState } from '../ui/EmptyState';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { session, loading, hasRole } = useAuth();
  const { t, tr } = useLanguage();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#070D19] text-[#94A3B8] text-sm">
        {t.common.verifyingSession}
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (session.mustChangePassword && location.pathname !== '/cambiar-clave') {
    return <Navigate to="/cambiar-clave" replace />;
  }

  if (allowedRoles && !hasRole(allowedRoles)) {
    const roleLabel =
      session.role === 'SUPER_ADMIN'
        ? tr('Super Admin', 'Super Admin', '超级管理员')
        : session.role === 'RRHH'
        ? tr('RRHH', 'HR', '人力资源')
        : 'IT';
    return (
      <div className="max-w-xl mx-auto py-16">
        <EmptyState
          title={t.common.restrictedAccess}
          description={formatMessage(t.common.restrictedDesc, { role: roleLabel })}
        />
      </div>
    );
  }

  return <>{children}</>;
}
