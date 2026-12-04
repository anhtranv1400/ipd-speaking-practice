const errors = {
  NotAllowedError: ['Microphone permission was denied.', 'Quyền sử dụng micro đã bị từ chối.'],
  NotFoundError: ['No microphone was detected.', 'Không tìm thấy micro.'],
  NotReadableError: ['The microphone is unavailable.', 'Không thể truy cập micro.'],
  SecurityError: ['Recording is restricted by security settings.', 'Cài đặt bảo mật đang giới hạn thu âm.'],
};
const policy = ['The host blocks microphone access. Open this activity in a new tab.', 'Trang chứa đang chặn micro. Hãy mở hoạt động trong tab mới.'];
export function microphoneIssue() {
  if (!window.isSecureContext) return ['Open this activity over HTTPS.', 'Hãy mở hoạt động qua HTTPS.'];
  const permissions = document.permissionsPolicy || document.featurePolicy;
  if (permissions?.allowsFeature && !permissions.allowsFeature('microphone')) return policy;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    return ['This browser does not support recording.', 'Trình duyệt này không hỗ trợ thu âm.'];
  }
}
export function recordingError(error) {
  return microphoneIssue() || errors[error.name] || ['Recording failed. Try again.', 'Thu âm thất bại. Hãy thử lại.'];
}
export async function recordAudio(limit, started, tick) {
  const stream = await navigator.mediaDevices.getUserMedia({audio: true});
  let recorder, interval, deadline, meter, context, startTime;
  function release() {
    clearInterval(interval);
    clearTimeout(deadline);
    stream.getTracks().forEach(track => track.stop());
    context?.close().catch(() => {});
    window.removeEventListener('pagehide', release);
  }
  try {
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
      .find(type => MediaRecorder.isTypeSupported?.(type));
    recorder = mime ? new MediaRecorder(stream, {mimeType: mime}) : new MediaRecorder(stream);
    try {
      context = new AudioContext();
      const analyser = context.createAnalyser();
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      meter = () => {
        analyser.getFloatTimeDomainData(samples);
        return Math.min(1, 4 * Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length));
      };
    } catch {
      meter = undefined;
    }
    const parts = [];
    const stop = () => {
      if (recorder.state === 'recording') recorder.stop();
    };
    const result = await new Promise((resolve, reject) => {
      recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
      recorder.onerror = event => reject(event.error || new Error('Recorder error'));
      recorder.onstop = () => {
        const blob = new Blob(parts, {type: recorder.mimeType || parts[0]?.type || ''});
        if (!blob.size) reject(new Error('Empty recording'));
        else resolve({blob, seconds: Math.min(limit, (performance.now() - startTime) / 1000)});
      };
      recorder.start();
      startTime = performance.now();
      window.addEventListener('pagehide', release, {once: true});
      deadline = setTimeout(stop, limit * 1000);
      interval = setInterval(() => tick((performance.now() - startTime) / 1000, meter?.()), 100);
      started(stop, Boolean(meter));
    });
    return result;
  } finally {
    release();
  }
}
