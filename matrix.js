(() => {
  const canvas = document.getElementById("matrixBg");
  const ctx = canvas.getContext("2d");
  const chars = "アイウエオカキクケコサシスセソ0123456789ABCDEFXYZ+-*/=<>#$%&@?!";
  const size = 16;
  let drops = [];
  let last = 0;
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cols = Math.ceil(innerWidth / size);
    drops = Array.from({ length: cols }, (_, i) => drops[i] ?? Math.random() * -50);
    ctx.fillStyle = dark.matches ? "#1a1a1a" : "#d9d9d9";
    ctx.fillRect(0, 0, innerWidth, innerHeight);
  }

  function frame(t) {
    requestAnimationFrame(frame);
    if (t - last < 70 || document.hidden) return;
    last = t;
    const bg = dark.matches ? "26,26,26" : "217,217,217";
    // Il rettangolo semitrasparente lascia una scia che svanisce
    ctx.fillStyle = `rgba(${bg},.12)`;
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    ctx.font = `${size}px monospace`;
    ctx.fillStyle = dark.matches ? "rgba(70,70,70,.7)" : "rgba(175,175,175,.75)";
    drops.forEach((y, i) => {
      ctx.fillText(chars[Math.floor(Math.random() * chars.length)], i * size, y * size);
      drops[i] = y * size > innerHeight && Math.random() > 0.975 ? 0 : y + 1;
    });
  }

  addEventListener("resize", resize);
  resize();
  if (!reduced.matches) requestAnimationFrame(frame);
})();
