import { Hills } from './Scene';

// The same sky as on the main pages, only low: behind the header and the title of every other page.
export default function Backdrop() {
  return <div className="v-backdrop" aria-hidden="true"><div className="v-sky"><span className="v-stars" /><Hills /></div></div>;
}
