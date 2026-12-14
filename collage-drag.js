/* ==========================================================================
   Hero collage: drag-and-drop pieces (mouse + touch)

   - Pieces move with the `translate` property, which is applied before the
     piece's own rotate/scale, so a tilted piece tracks the pointer exactly.
     The entrance animation also animates `translate`, so it is switched off
     for a piece the moment it is first dragged.
   - Offsets are in cqw (1cqw = 1% of the board width), so a moved piece keeps
     its place relative to the collage when the window is resized.
   - Layers never change: each piece keeps its z-index (Watcher stays behind
     the sphere, Hedera card stays on top, ...).
   - A press that doesn't travel past DRAG_THRESHOLD is a normal click, so
     linked pieces still open their link; a real drag swallows the click.
   - Nothing is stored: a refresh puts every piece back where it started.
   ========================================================================== */
(() => {
  const DRAG_THRESHOLD = 6; // px of movement before a press becomes a drag
  const MARGIN = 0.12; // a piece's centre may leave the board by 12% of its size

  const board = document.querySelector(".hero .board");
  if (!board) return;

  // native image dragging would hijack the gesture
  board.addEventListener("dragstart", (e) => e.preventDefault());

  board.querySelectorAll(".piece").forEach((piece) => {
    piece.querySelectorAll("img").forEach((img) => (img.draggable = false));
    if (piece.tagName === "IMG") piece.draggable = false;

    let dx = 0, dy = 0; // committed offset, in % of board width
    let start = null; // gesture state while the pointer is down
    let suppressClick = false;

    piece.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return; // left mouse / touch / pen only
      const b = board.getBoundingClientRect();
      const r = piece.getBoundingClientRect();
      start = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        dx,
        dy,
        unit: b.width / 100, // px per board-%
        // piece centre relative to the board, as currently placed
        cx: r.left + r.width / 2 - b.left,
        cy: r.top + r.height / 2 - b.top,
        bw: b.width,
        bh: b.height,
        dragging: false,
      };
      suppressClick = false;
    });

    piece.addEventListener("pointermove", (e) => {
      if (!start || e.pointerId !== start.id) return;
      let mx = e.clientX - start.x;
      let my = e.clientY - start.y;

      if (!start.dragging) {
        if (Math.hypot(mx, my) < DRAG_THRESHOLD) return;
        start.dragging = true;
        piece.style.animation = "none"; // hand `translate` over from the entrance animation
        piece.setPointerCapture(e.pointerId);
        piece.classList.add("is-dragging");
      }

      // keep the piece's centre within the board (plus a small margin)
      const minX = -start.bw * MARGIN - start.cx, maxX = start.bw * (1 + MARGIN) - start.cx;
      const minY = -start.bh * MARGIN - start.cy, maxY = start.bh * (1 + MARGIN) - start.cy;
      mx = Math.min(maxX, Math.max(minX, mx));
      my = Math.min(maxY, Math.max(minY, my));

      dx = start.dx + mx / start.unit;
      dy = start.dy + my / start.unit;
      piece.style.translate = `${dx.toFixed(3)}cqw ${dy.toFixed(3)}cqw`;
    });

    const end = (e) => {
      if (!start || e.pointerId !== start.id) return;
      if (start.dragging) {
        suppressClick = true; // the click that follows a drag must not navigate
        piece.classList.remove("is-dragging");
      }
      start = null;
    };
    piece.addEventListener("pointerup", end);
    piece.addEventListener("pointercancel", end);

    // capture phase: runs before the link follows its href
    piece.addEventListener(
      "click",
      (e) => {
        if (suppressClick) {
          e.preventDefault();
          e.stopPropagation();
          suppressClick = false;
        }
      },
      true
    );
  });
})();
