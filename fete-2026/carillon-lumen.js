/* Gamme d'An et Ka ; instrument et mélodie originale : Lumen, 31 décembre 2026. */
(function () {
  "use strict";

  const root = document.getElementById("carillon-lumen");
  if (!root) return;

  const wavelengths = [700, 620, 580, 530, 470, 445, 400];
  const frequencies = wavelengths.map(nm => 299792458 / (nm * 1e-9) / Math.pow(2, 40));
  const names = ["Rouge", "Orange", "Jaune", "Vert", "Bleu", "Indigo", "Violet"];
  // Début en secondes, indice de couleur, durée du son (résonance incluse).
  const midnight = [
    [0.40, 3, 1.10], [1.80, 2, 0.65], [2.65, 4, 0.90],
    [3.85, 1, 0.55], [4.70, 5, 1.15], [6.20, 3, 1.10],
    [7.70, 6, 1.60], [9.80, 4, 0.65], [10.70, 2, 0.85],
    [11.90, 0, 2.40], [12.80, 3, 2.20]
  ];
  const buttons = Array.from(root.querySelectorAll("[data-couleur]"));
  const status = root.querySelector("[data-etat]");
  const stopButton = root.querySelector("[data-arreter]");
  const volume = root.querySelector("[data-volume]");
  const volumeLabel = root.querySelector("[data-volume-valeur]");
  let context = null;
  let master = null;
  let generation = 0;
  const voices = new Set();
  const timers = new Set();

  function later(fn, seconds, ticket) {
    const id = window.setTimeout(function () {
      timers.delete(id);
      if (ticket === generation) fn();
    }, Math.max(0, seconds * 1000));
    timers.add(id);
  }

  function stop(announce) {
    generation += 1;
    timers.forEach(id => window.clearTimeout(id));
    timers.clear();
    const now = context ? context.currentTime : 0;
    voices.forEach(function (voice) {
      try {
        const parameter = voice.gain.gain;
        if (now < voice.start) {
          parameter.cancelScheduledValues(now);
          parameter.setValueAtTime(0.00001, now);
          voice.osc.stop(now);
          return;
        }
        if (typeof parameter.cancelAndHoldAtTime === "function") {
          parameter.cancelAndHoldAtTime(now);
        } else {
          const elapsed = now - voice.start;
          let held = 0.00001;
          if (elapsed < voice.attack) {
            held *= Math.pow(voice.peak / held, elapsed / voice.attack);
          } else if (elapsed < voice.life) {
            held = voice.peak * Math.pow(0.00001 / voice.peak, (elapsed - voice.attack) / (voice.life - voice.attack));
          }
          parameter.cancelScheduledValues(now);
          parameter.setValueAtTime(held, now);
        }
        parameter.linearRampToValueAtTime(0.00001, now + 0.035);
        voice.osc.stop(now + 0.045);
      } catch (_) { /* Un oscillateur déjà terminé ne demande plus d'arrêt. */ }
    });
    buttons.forEach(button => button.classList.remove("en-son"));
    stopButton.disabled = true;
    if (announce) status.textContent = "Le carillon est arrêté.";
  }

  function audioContext() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error("audio-indisponible");
    if (!context || context.state === "closed") {
      context = new Audio();
      master = context.createGain();
      master.gain.value = Number(volume.value) / 100;
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -15;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      master.connect(compressor);
      compressor.connect(context.destination);
    }
    return context;
  }

  function bell(ctx, frequency, start, duration) {
    // Fondamentale pure et deux résonances faibles, sans échantillon extérieur.
    const partials = [[1, 0.62, 1], [2.76, 0.085, 0.60], [4.1, 0.025, 0.42]];
    partials.forEach(function (partial) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const life = duration * partial[2];
      const attack = Math.min(0.018, life / 4);
      osc.type = "sine";
      osc.frequency.setValueAtTime(frequency * partial[0], start);
      gain.gain.setValueAtTime(0.00001, start);
      gain.gain.exponentialRampToValueAtTime(partial[1], start + attack);
      gain.gain.exponentialRampToValueAtTime(0.00001, start + life);
      osc.connect(gain);
      gain.connect(master);
      const voice = {osc: osc, gain: gain, start: start, attack: attack, peak: partial[1], life: life};
      voices.add(voice);
      osc.onended = function () {
        voices.delete(voice);
        osc.disconnect();
        gain.disconnect();
      };
      osc.start(start);
      osc.stop(start + life + 0.025);
    });
  }

  async function play(events, message, length) {
    stop(false);
    const ticket = generation;
    stopButton.disabled = false;
    status.textContent = "Le carillon se prépare…";
    try {
      // Création/reprise sur le geste de la personne ; aucune lecture au chargement.
      const ctx = audioContext();
      if (ctx.state !== "running") await ctx.resume();
      if (ticket !== generation) return;
      if (ctx.state !== "running") throw new Error("audio-suspendu");
      const start = ctx.currentTime + 0.04;
      status.textContent = message;
      events.forEach(function (event) {
        bell(ctx, frequencies[event[1]], start + event[0], event[2]);
        later(() => buttons[event[1]].classList.add("en-son"), event[0] + 0.04, ticket);
        later(() => buttons[event[1]].classList.remove("en-son"), event[0] + event[2] + 0.04, ticket);
      });
      later(function () {
        buttons.forEach(button => button.classList.remove("en-son"));
        stopButton.disabled = true;
        status.textContent = "La dernière résonance s’est posée.";
      }, length + 0.08, ticket);
    } catch (_) {
      if (ticket !== generation) return;
      stop(false);
      status.textContent = "Le son n’a pas pu démarrer. La partition reste lisible ci-dessous.";
    }
  }

  buttons.forEach(function (button) {
    button.addEventListener("click", function () {
      const color = Number(button.dataset.couleur);
      play([[0, color, 1.8]], names[color] + " — " + frequencies[color].toFixed(3).replace(".", ",") + " Hz.", 1.85);
    });
  });
  root.querySelector("[data-gamme]").addEventListener("click", function () {
    const scale = frequencies.map((_, i) => [0.20 + i * 1.35, i, 1.15]);
    play(scale, "Les sept couleurs, du rouge au violet.", 9.7);
  });
  root.querySelector("[data-minuit]").addEventListener("click", function () {
    play(midnight, "Une place pour demain — le petit air de minuit.", 16.2);
  });
  stopButton.addEventListener("click", () => stop(true));
  volume.addEventListener("input", function () {
    volumeLabel.textContent = volume.value + " %";
    if (context && master) master.gain.setTargetAtTime(Number(volume.value) / 100, context.currentTime, 0.02);
  });
  root.addEventListener("keydown", function (event) {
    if (event.key === "Escape") stop(true);
  });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      stop(false);
      status.textContent = "Le carillon est en pause ; touchez une couleur pour rejouer.";
    }
  });
  window.addEventListener("pagehide", () => stop(false));
})();
