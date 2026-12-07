/** Artist and title from a title made of the file name, as "Künstler - Titel" or with – or —. */
export function splitArtist(fileTitle: string): { readonly artist: string | null; readonly title: string } {
  const title = fileTitle.trim();
  const match = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
  return match ? { artist: match[1].trim(), title: match[2].trim() } : { artist: null, title };
}
