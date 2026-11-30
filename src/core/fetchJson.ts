// Lecture de JSON compressé (gzip) : les données du jeu sont livrées en .json.gz pour réduire le téléchargement.
// Si le serveur a déjà décompressé (Content-Encoding), on lit le JSON directement (détection des octets magiques).

export async function fetchJson<T>(url: string): Promise<T> {
  let r = await fetch(url.endsWith('.gz') ? url : url + '.gz');
  if (!r.ok) r = await fetch(url.replace(/\.gz$/, ''));
  if (!r.ok) throw new Error(`Données manquantes : ${url} (${r.status})`);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text()) as T;
  }
  return JSON.parse(new TextDecoder().decode(buf)) as T;
}
