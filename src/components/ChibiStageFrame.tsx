import type { ReactNode } from 'react';

interface ChibiStageFrameProps {
  children: ReactNode;
}

export function ChibiStageFrame({ children }: ChibiStageFrameProps) {
  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[#bae6fd] via-[#dbeafe] to-[#f0f9ff] flex items-center justify-center p-2 sm:p-3 lg:p-4">
      <div
        className="relative w-full md:w-[min(1360px,calc((100vh-2rem)*16/9),calc(100vw-2rem))] min-h-[calc(100vh-1rem)] md:min-h-0 md:aspect-video rounded-2xl md:rounded-[28px] overflow-hidden border-[3px] border-[#e8d5b0] shadow-[0_24px_64px_rgba(18,52,86,0.22),0_6px_0_#c9b186] bg-[#e6f4ff] flex flex-col"
      >
        {children}
      </div>
    </div>
  );
}
