import { Sparkles } from 'lucide-react';

export default function AiSuggestionBox({ title = 'AI suggestion', children, footerNote }) {
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-sm">
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-800">
        <Sparkles className="h-4 w-4 text-amber-600" />
        <span>{title}</span>
      </div>
      <div className="text-sm leading-relaxed">{children}</div>
      {footerNote && (
        <p className="mt-2 border-t border-amber-200 pt-1.5 text-xs text-amber-800">
          {footerNote}
        </p>
      )}
    </div>
  );
}
