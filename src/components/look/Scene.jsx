export const Hills = () => <svg className="v-hills" viewBox="0 0 1440 320" preserveAspectRatio="none"><path className="v-hill-far" d="M0 190C120 120 210 150 330 110S560 40 720 96s250 60 390 8 230-30 330 26v190H0Z" /><path className="v-hill-near" d="M0 250c140-60 260-30 400-52s250-70 420-22 260 40 380 6 160-20 240 4v134H0Z" /></svg>;

// master: one of the three approved first screens, which src/look-pages.css leaves alone.
// The top of a main page: sky, hills and our picture, from one edge of the screen to the other and behind the header.
// A morning in the light theme, a night with lit lamps in the dark one: src/look.css names both pictures, and only the one that is seen is fetched.
export default function Scene({ art = 'ride', compact = false, short = false, master = false, children }) {
  return (
    <div className={`v-scene is-${art} ${compact ? 'is-compact' : short ? 'is-short' : ''} ${master ? 'v-master' : ''}`}>
      <div className="v-sky" aria-hidden="true">
        <span className="v-stars" /><span className="v-orb" />
        <Hills />
        {compact ? null : (
          <div className="v-art">
            <span className="v-art-pic" />
          </div>
        )}
      </div>
      <div className="v-scene-in">{children}</div>
    </div>
  );
}
