import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {items.map(({ label, href }, index) => (
          <li key={index} className="flex min-w-0 items-center gap-2">
            {index > 0 && <ChevronRight size={13} aria-hidden="true" className="shrink-0" />}
            {href ? <Link href={href} className="break-all hover:text-foreground">{label}</Link> :
              <span aria-current="page" className="break-all text-foreground">{label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
