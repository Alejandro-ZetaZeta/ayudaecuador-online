import { useCallback, useEffect, useState } from 'react';
import type { WallPost } from '../types/wall';

const day = new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', day: 'numeric', month: 'long' });

export function useWall() {
  const [posts, setPosts] = useState<WallPost[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    fetch('/api/v1/muro')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then((body) => setPosts(body.posts))
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);
  return { posts, failed, load };
}

export function WallPosts({ posts }: { posts: WallPost[] }) {
  return (
    <ul className="pub-wall">
      {posts.map((p) => {
        const where = [...new Set([p.place, p.province])].filter(Boolean).join(', ');
        return (
          <li className={p.photos ? 'pub-wall__post' : 'pub-wall__post pub-wall__post--words'} key={p.id}>
            {p.photos > 0 && (
              <div className="pub-wall__photos">
                {Array.from({ length: p.photos }, (_, i) => (
                  <a key={i} href={`/api/v1/muro/${p.id}/fotos/${i}`} target="_blank" rel="noreferrer">
                    <img src={`/api/v1/muro/${p.id}/fotos/${i}`} alt={`Foto ${i + 1}: ${p.text}`} loading="lazy" />
                  </a>
                ))}
              </div>
            )}
            <p className="pub-wall__text">{p.text}</p>
            <p className="pub-item__meta">{[p.name || 'Anónimo', where, day.format(new Date(p.created_at)).replaceAll(' ', '\u00a0')].filter(Boolean).join(' · ')}</p>
          </li>
        );
      })}
    </ul>
  );
}
