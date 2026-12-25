import type { JobLog } from '@/types/ci';

export function formatLogTime(timestamp: string) {
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(11, 23) : null;
}

export function formatLogText(logs: JobLog[], showTimestamps: boolean) {
  return logs.map((log) => {
    const time = showTimestamps ? formatLogTime(log.createdAt) : null;
    return time ? `[${time} UTC] ${log.message}` : log.message;
  }).join('\n');
}

export function LogTimestamp({ timestamp }: { timestamp: string }) {
  const time = formatLogTime(timestamp);
  return (
    <time dateTime={time ? timestamp : undefined} title={time ? new Date(timestamp).toISOString() : 'Timestamp unavailable'}
      className="w-24 shrink-0 text-[10px] text-muted-foreground tabular-nums sm:w-28 sm:text-xs">
      {time ?? '—'}
    </time>
  );
}
