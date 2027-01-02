import { useMemo } from "react";
import { buildAwardSlides } from "../awards/awardSlides.jsx";
import { buildAwardsShow } from "../awards/showData.js";
import { Stage, Story } from "../wrapped/Story.jsx";

export default function AwardsShowPage({ data, season, onExit }) {
  const { seasonStore, tournamentHistory, matchHistory, tournament } = data;
  const show = useMemo(() => buildAwardsShow({ seasonStore, tournamentHistory, matchHistory, tournament }, season), [seasonStore, tournamentHistory, matchHistory, tournament, season]);
  const slides = useMemo(() => (show ? buildAwardSlides(show) : []), [show]);
  return (
    <Stage label={show ? `${show.name} awards` : "Season awards"}>
      {show
        ? <Story wide manual className="aw-show" title={`${show.name} awards`} slides={slides} onExit={onExit} />
        : <div className="w-loading"><p>There is no awards show for this season yet. It opens when the season ends.</p><button type="button" className="w-action" onClick={onExit}>See the seasons</button></div>}
    </Stage>
  );
}
