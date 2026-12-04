import {microphoneIssue, recordAudio, recordingError} from './recorder.js';

const app = document.querySelector('#app');
const configURL = new URL('./config.json', location.href);
const imageURL = path => new URL(path, configURL).href;
const labels = [
  ['▧', 'Look at the picture.', 'Quan sát hình ảnh.'],
  ['✎', 'Complete the sentence.', 'Hoàn thành câu.'],
  ['◌', 'Say the complete sentence aloud.', 'Nói to câu hoàn chỉnh.'],
  ['♫', 'Record your voice.', 'Thu âm giọng nói của bạn.'],
  ['♬', 'Listen to your recording.', 'Nghe lại bản thu âm của bạn.'],
  ['✓', 'Check the model answer.', 'Kiểm tra đáp án mẫu.'],
];
const ready = ['Ready to record.', 'Sẵn sàng thu âm.'];
const complete = ['Recording completed.', 'Đã hoàn thành thu âm.'];
let config, index = 0, review = false, modelPlayer;
const recordings = new Map();
const visited = new Set();
const answers = new Set();

function node(tag, value, parent, className) {
  const element = document.createElement(tag);
  if (value) element.textContent = value;
  if (className) element.className = className;
  parent?.append(element);
  return element;
}
function bilingual(element, en, vi) {
  element.textContent = en;
  node('small', vi, element).lang = 'vi';
  return element;
}
function button(parent, en, vi, action, primary = false) {
  const element = bilingual(node('button', '', parent, primary ? 'primary' : ''), en, vi);
  element.type = 'button';
  element.onclick = action;
  return element;
}
function photo(parent, src, alt) {
  const image = node('img', '', parent);
  image.src = imageURL(src);
  image.alt = alt;
}
function stopModel() {
  modelPlayer?.pause();
  window.speechSynthesis?.cancel();
}
function screen() {
  stopModel();
  app.replaceChildren();
  const section = node('section', '', app);
  section.tabIndex = -1;
  section.focus({preventScroll: true});
  window.scrollTo(0, 0);
  return section;
}
function intro() {
  const view = screen();
  const hero = node('div', '', view, 'hero');
  bilingual(node('h1', '', hero), config.activityTitleEN, config.activityTitleVI);
  photo(hero, config.introductionImage, config.introductionImageAlt);
  const list = node('ul', '', view, 'instructions');
  for (const [icon, en, vi] of labels) {
    const card = node('li', '', list, 'card');
    node('span', icon, card, 'icon').setAttribute('aria-hidden', 'true');
    bilingual(node('strong', '', card), en, vi);
  }
  bilingual(node('p', '', view), '↻ Record again if needed.', 'Thu âm lại nếu cần.');
  button(view, 'Start practice', 'Bắt đầu luyện tập', () => practice(0), true);
}
function removeRecording(id) {
  const existing = recordings.get(id);
  if (existing) URL.revokeObjectURL(existing.url);
  recordings.delete(id);
}
function player(parent, recording) {
  const audio = node('audio', '', parent);
  audio.src = recording.url;
  audio.controls = true;
  audio.preload = 'metadata';
  audio.setAttribute('aria-label', 'Your recording / Bản thu âm của bạn');
  return audio;
}
function countLabel(element) {
  bilingual(element, `${recordings.size} recorded`, `Đã thu âm ${recordings.size} câu`);
}
function practice(nextIndex, message) {
  index = nextIndex;
  const question = config.questions[index];
  visited.add(question.id);
  const view = screen();
  const head = node('div', '', view, 'question-head');
  bilingual(node('h1', '', head), `Question ${index + 1} of ${config.questions.length}`, `Câu ${index + 1} trên ${config.questions.length}`);
  const count = node('strong', '', head);
  countLabel(count);
  const progress = node('progress', '', view);
  progress.max = config.questions.length;
  progress.value = index + 1;
  progress.setAttribute('aria-label', 'Question progress / Tiến độ câu hỏi');
  const layout = node('div', '', view, 'practice');
  photo(layout, question.image, question.imageAlt);
  const panel = node('div', '', layout, 'card');
  const sentence = node('h2', '', panel, 'prompt');
  const [first, ...remaining] = question.prompt.split('______');
  sentence.append(first);
  if (remaining.length) node('span', '______', sentence, 'blank');
  sentence.append(remaining.join('______'));
  bilingual(node('p', '', panel), 'Look at the picture and say the complete sentence aloud.', 'Quan sát hình ảnh và nói to câu hoàn chỉnh.');
  const timer = node('div', '', panel, 'timer');
  const recording = recordings.get(question.id);
  const formatTime = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  timer.textContent = formatTime(recording?.seconds || 0);
  const meter = node('meter', '', panel);
  meter.max = 1;
  meter.hidden = true;
  meter.setAttribute('aria-label', 'Microphone level / Mức âm lượng micro');
  const actions = node('div', '', panel, 'actions');
  const status = node('div', '', panel, 'status');
  status.setAttribute('role', 'status');
  const setStatus = (pair, error = false) => {
    bilingual(status, ...pair);
    status.classList.toggle('error', error);
  };
  const issue = microphoneIssue();
  setStatus(message?.pair || issue || (recording ? complete : ready), Boolean(message?.error || issue));
  if (issue && window.top !== window) {
    const link = bilingual(node('a', '', panel, 'open-tab'), 'Open in a new tab', 'Mở trong tab mới');
    link.href = location.href;
    link.target = '_blank';
    link.rel = 'noopener';
  }
  const start = button(actions, recording ? 'Record again' : 'Start recording', recording ? 'Thu âm lại' : 'Bắt đầu thu âm', startRecording, true);
  start.disabled = Boolean(issue);
  const stop = button(actions, 'Stop recording', 'Dừng thu âm', () => {});
  stop.disabled = true;
  let audio;
  if (recording) {
    audio = player(panel, recording);
    button(actions, 'Play recording', 'Nghe lại bản thu âm', () => audio.play().catch(() => setStatus(['Playback failed.', 'Không phát được bản thu.'], true)));
    button(actions, 'Delete recording', 'Xóa bản thu âm', () => {
      removeRecording(question.id);
      practice(index, {pair: ['Recording deleted.', 'Đã xóa bản thu âm.']});
    });
  }
  const answerCard = node('div', '', panel, 'card answer');
  const visible = answers.has(question.id);
  const toggleAnswer = button(answerCard, visible ? 'Hide answer' : 'Show answer', visible ? 'Ẩn đáp án' : 'Hiện đáp án', () => {
    if (answers.has(question.id)) answers.delete(question.id);
    else answers.add(question.id);
    answer.hidden = !answers.has(question.id);
    toggleAnswer.setAttribute('aria-expanded', String(!answer.hidden));
    bilingual(toggleAnswer, answer.hidden ? 'Show answer' : 'Hide answer', answer.hidden ? 'Hiện đáp án' : 'Ẩn đáp án');
    if (answer.hidden) stopModel();
  });
  toggleAnswer.setAttribute('aria-expanded', String(visible));
  const answer = node('div', '', answerCard);
  answer.hidden = !visible;
  node('p', question.modelAnswer, answer);
  const modelStatus = node('p', '', answer);
  modelStatus.setAttribute('role', 'status');
  button(answer, 'Listen to the model', 'Nghe câu mẫu', async () => {
    audio?.pause();
    stopModel();
    modelStatus.textContent = '';
    if (question.modelAudio) {
      try {
        modelPlayer = new Audio(imageURL(question.modelAudio));
        await modelPlayer.play();
        return;
      } catch {
        modelPlayer = undefined;
      }
    }
    const speech = window.speechSynthesis;
    const voices = speech?.getVoices() || [];
    const voice = voices.find(item => /^en-GB$/i.test(item.lang)) || voices.find(item => /^en(?:-|$)/i.test(item.lang));
    if (!speech || !voice) {
      bilingual(modelStatus, 'Model audio is unavailable in this browser.', 'Trình duyệt này chưa có âm thanh mẫu.');
      return;
    }
    const utterance = new SpeechSynthesisUtterance(question.modelAnswer);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    speech.speak(utterance);
  });
  const nav = node('nav', '', view);
  button(nav, 'Previous', 'Câu trước', () => practice(index - 1)).disabled = index === 0;
  const last = index === config.questions.length - 1;
  button(nav, last ? 'Finish' : 'Next', last ? 'Hoàn thành' : 'Câu tiếp theo', last ? finish : () => practice(index + 1), true);
  if (review) button(nav, 'Back to review', 'Quay lại phần xem lại', finish);

  async function startRecording() {
    stopModel();
    audio?.pause();
    if (audio) audio.controls = false;
    view.querySelectorAll('button').forEach(control => { control.disabled = true; });
    setStatus(['Waiting for microphone permission…', 'Đang chờ cấp quyền micro…']);
    try {
      const result = await recordAudio(config.maxRecordingSeconds, (end, hasMeter) => {
        view.classList.add('recording');
        meter.hidden = !hasMeter;
        timer.textContent = '00:00';
        stop.disabled = false;
        stop.onclick = () => { stop.disabled = true; end(); };
        setStatus(['Recording…', 'Đang thu âm…']);
      }, (seconds, level) => {
        timer.textContent = formatTime(Math.min(seconds, config.maxRecordingSeconds));
        if (level !== undefined) meter.value = level;
      });
      const url = URL.createObjectURL(result.blob);
      removeRecording(question.id);
      recordings.set(question.id, {...result, url});
      practice(index);
    } catch (error) {
      practice(index, {pair: recordingError(error), error: true});
    }
  }
}
function finish() {
  const view = screen();
  const summary = node('div', '', view, 'summary');
  bilingual(node('h1', '', summary), 'Well done!', 'Bạn đã hoàn thành!');
  bilingual(node('p', '', summary), `You have completed ${config.activityTitleEN}.`, `Bạn đã hoàn thành hoạt động ${config.activityTitleVI}.`);
  const stats = node('dl', '', summary);
  for (const [en, vi, value] of [
    ['Total questions', 'Tổng số câu', config.questions.length],
    ['Visited', 'Đã xem', visited.size],
    ['Recorded', 'Đã thu âm', recordings.size],
    ['Without recordings', 'Chưa thu âm', config.questions.length - recordings.size],
  ]) {
    const group = node('div', '', stats);
    bilingual(node('dt', '', group), en, vi);
    node('dd', String(value), group);
  }
  const actions = node('div', '', summary, 'actions');
  button(actions, 'Review my recordings', 'Xem lại các bản thu âm', () => {
    list.scrollIntoView({block: 'start'});
    list.querySelector('button')?.focus({preventScroll: true});
  }, true);
  button(actions, 'Practise again', 'Luyện tập lại', () => {
    if (recordings.size && !confirm('Clear your current recordings and restart?\nXóa các bản thu hiện tại và luyện tập lại?')) return;
    for (const id of recordings.keys()) removeRecording(id);
    visited.clear();
    answers.clear();
    review = false;
    intro();
  });
  const list = node('ol', '', view, 'review');
  config.questions.forEach((question, position) => {
    const item = node('li', '', list);
    bilingual(node('strong', '', item), `Question ${position + 1}`, `Câu ${position + 1}`);
    node('p', question.modelAnswer, item);
    const recording = recordings.get(question.id);
    bilingual(node('p', '', item), ...(recording ? ['Recorded', 'Đã thu âm'] : ['No recording', 'Chưa thu âm']));
    if (recording) player(item, recording);
    button(item, 'Return to question', 'Quay lại câu hỏi', () => { review = true; practice(position); });
  });
}

try {
  const response = await fetch(configURL);
  if (!response.ok) throw new Error('Configuration unavailable');
  config = await response.json();
  if (!config.questions?.length || !Number.isFinite(config.maxRecordingSeconds) || config.maxRecordingSeconds <= 0) throw new Error('Invalid activity configuration');
  config.questions.forEach((question, position) => { question.id ||= `q${position + 1}`; });
  if (new Set(config.questions.map(question => question.id)).size !== config.questions.length) throw new Error('Duplicate question IDs');
  document.title = `${config.activityTitleEN} · ${config.courseCode}`;
  document.querySelector('#title-en').textContent = config.activityTitleEN;
  document.querySelector('#title-vi').textContent = config.activityTitleVI;
  document.querySelector('#course').textContent = `${config.courseCode} · MODULE ${config.moduleCode}`;
  intro();
} catch (error) {
  console.error(error);
  bilingual(app, 'This activity could not load.', 'Không tải được hoạt động. Vui lòng thử lại.');
} finally {
  app.removeAttribute('aria-busy');
}
