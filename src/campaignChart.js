import {preview,venueName} from './paddock.js';

// A sheet of Marchi's notes. The coast is an illustration, but the circuit
// silhouettes come from the same centreline surveys as the Race selector.
// Keep this display out of the save, input and classification paths.
export function campaignChart(extra,initial={}){
  const exhibition=initial.exhibition;
  const chart=extra.ownerDocument.createElement('div');
  chart.className='campaignChart';
  // Fixed artwork only. Dialogue, progress and survey data are set below.
  chart.innerHTML=`
    <div class="chartTimes" role="group" aria-label="Race times"></div>
    <figure class="chartBook">
      <div class="chartView">
        <svg class="chartGeography" role="img" viewBox="0 0 760 366">
          <defs>
            <linearGradient id="chartLand" x1="0" y1="1" x2=".8" y2="0">
              <stop stop-color="#123844"/><stop offset="1" stop-color="#214651"/>
            </linearGradient>
            <linearGradient id="chartSea" x1=".1" y1="0" x2=".55" y2="1">
              <stop stop-color="#0e4a63"/><stop offset="1" stop-color="#092137"/>
            </linearGradient>
            <pattern id="chartGrid" patternUnits="userSpaceOnUse" width="76" height="76">
              <path d="M0 76V0H76" fill="none" stroke="#acdeed" stroke-opacity=".19"/>
              <path d="M35 38H41M38 35V41" stroke="#acdeed" stroke-opacity=".22"/>
            </pattern>
            <path id="chartCoast" d="M-48 24L15 51L38 83L91 88L102 107L84 131L51 142L45 162L69 191L105 182L117 207L88 218L106 256L156 267L173 252L198 257L204 295L254 307L282 293L325 313L337 360L391 405H-48Z"/>
            <path id="chartIsobath" d="M-40 128Q0 126 24 162T54 236Q69 276 138 289T223 351Q229 367 289 387"/>
            <path id="chartContour" d="M186 -40Q167 6 245 34C306 56 310 5 372 18S463 67 413 97S373 151 402 199C433 251 464 244 531 258S646 302 668 413"/>
            <path id="chartRidge" d="M560 -24C612 26 690 13 684 64S629 100 639 143S734 149 783 229"/>
          </defs>
          <g class="chartCamera">
            <path fill="url(#chartLand)" d="M-48 -48H808V412H-48Z"/>
            <g fill="none" stroke="#88b7a6" stroke-width="1.2" opacity=".35">
              <use href="#chartContour"/><use href="#chartContour" x="-11" y="9"/>
              <use href="#chartContour" x="-20" y="16"/><use href="#chartContour" x="-27" y="23"/>
              <use href="#chartContour" x="-42" y="31"/><use href="#chartContour" x="-75" y="51"/>
              <use href="#chartRidge"/><use href="#chartRidge" x="8" y="8"/>
              <use href="#chartRidge" x="14" y="17"/><use href="#chartRidge" x="22" y="26"/>
              <use href="#chartRidge" x="37" y="36"/><use href="#chartRidge" x="60" y="47"/>
            </g>
            <path fill="#102e39" opacity=".67" d="M140 114L229 9L271 44L332 6L401 75L319 48L294 82L224 54Z M580 100L689 -14L735 31L772 15L800 115L731 68L672 90L651 64Z M376 364L455 247L483 282L534 223L693 366Z"/>
            <path fill="#638785" opacity=".72" d="M140 114L229 9L219 39L262 57L224 54Z M274 65L332 6L317 32L341 49L318 44Z M580 100L689 -14L662 44L683 34L672 65L651 53Z M698 79L772 15L743 52L760 64L731 58Z"/>
            <path fill="#aac9bc" opacity=".9" d="M195 48L229 9L252 29L230 19L219 33L220 27Z M310 29L332 6L352 25L332 14L326 23L323 17Z M641 37L689 -14L735 31L686 2L676 23L675 10Z"/>
            <path fill="none" stroke="#67b7d2" opacity=".45" stroke-width="6" d="M632 -24Q589 4 612 85T559 174Q533 177 504 150C463 106 445 163 413 164S377 196 350 239S236 223 222 320"/>
            <use href="#chartCoast" fill="url(#chartSea)" stroke="#54939c" stroke-width="4"/>
            <g fill="none" stroke="#5f9eb0" opacity=".48">
              <use href="#chartIsobath"/><use href="#chartIsobath" x="-6" y="9"/>
              <use href="#chartIsobath" x="-13" y="24"/><use href="#chartIsobath" x="-27" y="45"/>
            </g>
            <path fill="#143649" stroke="#6696a0" d="M-15 257L10 249L24 273L9 288L-7 286Z M28 304L42 299L57 319L23 331Z M232 337L262 345L265 350L244 353Z"/>
            <g fill="none" stroke-width="4" stroke="#92c9bd" opacity=".77">
              <path d="M111 180L54 200L76 254L82 251 M91 207L64 217 M94 217L68 227 M95 228L72 237 M32 195L53 245L52 258L65 266 M119 268L155 278L178 270"/>
            </g>
            <path fill="none" stroke="#c3ded1" stroke-dasharray="3 6" stroke-width="6" d="M98 212L72 222 M103 222L76 232 M100 234L81 242"/>
            <g fill="none" stroke="#d1d2a5" opacity=".42" stroke-linecap="round">
              <path stroke-width="2" d="M-24 11L96 54Q145 65 172 160M209 219Q236 242 275 245T335 296L414 284L479 330L545 302L583 318L640 283L756 315M610 130L679 112L720 146L808 130"/>
              <path stroke-width="3" d="M14 14L83 58L110 55L123 81L115 106L84 141L100 165L126 166L132 197L211 229L223 271L299 284L312 266L387 221L431 211L485 145M658 194L673 173L712 205L770 193"/>
              <path stroke-width="1.5" d="M262 193L336 166L344 172L285 209L290 217L360 196L361 202L340 228L406 230L416 268L382 288L347 262L385 209L414 179L462 194"/>
            </g>
            <path fill="url(#chartGrid)" d="M-48 -48H808V412H-48Z"/>
            <g transform="translate(65 63)" fill="none" stroke="#d2e4e5" opacity=".72">
              <circle r="23"/><path d="M-29 0H29M0 28V-28 M-17 17L17 -17M17 17L-17 -17"/>
              <path fill="#d2e4e5" d="M-6 10L0 -22L6 10L0 5Z"/>
            </g>
            <g class="chartRoads" fill="none" stroke-linejoin="round" stroke-linecap="round">
              <path d="M224 177C296 138 224 108 304 101S379 174 461 119" stroke="#071f2b" stroke-width="9"/>
              <path d="M224 177C296 138 224 108 304 101S379 174 461 119" stroke="#ffdb8f" stroke-width="4" stroke-dasharray="13 8"/>
              <path d="M441 119L463 117L454 137M449 121L460 119" stroke="#ffdb8f" stroke-width="3"/>
              <path class="chartReturn" d="M467 153Q439 190 395 179C347 166 333 127 318 156S294 227 238 219L253 215M238 219L251 229" stroke="var(--a)" stroke-width="3.5"/>
            </g>
            <g class="chartPort" transform="translate(169 204)">
              <circle class="chartPin" r="62"/>
              <path class="chartLoop" transform="scale(.50) translate(-190 -106)"/>
              <path class="chartMark" d="M35 -66C-66 -93 -102 28 -32 62S96 16 67 -36Q50 -68 8 -69M-34 -62Q-72 -44 -72 16"/>
              <text y="105">PORT AZUR</text>
            </g>
            <g class="chartCol" transform="translate(544 123)">
              <circle class="chartPin" r="62"/>
              <path class="chartLoop" transform="scale(.50) translate(-190 -106)"/>
              <path class="chartMark" d="M42 -57C-22 -98 -100 -36 -59 34C-23 94 61 71 70 11Q81 -59 0 -69M-22 66Q30 81 56 47"/>
              <text y="105">COL DU VENT</text>
            </g>
            ${exhibition?`<g class="chartDetour">
              <g fill="none" stroke-linecap="round" stroke-linejoin="round">
                <path d="M196 212C300 280 471 270 554 207" stroke="#071f2b" stroke-width="9"/>
                <path d="M196 212C300 280 471 270 554 207" stroke="#ffdb8f" stroke-width="4" stroke-dasharray="13 8"/>
                <path d="M531 207L556 205L549 223M529 212L554 207" stroke="#ffdb8f" stroke-width="3"/>
                <path class="chartReturn" d="M540 231C437 296 317 293 207 237L213 252M207 237L226 235" stroke="var(--a)" stroke-width="3.5"/>
                <path d="M178 132Q224 62 297 91L280 75M297 91L277 95" stroke="#f8fafc" stroke-width="3" stroke-dasharray="5 8"/>
              </g>
              <g class="chartCanyon" transform="translate(376 109)">
                <circle class="chartPin" r="62"/>
                <g transform="rotate(-27) scale(.36) translate(-190 -108)">
                  <path class="chartLoop"/>
                  <g stroke="#ffdb8f" stroke-width="7" fill="#092338"><circle r="14"/><circle r="14"/></g>
                </g>
                <path class="chartMark" d="M-59 43C-101 -24 -34 -94 32 -58S80 68 10 68Q-40 68 -58 40M-48 51Q-17 78 11 73"/>
                <text y="105">CANYON FLIGHT</text>
              </g>
            </g>`:''}
          </g>
        </svg>
        <span class="chartCount"></span>
      </div>
      <figcaption class="chartNote">
        <svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
          <path d="M5 26L7 18L22 3L28 9L13 24ZM19 6L25 12M7 18L13 24M10 21L22 9M5 26L9 25L6 22Z"/>
          <path d="M3 30Q13 26 29 27M15 30L25 29"/>
        </svg>
        <div><b></b><span></span></div>
      </figcaption>
      <div class="chartStatus" role="status" aria-atomic="true"></div>
    </figure>`;
  const find=selector=>chart.querySelector(selector);
  // A completed climb leads out to the circuit browser. Keep the return
  // route on the separate map where a harbour rematch can be chosen.
  if(initial.oneWay)chart.querySelectorAll('.chartReturn').forEach(path=>path.remove());
  const rows=find('.chartTimes'),map=find('.chartGeography');
  find('.chartPort .chartLoop').setAttribute('d',preview('azur').mapD);
  find('.chartCol .chartLoop').setAttribute('d',preview('summit').mapD);
  if(exhibition){
    find('.chartRoads').remove();
    find('.chartPort').setAttribute('transform','translate(131 179)');
    find('.chartCol').setAttribute('transform','translate(616 170)');
    find('.chartCanyon .chartLoop').setAttribute('d',exhibition.mapD);
    chart.querySelectorAll('.chartCanyon circle:not(.chartPin)').forEach((ring,i)=>{
      const {x,y}=exhibition.rings[i];
      ring.setAttribute('cx',x);
      ring.setAttribute('cy',y);
    });
  }
  const count=find('.chartCount'),speaker=find('.chartNote b'),message=find('.chartNote span');
  const status=find('.chartStatus');
  let course='azur',target=null;
  function focus(id){
    target=id==='summit'||id==='azur'||(exhibition&&id==='canyon')?id:null;
    const place=target??course;
    if(chart.dataset.focus===place)return;
    chart.dataset.focus=place;
    const detour=exhibition?' Optional exhibition at Canyon Flight.':'';
    const name=place==='canyon'?exhibition.name:venueName(place);
    map.setAttribute('aria-label','Campaign map, Port Azur to Col du Vent.'+detour+' Highlighted location, '+name+'.');
  }
  function update(data={}){
    if('course' in data)course=data.course==='summit'?'summit':'azur';
    if('cleared' in data||!count.textContent){
      const n=data.cleared===2?2:data.cleared===1?1:0;
      chart.dataset.cleared=String(n);
      count.textContent=n+(exhibition?' of 2 road races finished':' of 2 races finished');
    }
    if('speaker' in data)speaker.textContent=data.speaker??'';
    if('message' in data)message.textContent=data.message??'';
    if('status' in data&&status.textContent!==(data.status??''))status.textContent=data.status??'';
    focus('focus' in data?data.focus:target);
  }
  update(initial);
  extra.replaceChildren(chart);
  return {focus,update,rows};
}
