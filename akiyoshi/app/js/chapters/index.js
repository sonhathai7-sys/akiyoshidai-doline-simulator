// Chapter registry. A chapter that is not built yet is listed as {id, soon: true}:
// its tab shows, dimmed and not clickable.
//
// Chapter contract (see BUILD_NOTES.md):
//   id, start, end (Ma, start > end), exploreRate (Myr per second at 1x),
//   beats: [{key, at, to, secs, hold}]   story timeline; key is an i18n key
//   aboutKey                              i18n key of the chapter's About paragraph
//   inset                                 true if it draws into the #map panel
//   enter(app, restart)                   reset chapter state
//   setMode(app, mode)                    optional
//   buildControls(app, el)                explore-mode controls into el
//   syncControls(app, info)               optional, every frame in explore mode
//   update(app, info, dt)                 optional, every frame
//   camera(app, info) -> {from, to, anchor?, fit?}   world range (km from the ridge) to show
//   scene(app, info, view) -> scene       what render.js draws, or instead:
//   draw(app, info, view, ctx, dpr)       draw the picture yourself (DEM, 3D overlay...)
//   waterFrac                             optional share of the section height for the water
//   stats(app, info) -> html              readouts under the clock
//   drawInset(app, info)                  optional
//   exploreCaption(app, info) -> key|null optional; explore captions from the run itself
//                                         instead of from the beats' ages

import ch1 from './ch1.js';
import ch2 from './ch2.js';
import ch3 from './ch3.js';

export const CHAPTERS = [
  ch1,
  ch2,
  ch3,
  { id: 4, soon: true },
  { id: 5, soon: true },
  { id: 6, soon: true },
  { id: 7, soon: true },
];
