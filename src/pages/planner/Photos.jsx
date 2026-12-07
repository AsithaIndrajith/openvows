import { useRef, useState } from "react";
import { Badge, Button, Empty, IconButton, PageHead, Tabs, Toggle } from "../../components/ui.jsx";
import { useApp, usePlanner } from "../../lib/context.js";
import { useColl } from "../../lib/hooks.js";
import { addPhoto } from "../../lib/api.js";
import { compressImage } from "../../lib/util.js";

export default function Photos() {
  const { backend, run, toast } = useApp();
  const { wid, site, editable } = usePlanner();
  const [photos] = useColl(`sites/${wid}/photos`, { orderBy: ["createdAt", "desc"] });
  const [tab, setTab] = useState("all");
  const [busy, setBusy] = useState(0);
  const fileRef = useRef();
  const coverRef = useRef();
  const opts = site.content?.photos || {};
  const setOpt = (k, v) => run(() => backend.updateDoc(`sites/${wid}`, { [`content.photos.${k}`]: v, updatedAt: Date.now() }));

  const upload = async (files) => {
    setBusy(files.length);
    for (const file of files) {
      await run(async () => {
        const img = await compressImage(file);
        await addPhoto(backend, wid, { ...img, approved: true });
      });
      setBusy((n) => n - 1);
    }
    toast("Photos uploaded", "success");
  };

  const setCover = async (file) => {
    await run(async () => {
      const { dataUrl } = await compressImage(file, { maxSide: 1800, maxBytes: 450_000 });
      await backend.updateDoc(`sites/${wid}`, { coverPhoto: dataUrl, updatedAt: Date.now() });
    }, "Cover photo updated");
  };

  const pending = photos.filter((p) => !p.approved);
  const shown = tab === "pending" ? pending : tab === "guests" ? photos.filter((p) => p.byGuest) : photos;

  return (
    <div className="page">
      <PageHead title="Photos" sub="Your album, plus photos guests share from the website.">
        {editable && (
          <>
            <input ref={coverRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && setCover(e.target.files[0])} />
            <Button variant="ghost" icon="image" onClick={() => coverRef.current.click()}>Set cover photo</Button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { upload([...e.target.files]); e.target.value = ""; }} />
            <Button icon="upload" onClick={() => fileRef.current.click()} disabled={busy > 0}>{busy ? `Uploading ${busy}…` : "Upload photos"}</Button>
          </>
        )}
      </PageHead>

      {editable && (
        <div className="card form-card">
          {site.coverPhoto && <img className="cover-preview" src={site.coverPhoto} alt="Current cover" />}
          <Toggle checked={opts.allowGuestUploads} onChange={(v) => setOpt("allowGuestUploads", v)} label="Let guests upload photos from the website" />
          <Toggle checked={opts.requireApproval} onChange={(v) => setOpt("requireApproval", v)} label="Approve guest photos before they appear" disabled={!opts.allowGuestUploads} />
          <p className="hint">Photos are compressed in the browser and stored in Firestore, so they work on Firebase's free plan.</p>
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[
        { value: "all", label: "All", count: photos.length },
        { value: "pending", label: "Awaiting approval", count: pending.length || null },
        { value: "guests", label: "From guests" },
      ]} />

      {!shown.length ? (
        <Empty icon="image" title="No photos here">Engagement shoots, your favourite trips, the proposal — add a few for your website.</Empty>
      ) : (
        <div className="photo-grid">
          {shown.map((p) => (
            <figure key={p.id} className="photo">
              <img src={p.dataUrl} alt={p.caption || "Wedding photo"} loading="lazy" />
              <figcaption>
                {p.byGuest && <Badge tone="soft">From {p.guestName || "a guest"}</Badge>}
                {!p.approved && <Badge tone="warn">Pending</Badge>}
                {editable && (
                  <span className="row-actions">
                    {!p.approved && <Button small onClick={() => run(() => backend.updateDoc(`sites/${wid}/photos/${p.id}`, { approved: true }))}>Approve</Button>}
                    <IconButton icon="trash" label="Delete photo" onClick={() => window.confirm("Delete this photo?") && run(() => backend.deleteDoc(`sites/${wid}/photos/${p.id}`))} />
                  </span>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
