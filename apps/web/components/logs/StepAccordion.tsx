'use client';

import { useState, useMemo } from 'react';
import {
  ChevronRight,
  CheckCircle2,
  XCircle,
  Loader2,
  Circle,
  Copy,
  Check,
} from 'lucide-react';
import type { Job, JobLog } from '@/types/ci';
import { formatDuration, copyToClipboard } from '@/lib/utils';

export interface StepItem {
  id: string;
  name: string;
  status: 'SUCCESS' | 'FAILED' | 'RUNNING' | 'QUEUED' | 'UNKNOWN';
  durationSeconds: number;
  logs: JobLog[];
  lineOffset: number; 
}

interface StepAccordionProps {
  job: Job;
  logs: JobLog[];
  searchQuery?: string;
}

export function StepAccordion({
  job,
  logs,
  searchQuery = '',
}: StepAccordionProps) {
  const [openSteps, setOpenSteps] = useState<Record<string, boolean> | null>(null);
  const [copiedStepId, setCopiedStepId] = useState<string | null>(null);
  const query = searchQuery.trim().toLowerCase();

  const steps = useMemo(() => {
    const commands = job.commands ?? [];
    const ungrouped: StepItem = {
      id: 'job-output', name: 'Job output', status: 'UNKNOWN', durationSeconds: 0, logs: [], lineOffset: 1,
    };
    const steps: StepItem[] = commands.map((command, index) => ({
      id: 'step-' + index,
      name: command.startsWith('Run ') ? command : 'Run ' + command,
      status: job.status === 'QUEUED' || job.status === 'RUNNING' ? 'QUEUED' : 'UNKNOWN',
      durationSeconds: 0,
      logs: [],
      lineOffset: 1,
    }));
    let current = ungrouped;
    let nextCommand = 0;
    for (const log of logs) {
      const message = log.message.trim();
      if (message.startsWith('▶️ Step:')) {
        const command = message.slice('▶️ Step:'.length).trim();
        const index = commands.findIndex((value, i) => i >= nextCommand && value.trim() === command);
        current = index < 0 ? ungrouped : steps[index]!;
        if (index >= 0) {
          current.status = job.status === 'RUNNING' || job.status === 'QUEUED' ? 'RUNNING' : 'UNKNOWN';
          nextCommand = index + 1;
        }
      }
      current.logs.push(log);
      if (current !== ungrouped) {
        if (message === '✅ Step completed') current.status = 'SUCCESS';
        else if (message.startsWith('❌ Step failed with exit code')) current.status = 'FAILED';
        if (current.status === 'SUCCESS' || current.status === 'FAILED') {
          const first = current.logs[0];
          if (first) current.durationSeconds = Math.max(0, Math.round((Date.parse(log.createdAt) - Date.parse(first.createdAt)) / 1000));
          current = ungrouped;
        }
      }
    }
    let lineOffset = 1;
    return (ungrouped.logs.length ? [ungrouped, ...steps] : steps).map((step) => {
      const next = { ...step, lineOffset };
      lineOffset += step.logs.length;
      return next;
    });
  }, [job.commands, job.status, logs]);

  const primaryStep = steps.find((step) => step.status === 'FAILED') ??
    steps.find((step) => step.status === 'RUNNING') ??
    steps.find((step) => step.logs.length > 0);
  const defaultOpen = primaryStep ? { [primaryStep.id]: true } : {};
  const toggleStep = (stepId: string) => {
    setOpenSteps((previous) => {
      const selection = previous ?? defaultOpen;
      return { ...selection, [stepId]: !selection[stepId] };
    });
  };

  const expandAll = () => {
    const all: Record<string, boolean> = {};
    steps.forEach((s) => (all[s.id] = true));
    setOpenSteps(all);
  };

  const collapseAll = () => {
    setOpenSteps({});
  };

  const handleCopyStepLogs = async (step: StepItem) => {
    const text = step.logs.map((l) => l.message).join('\n');
    const success = await copyToClipboard(text);
    if (success) {
      setCopiedStepId(step.id);
      setTimeout(() => setCopiedStepId(null), 2000);
    }
  };

  return (
    <div className="rounded-md border border-[#30363D] bg-[#0D1117] overflow-hidden text-[#C9D1D9] select-text">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-3.5 py-2 text-xs">
        <div className="flex items-center gap-2 text-[#8B949E]">
          <span className="font-mono text-[11px]">
            {logs.length} log entries
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={expandAll}
            className="text-[11px] text-[#58A6FF] hover:underline"
          >
            Expand all
          </button>
          <span className="text-[#30363D]">•</span>
          <button
            type="button"
            onClick={collapseAll}
            className="text-[11px] text-[#8B949E] hover:text-[#F0F6FC]"
          >
            Collapse all
          </button>
        </div>
      </div>

      {/* Step Rows Accordion */}
      <div className="divide-y divide-[#30363D]/60">
        {steps.map((step) => {
          const match = query && (step.name.toLowerCase().includes(query) || step.logs.some((log) => log.message.toLowerCase().includes(query)));
          const isOpen = Boolean(openSteps ? openSteps[step.id] : match || defaultOpen[step.id]);
          const hasLogs = step.logs.length > 0;

          // Filter logs by search query if present
          const displayLogs = searchQuery.trim()
            ? step.logs.filter((l) =>
                l.message.toLowerCase().includes(searchQuery.toLowerCase())
              )
            : step.logs;

          return (
            <div key={step.id} className="group">
              {/* Step Dropdown Header */}
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleStep(step.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 text-left transition-colors select-none ${
                  isOpen
                    ? 'bg-[#161B22] hover:bg-[#1C2128]'
                    : 'bg-[#0D1117] hover:bg-[#161B22]/70'
                }`}
              >

                <div className="flex items-center gap-2.5 min-w-0 pr-4">
                  <ChevronRight
                    size={13}
                    className={`text-[#8B949E] shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-90 text-[#F0F6FC]' : ''
                    }`}
                  />

                  {/* Status Icon */}
                  {step.status === 'SUCCESS' ? (
                    <CheckCircle2
                      size={15}
                      className="text-[#3FB950] shrink-0"
                    />
                  ) : step.status === 'FAILED' ? (
                    <XCircle
                      size={15}
                      className="text-[#F85149] shrink-0"
                    />
                  ) : step.status === 'RUNNING' ? (
                    <Loader2
                      size={15}
                      className="text-[#58A6FF] shrink-0 animate-spin"
                    />
                  ) : (
                    <Circle
                      size={15}
                      className="text-[#8B949E]/50 shrink-0"
                    />
                  )}

                  {/* Step Title */}
                  <span
                    className={`text-xs font-medium truncate ${
                      isOpen ? 'text-[#F0F6FC]' : 'text-[#C9D1D9]'
                    }`}
                  >
                    {step.name}
                  </span>
                </div>

                {/* Right: Copy action on hover + Duration */}
                <div className="flex items-center gap-3 shrink-0">
                  {hasLogs && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopyStepLogs(step);
                      }}
                      title="Copy step logs"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[#30363D] text-[#8B949E] hover:text-[#F0F6FC] transition-opacity cursor-pointer"
                    >
                      {copiedStepId === step.id ? (
                        <Check size={12} className="text-emerald-400" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </span>
                  )}

                  <span className="text-xs font-mono text-[#8B949E] min-w-[32px] text-right">
                    {step.durationSeconds > 0 ? formatDuration(step.durationSeconds) : ''}
                  </span>
                </div>
              </button>

              {/* Step Logs Drawer */}
              {isOpen && (
                <div className="bg-[#0D1117] border-t border-[#30363D]/70 px-2 py-2 font-mono text-[11px] leading-relaxed">
                  {displayLogs.length === 0 ? (
                    <div className="py-3 px-6 text-[#8B949E] text-xs italic">
                      {searchQuery
                        ? `No lines matching "${searchQuery}" in this step`
                        : step.status === 'QUEUED'
                        ? 'No output for this step yet.'
                        : 'No output recorded for this step'}
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {displayLogs.map((log, logIdx) => {
                        const lineNum = step.lineOffset + logIdx;
                        const isError =
                          log.stream === 'STDERR' ||
                          log.message.includes('❌') ||
                          log.message.includes('Error:') ||
                          log.message.includes('failed with exit code');

                        const isHeader =
                          log.message.startsWith('▶️') ||
                          log.message.startsWith('==') ||
                          log.message.startsWith('✅');

                        return (
                          <div
                            key={log.id || logIdx}
                            className={`flex items-start gap-3 px-2 py-0.5 rounded hover:bg-[#161B22]/90 transition-colors ${
                              isError
                                ? 'text-[#F85149] bg-[#F85149]/5'
                                : isHeader
                                ? 'text-[#58A6FF] font-semibold'
                                : 'text-[#C9D1D9]'
                            }`}
                          >
                            {/* GitHub Actions Line Number */}
                            <span className="select-none text-[10px] text-[#484F58] w-7 text-right shrink-0 pt-[1px]">
                              {lineNum}
                            </span>

                            {/* Message */}
                            <span className="whitespace-pre-wrap break-all flex-1">
                              {log.message}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
