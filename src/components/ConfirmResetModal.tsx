import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmResetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const ConfirmResetModal: React.FC<ConfirmResetModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmResetTitle"
        className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-5 shadow-xl"
      >
        <div className="flex items-center gap-3 text-rose-700 mb-2.5">
          <div className="w-10 h-10 rounded-full bg-rose-100 flex items-center justify-center shrink-0">
            <AlertTriangle size={18} />
          </div>
          <h3 id="confirmResetTitle" className="text-base font-bold text-slate-900">
            Reset All Field Progress?
          </h3>
        </div>

        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-4">
          This will restore the original directory, remove any <strong>Added Doctors</strong>, and
          clear all <strong>Visited</strong> checkmarks, <strong>Call Day/Time schedules</strong>,{' '}
          <strong>Pharmacy Stock records</strong>, and saved <strong>Field Notes</strong> from your
          browser storage.
        </p>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-9 px-4 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
          >
            Yes, Reset All
          </button>
        </div>
      </div>
    </div>
  );
};
