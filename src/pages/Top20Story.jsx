import { useContext, useEffect, useMemo, useState } from "react";
import { SiteLinksContext } from "../components/SiteLinks.jsx";
import { Stage, Story } from "../wrapped/Story.jsx";
import { buildCountdownSlides } from "../top20/countdownSlides.jsx";

export default function Top20Story({ openPlace }) {
  const site = useContext(SiteLinksContext);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    import("../data/top20of2026.json").then((file) => { if (!gone) setData(file.default); }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, []);
  const slides = useMemo(() => (data ? buildCountdownSlides(data, {
    openPlace,
    openMatch: (id) => { const match = site.resolve("match", id); if (match) site.open("match", match); },
  }) : []), [data, openPlace, site]);
  return (
    <Stage label="Top 20 players of 2026">
      {data
        ? <Story title={`Top 20 of ${data.year}`} slides={slides} pickerLabel="List" onPicker={() => openPlace(20)} onExit={(slide) => openPlace(slide?.place || 20)} />
        : <div className="w-loading"><p>{failed ? "The Top 20 could not load. Check your connection and try again." : "Loading the Top 20…"}</p><button type="button" className="w-action" onClick={() => openPlace(20)}>Back to the site</button></div>}
    </Stage>
  );
}
