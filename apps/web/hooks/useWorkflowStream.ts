'use client';

import { useState, useEffect, useRef, useCallback, type UIEvent } from 'react';
import type { JobLog } from '../types/ci';
import { api } from '../lib/api';

const STREAMER_WS_URL = process.env.NEXT_PUBLIC_STREAMER_URL || 'ws://localhost:8001/ws';
const EMPTY_LOGS: JobLog[] = [];

export type ConnectionStatus = 'connecting' | 'connected' | 'live' | 'reconnecting' | 'offline';

function mergeLogs(existing: JobLog[], incoming: JobLog[]) {
  const bySequence = new Map(existing.map((log) => [log.sequence, log]));
  incoming.forEach((log) => bySequence.set(log.sequence, log));
  return [...bySequence.values()].sort((left, right) => left.sequence - right.sequence);
}

export function useWorkflowStream({
  jobId,
  initialLogs = EMPTY_LOGS,
  isLive = true,
}: {
  jobId?: string;
  initialLogs?: JobLog[];
  isLive?: boolean;
}) {
  const [logs, setLogs] = useState(initialLogs);
  const [logError, setLogError] = useState('');
  const [loadingSavedLogs, setLoadingSavedLogs] = useState(Boolean(jobId));
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(isLive ? 'connecting' : 'offline');
  const [isFollowing, setIsFollowing] = useState(true);
  const logsContainerRef = useRef<HTMLDivElement | null>(null);
  const wasLive = useRef(false);

  useEffect(() => {
    if (initialLogs.length) setLogs((previous) => mergeLogs(previous, initialLogs));
  }, [initialLogs]);

  useEffect(() => {
    if (!jobId) return;
    let disposed = false;
    let socket: WebSocket | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let refresh: ReturnType<typeof setInterval> | undefined;
    let finalRefresh: ReturnType<typeof setTimeout> | undefined;
    let hasAttemptedConnection = false;
    let readingSavedLogs = false;

    async function loadSavedLogs(id: string) {
      if (readingSavedLogs || disposed) return;
      readingSavedLogs = true;
      try {
        const saved = await api.getJobLogs(id);
        if (disposed) return;
        setLogError('');
        if (saved.length) setLogs((previous) => mergeLogs(previous, saved));
      } catch (error) {
        if (!disposed) setLogError(error instanceof Error ? error.message : 'Failed to load saved logs.');
      } finally {
        readingSavedLogs = false;
        if (!disposed) setLoadingSavedLogs(false);
      }
    }

    function connect(id: string) {
      setConnectionStatus(hasAttemptedConnection ? 'reconnecting' : 'connecting');
      hasAttemptedConnection = true;
      try {
        const url = new URL(STREAMER_WS_URL);
        url.searchParams.set('jobId', id);
        socket = new WebSocket(url);
      } catch {
        setConnectionStatus('offline');
        return;
      }
      socket.onopen = () => {
        if (disposed) return;
        setConnectionStatus('connected');
        void loadSavedLogs(id);
      };
      socket.onmessage = (event) => {
        if (disposed || typeof event.data !== 'string') return;
        const now = Date.now();
        let log: JobLog;
        try {
          const data = JSON.parse(event.data);
          const sequence = typeof data.sequence === 'number' ? data.sequence : now;
          const timestamp = new Date(data.timestamp ?? now);
          log = {
            id: data.id || 'live-' + sequence,
            jobId: id,
            sequence,
            stream: data.stream === 'STDERR' ? 'STDERR' : 'STDOUT',
            message: typeof data.message === 'string' ? data.message : event.data,
            createdAt: Number.isNaN(timestamp.getTime()) ? new Date(now).toISOString() : timestamp.toISOString(),
          };
        } catch {
          log = { id: 'live-' + now, jobId: id, sequence: now, stream: 'STDOUT', message: event.data, createdAt: new Date(now).toISOString() };
        }
        setConnectionStatus('live');
        setLogs((previous) => mergeLogs(previous, [log]));
      };
      socket.onclose = () => {
        if (disposed) return;
        setConnectionStatus('reconnecting');
        reconnect = setTimeout(() => connect(id), 3000);
      };
    }

    void loadSavedLogs(jobId);
    if (isLive) {
      connect(jobId);
      refresh = setInterval(() => void loadSavedLogs(jobId), 5000);
    } else {
      setConnectionStatus('offline');
      if (wasLive.current) finalRefresh = setTimeout(() => void loadSavedLogs(jobId), 2000);
    }
    wasLive.current = isLive;

    return () => {
      disposed = true;
      clearTimeout(reconnect);
      clearTimeout(finalRefresh);
      clearInterval(refresh);
      socket?.close();
    };
  }, [jobId, isLive]);

  useEffect(() => {
    if (isFollowing && logsContainerRef.current) {
      logsContainerRef.current.scrollTop = logsContainerRef.current.scrollHeight;
    }
  }, [logs, isFollowing]);

  const handleScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
    setIsFollowing(scrollHeight - scrollTop - clientHeight < 40);
  }, []);

  return {
    logs, logError, loadingSavedLogs, connectionStatus, isFollowing,
    resumeFollow: () => setIsFollowing(true), logsContainerRef, handleScroll,
  };
}
