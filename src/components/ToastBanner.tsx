import React from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {AlertTriangle, CheckCircle2, Flame, Info} from 'lucide-react';
import {type GameToast} from '../types/game';

interface ToastBannerProps {
  toast: GameToast | null;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({toast}) => {
  return (
    <div className="pointer-events-none fixed top-[calc(var(--safe-top)+5.5rem)] left-0 right-0 z-50 flex justify-center px-4">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{opacity: 0, y: -12, scale: 0.96}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: -8, scale: 0.96}}
            transition={{duration: 0.18}}
            role="alert"
            className={`flex max-w-md items-start gap-2.5 rounded-xl border px-4 py-2.5 text-left shadow-2xl backdrop-blur-md ${
              toast.tone === 'error'
                ? 'border-red-500/50 bg-[#2b0f12]/95 text-red-100'
                : toast.tone === 'warning'
                  ? 'border-amber-500/50 bg-[#261a08]/95 text-amber-100'
                  : toast.tone === 'success'
                    ? 'border-emerald-500/45 bg-[#0b2318]/95 text-emerald-100'
                    : 'border-white/15 bg-[#151e30]/95 text-slate-100'
            }`}
          >
            {toast.tone === 'error' ? (
              <Flame className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            ) : toast.tone === 'warning' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            ) : toast.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold leading-snug sm:text-sm">
                {toast.message}
              </p>
              {toast.detail && (
                <p className="mt-0.5 text-[11px] leading-snug opacity-85">
                  {toast.detail}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
