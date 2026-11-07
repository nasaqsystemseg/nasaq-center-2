import type { ReactNode } from 'react';
import { Logo } from '@/components/ui/logo';

export function AuthLayout({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center overflow-hidden bg-[#F5F8FE] pt-titlebar">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -start-24 top-16 h-[520px] w-[520px] rounded-full border-[70px] border-primary-100/50" />
        <div className="absolute start-[8%] top-[-90px] h-[380px] w-[380px] rounded-full bg-primary-100/30 blur-2xl" />
        <div className="absolute -end-32 bottom-[-160px] h-[620px] w-[620px] rounded-full border-[80px] border-primary-100/40" />
        <div className="absolute end-[16%] top-[30%] h-40 w-40 rounded-full bg-[#DBEAFE]/50 blur-3xl" />
        <svg className="absolute inset-x-0 bottom-0 h-64 w-full opacity-50" viewBox="0 0 1536 260" preserveAspectRatio="none">
          <path d="M0 170 C 260 90, 420 240, 720 160 S 1200 40, 1536 150" fill="none" stroke="#BFDBFE" strokeWidth="2" />
          <path d="M0 210 C 300 130, 500 270, 800 190 S 1250 90, 1536 190" fill="none" stroke="#DBEAFE" strokeWidth="2" />
        </svg>
      </div>

      <div className="relative z-10 mt-10 flex flex-col items-center">
        <Logo variant="full" className="h-[152px] w-[290px]" />
      </div>
      <div className={`relative z-10 mb-10 mt-6 w-full ${wide ? 'max-w-[900px]' : 'max-w-[780px]'} px-6`}>{children}</div>
      <div className="relative z-10 mb-4 text-center text-[11px] text-ink-faint">
        نسق سنتر — نظام إدارة السنتر التعليمي · يعمل بدون إنترنت
      </div>
    </div>
  );
}
