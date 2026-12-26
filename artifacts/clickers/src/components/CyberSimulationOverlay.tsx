import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ShieldAlert, Terminal, Cpu, Activity, Lock } from 'lucide-react';
import {
  SIMULATION_CONFIG,
  isSimulationWindowActive,
  type CyberSimulationConfig,
} from '@/config/simulation.config';
import './CyberSimulationOverlay.css';

interface LogEntry {
  id: number;
  time: string;
  level: 'info' | 'warn' | 'alert' | 'ok';
  text: string;
}

interface CyberSimulationOverlayProps {
  config?: CyberSimulationConfig;
}

const DIAGNOSTIC_STEPS: { level: LogEntry['level']; text: string }[] = [
  { level: 'info', text: '[INITIALIZING VISUAL SIMULATION...]' },
  { level: 'info', text: '[LOADING SECURITY DIAGNOSTICS...]' },
  { level: 'warn', text: '[SCHEDULE_NOTICE] TEMPORARY AVAILABILITY HOLD ACTIVE' },
  { level: 'info', text: '[ANALYZING SYSTEM STATUS...]' },
  { level: 'alert', text: '[WARNING] REDUNDANCY CHECKPOINT PULSE // VISUAL SANDBOX' },
  { level: 'info', text: '[GENERATING DIGITAL TRACE...]' },
  { level: 'ok', text: '[SIMULATION RUNNING // NO USER DATA AFFECTED]' },
];

const SYNTHETIC_TELEMETRY_SNIPPETS = [
  'DIAG_FRAME  :: 01001010 01100101 0x7F4A // STATUS_POLL=503_SIM',
  'SYS_MONITOR :: BUFFER_CHANNEL=04 REFRESH=SYNC MODE=VISUAL_ONLY',
  'CHECKSUM_OK :: VECTOR_SIG [0x9C2D] -> LOCAL_SANDBOX_ISOLATED',
  'STATUS_LOG  :: DISPLAY_LAYER=ACTIVE AUTOMATIC_RESTORE=SCHEDULED',
  'BIT_STREAM  :: 10110100 00101101 11010010 // DIAGNOSTIC_HEARTBEAT',
  'SAFEGUARD   :: DATABASE_TOUCH=NONE AUTH_TOUCH=NONE READONLY_HUD=1',
];

function formatSimTime(): string {
  return new Date().toTimeString().slice(0, 8);
}

function randomHexByte(): string {
  return Math.floor(Math.random() * 256)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
}

function generateBinaryLine(length = 44): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += Math.random() > 0.48 ? '1' : '0';
    if ((i + 1) % 8 === 0 && i < length - 1) out += ' ';
  }
  return out;
}

export function CyberSimulationOverlay({ config = SIMULATION_CONFIG }: CyberSimulationOverlayProps) {
  const [isActive, setIsActive] = useState<boolean>(() =>
    isSimulationWindowActive(config, new Date())
  );
  const [isExiting, setIsExiting] = useState(false);
  const [progress, setProgress] = useState(14);
  const [glitching, setGlitching] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>(() => [
    { id: 1, time: formatSimTime(), level: 'info', text: '[INITIALIZING VISUAL SIMULATION...]' },
    { id: 2, time: formatSimTime(), level: 'warn', text: '[SCHEDULE_NOTICE] SERVICE AVAILABILITY SIMULATION ACTIVE' },
  ]);
  const [binaryStreamLine, setBinaryStreamLine] = useState(() => generateBinaryLine(44));
  const [hexMatrix, setHexMatrix] = useState<string[]>(() =>
    Array.from({ length: 6 }, () => `${randomHexByte()} ${randomHexByte()} ${randomHexByte()} ${randomHexByte()}`)
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const terminalEndRef = useRef<HTMLDivElement | null>(null);

  // Automatic activation / expiration monitor based on START_DATE and END_DATE
  useEffect(() => {
    const checkWindow = () => {
      const stillActive = isSimulationWindowActive(config, new Date());
      if (!stillActive && isActive && !isExiting) {
        setIsExiting(true);
        setTimeout(() => setIsActive(false), 700);
      } else if (stillActive && !isActive) {
        setIsExiting(false);
        setIsActive(true);
      }
    };

    checkWindow();
    const timer = setInterval(checkWindow, 10000);
    return () => clearInterval(timer);
  }, [config, isActive, isExiting]);

  // Temporarily hide outer page scrollbar only while overlay covers viewport; restore cleanly on exit
  useEffect(() => {
    if (!isActive || typeof document === 'undefined') return;
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevOverflow;
    };
  }, [isActive]);

  // 1. Canvas Animated Binary Rain (0 and 1)
  useEffect(() => {
    if (!isActive) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const glyphs = ['0', '1'];
    const fontSize = 15;
    let columns = 0;
    let drops: number[] = [];
    let rafId = 0;
    let lastDraw = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      columns = Math.max(12, Math.floor(w / fontSize));
      drops = Array.from({ length: columns }, () => Math.floor(Math.random() * -40));
    };

    resize();
    window.addEventListener('resize', resize);

    const draw = (ts: number) => {
      rafId = requestAnimationFrame(draw);
      if (ts - lastDraw < 46) return;
      lastDraw = ts;

      const w = window.innerWidth;
      const h = window.innerHeight;

      ctx.fillStyle = 'rgba(2, 4, 3, 0.14)';
      ctx.fillRect(0, 0, w, h);
      ctx.font = `700 ${fontSize}px Consolas, "Courier New", monospace`;

      for (let i = 0; i < drops.length; i++) {
        const y = drops[i] * fontSize;
        if (y > 0) {
          const ch = glyphs[Math.random() > 0.5 ? 1 : 0];
          const rand = Math.random();
          ctx.fillStyle =
            rand < 0.04
              ? '#ef4444'
              : rand < 0.075
              ? '#f59e0b'
              : rand < 0.18
              ? '#bbf7d0'
              : 'rgba(34, 197, 94, 0.72)';
          ctx.fillText(ch, i * fontSize, y);
        }

        if (y > h && Math.random() > 0.972) {
          drops[i] = 0;
        }
        drops[i] += 1;
      }
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isActive]);

  // 2. Continuous Local Diagnostic Animation, Telemetry & Optional Timed Auto-Return
  useEffect(() => {
    if (!isActive) return;

    const cycleMs = Math.max(5000, config.SIMULATION_DURATION || 12000);
    const startedAt = performance.now();
    let seq = 3;
    let stepCursor = 1;
    let glitchTimer: ReturnType<typeof setTimeout> | null = null;
    let autoReturnTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerGlitch = (ms = 220) => {
      setGlitching(true);
      if (glitchTimer) clearTimeout(glitchTimer);
      glitchTimer = setTimeout(() => setGlitching(false), ms);
    };

    const progressTimer = setInterval(() => {
      const elapsed = (performance.now() - startedAt) % cycleMs;
      const pct = Math.min(99, Math.max(8, Math.round((elapsed / cycleMs) * 100)));
      setProgress(pct);
    }, 120);

    const streamTimer = setInterval(() => {
      setBinaryStreamLine(generateBinaryLine(44));
      setHexMatrix(
        Array.from({ length: 6 }, () => `${randomHexByte()} ${randomHexByte()} ${randomHexByte()} ${randomHexByte()}`)
      );

      const useCoreStep = Math.random() < 0.4;
      if (useCoreStep) {
        const step = DIAGNOSTIC_STEPS[stepCursor % DIAGNOSTIC_STEPS.length];
        stepCursor += 1;
        setLogs((prev) => [...prev.slice(-24), { id: seq++, time: formatSimTime(), level: step.level, text: step.text }]);
        if (step.level === 'alert' || step.level === 'warn') {
          triggerGlitch(260);
        }
      } else {
        const snippet =
          SYNTHETIC_TELEMETRY_SNIPPETS[Math.floor(Math.random() * SYNTHETIC_TELEMETRY_SNIPPETS.length)];
        setLogs((prev) => [...prev.slice(-24), { id: seq++, time: formatSimTime(), level: 'info', text: snippet }]);
        if (Math.random() < 0.18) triggerGlitch(160);
      }
    }, 700);

    if (config.AUTO_RETURN) {
      autoReturnTimer = setTimeout(() => {
        setIsExiting(true);
        setTimeout(() => setIsActive(false), 700);
      }, cycleMs);
    }

    return () => {
      clearInterval(progressTimer);
      clearInterval(streamTimer);
      if (glitchTimer) clearTimeout(glitchTimer);
      if (autoReturnTimer) clearTimeout(autoReturnTimer);
    };
  }, [isActive, config.AUTO_RETURN, config.SIMULATION_DURATION]);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ block: 'end' });
  }, [logs.length]);

  if (!isActive) return null;

  const isAmberPulse = progress >= 35 && progress < 70;
  const isRedPulse = progress >= 70;

  return (
    <div
      className={`cyber-sim-root ${glitching ? 'cyber-sim-glitch-active' : ''} ${
        isExiting ? 'cyber-sim-exiting' : ''
      }`}
      data-testid="cyber-simulation-overlay"
      role="status"
      aria-live="polite"
      aria-label="Service Temporarily Unavailable Simulation"
    >
      <canvas ref={canvasRef} className="cyber-sim-canvas" />
      <div className="cyber-sim-grid" />
      <div className="cyber-sim-scanlines" />
      <div className="cyber-sim-sweep" />

      <div className="relative z-10 min-h-screen w-full flex flex-col justify-between px-3 py-3 sm:px-6 sm:py-5 max-w-6xl mx-auto">
        {/* Top System-Status HUD */}
        <header className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-green-500/25">
          <div className="flex items-center gap-2.5">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse shadow-[0_0_10px_#f59e0b]" />
            <span className="text-[11px] sm:text-xs font-bold tracking-[0.18em] text-green-300 uppercase">
              SYS_HUD // AVAILABILITY SIMULATION
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px] sm:text-xs">
            <span className="px-2.5 py-1 rounded border border-red-500/60 bg-red-950/50 text-red-400 font-bold tracking-wider uppercase">
              503 • SIMULATED HOLD
            </span>
            <span className="px-2.5 py-1 rounded border border-amber-500/50 bg-amber-950/40 text-amber-300 font-bold tracking-wider uppercase">
              DIAGNOSTICS ACTIVE
            </span>
          </div>
        </header>

        {/* Primary Unavailability Status Banner + Diagnostic Console */}
        <main className="my-auto py-4 sm:py-6 flex flex-col gap-4 sm:gap-5">
          {/* Official Service Unavailability Status Card */}
          <section className="bg-black/90 backdrop-blur-xl border border-amber-500/45 rounded-2xl p-5 sm:p-7 shadow-[0_0_50px_rgba(245,158,11,0.12)] cyber-sim-alert-pulse">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="flex items-start gap-3.5 sm:gap-4">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-red-500/15 border border-red-500/50 flex items-center justify-center shrink-0">
                  <AlertTriangle className="text-amber-400 w-6 h-6 sm:w-7 sm:h-7 animate-pulse" />
                </div>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] sm:text-[11px] font-bold tracking-widest uppercase">
                      SCHEDULED SIMULATION WINDOW
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] sm:text-[11px] font-bold tracking-widest uppercase">
                      AUTO-RESTORE ENABLED
                    </span>
                  </div>
                  <h1 className="text-lg sm:text-2xl md:text-3xl font-black tracking-wide text-green-300">
                    SERVICE TEMPORARILY UNAVAILABLE
                  </h1>
                  <p className="text-xs sm:text-sm md:text-base text-white/90 font-semibold leading-relaxed">
                    We are currently performing a scheduled system simulation. Please try again later.
                  </p>
                </div>
              </div>

              <div className="flex md:flex-col items-start md:items-end justify-between gap-1.5 text-[11px] text-green-400/85 border-t md:border-t-0 md:border-l border-green-500/20 pt-3 md:pt-0 md:pl-5 shrink-0">
                <span className="text-amber-300 font-bold uppercase tracking-wider">SCHEDULE WINDOW</span>
                <span>START: {config.START_DATE.slice(0, 10)}</span>
                <span>END:   {config.END_DATE.slice(0, 10)}</span>
              </div>
            </div>
          </section>

          {/* Terminal + Live Telemetry Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
            {/* Terminal Console (8 cols desktop) */}
            <section className="lg:col-span-8 bg-black/85 backdrop-blur-md border border-green-500/35 rounded-xl overflow-hidden shadow-[0_0_40px_rgba(34,197,94,0.1)] flex flex-col">
              <div className="px-4 py-2.5 bg-green-950/40 border-b border-green-500/25 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-green-300">
                  <Terminal size={14} className="text-green-400" />
                  <span>root@alrehab-status:~/diagnostics</span>
                </div>
                <span
                  className={`text-[11px] font-bold ${
                    isRedPulse ? 'text-red-400' : isAmberPulse ? 'text-amber-300' : 'text-green-400'
                  }`}
                >
                  CYCLE {progress}%
                </span>
              </div>

              {/* Warning Strip */}
              <div
                className={`mx-3 sm:mx-4 mt-3 px-3.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-xs font-bold ${
                  isRedPulse
                    ? 'bg-red-950/55 border-red-500/65 text-red-300'
                    : 'bg-amber-950/40 border-amber-500/50 text-amber-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  <ShieldAlert size={16} className={isRedPulse ? 'text-red-400 shrink-0' : 'text-amber-400 shrink-0'} />
                  <span>
                    {isRedPulse
                      ? 'RED ALERT INDICATOR // SIMULATED AVAILABILITY DIAGNOSTIC'
                      : 'AMBER ADVISORY // SCHEDULED FRONTEND VISUAL SIMULATION'}
                  </span>
                </div>
                <span className="hidden sm:inline text-[11px] opacity-80">READONLY_UI</span>
              </div>

              <div className="p-3.5 sm:p-5 h-[220px] sm:h-[260px] overflow-y-auto cyber-sim-terminal-scroll text-xs sm:text-sm leading-relaxed space-y-1.5">
                {logs.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex items-start gap-2 break-words ${
                      entry.level === 'alert'
                        ? 'text-red-400 font-bold'
                        : entry.level === 'warn'
                        ? 'text-amber-300 font-semibold'
                        : entry.level === 'ok'
                        ? 'text-emerald-300 font-bold'
                        : 'text-green-400/90'
                    }`}
                  >
                    <span className="text-green-600/80 shrink-0 select-none">[{entry.time}]</span>
                    <span>{entry.text}</span>
                  </div>
                ))}
                <div className="pt-1 text-green-300 font-bold">
                  <span>$ _</span>
                  <span className="cyber-sim-cursor" />
                </div>
                <div ref={terminalEndRef} />
              </div>

              <div className="px-4 py-3 bg-black/70 border-t border-green-500/20">
                <div className="flex items-center justify-between text-[11px] text-green-400/85 mb-1.5 font-bold">
                  <span>DIAGNOSTIC SWEEP PROGRESS</span>
                  <span>{progress}%</span>
                </div>
                <div className="h-2 w-full bg-green-950/80 rounded-full overflow-hidden border border-green-500/25">
                  <div
                    className={`h-full transition-all duration-150 ${
                      isRedPulse
                        ? 'bg-gradient-to-r from-green-500 via-amber-400 to-red-500'
                        : isAmberPulse
                        ? 'bg-gradient-to-r from-emerald-500 to-amber-400'
                        : 'bg-gradient-to-r from-emerald-500 to-green-300'
                    }`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            </section>

            {/* Telemetry Sidebar (4 cols desktop) */}
            <aside className="lg:col-span-4 flex flex-col gap-4">
              <div className="bg-black/85 backdrop-blur-md border border-green-500/35 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-green-300 border-b border-green-500/20 pb-2">
                  <span className="flex items-center gap-2">
                    <Cpu size={14} className="text-green-400" />
                    SYSTEM INDICATORS
                  </span>
                  <span className="text-amber-300">STANDBY</span>
                </div>

                {[
                  { label: 'DATA INTEGRITY', val: 100, color: 'bg-green-400' },
                  { label: 'SIMULATION BUFFER', val: Math.min(100, Math.round(progress * 1.1)), color: 'bg-amber-400' },
                  { label: 'CORE ISOLATION', val: 100, color: 'bg-emerald-400' },
                  { label: 'DIAGNOSTIC SCAN', val: progress, color: isRedPulse ? 'bg-red-400' : 'bg-green-400' },
                ].map((bar) => (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold">
                      <span className="text-green-400/90">{bar.label}</span>
                      <span className="text-green-300">{bar.val}%</span>
                    </div>
                    <div className="h-1.5 bg-green-950 rounded-full overflow-hidden">
                      <div className={`h-full ${bar.color} transition-all duration-150`} style={{ width: `${bar.val}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex-1 bg-black/85 backdrop-blur-md border border-green-500/35 rounded-xl p-4 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between text-xs font-bold text-green-300 border-b border-green-500/20 pb-2">
                  <span className="flex items-center gap-2">
                    <Activity size={14} className="text-amber-400" />
                    LOCAL BINARY TRACE
                  </span>
                  <span className="text-[10px] text-red-400 font-bold">SIM_ONLY</span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px] sm:text-xs font-bold text-green-400/85">
                  {hexMatrix.map((row, idx) => (
                    <div
                      key={idx}
                      className={`px-2 py-1 rounded bg-green-950/30 border ${
                        idx === 1 ? 'border-amber-500/45 text-amber-300' : idx === 3 ? 'border-red-500/45 text-red-400' : 'border-green-500/15'
                      }`}
                    >
                      {row}
                    </div>
                  ))}
                </div>

                <div className="text-[10px] text-green-500/80 break-all leading-tight pt-1 border-t border-green-500/20">
                  {binaryStreamLine}
                </div>
              </div>
            </aside>
          </div>
        </main>

        {/* Bottom HUD Footer */}
        <footer className="pt-3 border-t border-green-500/20 flex flex-wrap items-center justify-between gap-2 text-[10px] sm:text-xs text-green-500/80">
          <div className="flex items-center gap-2">
            <Lock size={12} />
            <span>SCHEDULED FRONTEND SIMULATION • USER DATA & SERVICES REMAIN INTACT</span>
          </div>
          <span>DAR AL-REHAB PUBLISHING</span>
        </footer>
      </div>
    </div>
  );
}
