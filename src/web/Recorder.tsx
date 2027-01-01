import { useEffect, useRef, useState } from "react";

const SECONDS = 4;
/** Records a few seconds from the camera. Nothing leaves the browser until onClip is used. */
export function Recorder({ audio, onClip, onClose }: { audio: boolean; onClip: (b: Blob) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream | null>(null), left = useRef(false);
  const [state, setState] = useState<"starting" | "ready" | number | "recording" | "failed">("starting");
  useEffect(() => {
    let gone = false;
    left.current = false;
    const media = navigator.mediaDevices;
    if (!media) { setState("failed"); return; }
    media.getUserMedia({ video: { width: 640, height: 480 }, audio }).then((s) => {
      if (gone) return s.getTracks().forEach((t) => t.stop());
      stream.current = s;
      if (video.current) video.current.srcObject = s;
      setState("ready");
    }, () => !gone && setState("failed"));
    return () => { gone = true; left.current = true; stream.current?.getTracks().forEach((t) => t.stop()); };
  }, [audio]);
  useEffect(() => {
    if (typeof state !== "number") return;
    const timer = setTimeout(() => { if (state > 1) setState(state - 1); else { setState("recording"); capture(); } }, 900);
    return () => clearTimeout(timer);
  }, [state]);
  function capture() {
    const type = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream.current!, { mimeType: type, videoBitsPerSecond: 1_200_000 }), parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    // Leaving the page stops the camera too. That clip must not be sent.
    rec.onstop = () => !left.current && onClip(new Blob(parts, { type: rec.mimeType }));
    rec.start();
    setTimeout(() => rec.state !== "inactive" && rec.stop(), SECONDS * 1000);
  }
  return (
    <div className="recorder">
      {state === "failed" ? <p>The camera did not start. Allow camera access in your browser, or upload a clip instead.</p> : (
        <div className="viewfinder">
          <video ref={video} autoPlay muted playsInline />
          {typeof state === "number" && <b className="count">{state}</b>}
          {state === "recording" && <b className="rec">Recording {SECONDS} seconds</b>}
        </div>
      )}
      <div className="row">
        {state === "ready" && <button className="primary" onClick={() => setState(3)}>Record</button>}
        {state !== "recording" && <button onClick={onClose}>Close camera</button>}
      </div>
      {state === "ready" && <small>Stand back until both hands fit in the picture. The clip goes to Google Gemini to be read.</small>}
    </div>
  );
}
