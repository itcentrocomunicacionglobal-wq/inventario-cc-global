import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider } from './contexts/AuthContext';
import { InventoryProvider } from './contexts/InventoryContext';
import { CollaboratorDossierModalProvider } from './contexts/CollaboratorDossierModalContext';
import { UnsavedChangesProvider } from './contexts/UnsavedChangesContext';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AppLayout } from './components/layout/AppLayout';

import { LoginPage } from './pages/LoginPage';
import { ForcePasswordChangePage } from './pages/ForcePasswordChangePage';
import { DashboardPage } from './pages/DashboardPage';
import { InventoryPage } from './pages/InventoryPage';
import AssignmentsPage from './pages/AssignmentsPage';
import LoansPage from './pages/LoansPage';
import WarrantiesPage from './pages/WarrantiesPage';
import MaintenancePage from './pages/MaintenancePage';
import LostEquipmentPage from './pages/LostEquipmentPage';
import TeleworkPage from './pages/TeleworkPage';
import LeadersPage from './pages/LeadersPage';
import CollaboratorsPage from './pages/CollaboratorsPage';
import DocumentsPage from './pages/DocumentsPage';
import LabelsPage from './pages/LabelsPage';
import PhysicalCountPage from './pages/PhysicalCountPage';
import PhysicalAuditPage from './pages/PhysicalAuditPage';
import AuditPage from './pages/AuditPage';
import ReportsPage from './pages/ReportsPage';
import ImportPage from './pages/ImportPage';
import UsersPage from './pages/UsersPage';
import TrashPage from './pages/TrashPage';
import BackupsPage from './pages/BackupsPage';
import SettingsPage from './pages/SettingsPage';
import PendingModulePage from './pages/PendingModulePage';

function RoujiPendingRoute() {
  const { tr } = useLanguage();
  return (
    <PendingModulePage
      title={tr(
        'Asistente IA Excel — Rouji',
        'Excel AI Assistant — Rouji',
        'Excel 智能助手 — Rouji'
      )}
      subtitle={tr(
        'Especificación y contrato reservado para backend en Visual Studio Code (src/types/integrationContracts.ts · docs/INTEGRACION_IA_WHATSAPP_VSCODE.md). La importación manual CSV/XLSX sigue disponible en Administración.',
        'Specification and contract reserved for the Visual Studio Code backend (src/types/integrationContracts.ts · docs/INTEGRACION_IA_WHATSAPP_VSCODE.md). Manual CSV/XLSX import remains available under Administration.',
        '为 Visual Studio Code 后端预留的规范与接口契约 (src/types/integrationContracts.ts · docs/INTEGRACION_IA_WHATSAPP_VSCODE.md)。手动 CSV/XLSX 导入仍在系统管理中可用。'
      )}
      items={[
        {
          name: tr(
            'Interpretación de Excel Rouji y encabezados en chino',
            'Rouji Excel parsing and Chinese headers',
            'Rouji Excel 解析与中文表头识别'
          ),
          description: tr(
            'Reconoce encabezados en chino y sus equivalencias en español/inglés para identificar automáticamente serial, departamento, usuario, estado/condición y comentarios.',
            'Recognizes Chinese headers and Spanish/English equivalents to automatically identify serial number, department, user, status/condition, and comments.',
            '识别中文表头及其西语/英语对应项，自动提取序列号、部门、使用人、状态及备注。'
          ),
        },
        {
          name: tr(
            'Comparación y detección de movimientos',
            'Comparison and movement detection',
            '数据比对与变动检测'
          ),
          description: tr(
            'Compara los registros de Rouji contra el inventario real para detectar altas, cambios de responsable/ubicación, bajas y diferencias exactas.',
            'Compares Rouji records against live inventory to detect additions, custodian/location changes, offboardings, and exact discrepancies.',
            '将 Rouji 记录与实际库存比对，识别新增、责任人/位置变更、离职退还及精确差异。'
          ),
        },
        {
          name: tr(
            'Propuestas con confirmación obligatoria',
            'Proposals requiring explicit confirmation',
            '需人工确认的变更建议'
          ),
          description: tr(
            'Prepara propuestas de actualización sin alterar el inventario de forma silenciosa y solicita confirmación explícita antes de aplicar cambios.',
            'Prepares update proposals without silently modifying inventory and requires explicit confirmation before applying any change.',
            '生成更新建议而不会静默修改库存，应用变更前必须经过明确确认。'
          ),
        },
        {
          name: tr(
            'Sincronización con la Campanita Central',
            'Sync with Central Task Bell',
            '同步至中央任务铃铛'
          ),
          description: tr(
            'Genera tareas pendientes o en revisión directamente en la campanita del encabezado cuando se detecten discrepancias o datos incompletos.',
            'Creates pending or in-review tasks directly in the header notification bell when discrepancies or missing data are detected.',
            '检测到差异或信息不完整时，直接在顶部通知铃铛中生成待处理或待审核任务。'
          ),
        },
      ]}
    />
  );
}

function WhatsAppPendingRoute() {
  const { tr } = useLanguage();
  return (
    <PendingModulePage
      title={tr(
        'Asistente IA WhatsApp — Global RH&IT',
        'WhatsApp AI Assistant — Global HR&IT',
        'WhatsApp 智能助手 — Global 人事与 IT'
      )}
      subtitle={tr(
        'Especificación y contrato reservado para backend en Visual Studio Code (no se simulan mensajes ni conexiones activas). Consulte docs/INTEGRACION_IA_WHATSAPP_VSCODE.md.',
        'Specification and contract reserved for the Visual Studio Code backend (no simulated messages or active connections). See docs/INTEGRACION_IA_WHATSAPP_VSCODE.md.',
        '为 Visual Studio Code 后端预留的规范与接口契约（不模拟消息或活跃连接）。请参阅 docs/INTEGRACION_IA_WHATSAPP_VSCODE.md。'
      )}
      items={[
        {
          name: tr(
            'Conexión futura y prueba de estado',
            'Future connection and status check',
            '后续连接与状态检测'
          ),
          description: tr(
            'Integración mediante webhook y credenciales seguras en el servidor Django REST Framework, incluyendo verificación real de conectividad y estado del canal.',
            'Webhook integration with secure credentials in the Django REST Framework server, including real connectivity and channel status verification.',
            '在 Django REST Framework 服务器中通过 Webhook 和安全凭证集成，并支持真实连通性与通道状态校验。'
          ),
        },
        {
          name: tr(
            'Interpretación de mensajes y corrección ortográfica',
            'Message parsing and spell correction',
            '消息语义解析与拼写纠错'
          ),
          description: tr(
            'Analiza mensajes libres, corrige errores ortográficos y clasifica solicitudes de asignación, cambios de equipo, bajas, renuncias y préstamos.',
            'Parses free-form messages, corrects typos, and classifies assignment, swap, offboarding, resignation, and loan requests.',
            '解析自由文本消息、纠正拼写错误，并自动分类分配、换机、离职、辞职和借用请求。'
          ),
        },
        {
          name: tr(
            'Evidencias fotográficas y asociación',
            'Photo evidence and linking',
            '照片凭证与自动关联'
          ),
          description: tr(
            'Interpreta fotografías enviadas por el equipo y las vincula con colaboradores, seriales y consecutivos para resolver alertas de Falta Foto.',
            'Analyzes photos sent by the team and links them to employees, serial numbers, and consecutive numbers to resolve Missing Photo alerts.',
            '识别团队发送的照片，并将其关联至员工、序列号和顺序号，以解除缺少照片提醒。'
          ),
        },
        {
          name: tr(
            'Edición, eliminación y confirmación con 👍',
            'Editing, deletion, and 👍 confirmation',
            '编辑、删除与 👍 确认'
          ),
          description: tr(
            'Soporta edición o eliminación de solicitudes previas y reconoce la reacción 👍 como mecanismo de confirmación para sincronizar tareas.',
            'Supports editing or deleting prior requests and recognizes the 👍 reaction as confirmation to sync tasks.',
            '支持编辑或删除先前请求，并将 👍 表情回复识别为确认以同步任务。'
          ),
        },
        {
          name: tr(
            'Sincronización con tareas y prevención de duplicados',
            'Task sync and deduplication',
            '任务同步与防重复机制'
          ),
          description: tr(
            'Envía solicitudes validadas a la Campanita Central aplicando ventana de deduplicación de 72 horas por serial y tipo de movimiento.',
            'Sends validated requests to the Central Task Bell using a 72-hour deduplication window per serial number and movement type.',
            '将校验后的请求发送至中央任务铃铛，并按序列号与变动类型执行 72 小时去重窗口。'
          ),
        },
        {
          name: tr(
            'Seguridad de credenciales',
            'Credential security',
            '凭证安全保护'
          ),
          description: tr(
            'Los tokens de WhatsApp Business API y modelos de IA vivirán exclusivamente en variables de entorno del servidor en Visual Studio Code.',
            'WhatsApp Business API tokens and AI model keys will reside exclusively in server-side environment variables in Visual Studio Code.',
            'WhatsApp Business API 令牌与 AI 模型密钥仅保存在 Visual Studio Code 后端环境变量中。'
          ),
        },
      ]}
    />
  );
}

function TasksPendingRoute() {
  const { tr } = useLanguage();
  return (
    <PendingModulePage
      title={tr(
        'Campanita Central de Tareas',
        'Central Task Bell',
        '中央任务铃铛'
      )}
      subtitle={tr(
        'Las tareas operativas ahora se gestionan exclusivamente desde la campanita del encabezado superior (sin entrada en la barra lateral). La automatización IA/WhatsApp se documenta en docs/INTEGRACION_IA_WHATSAPP_VSCODE.md.',
        'Operational tasks are now managed exclusively from the top header notification bell (no sidebar entry). AI/WhatsApp automation is documented in docs/INTEGRACION_IA_WHATSAPP_VSCODE.md.',
        '运营任务现已统一通过顶部通知铃铛管理（不在侧边栏显示入口）。AI/WhatsApp 自动化说明见 docs/INTEGRACION_IA_WHATSAPP_VSCODE.md。'
      )}
      items={[
        {
          name: tr(
            'Sincronización automática Rouji (pendiente)',
            'Automatic Rouji sync (pending)',
            'Rouji 自动同步（待接入）'
          ),
          description: tr(
            'Los contratos de integración (RoujiAssistantContract y WhatsAppAssistantContract) están definidos en src/types/integrationContracts.ts para su implementación en Visual Studio Code.',
            'Integration contracts (RoujiAssistantContract and WhatsAppAssistantContract) are defined in src/types/integrationContracts.ts for Visual Studio Code implementation.',
            '集成接口契约（RoujiAssistantContract 与 WhatsAppAssistantContract）已定义于 src/types/integrationContracts.ts，供 Visual Studio Code 后端实现。'
          ),
        },
        {
          name: tr(
            'Migración de persistencia',
            'Persistence migration',
            '数据持久化迁移'
          ),
          description: tr(
            'Sustituir indexedDbRepository.ts por llamadas REST autenticadas con JWT contra MySQL conservando las mismas interfaces de servicio (el respaldo .sql ya es exportable desde Respaldos).',
            'Replace indexedDbRepository.ts with JWT-authenticated REST calls against MySQL while preserving the same service interfaces (.sql backups are already exportable from Backups).',
            '将 indexedDbRepository.ts 替换为基于 JWT 鉴权的 MySQL REST 接口，同时保持相同服务接口（备份模块已支持导出 .sql 文件）。'
          ),
        },
        {
          name: tr(
            'Almacenamiento centralizado de fotos',
            'Centralized photo storage',
            '集中式照片存储'
          ),
          description: tr(
            'Mover fotografías de asociados y adjuntos de garantías desde IndexedDB local hacia almacenamiento de objetos S3/MinIO o volumen seguro del servidor.',
            'Move employee photos and warranty attachments from local IndexedDB to S3/MinIO object storage or a secure server volume.',
            '将员工照片和保修附件从本地 IndexedDB 迁移至 S3/MinIO 对象存储或安全服务器目录。'
          ),
        },
        {
          name: tr(
            'Funciones de inteligencia artificial',
            'Artificial intelligence capabilities',
            '人工智能扩展功能'
          ),
          description: tr(
            'Análisis predictivo de fallas recurrentes y lectura OCR automática de etiquetas y actas firmadas en etapa posterior.',
            'Predictive analysis of recurring failures and automatic OCR reading of labels and signed handover sheets in a later phase.',
            '后续阶段将支持高频故障预测分析，以及标签与签字单据的自动 OCR 识别。'
          ),
        },
      ]}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <ToastProvider>
          <AuthProvider>
            <InventoryProvider>
              <CollaboratorDossierModalProvider>
              <BrowserRouter>
                <UnsavedChangesProvider>
                <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/cambiar-clave" element={<ForcePasswordChangePage />} />

                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <AppLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<DashboardPage />} />
                  <Route path="inventario" element={<InventoryPage />} />
                  <Route path="asignaciones" element={<AssignmentsPage />} />
                  <Route path="prestamos" element={<LoansPage />} />
                  <Route path="garantias" element={<WarrantiesPage />} />
                  <Route path="mantenimiento" element={<MaintenancePage />} />
                  <Route path="perdidos" element={<LostEquipmentPage />} />
                  <Route path="colaboradores" element={<CollaboratorsPage />} />
                  <Route path="teletrabajo" element={<TeleworkPage />} />
                  <Route path="lideres" element={<LeadersPage />} />
                  <Route path="documentos" element={<DocumentsPage />} />
                  <Route
                    path="etiquetas"
                    element={
                      <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'IT']}>
                        <LabelsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="conteo-fisico"
                    element={
                      <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'IT', 'RRHH']}>
                        <PhysicalCountPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="auditoria-fisica"
                    element={
                      <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'IT', 'RRHH']}>
                        <PhysicalAuditPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="historial" element={<AuditPage />} />
                  <Route path="reportes" element={<ReportsPage />} />
                  <Route
                    path="importacion"
                    element={
                      <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'IT']}>
                        <ImportPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="usuarios"
                    element={
                      <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                        <UsersPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="papelera"
                    element={
                      <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                        <TrashPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="respaldos"
                    element={
                      <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'IT']}>
                        <BackupsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="configuracion"
                    element={
                      <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'IT']}>
                        <SettingsPage />
                      </ProtectedRoute>
                    }
                  />

                  <Route
                    path="asistente-excel-rouji"
                    element={
                      <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'IT']}>
                        <RoujiPendingRoute />
                      </ProtectedRoute>
                    }
                  />

                  <Route path="whatsapp" element={<WhatsAppPendingRoute />} />

                  <Route path="tareas" element={<TasksPendingRoute />} />

                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
                </Routes>
                </UnsavedChangesProvider>
              </BrowserRouter>
              </CollaboratorDossierModalProvider>
          </InventoryProvider>
        </AuthProvider>
      </ToastProvider>
    </LanguageProvider>
    </ThemeProvider>
  );
}
