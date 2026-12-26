// Один общий плеер на всё приложение: голоса звучат строго по очереди.
let queue = [];
let current = null;

function next() {
  if (current || !queue.length) return;

  const audio = new Audio(queue.shift());
  current = audio;

  const done = () => {
    if (current !== audio) return;
    current = null;
    next();
  };

  audio.onended = done;
  audio.onerror = done;
  audio.play().catch((err) => {
    console.warn("Не удалось воспроизвести звук:", err);
    done();
  });
}

export function playSound(src) {
  queue.push(src);
  next();
}

export function stopSounds() {
  queue = [];
  current?.pause();
  current = null;
}