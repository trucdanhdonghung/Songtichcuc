import {spawn} from 'node:child_process';

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export const run = (cmd: string, args: string[]): Promise<RunResult> =>
  new Promise((resolve, reject) => {
    const p = spawn(cmd, args, {stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    p.on('error', reject);
    p.on('close', (code) => resolve({code: code ?? 1, stdout, stderr}));
  });

export const runOrThrow = async (cmd: string, args: string[]) => {
  const r = await run(cmd, args);
  if (r.code !== 0) throw new Error(`${cmd} lỗi (mã ${r.code}): ${r.stderr.slice(-800)}`);
  return r;
};

export interface ProbeStream {
  codec_type: 'video' | 'audio' | string;
  codec_name: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  pix_fmt?: string;
  sample_rate?: string;
  channels?: number;
  duration?: string;
}

export interface ProbeResult {
  streams: ProbeStream[];
  format: {format_name: string; duration?: string; size?: string; bit_rate?: string};
}

export const ffprobe = async (file: string): Promise<ProbeResult> => {
  const r = await runOrThrow('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]);
  return JSON.parse(r.stdout) as ProbeResult;
};

export const parseRate = (rate?: string): number | null => {
  if (!rate) return null;
  const [n, d] = rate.split('/').map(Number);
  if (!d) return n || null;
  return n / d;
};

export const mediaDuration = async (file: string): Promise<number> => {
  const p = await ffprobe(file);
  const d = Number(p.format.duration ?? p.streams.find((s) => s.duration)?.duration);
  if (!Number.isFinite(d)) throw new Error(`Không đọc được thời lượng: ${file}`);
  return d;
};
