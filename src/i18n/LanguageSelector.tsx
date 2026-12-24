import { Globe } from 'lucide-react';
import { useLanguage } from './LanguageContext';
import type { Language } from '../types';

export function LanguageSelector({ className = '' }: { className?: string }) {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div
      className={`inline-flex items-center gap-1.5 border border-[#334155] rounded-lg px-2 py-1 bg-[#111C33] ${className}`}
    >
      <Globe className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
      <select
        aria-label={t.common.language}
        value={language}
        onChange={(e) => setLanguage(e.target.value as Language)}
        className="bg-transparent text-xs font-medium text-[#F1F5F9] focus:outline-none cursor-pointer"
      >
        <option value="ES" className="bg-[#0B1324] text-[#F1F5F9]">ES</option>
        <option value="EN" className="bg-[#0B1324] text-[#F1F5F9]">EN</option>
        <option value="ZH" className="bg-[#0B1324] text-[#F1F5F9]">简体中文</option>
        <option value="ZH-TW" className="bg-[#0B1324] text-[#F1F5F9]">繁體中文</option>
      </select>
    </div>
  );
}
