import { useEffect, useState } from 'react';

const IMAGES = ['image/jpeg', 'image/png', 'image/webp'];
// The address of a chosen photo, for an <img>. Only a photo gets one: no SVG and no other file. The browser makes the
// address itself (blob:), and an <img> never runs what is inside a file.
export function useImagePreview(file) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file || !IMAGES.includes(file.type)) { setUrl(''); return undefined; }
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return url;
}
