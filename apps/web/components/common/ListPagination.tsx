import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const listPageSize = 10;

interface ListPaginationProps {
  count: number;
  offset: number;
  onChange: (offset: number) => void;
  label: string;
}

export function ListPagination({ count, offset, onChange, label }: ListPaginationProps) {
  if (count <= listPageSize) return null;

  return (
    <nav aria-label={label + ' pagination'} className="flex flex-wrap items-center justify-between gap-3 border-t bg-card/50 px-4 py-3">
      <p aria-live="polite" className="text-xs tabular-nums text-muted-foreground">
        {offset + 1}–{Math.min(offset + listPageSize, count)} of {count} {label}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={offset === 0}
          onClick={() => onChange(offset - listPageSize)}><ChevronLeft /> Previous</Button>
        <Button variant="outline" size="sm" disabled={offset + listPageSize >= count}
          onClick={() => onChange(offset + listPageSize)}>Next <ChevronRight /></Button>
      </div>
    </nav>
  );
}
