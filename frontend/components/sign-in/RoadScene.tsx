/** The road from the hub to the customer's door. CSS moves the van along it. */
export function RoadScene() {
  return (
    <svg viewBox="0 0 550 150" aria-hidden="true">
      <path className="road" d="M44 112H150Q164 112 164 98V52Q164 38 178 38H318Q332 38 332 52V98Q332 112 346 112H506"/>
      <path className="trail" pathLength={100} d="M44 112H150Q164 112 164 98V52Q164 38 178 38H318Q332 38 332 52V98Q332 112 346 112H506"/>
      <rect x="14" y="90" width="44" height="44" rx="12" fill="#fff"/><path d="M25 121v-13l11-7 11 7v13M31 121v-8h10v8" fill="none" stroke="#1f57cc" strokeWidth="2.500" strokeLinejoin="round" strokeLinecap="round"/>
      <g className="home"><circle cx="520" cy="112" r="24"/><path d="m509 112 11-10 11 10M512 110v12h16v-12" fill="none" strokeWidth="2.500" strokeLinejoin="round" strokeLinecap="round"/></g>
      <g className="van"><rect x="-21" y="-15" width="42" height="27" rx="7" fill="#0f2f78" stroke="#fff" strokeWidth="2.500"/><path d="M7-15v12h14" fill="none" stroke="#fff" strokeWidth="2.500"/><circle cx="-10" cy="13" r="5" fill="#fff"/><circle cx="11" cy="13" r="5" fill="#fff"/></g>
    </svg>
  );
}

/** Faint street map behind the scene. */
export function Streets() {
  return (
    <svg className="streets" aria-hidden="true">
      <defs><pattern id="blocks" width="260" height="220" patternUnits="userSpaceOnUse" patternTransform="rotate(-14)"><path d="M0 20h260M0 130h260M40 0v220M170 0v220M40 75h130M105 130v90M170 175h90" fill="none" stroke="#fff" strokeOpacity=".09" strokeWidth="9"/></pattern></defs>
      <rect width="100%" height="100%" fill="url(#blocks)"/>
    </svg>
  );
}
