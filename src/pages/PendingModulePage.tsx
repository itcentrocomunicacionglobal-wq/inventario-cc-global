import { Info, Layers } from 'lucide-react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { useLanguage } from '../i18n/LanguageContext';

interface PendingModulePageProps {
  title: string;
  subtitle: string;
  items: { name: string; description: string }[];
}

export default function PendingModulePage({ title, subtitle, items }: PendingModulePageProps) {
  const { t } = useLanguage();
  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2.5">
          <BackToDashboardButton />
          <h1 className="text-2xl font-bold text-[#F1F5F9]">{title}</h1>
        </div>
        <p className="text-sm text-[#94A3B8] mt-1">{subtitle}</p>
      </div>

      <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 flex items-start gap-3 text-xs text-[#94A3B8]">
        <Info className="w-5 h-5 text-[#3B82F6] shrink-0 mt-0.5" />
        <p className="leading-relaxed">{t.pending.stage2Notice}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map((item) => (
          <div key={item.name} className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
              <Layers className="w-4 h-4 text-sky-400" />
              {item.name}
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">{item.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
