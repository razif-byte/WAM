import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import React from 'react';

interface Props {
  tone: 'green' | 'amber' | 'red';
  label: string;
}

export const StatusLabel: React.FC<Props> = ({ tone, label }) => {
  const styles =
    tone === 'green'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'amber'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-red-700 dark:text-red-400';

  const Icon =
    tone === 'green' ? CheckCircle2 : tone === 'amber' ? AlertTriangle : XCircle;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${styles}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
};
