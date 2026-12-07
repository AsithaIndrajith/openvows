import { useEffect, useRef, useState } from "react";
import { Button, CommitInput, Empty, Field, IconButton, PageHead } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { CARD_TEMPLATES } from "../../lib/defaults.js";
import { compressImage, formatDate } from "../../lib/util.js";
import { usePlannerData } from "./data.js";

const W = 1000;
const H = 1400;

function wrap(ctx, text, maxWidth) {
  const lines = [];
  for (const para of String(text || "").split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

const loadImage = (src) =>
  new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

/** Draws a card on a canvas. One code path for the preview and the download. */
export async function drawCard(canvas, card) {
  const ctx = canvas?.getContext?.("2d");
  if (!ctx) return;
  const t = { ...CARD_TEMPLATES[card.template || "elegant"], ...(card.colors || {}) };
  await document.fonts?.ready;
  const photo = await loadImage(card.photo);

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);

  // Without a photo, start the text block about a third of the way down so
  // the design sits in the middle of the card rather than at the top.
  let y = 400;
  if (photo) {
    const ph = H * 0.42;
    const scale = Math.max(W / photo.width, ph / photo.height);
    const sw = W / scale;
    const sh = ph / scale;
    ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, 0, 0, W, ph);
    y = ph + 110;
  }

  ctx.strokeStyle = t.accent;
  if (t.border === "double") {
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 36, W - 72, H - 72);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(52, 52, W - 104, H - 104);
  } else if (t.border === "frame") {
    ctx.lineWidth = 2;
    ctx.strokeRect(44, 44, W - 88, H - 88);
  } else if (t.border === "leaf") {
    ctx.lineWidth = 2;
    for (const [cx, cy, dir] of [[90, 90, 1], [W - 90, H - 90, -1]]) {
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.ellipse(cx + dir * i * 26, cy + dir * i * 10, 22, 9, dir * 0.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  ctx.textAlign = "center";
  ctx.fillStyle = t.accent;
  ctx.font = `600 34px ${t.heading}`;
  ctx.fillText((card.eyebrow || "").toUpperCase().split("").join(String.fromCharCode(8202)), W / 2, y);
  y += 120;

  ctx.fillStyle = t.text;
  const nameSize = t.script.includes("Great Vibes") ? 120 : 84;
  ctx.font = `${nameSize}px ${t.script}`;
  for (const line of wrap(ctx, card.names, W - 180)) {
    ctx.fillText(line, W / 2, y);
    y += nameSize * 1.05;
  }
  y += 20;

  ctx.fillStyle = t.accent;
  ctx.fillRect(W / 2 - 60, y - 20, 120, 2);
  y += 50;

  ctx.fillStyle = t.text;
  ctx.font = `600 44px ${t.heading}`;
  ctx.fillText(card.dateText || "", W / 2, y);
  y += 60;
  ctx.font = `36px ${t.heading}`;
  ctx.fillText(card.location || "", W / 2, y);
  y += 80;

  ctx.font = `30px ${t.heading}`;
  ctx.fillStyle = t.text;
  for (const line of wrap(ctx, card.body, W - 240)) {
    ctx.fillText(line, W / 2, y);
    y += 44;
  }

  ctx.font = `26px ${t.heading}`;
  ctx.fillStyle = t.accent;
  ctx.fillText(card.footer || "", W / 2, H - 100);
}

export default function Cards() {
  const { backend, run } = useApp();
  const { wid, wedding, editable } = usePlanner();
  const [cards] = usePlannerData("cards");
  const [selected, setSelected] = useState(null);
  const card = cards.find((c) => c.id === selected) || cards[0];

  const create = async (kind) => {
    const names = `${wedding.coupleNames?.a} & ${wedding.coupleNames?.b}`;
    const id = await run(() => backend.addDoc(`weddings/${wid}/cards`, {
      kind,
      template: kind === "save-the-date" ? "botanical" : "elegant",
      eyebrow: kind === "save-the-date" ? "Save the date" : "Together with their families",
      names,
      dateText: wedding.date ? formatDate(wedding.date) : "Date to be announced",
      location: wedding.location || "",
      body: kind === "save-the-date" ? "Formal invitation to follow" : "request the pleasure of your company at the celebration of their marriage",
      footer: `${window.location.host}/w/${wedding.slug}`,
      photo: null,
      createdAt: Date.now(),
    }));
    if (id) setSelected(id);
  };

  return (
    <div className="page">
      <PageHead title="Save-the-dates & invitations" sub="Design a card, download it as an image to print or send.">
        {editable && <Button variant="ghost" icon="plus" onClick={() => create("save-the-date")}>New save-the-date</Button>}
        {editable && <Button icon="plus" onClick={() => create("invitation")}>New invitation</Button>}
      </PageHead>
      {!cards.length ? (
        <Empty icon="card" title="No designs yet" action={editable && <Button onClick={() => create("save-the-date")}>Design a save-the-date</Button>}>
          Pick a template, tweak the wording and colours, and download a print-ready PNG.
        </Empty>
      ) : (
        <>
          <div className="chip-row">
            {cards.map((c) => (
              <button key={c.id} type="button" className={`chip ${card?.id === c.id ? "is-active" : ""}`} onClick={() => setSelected(c.id)}>
                {c.kind === "save-the-date" ? "Save the date" : "Invitation"} · {CARD_TEMPLATES[c.template]?.name}
              </button>
            ))}
          </div>
          {card && <CardEditor key={card.id} card={card} />}
        </>
      )}
    </div>
  );
}

function CardEditor({ card }) {
  const { backend, run, toast } = useApp();
  const { wid, editable } = usePlanner();
  const canvasRef = useRef();
  const patch = (p) => run(() => backend.updateDoc(`weddings/${wid}/cards/${card.id}`, p));

  useEffect(() => {
    drawCard(canvasRef.current, card);
  }, [card]);

  const downloadPng = async () => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    await drawCard(c, card);
    c.toBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${card.kind}.png`;
      a.click();
    }, "image/png");
  };

  const t = CARD_TEMPLATES[card.template] || CARD_TEMPLATES.elegant;
  const text = (k, label, multiline) => (
    <Field label={label}><CommitInput disabled={!editable} multiline={multiline} rows={3} value={card[k] || ""} onCommit={(v) => patch({ [k]: v })} /></Field>
  );

  return (
    <div className="card-editor">
      <div className="card-preview">
        <canvas ref={canvasRef} width={W} height={H} aria-label="Card preview" />
      </div>
      <div className="card form-card">
        <Field label="Template">
          <div className="swatches">
            {Object.entries(CARD_TEMPLATES).map(([k, v]) => (
              <button key={k} type="button" disabled={!editable} className={`swatch ${card.template === k ? "is-active" : ""}`} style={{ background: v.bg, color: v.accent, borderColor: v.accent }} onClick={() => patch({ template: k, colors: {} })}>
                {v.name}
              </button>
            ))}
          </div>
        </Field>
        <div className="grid-3">
          {[["bg", "Background"], ["text", "Text"], ["accent", "Accent"]].map(([k, label]) => (
            <Field key={k} label={label}>
              <input type="color" disabled={!editable} value={card.colors?.[k] || t[k]} onChange={(e) => patch({ [`colors.${k}`]: e.target.value })} />
            </Field>
          ))}
        </div>
        {text("eyebrow", "Top line")}
        {text("names", "Names")}
        {text("dateText", "Date")}
        {text("location", "Location")}
        {text("body", "Message", true)}
        {text("footer", "Footer (e.g. your website)")}
        <Field label="Photo">
          <div className="member-row">
            <label className="btn btn-ghost btn-sm">
              {card.photo ? "Replace photo" : "Add photo"}
              <input type="file" accept="image/*" hidden disabled={!editable} onChange={async (e) => {
                const f = e.target.files[0];
                if (!f) return;
                try {
                  const { dataUrl } = await compressImage(f, { maxSide: 1200, maxBytes: 400_000 });
                  patch({ photo: dataUrl });
                } catch (err) {
                  toast(err.message, "error");
                }
              }} />
            </label>
            {card.photo && <Button small variant="ghost" onClick={() => patch({ photo: null })}>Remove photo</Button>}
          </div>
        </Field>
        <div className="page-actions">
          <Button icon="download" onClick={downloadPng}>Download PNG</Button>
          {editable && <IconButton icon="trash" label="Delete design" onClick={() => window.confirm("Delete this design?") && run(() => backend.deleteDoc(`weddings/${wid}/cards/${card.id}`))} />}
        </div>
      </div>
    </div>
  );
}
