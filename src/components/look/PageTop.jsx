import Photo from './Photo';

// The head of a list page: its name, one line, and the vehicle it is about. On a phone the top bar already carries the name.
export default function PageTop({ title, text, photo, children }) {
  return (
    <header className={`v-page-top ${text || children ? '' : 'is-bare'}`}>
      <div className="min-w-0 flex-1"><h1 className="page-title">{title}</h1>{text ? <p className="v-page-text">{text}</p> : null}{children}</div>
      {photo ? <Photo type={photo} eager className="v-page-photo max-md:hidden" /> : null}
    </header>
  );
}
